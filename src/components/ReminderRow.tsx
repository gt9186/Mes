import { useState } from 'react';
import { CalendarDays, Check, Clock, Pencil, Trash2, X } from 'lucide-react';
import {
  addMonthsDateKey,
  formatFriendlyDate,
  IMPORTANCE_META,
  todayDateKey,
  type ReminderItem,
  type ReminderUrgency,
} from '../types/mes';

interface ReminderRowProps {
  reminder: ReminderItem;
  showNotes?: boolean;
  showDelete?: boolean;
  onToggle: (item: ReminderItem) => Promise<void>;
  onReschedule: (item: ReminderItem, dueDate: string, dueTime: string) => Promise<void>;
  onUpdateDetails?: (item: ReminderItem) => Promise<void>;
  onDelete?: (item: ReminderItem) => Promise<void>;
}

const SNOOZE_PRESETS: { label: string; getDate: () => string }[] = [
  { label: 'Tomorrow', getDate: () => todayDateKey(1) },
  { label: '3 Days', getDate: () => todayDateKey(3) },
  { label: '7 Days', getDate: () => todayDateKey(7) },
  { label: '14 Days', getDate: () => todayDateKey(14) },
  { label: '1 Month', getDate: () => addMonthsDateKey(1) },
];

export function ReminderRow({
  reminder,
  showNotes = false,
  showDelete = false,
  onToggle,
  onReschedule,
  onUpdateDetails,
  onDelete,
}: ReminderRowProps) {
  const [editingDate, setEditingDate] = useState(false);
  const [draftTitle, setDraftTitle] = useState(reminder.title);
  const [draftNotes, setDraftNotes] = useState(reminder.notes);
  const [draftUrgency, setDraftUrgency] = useState<ReminderUrgency>(reminder.urgency);
  const [draftDate, setDraftDate] = useState(reminder.dueDate || todayDateKey(0));
  const [draftTime, setDraftTime] = useState(reminder.dueTime || '');
  const [saving, setSaving] = useState(false);

  function openEditor() {
    setDraftTitle(reminder.title);
    setDraftNotes(reminder.notes);
    setDraftUrgency(reminder.urgency);
    setDraftDate(reminder.dueDate || todayDateKey(0));
    setDraftTime(reminder.dueTime || '');
    setEditingDate(true);
  }

  async function applyDate(nextDate: string, nextTime: string) {
    setSaving(true);
    try {
      if (onUpdateDetails) {
        await onUpdateDetails({
          ...reminder,
          title: draftTitle.trim() || reminder.title,
          notes: draftNotes.trim(),
          urgency: draftUrgency,
          dueDate: nextDate.trim(),
          dueTime: nextTime.trim(),
        });
      } else {
        await onReschedule(reminder, nextDate, nextTime);
      }
      setEditingDate(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="px-4 sm:px-5 py-3.5 hover:bg-slate-50/80 transition-colors space-y-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={() => void onToggle(reminder)}
            aria-label={`Mark "${reminder.title}" complete`}
            className="mt-0.5 w-5 h-5 rounded-full border-2 border-slate-300 hover:border-emerald-600 hover:bg-emerald-50 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          />
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-medium text-slate-900 leading-snug">
              {reminder.title}
            </p>
            {showNotes && reminder.notes && (
              <p className="text-xs text-slate-500 line-clamp-2">{reminder.notes}</p>
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => (editingDate ? setEditingDate(false) : openEditor())}
                title="Click to change due date or time"
                className={`inline-flex items-center gap-1.5 font-mono px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                  editingDate
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                    : 'bg-slate-100 border-slate-200/90 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-800'
                }`}
              >
                <CalendarDays className="w-3 h-3 shrink-0" />
                <span>
                  {reminder.dueDate
                    ? `${formatFriendlyDate(reminder.dueDate)}${reminder.dueTime ? ` ${reminder.dueTime}` : ''}`
                    : 'Set date'}
                </span>
              </button>

              <span
                title={IMPORTANCE_META[reminder.urgency].label}
                className={`inline-flex items-center px-2 py-0.5 rounded-md border font-semibold ${IMPORTANCE_META[reminder.urgency].badgeCls}`}
              >
                {IMPORTANCE_META[reminder.urgency].shortLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => (editingDate ? setEditingDate(false) : openEditor())}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              editingDate
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'text-slate-600 hover:text-slate-900 bg-slate-100 border-slate-200/90 hover:bg-slate-200/70'
            }`}
          >
            <Pencil className="w-3 h-3" />
            <span>{editingDate ? 'Close' : 'Edit'}</span>
          </button>

          {showDelete && onDelete && (
            <button
              type="button"
              onClick={() => void onDelete(reminder)}
              title="Delete reminder"
              aria-label="Delete reminder"
              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Edit & Reschedule Bar */}
      {editingDate && (
        <div className="ml-8 mes-inset rounded-xl p-3 space-y-2.5">
          {onUpdateDetails && (
            <div className="space-y-2">
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Reminder title"
                className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={draftNotes}
                  onChange={(e) => setDraftNotes(e.target.value)}
                  placeholder="Notes (optional)"
                  className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                />
                <select
                  value={draftUrgency}
                  onChange={(e) => setDraftUrgency(e.target.value as ReminderUrgency)}
                  aria-label="Reminder importance"
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                >
                  <option value="normal">Low Importance</option>
                  <option value="high">Medium Importance</option>
                  <option value="urgent">High Importance</option>
                </select>
              </div>
            </div>
          )}

          {/* 1-Tap Snooze Presets */}
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <Clock className="w-3 h-3" />
              <span>Snooze to</span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {SNOOZE_PRESETS.map((preset) => {
                const target = preset.getDate();
                const isCurrent = draftDate === target;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={saving}
                    onClick={() => void applyDate(target, draftTime)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:opacity-50 ${
                      isCurrent
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-400 hover:text-indigo-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Direct Date + Time Inputs */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={draftDate}
              onChange={(e) => setDraftDate(e.target.value)}
              aria-label="Reminder date"
              className="flex-1 min-w-[130px] px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
            />
            <input
              type="time"
              value={draftTime}
              onChange={(e) => setDraftTime(e.target.value)}
              aria-label="Reminder time"
              className="w-28 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => void applyDate(draftDate, draftTime)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setEditingDate(false)}
              aria-label="Cancel date edit"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
