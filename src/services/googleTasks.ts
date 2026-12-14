import type {
  ProposedReminder,
  ReminderItem,
  ReminderUrgency,
} from '../types/mes';

interface GTaskRaw {
  id?: string;
  title?: string;
  notes?: string;
  due?: string;
  status?: 'needsAction' | 'completed';
  completed?: string;
  updated?: string;
  deleted?: boolean;
}

const META_PREFIX = '[mes:';

function encodeReminderNotes(
  notes: string,
  dueTime: string,
  urgency: ReminderUrgency
): string {
  const cleanNotes = (notes || '').trim();
  const metaTags: string[] = [];
  if (dueTime && /^\d{2}:\d{2}$/.test(dueTime)) metaTags.push(`time=${dueTime}`);
  if (urgency !== 'normal') metaTags.push(`urgency=${urgency}`);
  if (metaTags.length === 0) return cleanNotes;
  const metaLine = `${META_PREFIX}${metaTags.join(';')}]`;
  return cleanNotes ? `${cleanNotes}\n\n${metaLine}` : metaLine;
}

function decodeReminderNotes(rawNotes = ''): {
  notes: string;
  dueTime: string;
  urgency: ReminderUrgency;
} {
  let dueTime = '';
  let urgency: ReminderUrgency = 'normal';
  const lines = rawNotes.split('\n');
  const keptLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith(META_PREFIX) && trimmed.endsWith(']')) {
      const inner = trimmed.slice(META_PREFIX.length, -1);
      for (const pair of inner.split(';')) {
        const [k, v] = pair.split('=');
        if (k === 'time' && v && /^\d{2}:\d{2}$/.test(v)) dueTime = v;
        if (k === 'urgency' && (v === 'urgent' || v === 'high' || v === 'normal')) {
          urgency = v;
        }
      }
    } else {
      keptLines.push(line);
    }
  }

  return {
    notes: keptLines.join('\n').trim(),
    dueTime,
    urgency,
  };
}

function mapRawTask(raw: GTaskRaw): ReminderItem | null {
  if (!raw.id || raw.deleted || !raw.title?.trim()) return null;
  const { notes, dueTime, urgency } = decodeReminderNotes(raw.notes || '');
  const dueDate = raw.due ? raw.due.slice(0, 10) : '';

  return {
    id: raw.id,
    title: raw.title.trim(),
    notes,
    dueDate,
    dueTime,
    urgency,
    status: raw.status === 'completed' ? 'completed' : 'needsAction',
    completedAt: raw.completed || '',
    source: 'google_tasks',
    createdAt: raw.updated || new Date().toISOString(),
  };
}

export async function listGoogleReminders(accessToken: string): Promise<ReminderItem[]> {
  const params = new URLSearchParams({
    showCompleted: 'true',
    showHidden: 'true',
    maxResults: '100',
  });

  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?${params.toString()}`,
    {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google Tasks sync failed (HTTP ${res.status}). ${errText.slice(0, 160)}`);
  }

  const data = (await res.json()) as { items?: GTaskRaw[] };
  return (data.items || [])
    .map(mapRawTask)
    .filter((item): item is ReminderItem => item !== null);
}

export async function createGoogleReminder(
  accessToken: string,
  proposal: Pick<ProposedReminder, 'title' | 'notes' | 'dueDate' | 'dueTime' | 'urgency'>
): Promise<ReminderItem> {
  const body: Record<string, string> = {
    title: proposal.title.trim(),
    notes: encodeReminderNotes(proposal.notes, proposal.dueTime, proposal.urgency),
  };
  if (proposal.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(proposal.dueDate)) {
    body.due = `${proposal.dueDate}T00:00:00.000Z`;
  }

  const res = await fetch(
    'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks',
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
    throw new Error(`Could not create reminder (HTTP ${res.status}). ${errText.slice(0, 160)}`);
  }

  const created = (await res.json()) as GTaskRaw;
  const mapped = mapRawTask(created);
  if (!mapped) throw new Error('Reminder created, but response was malformed.');
  return mapped;
}

export async function updateGoogleReminder(
  accessToken: string,
  item: ReminderItem
): Promise<ReminderItem> {
  const body: Record<string, string | null> = {
    id: item.id,
    title: item.title,
    notes: encodeReminderNotes(item.notes, item.dueTime, item.urgency),
    status: item.status,
    completed: item.status === 'completed' ? item.completedAt || new Date().toISOString() : null,
  };
  if (item.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(item.dueDate)) {
    body.due = `${item.dueDate}T00:00:00.000Z`;
  }

  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/${encodeURIComponent(item.id)}`,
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
    throw new Error(`Could not update reminder (HTTP ${res.status}). ${errText.slice(0, 160)}`);
  }

  const updated = (await res.json()) as GTaskRaw;
  return mapRawTask(updated) || item;
}

export async function deleteGoogleReminder(
  accessToken: string,
  taskId: string
): Promise<void> {
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Could not delete reminder (HTTP ${res.status}).`);
  }
}
