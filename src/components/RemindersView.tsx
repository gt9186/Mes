import { useMemo, useState } from 'react';
import { Check, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { todayDateKey, type ReminderItem } from '../types/mes';
import { ReminderRow } from './ReminderRow';

interface RemindersViewProps {
  reminders: ReminderItem[];
  isConnected: boolean;
  syncing: boolean;
  onRefreshSync: () => Promise<void>;
  onToggleReminder: (item: ReminderItem) => Promise<void>;
  onRescheduleReminder: (item: ReminderItem, dueDate: string, dueTime: string) => Promise<void>;
  onUpdateReminder: (item: ReminderItem) => Promise<void>;
  onDeleteReminder: (item: ReminderItem) => Promise<void>;
}

type ReminderFilter = 'all' | 'high' | 'important' | 'due_today';

export function RemindersView({
  reminders,
  isConnected,
  syncing,
  onRefreshSync,
  onToggleReminder,
  onRescheduleReminder,
  onUpdateReminder,
  onDeleteReminder,
}: RemindersViewProps) {
  const [filter, setFilter] = useState<ReminderFilter>('all');
  const [query, setQuery] = useState('');
  const [showBeyondSevenDays, setShowBeyondSevenDays] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);

  const today = todayDateKey(0);
  const sevenDayCutoff = todayDateKey(7);

  const allIncomplete = useMemo(
    () =>
      reminders
        .filter((r) => r.status !== 'completed')
        .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999')),
    [reminders]
  );

  const matchesFilterAndQuery = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (r: ReminderItem) => {
      if (filter === 'high' && r.urgency !== 'urgent') return false;
      if (filter === 'important' && r.urgency === 'normal') return false;
      if (filter === 'due_today' && (!r.dueDate || r.dueDate > today)) return false;
      if (!needle) return true;
      return `${r.title} ${r.notes} ${r.dueDate}`.toLowerCase().includes(needle);
    };
  }, [filter, query, today]);

  // Active list: overdue, today, next 7 days, or undated
  const upcomingSevenDays = useMemo(
    () =>
      allIncomplete.filter(
        (r) => (!r.dueDate || r.dueDate <= sevenDayCutoff) && matchesFilterAndQuery(r)
      ),
    [allIncomplete, matchesFilterAndQuery, sevenDayCutoff]
  );

  // Beyond 7 days: grouped in collapsible section similar to Completed tasks
  const beyondSevenDays = useMemo(
    () =>
      allIncomplete.filter(
        (r) => Boolean(r.dueDate && r.dueDate > sevenDayCutoff) && matchesFilterAndQuery(r)
      ),
    [allIncomplete, matchesFilterAndQuery, sevenDayCutoff]
  );

  const totalWithinSevenDays = useMemo(
    () => allIncomplete.filter((r) => !r.dueDate || r.dueDate <= sevenDayCutoff).length,
    [allIncomplete, sevenDayCutoff]
  );

  const completedReminders = useMemo(
    () => reminders.filter((r) => r.status === 'completed'),
    [reminders]
  );

  const expandBeyondSection = showBeyondSevenDays || (Boolean(query.trim()) && beyondSevenDays.length > 0);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700/80">
            Two-Way Google Tasks Sync
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-0.5">
            Reminders {isConnected ? '' : '(Preview)'}
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Showing active reminders for the coming 7 days — tap any date or Edit to snooze or set importance (add new reminders by messaging Mes)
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

      <section className="mes-card rounded-2xl overflow-hidden">
        <div className="mes-card-header px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-sm font-semibold text-slate-900">
              Coming 7 Days
            </h2>
            <span className="text-xs font-mono font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
              {upcomingSevenDays.length}
              {upcomingSevenDays.length !== totalWithinSevenDays
                ? ` / ${totalWithinSevenDays}`
                : ' active'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial min-w-[165px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter reminders..."
                aria-label="Filter reminders"
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 border border-slate-200 text-xs">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'high', label: 'High' },
                  { id: 'important', label: 'Med+' },
                  { id: 'due_today', label: 'Today' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    filter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {upcomingSevenDays.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {query || filter !== 'all'
              ? 'No reminders within the next 7 days match this filter.'
              : 'All clear for the coming 7 days. Text Mes in Message to add a reminder.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-200/80">
            {upcomingSevenDays.map((r) => (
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

        {/* Beyond 7 Days Collapsible Drawer (matches Completed layout) */}
        {beyondSevenDays.length > 0 && (
          <div className="border-t border-slate-200">
            <button
              type="button"
              onClick={() => setShowBeyondSevenDays((v) => !v)}
              className="w-full px-5 py-3 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 flex items-center justify-between cursor-pointer"
            >
              <span>Beyond 7 Days ({beyondSevenDays.length})</span>
              <span>{expandBeyondSection ? 'Hide' : 'Show'}</span>
            </button>

            {expandBeyondSection && (
              <div className="divide-y divide-slate-200/80 bg-slate-50/40">
                {beyondSevenDays.map((r) => (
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
                {completedReminders.slice(0, 30).map((r) => (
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
  );
}
