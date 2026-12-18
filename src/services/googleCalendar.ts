import {
  formatLocalDateKey,
  formatLocalTime,
  type CalendarEvent,
  type ProposedCalendarEvent,
} from '../types/mes';

interface GCalRawEvent {
  id?: string;
  summary?: string;
  location?: string;
  description?: string;
  htmlLink?: string;
  status?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: { email?: string; displayName?: string }[];
  extendedProperties?: { private?: Record<string, string> };
}

function mapRawEvent(raw: GCalRawEvent): CalendarEvent | null {
  if (!raw.id || raw.status === 'cancelled') return null;

  const isAllDay = Boolean(raw.start?.date && !raw.start?.dateTime);
  let dateKey = '';
  let startTime = '';
  let endTime = '';

  if (isAllDay) {
    dateKey = raw.start?.date || '';
  } else if (raw.start?.dateTime) {
    const startDt = new Date(raw.start.dateTime);
    dateKey = formatLocalDateKey(startDt);
    startTime = formatLocalTime(startDt);
    if (raw.end?.dateTime) {
      endTime = formatLocalTime(new Date(raw.end.dateTime));
    }
  }

  if (!dateKey) return null;

  return {
    id: raw.id,
    title: raw.summary || '(Untitled event)',
    dateKey,
    startTime,
    endTime,
    isAllDay,
    location: raw.location || '',
    description: raw.description || '',
    attendees: (raw.attendees || [])
      .map((a) => a.displayName || a.email || '')
      .filter(Boolean),
    htmlLink: raw.htmlLink || '',
    addedByMes: raw.extendedProperties?.private?.createdBy === 'mes',
  };
}

export async function listUpcomingCalendarEvents(
  accessToken: string,
  daysAhead = 180
): Promise<CalendarEvent[]> {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const endWindow = new Date(startOfToday);
  endWindow.setDate(endWindow.getDate() + daysAhead);

  const params = new URLSearchParams({
    timeMin: startOfToday.toISOString(),
    timeMax: endWindow.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250',
  });

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google Calendar sync failed (HTTP ${res.status}). ${errText.slice(0, 160)}`);
  }

  const data = (await res.json()) as { items?: GCalRawEvent[] };
  return (data.items || [])
    .map(mapRawEvent)
    .filter((ev): ev is CalendarEvent => ev !== null);
}

function buildIsoWithLocalOffset(dateKey: string, timeHHMM: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const [hh, mm] = timeHHMM.split(':').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, hh || 9, mm || 0, 0);
  return dt.toISOString();
}

export async function createGoogleCalendarEvent(
  accessToken: string,
  proposal: ProposedCalendarEvent
): Promise<CalendarEvent> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const hasStartTime = /^\d{2}:\d{2}$/.test(proposal.startTime);

  let startObj: { dateTime?: string; date?: string; timeZone?: string };
  let endObj: { dateTime?: string; date?: string; timeZone?: string };

  if (hasStartTime) {
    const startIso = buildIsoWithLocalOffset(proposal.dateKey, proposal.startTime);
    let endIso: string;
    if (/^\d{2}:\d{2}$/.test(proposal.endTime) && proposal.endTime > proposal.startTime) {
      endIso = buildIsoWithLocalOffset(proposal.dateKey, proposal.endTime);
    } else {
      const startDate = new Date(startIso);
      startDate.setMinutes(startDate.getMinutes() + 45);
      endIso = startDate.toISOString();
    }
    startObj = { dateTime: startIso, timeZone };
    endObj = { dateTime: endIso, timeZone };
  } else {
    const nextDay = new Date(`${proposal.dateKey}T12:00:00`);
    nextDay.setDate(nextDay.getDate() + 1);
    startObj = { date: proposal.dateKey };
    endObj = { date: formatLocalDateKey(nextDay) };
  }

  const descriptionParts = [
    proposal.notes.trim(),
    proposal.attendees.trim() ? `Participants: ${proposal.attendees.trim()}` : '',
    'Added via Mes Assistant',
  ].filter(Boolean);

  const emailMatches = proposal.attendees.match(/[^\s,;]+@[^\s,;]+\.[^\s,;]+/g) || [];
  const attendees = emailMatches.map((email) => ({ email }));

  const body = {
    summary: proposal.title.trim(),
    location: proposal.location.trim() || undefined,
    description: descriptionParts.join('\n\n'),
    start: startObj,
    end: endObj,
    attendees: attendees.length > 0 ? attendees : undefined,
    extendedProperties: {
      private: {
        createdBy: 'mes',
      },
    },
  };

  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Could not create Calendar event (HTTP ${res.status}). ${errText.slice(0, 160)}`);
  }

  const created = (await res.json()) as GCalRawEvent;
  const mapped = mapRawEvent(created);
  if (!mapped) {
    throw new Error('Calendar event created, but response was malformed.');
  }
  return mapped;
}

export async function updateGoogleCalendarEvent(
  accessToken: string,
  event: CalendarEvent
): Promise<CalendarEvent> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const hasStartTime = !event.isAllDay && /^\d{2}:\d{2}$/.test(event.startTime);

  // Google Calendar API v3 PATCH merges start/end objects.
  // Switching timed <-> all-day REQUIRES explicitly setting the opposite field to null,
  // otherwise Google rejects the PATCH with HTTP 400 ("Invalid start time").
  let startObj: { dateTime: string | null; date: string | null; timeZone: string | null };
  let endObj: { dateTime: string | null; date: string | null; timeZone: string | null };

  if (hasStartTime) {
    const startIso = buildIsoWithLocalOffset(event.dateKey, event.startTime);
    let endIso: string;
    if (/^\d{2}:\d{2}$/.test(event.endTime) && event.endTime > event.startTime) {
      endIso = buildIsoWithLocalOffset(event.dateKey, event.endTime);
    } else {
      const startDate = new Date(startIso);
      startDate.setMinutes(startDate.getMinutes() + 45);
      endIso = startDate.toISOString();
    }
    startObj = { dateTime: startIso, timeZone, date: null };
    endObj = { dateTime: endIso, timeZone, date: null };
  } else {
    const nextDay = new Date(`${event.dateKey}T12:00:00`);
    nextDay.setDate(nextDay.getDate() + 1);
    startObj = { date: event.dateKey, dateTime: null, timeZone: null };
    endObj = { date: formatLocalDateKey(nextDay), dateTime: null, timeZone: null };
  }

  const body = {
    summary: event.title.trim(),
    location: event.location.trim(),
    description: event.description.trim(),
    start: startObj,
    end: endObj,
  };

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(event.id)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Could not update Calendar event (HTTP ${res.status}). ${errText.slice(0, 160)}`);
  }

  const updated = (await res.json()) as GCalRawEvent;
  return mapRawEvent(updated) || event;
}

export async function deleteGoogleCalendarEvent(
  accessToken: string,
  eventId: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Could not delete Calendar event (HTTP ${res.status}).`);
  }
}
