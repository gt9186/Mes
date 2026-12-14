import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Clock,
  ExternalLink,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  formatFriendlyDate,
  todayDateKey,
  type CalendarEvent,
  type ReminderItem,
} from '../types/mes';

interface CalendarRemindersViewProps {
  events: CalendarEvent[];
  reminders: ReminderItem[];
  isConnected: boolean;
  syncing: boolean;
  onRefreshSync: () => Promise<void>;
  onToggleReminder: (item: ReminderItem) => Promise<void>;
  onSnoozeReminder: (item: ReminderItem) => Promise<void>;
  onAddReminder: (title: string, dueDate: string, dueTime: string) => Promise<void>;
  onDeleteReminder: (item: ReminderItem) => Promise<void>;
}

export function CalendarRemindersView({
  events,
  reminders,
  isConnected,
  syncing,
  onRefreshSync,
  onToggleReminder,
  onSnoozeReminder,
  onAddReminder,
  onDeleteReminder,
}: CalendarRemindersViewProps) {
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(todayDateKey(0));
  const [newTime, setNewTime] = useState('');
  const [adding, setAdding] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);

  const groupedEvents = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    const sorted = [...events].sort((a, b) =>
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
  }, [events]);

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

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || adding) return;
    setAdding(true);
    try {
      await onAddReminder(newTitle, newDate, newTime);
      setNewTitle('');
      setNewTime('');
    } finally {
      setAdding(false);
    }
  }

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
            Next 14 days from Google Calendar alongside your active and completed Reminders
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
          <div className="mes-card-header px-5 py-3.5 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Upcoming Google Calendar
            </h2>
            <span className="text-xs font-mono font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full">
              {events.length} events
            </span>
          </div>

          {groupedEvents.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No upcoming events in the next 14 days. Text Mes a meeting to propose and add one.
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
                    {dayEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="px-5 py-3.5 hover:bg-slate-50/70 transition-colors flex items-start justify-between gap-4"
                      >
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
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-medium">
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

                        {ev.htmlLink && (
                          <a
                            href={ev.htmlLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open in Google Calendar"
                            className="p-1.5 text-slate-400 hover:text-blue-700 shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* RIGHT: REMINDERS MANAGER (5 cols) */}
        <section className="lg:col-span-5 mes-card rounded-2xl overflow-hidden">
          <div className="mes-card-header px-5 py-3.5 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Reminders {isConnected ? '(Google Tasks)' : ''}
            </h2>
            <span className="text-xs font-mono font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
              {activeReminders.length} active
            </span>
          </div>

          {/* Add Reminder Form */}
          <form onSubmit={handleAdd} className="p-4 bg-slate-50 border-b border-slate-200 space-y-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Add a reminder..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
              />
              <input
                type="time"
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
                className="w-28 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
              />
              <button
                type="submit"
                disabled={adding || !newTitle.trim()}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </form>

          {/* Active List */}
          {activeReminders.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No active reminders.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {activeReminders.map((r) => (
                <div
                  key={r.id}
                  className="px-4 py-3 hover:bg-slate-50/70 transition-colors flex items-start justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => void onToggleReminder(r)}
                      aria-label={`Complete "${r.title}"`}
                      className="mt-0.5 w-4 h-4 rounded-full border border-slate-400 hover:border-slate-900 shrink-0 cursor-pointer"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-medium text-slate-900">{r.title}</p>
                      {r.notes && (
                        <p className="text-xs text-slate-500 line-clamp-2">{r.notes}</p>
                      )}
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        {r.dueDate && (
                          <span className="font-mono">
                            {formatFriendlyDate(r.dueDate)}
                            {r.dueTime ? ` ${r.dueTime}` : ''}
                          </span>
                        )}
                        {r.urgency === 'urgent' && (
                          <span className="text-red-700 font-semibold">Urgent</span>
                        )}
                        {r.urgency === 'high' && (
                          <span className="text-amber-700 font-semibold">Priority</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onSnoozeReminder(r)}
                      title="Snooze to tomorrow"
                      className="p-1.5 text-slate-400 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteReminder(r)}
                      title="Delete reminder"
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-slate-100 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Completed Toggle */}
          {completedReminders.length > 0 && (
            <div className="border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowCompleted((v) => !v)}
                className="w-full px-4 py-2.5 text-xs font-medium text-slate-500 hover:text-slate-800 bg-slate-50 flex items-center justify-between cursor-pointer"
              >
                <span>Completed ({completedReminders.length})</span>
                <span>{showCompleted ? 'Hide' : 'Show'}</span>
              </button>

              {showCompleted && (
                <div className="divide-y divide-slate-100">
                  {completedReminders.slice(0, 20).map((r) => (
                    <div
                      key={r.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-2.5 opacity-65"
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
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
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
