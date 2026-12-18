import { useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  MapPin,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatFriendlyDate,
  todayDateKey,
  type CalendarEvent,
  type ReminderItem,
} from '../types/mes';
import { ReminderRow } from './ReminderRow';

interface CalendarRemindersViewProps {
  events: CalendarEvent[];
  reminders: ReminderItem[];
  isConnected: boolean;
  syncing: boolean;
  onRefreshSync: () => Promise<void>;
  onUpdateCalendarEvent: (event: CalendarEvent) => Promise<void>;
  onDeleteCalendarEvent: (eventId: string) => Promise<void>;
  onToggleReminder: (item: ReminderItem) => Promise<void>;
  onRescheduleReminder: (item: ReminderItem, dueDate: string, dueTime: string) => Promise<void>;
  onUpdateReminder: (item: ReminderItem) => Promise<void>;
  onDeleteReminder: (item: ReminderItem) => Promise<void>;
}

export function CalendarRemindersView({
  events,
  reminders,
  isConnected,
  syncing,
  onRefreshSync,
  onUpdateCalendarEvent,
  onDeleteCalendarEvent,
  onToggleReminder,
  onRescheduleReminder,
  onUpdateReminder,
  onDeleteReminder,
}: CalendarRemindersViewProps) {
  const [showCompleted, setShowCompleted] = useState(false);
  const [rangeDays, setRangeDays] = useState<14 | 30 | 90 | 180>(180);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState('');
  const [evStart, setEvStart] = useState('');
  const [evEnd, setEvEnd] = useState('');
  const [evAllDay, setEvAllDay] = useState(false);
  const [evLocation, setEvLocation] = useState('');
  const [evDescription, setEvDescription] = useState('');
  const [savingEvent, setSavingEvent] = useState(false);

  function openEventEditor(ev: CalendarEvent) {
    setEditingEventId(ev.id);
    setEvTitle(ev.title);
    setEvDate(ev.dateKey);
    setEvStart(ev.isAllDay ? '' : ev.startTime);
    setEvEnd(ev.isAllDay ? '' : ev.endTime);
    setEvAllDay(ev.isAllDay);
    setEvLocation(ev.location);
    setEvDescription(ev.description);
  }

  async function saveEventEdit(ev: CalendarEvent) {
    if (!evTitle.trim()) return;
    setSavingEvent(true);
    try {
      await onUpdateCalendarEvent({
        ...ev,
        title: evTitle.trim(),
        dateKey: evDate || ev.dateKey,
        startTime: evAllDay ? '' : evStart.trim(),
        endTime: evAllDay ? '' : evEnd.trim(),
        isAllDay: evAllDay || !evStart.trim(),
        location: evLocation.trim(),
        description: evDescription.trim(),
      });
      setEditingEventId(null);
    } finally {
      setSavingEvent(false);
    }
  }

  const filteredEvents = useMemo(() => {
    const cutoff = todayDateKey(rangeDays);
    return events.filter((ev) => ev.dateKey <= cutoff);
  }, [events, rangeDays]);

  const groupedEvents = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    const sorted = [...filteredEvents].sort((a, b) =>
      `${a.dateKey} ${a.startTime || '00:00'}`.localeCompare(
        `${b.dateKey} ${b.startTime || '00:00'}`
      )
    );
    for (const ev of sorted) {
      const list = map.get(ev.dateKey) || [];
      list.push(ev);
      map.set(ev.dateKey, list);
    }
    return Array.from(map.entries());
  }, [filteredEvents]);

  const activeReminders = useMemo(
    () =>
      reminders
        .filter((r) => r.status !== 'completed')
        .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999')),
    [reminders]
  );

  const completedReminders = useMemo(
    () => reminders.filter((r) => r.status === 'completed'),
    [reminders]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700/80">
            Two-Way Google Sync
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-0.5">
            Calendar &amp; Reminders
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Upcoming 6 months from Google Calendar alongside your Reminders (add new ones by messaging Mes)
          </p>
        </div>

        {isConnected && (
          <button
            type="button"
            onClick={() => void onRefreshSync()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl shadow-xs hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Refresh Sync</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: GOOGLE CALENDAR AGENDA (7 cols) */}
        <section className="lg:col-span-7 mes-card rounded-2xl overflow-hidden">
          <div className="mes-card-header px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Upcoming Google Calendar
              </h2>
              <span className="text-xs font-mono font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full">
                {filteredEvents.length}
              </span>
            </div>
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 border border-slate-200 text-xs">
              {([14, 30, 90, 180] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setRangeDays(days)}
                  className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    rangeDays === days
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {days === 180 ? '6m' : `${days}d`}
                </button>
              ))}
            </div>
          </div>

          {groupedEvents.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No upcoming events in the next {rangeDays === 180 ? '6 months' : `${rangeDays} days`}. Message Mes to propose and add one.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {groupedEvents.map(([dateKey, dayEvents]) => (
                <div key={dateKey}>
                  <div className="px-5 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {formatFriendlyDate(dateKey)}
                    </span>
                    <span className="font-mono text-slate-400">{dateKey}</span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {dayEvents.map((ev) => {
                      const isEditing = editingEventId === ev.id;
                      return (
                        <div
                          key={ev.id}
                          className="px-5 py-3.5 hover:bg-slate-50/70 transition-colors space-y-3"
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex items-start gap-4 min-w-0">
                              <span className="w-24 shrink-0 text-xs font-mono tabular-nums text-slate-600 pt-0.5">
                                {ev.isAllDay
                                  ? 'All day'
                                  : `${ev.startTime}${ev.endTime ? `–${ev.endTime}` : ''}`}
                              </span>
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-sm font-medium text-slate-900">
                                    {ev.title}
                                  </p>
                                  {ev.addedByMes && (
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                                      Added by Mes
                                    </span>
                                  )}
                                </div>
                                {ev.location && (
                                  <p className="text-xs text-slate-500 flex items-center gap-1">
                                    <MapPin className="w-3 h-3 shrink-0" />
                                    <span>{ev.location}</span>
                                  </p>
                                )}
                                {ev.attendees.length > 0 && (
                                  <p className="text-xs text-slate-500 truncate">
                                    {ev.attendees.join(', ')}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  isEditing ? setEditingEventId(null) : openEventEditor(ev)
                                }
                                title="Edit diary event"
                                aria-label={`Edit ${ev.title}`}
                                className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                                  isEditing
                                    ? 'bg-indigo-600 text-white'
                                    : 'text-slate-400 hover:text-indigo-700 hover:bg-indigo-50'
                                }`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onDeleteCalendarEvent(ev.id)}
                                title="Delete diary event"
                                aria-label={`Delete ${ev.title}`}
                                className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                              {ev.htmlLink && (
                                <a
                                  href={ev.htmlLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Open in Google Calendar"
                                  className="p-1.5 text-slate-400 hover:text-indigo-700 shrink-0"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                          </div>

                          {isEditing && (
                            <div className="mes-inset rounded-xl p-3.5 space-y-2.5 text-xs">
                              <input
                                type="text"
                                value={evTitle}
                                onChange={(e) => setEvTitle(e.target.value)}
                                placeholder="Event title"
                                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                              />
                              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={evAllDay}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setEvAllDay(checked);
                                    if (checked) {
                                      setEvStart('');
                                      setEvEnd('');
                                    }
                                  }}
                                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                />
                                <span>All-day event (whole day)</span>
                              </label>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <input
                                  type="date"
                                  value={evDate}
                                  onChange={(e) => setEvDate(e.target.value)}
                                  aria-label="Event date"
                                  className="px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                                />
                                <input
                                  type="time"
                                  value={evStart}
                                  disabled={evAllDay}
                                  onChange={(e) => setEvStart(e.target.value)}
                                  aria-label="Start time"
                                  className="px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500 disabled:opacity-45"
                                />
                                <input
                                  type="time"
                                  value={evEnd}
                                  disabled={evAllDay}
                                  onChange={(e) => setEvEnd(e.target.value)}
                                  aria-label="End time"
                                  className="px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500 disabled:opacity-45"
                                />
                              </div>
                              <input
                                type="text"
                                value={evLocation}
                                onChange={(e) => setEvLocation(e.target.value)}
                                placeholder="Location (optional)"
                                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                              />
                              <textarea
                                rows={2}
                                value={evDescription}
                                onChange={(e) => setEvDescription(e.target.value)}
                                placeholder="Notes / description"
                                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500 resize-none"
                              />
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingEventId(null)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Cancel</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={savingEvent || !evTitle.trim()}
                                  onClick={() => void saveEventEdit(ev)}
                                  className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>{savingEvent ? 'Saving...' : 'Save Changes'}</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* RIGHT: REMINDERS MANAGER (5 cols — no manual add box; tap date pill to amend) */}
        <section className="lg:col-span-5 mes-card rounded-2xl overflow-hidden">
          <div className="mes-card-header px-5 py-3.5 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Reminders {isConnected ? '(Google Tasks)' : ''}
              </h2>
              <p className="text-xs text-slate-500">
                Tap any date pill to reschedule
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
              {activeReminders.length} active
            </span>
          </div>

          {activeReminders.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No active reminders. Text Mes in Message to create one.
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80">
              {activeReminders.map((r) => (
                <ReminderRow
                  key={r.id}
                  reminder={r}
                  showNotes
                  showDelete
                  onToggle={onToggleReminder}
                  onReschedule={onRescheduleReminder}
                  onUpdateDetails={onUpdateReminder}
                  onDelete={onDeleteReminder}
                />
              ))}
            </div>
          )}

          {/* Completed Toggle */}
          {completedReminders.length > 0 && (
            <div className="border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowCompleted((v) => !v)}
                className="w-full px-5 py-3 text-xs font-medium text-slate-500 hover:text-slate-800 bg-slate-50 flex items-center justify-between cursor-pointer"
              >
                <span>Completed ({completedReminders.length})</span>
                <span>{showCompleted ? 'Hide' : 'Show'}</span>
              </button>

              {showCompleted && (
                <div className="divide-y divide-slate-100">
                  {completedReminders.slice(0, 20).map((r) => (
                    <div
                      key={r.id}
                      className="px-5 py-3 flex items-center justify-between gap-2.5 opacity-65"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => void onToggleReminder(r)}
                          aria-label={`Reopen "${r.title}"`}
                          className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <span className="text-xs text-slate-600 line-through truncate">
                          {r.title}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteReminder(r)}
                        aria-label="Delete completed reminder"
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
