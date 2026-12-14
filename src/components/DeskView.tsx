import { useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  ArrowRight,
  Bell,
  BookOpen,
  Calendar,
  CalendarCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileText,
  Loader2,
  MapPin,
  Paperclip,
  Pin,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  formatFriendlyDate,
  todayDateKey,
  type CalendarEvent,
  type ChatMessage,
  type EntityItem,
  type KnowledgeBrief,
  type ProposedCalendarEvent,
  type ProposedReminder,
  type ReminderItem,
} from '../types/mes';

interface DeskViewProps {
  messages: ChatMessage[];
  events: CalendarEvent[];
  reminders: ReminderItem[];
  briefs: KnowledgeBrief[];
  entities: EntityItem[];
  keptFilesCount: number;
  isConnected: boolean;
  hasAiKey: boolean;
  aiProviderLabel: string;
  syncing: boolean;
  sending: boolean;
  onSendMessage: (text: string, file?: File | null) => Promise<void>;
  onConfirmCalendar: (messageId: string, proposal: ProposedCalendarEvent) => Promise<void>;
  onDismissCalendar: (messageId: string, proposalId: string) => Promise<void>;
  onConfirmReminder: (messageId: string, proposal: ProposedReminder) => Promise<void>;
  onDismissReminder: (messageId: string, proposalId: string) => Promise<void>;
  onToggleReminder: (item: ReminderItem) => Promise<void>;
  onSnoozeReminder: (item: ReminderItem) => Promise<void>;
  onAddQuickReminder: (title: string) => Promise<void>;
  onRefreshSync: () => Promise<void>;
  onNavigate: (view: 'knowledge' | 'schedule' | 'settings') => void;
}

function CalendarProposalCard({
  messageId,
  proposal,
  isConnected,
  onConfirm,
  onDismiss,
}: {
  messageId: string;
  proposal: ProposedCalendarEvent;
  isConnected: boolean;
  onConfirm: (messageId: string, updated: ProposedCalendarEvent) => Promise<void>;
  onDismiss: (messageId: string, proposalId: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<ProposedCalendarEvent>(proposal);

  if (proposal.status === 'dismissed') {
    return (
      <div className="px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-400 line-through">
        Dismissed event: {proposal.title}
      </div>
    );
  }

  if (proposal.status === 'added') {
    return (
      <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarCheck className="w-4 h-4 text-emerald-700 shrink-0" />
          <span className="font-medium text-emerald-900 truncate">
            Added to {isConnected ? 'Google Calendar' : 'Schedule'}: {proposal.title} ·{' '}
            {formatFriendlyDate(proposal.dateKey)} {proposal.startTime}
          </span>
        </div>
        {proposal.htmlLink && (
          <a
            href={proposal.htmlLink}
            target="_blank"
            rel="noopener noreferrer"
            className="text-emerald-800 hover:underline inline-flex items-center gap-1 shrink-0 font-medium"
          >
            <span>Open</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    );
  }

  async function handleConfirm() {
    setBusy(true);
    try {
      await onConfirm(messageId, draft);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl bg-indigo-50/75 border border-indigo-200/90 p-3.5 text-xs space-y-2.5 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-indigo-800 font-semibold">
          <Calendar className="w-3.5 h-3.5 shrink-0" />
          <span>Confirm Calendar Event</span>
        </span>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="text-indigo-700 hover:underline cursor-pointer font-medium"
        >
          {editing ? 'Done' : 'Edit'}
        </button>
      </div>

      {editing ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            placeholder="Event title"
            className="sm:col-span-2 px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
          />
          <input
            type="date"
            value={draft.dateKey}
            onChange={(e) => setDraft({ ...draft, dateKey: e.target.value })}
            className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono"
          />
          <div className="flex items-center gap-1.5">
            <input
              type="time"
              value={draft.startTime}
              onChange={(e) => setDraft({ ...draft, startTime: e.target.value })}
              className="flex-1 px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono"
            />
            <span className="text-slate-400">–</span>
            <input
              type="time"
              value={draft.endTime}
              onChange={(e) => setDraft({ ...draft, endTime: e.target.value })}
              className="flex-1 px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono"
            />
          </div>
          <input
            type="text"
            value={draft.location}
            onChange={(e) => setDraft({ ...draft, location: e.target.value })}
            placeholder="Location"
            className="sm:col-span-2 px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
          />
        </div>
      ) : (
        <div className="space-y-1">
          <p className="font-semibold text-slate-900 text-sm">{draft.title}</p>
          <p className="text-slate-600 font-mono">
            {formatFriendlyDate(draft.dateKey)} ({draft.dateKey})
            {draft.startTime ? ` · ${draft.startTime}` : ''}
            {draft.endTime ? `–${draft.endTime}` : ''}
          </p>
          {draft.location && (
            <p className="text-slate-600 flex items-center gap-1">
              <MapPin className="w-3 h-3 text-slate-400" />
              <span>{draft.location}</span>
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          disabled={busy || !draft.title.trim()}
          onClick={() => void handleConfirm()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white font-medium hover:bg-slate-800 cursor-pointer disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          <span>{isConnected ? 'Add to Google Calendar' : 'Add to Schedule'}</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onDismiss(messageId, proposal.id)}
          className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

function ReminderProposalCard({
  messageId,
  proposal,
  isConnected,
  onConfirm,
  onDismiss,
}: {
  messageId: string;
  proposal: ProposedReminder;
  isConnected: boolean;
  onConfirm: (messageId: string, proposal: ProposedReminder) => Promise<void>;
  onDismiss: (messageId: string, proposalId: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  if (proposal.status === 'dismissed') {
    return (
      <div className="px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-400 line-through">
        Dismissed reminder: {proposal.title}
      </div>
    );
  }

  if (proposal.status === 'added') {
    return (
      <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs flex items-center gap-2 text-emerald-900 font-medium">
        <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
        <span>
          Reminder saved{isConnected ? ' to Google Tasks' : ''}: {proposal.title}
        </span>
      </div>
    );
  }

  async function handleConfirm() {
    setBusy(true);
    try {
      await onConfirm(messageId, proposal);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl bg-amber-50/85 border border-amber-200/90 p-3.5 text-xs space-y-2 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-amber-900">
          <Bell className="w-3.5 h-3.5" />
          <span>Confirm Reminder</span>
        </span>
        {proposal.urgency !== 'normal' && (
          <span
            className={`font-semibold uppercase text-[11px] ${
              proposal.urgency === 'urgent' ? 'text-rose-700' : 'text-amber-800'
            }`}
          >
            {proposal.urgency}
          </span>
        )}
      </div>

      <div className="space-y-0.5">
        <p className="font-semibold text-slate-900 text-sm">{proposal.title}</p>
        <p className="text-slate-600 font-mono">
          {formatFriendlyDate(proposal.dueDate)}
          {proposal.dueTime ? ` · ${proposal.dueTime}` : ''}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleConfirm()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white font-medium hover:bg-slate-800 cursor-pointer disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          <span>{isConnected ? 'Save to Google Tasks' : 'Set Reminder'}</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onDismiss(messageId, proposal.id)}
          className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

const STARTER_PROMPTS = [
  'Schedule East Plaza debrief today at 16:30',
  'Remind me tomorrow 08:00 to confirm K9 badges',
  'What radio channel is backup for Gate B?',
];

export function DeskView({
  messages,
  events,
  reminders,
  briefs,
  entities,
  keptFilesCount,
  isConnected,
  hasAiKey,
  aiProviderLabel,
  syncing,
  sending,
  onSendMessage,
  onConfirmCalendar,
  onDismissCalendar,
  onConfirmReminder,
  onDismissReminder,
  onToggleReminder,
  onSnoozeReminder,
  onAddQuickReminder,
  onRefreshSync,
  onNavigate,
}: DeskViewProps) {
  const [input, setInput] = useState('');
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [showAllRecent, setShowAllRecent] = useState(false);
  const [quickReminderText, setQuickReminderText] = useState('');
  const [addingQuick, setAddingQuick] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const today = todayDateKey(0);
  const formattedDate = new Date().toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const todaysEvents = events
    .filter((e) => e.dateKey === today)
    .sort((a, b) => (a.startTime || '00:00').localeCompare(b.startTime || '00:00'));

  const nextUpcomingEvent = events.find((e) => e.dateKey > today);

  const openReminders = reminders
    .filter((r) => r.status !== 'completed')
    .sort((a, b) => {
      const rank = { urgent: 0, high: 1, normal: 2 };
      const diff = rank[a.urgency] - rank[b.urgency];
      if (diff !== 0) return diff;
      return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
    });

  const pinnedBriefs = briefs.filter((b) => b.pinned).slice(0, 4);
  const recentBriefs = pinnedBriefs.length > 0 ? pinnedBriefs : briefs.slice(0, 3);
  const knowledgeTotal = briefs.length + entities.length + keptFilesCount;

  // Keep Desk message record crisp & short: always include any pending proposals + latest 3 messages
  const { visibleMessages, hiddenCount } = useMemo(() => {
    if (showAllRecent || messages.length <= 3) {
      return { visibleMessages: messages, hiddenCount: 0 };
    }
    const recentIds = new Set(messages.slice(-3).map((m) => m.id));
    const kept = messages.filter((m) => {
      if (recentIds.has(m.id)) return true;
      const hasPendingCal = m.calendarProposals?.some((p) => p.status === 'pending');
      const hasPendingRem = m.reminderProposals?.some((p) => p.status === 'pending');
      return Boolean(hasPendingCal || hasPendingRem);
    });
    return {
      visibleMessages: kept,
      hiddenCount: Math.max(0, messages.length - kept.length),
    };
  }, [messages, showAllRecent]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if ((!input.trim() && !attachedFile) || sending) return;
    const textToSend = input;
    const fileToSend = attachedFile;
    setInput('');
    setAttachedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    await onSendMessage(textToSend, fileToSend);
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) setAttachedFile(file);
  }

  async function handleQuickReminderSubmit(e: FormEvent) {
    e.preventDefault();
    if (!quickReminderText.trim() || addingQuick) return;
    setAddingQuick(true);
    try {
      await onAddQuickReminder(quickReminderText);
      setQuickReminderText('');
    } finally {
      setAddingQuick(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Executive Greeting & Interactive Summary Pills */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700/80">
            {formattedDate}
          </p>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 mt-1">
            {greeting}, Gary!
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => onNavigate('schedule')}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200/90 shadow-xs text-slate-700 hover:border-indigo-300 transition-colors cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-indigo-500" />
            <span className="font-mono font-semibold text-slate-900">{todaysEvents.length}</span>
            <span>today</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('schedule')}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200/90 shadow-xs text-slate-700 hover:border-amber-300 transition-colors cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            <span className="font-mono font-semibold text-slate-900">{openReminders.length}</span>
            <span>reminders</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('knowledge')}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200/90 shadow-xs text-slate-700 hover:border-emerald-300 transition-colors cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span className="font-mono font-semibold text-slate-900">{knowledgeTotal}</span>
            <span>in KB</span>
          </button>
        </div>
      </div>

      {/* Slim Connection Prompt (disappears completely once Google + AI are connected) */}
      {(!isConnected || !hasAiKey) && (
        <div className="mes-card rounded-2xl p-4 border-l-4 border-l-indigo-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 text-xs text-slate-700">
            <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {!isConnected && !hasAiKey
                ? 'Preview Mode is active. Connect your Google Account and DeepSeek API key in Settings to sync privately across desktop and phone.'
                : !isConnected
                  ? `${aiProviderLabel} is configured. Sign in with Google in Settings to sync your real Calendar, Reminders, and private Drive Knowledge Base.`
                  : 'Google is connected. Add your DeepSeek API key in Settings to activate live note cleansing and Q&A.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors cursor-pointer shrink-0 self-start sm:self-center"
          >
            Open Settings
          </button>
        </div>
      )}

      {/* MAIN EXECUTIVE GRID: Balanced 6/6 on Desktop, Generous Stack on Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (6 cols): COMPACT MESSAGE MES + PINNED KNOWLEDGE */}
        <div className="lg:col-span-6 space-y-6">
          {/* COMPACT MESSAGE MES DISPATCH CARD */}
          <section
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`mes-card rounded-2xl overflow-hidden transition-all ${
              dragging ? 'ring-2 ring-indigo-500' : ''
            }`}
          >
            <div className="mes-card-header px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs font-bold shrink-0">
                  M
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 truncate">
                    Message Mes
                  </h2>
                  <p className="text-xs text-slate-500 truncate">
                    Send notes, drop files to keep, or ask your Knowledge Base
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full shrink-0">
                {hasAiKey ? `${aiProviderLabel} Live` : 'Preview'}
              </span>
            </div>

            {/* Composer First (immediate thumb/keyboard access) */}
            <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-3 bg-white">
              {attachedFile && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
                  <span className="flex items-center gap-2 min-w-0">
                    <Paperclip className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-mono truncate">{attachedFile.name}</span>
                    <span className="text-indigo-700 shrink-0">
                      ({Math.max(1, Math.round(attachedFile.size / 1024))} KB)
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachedFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    aria-label="Remove attached file"
                    className="p-1 text-indigo-700 hover:text-indigo-950 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="mes-inset rounded-xl p-2 focus-within:bg-white focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15 transition-all">
                <textarea
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSubmit(e);
                    }
                  }}
                  placeholder="Text Mes a note, meeting, reminder, or attach a file to keep..."
                  className="w-full px-2.5 py-1.5 text-sm bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none"
                />
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 px-1">
                  <label
                    title="Attach file (PDF, photo, note) to keep in Drive"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 cursor-pointer transition-colors"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) setAttachedFile(f);
                      }}
                    />
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>Attach file</span>
                  </label>

                  <button
                    type="submit"
                    disabled={sending || (!input.trim() && !attachedFile)}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-45"
                  >
                    {sending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>{sending ? 'Processing...' : 'Send'}</span>
                  </button>
                </div>
              </div>

              {/* Starter chips only when conversation is fresh */}
              {messages.length <= 2 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={sending}
                      onClick={() => void onSendMessage(prompt)}
                      className="px-2.5 py-1 rounded-lg text-xs text-slate-600 bg-slate-100 border border-slate-200/80 hover:border-slate-400 hover:text-slate-900 transition-colors cursor-pointer text-left"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
            </form>

            {/* SHORT MESSAGE RECORD (latest 3 + any pending confirmations) */}
            {(visibleMessages.length > 0 || sending) && (
              <div className="border-t border-slate-200/80 bg-[#f7f9fc] px-4 sm:px-5 py-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Recent Exchange
                  </span>
                  {(hiddenCount > 0 || showAllRecent) && messages.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setShowAllRecent((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline cursor-pointer"
                    >
                      {showAllRecent ? (
                        <>
                          <span>Show less</span>
                          <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          <span>Show earlier ({hiddenCount})</span>
                          <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  {visibleMessages.map((msg) => {
                    if (msg.role === 'user') {
                      return (
                        <div key={msg.id} className="flex justify-end">
                          <div className="max-w-[88%] rounded-2xl rounded-tr-sm px-3.5 py-2.5 bg-slate-800 text-white text-xs sm:text-sm leading-relaxed space-y-1.5 shadow-xs">
                            {msg.text && <p className="whitespace-pre-wrap">{msg.text}</p>}
                            {msg.attachment && (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/15 text-xs font-mono">
                                <FileText className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{msg.attachment.fileName}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={msg.id} className="space-y-2.5">
                        <div className="rounded-2xl rounded-tl-sm bg-white border border-slate-200/90 px-4 py-3 text-xs sm:text-sm text-slate-800 leading-relaxed space-y-2 shadow-xs">
                          <p className="whitespace-pre-wrap">{msg.text}</p>

                          {(msg.savedFileName ||
                            (msg.savedBriefTitles && msg.savedBriefTitles.length > 0) ||
                            (msg.savedEntityNames && msg.savedEntityNames.length > 0)) && (
                            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                              {msg.savedFileName && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                                  <FileText className="w-3 h-3" />
                                  Kept: {msg.savedFileName}
                                </span>
                              )}
                              {msg.savedBriefTitles?.map((title) => (
                                <span
                                  key={title}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-xs font-medium"
                                >
                                  KB: {title}
                                </span>
                              ))}
                              {msg.savedEntityNames?.map((name) => (
                                <span
                                  key={name}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-medium"
                                >
                                  Indexed: {name}
                                </span>
                              ))}
                            </div>
                          )}

                          {msg.citations && msg.citations.length > 0 && (
                            <p className="text-xs text-slate-500 pt-1.5 border-t border-slate-100">
                              Sources: {msg.citations.join(' · ')}
                            </p>
                          )}
                        </div>

                        {msg.calendarProposals?.map((proposal) => (
                          <CalendarProposalCard
                            key={proposal.id}
                            messageId={msg.id}
                            proposal={proposal}
                            isConnected={isConnected}
                            onConfirm={onConfirmCalendar}
                            onDismiss={onDismissCalendar}
                          />
                        ))}

                        {msg.reminderProposals?.map((proposal) => (
                          <ReminderProposalCard
                            key={proposal.id}
                            messageId={msg.id}
                            proposal={proposal}
                            isConnected={isConnected}
                            onConfirm={onConfirmReminder}
                            onDismiss={onDismissReminder}
                          />
                        ))}
                      </div>
                    );
                  })}

                  {sending && (
                    <div className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-xs text-slate-500 inline-flex items-center gap-2 shadow-xs">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                      <span>Mes is organizing your note...</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* PINNED & RECENT KNOWLEDGE (Front-and-center kept info!) */}
          <section className="mes-card rounded-2xl overflow-hidden">
            <div className="mes-card-header px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-emerald-600 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900">
                  {pinnedBriefs.length > 0 ? 'Pinned Knowledge' : 'Recent Knowledge'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('knowledge')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
              >
                <span>Open KB ({knowledgeTotal})</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentBriefs.length === 0 ? (
              <div className="px-5 py-6 text-xs text-slate-500">
                Cleaned briefs, key contacts, and kept files will surface here as you message Mes.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {recentBriefs.map((brief) => (
                  <div
                    key={brief.id}
                    className="px-5 py-4 hover:bg-slate-50/80 transition-colors flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-slate-900">{brief.title}</p>
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                        {brief.summary}
                      </p>
                    </div>
                    {brief.pinned && (
                      <Pin className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-1" />
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (6 cols): TODAY'S SCHEDULE + REMINDERS */}
        <div className="lg:col-span-6 space-y-6">
          {/* TODAY'S SCHEDULE (Google Calendar Hero Card) */}
          <section className="mes-card rounded-2xl overflow-hidden">
            <div className="mes-card-header px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Calendar className="w-4 h-4 text-indigo-600 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Today&apos;s Schedule
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isConnected ? 'Live Google Calendar' : 'Sample schedule'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {isConnected && (
                  <button
                    type="button"
                    onClick={() => void onRefreshSync()}
                    title="Refresh Google Calendar"
                    className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/60 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('schedule')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                >
                  <span>Full</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {todaysEvents.length === 0 ? (
              <div className="px-5 py-6 space-y-2 text-xs">
                <p className="text-sm font-medium text-slate-700">
                  Clear schedule for the rest of today.
                </p>
                {nextUpcomingEvent && (
                  <p className="text-slate-500">
                    Next up:{' '}
                    <span className="font-semibold text-slate-800">
                      {nextUpcomingEvent.title}
                    </span>{' '}
                    · {formatFriendlyDate(nextUpcomingEvent.dateKey)}{' '}
                    {nextUpcomingEvent.startTime}
                  </p>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {todaysEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className={`px-5 py-4 hover:bg-slate-50/80 transition-colors flex items-start justify-between gap-3 border-l-3 ${
                      ev.addedByMes ? 'border-l-emerald-500' : 'border-l-indigo-500'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-600">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 font-medium">
                          {ev.isAllDay
                            ? 'All day'
                            : `${ev.startTime}${ev.endTime ? `–${ev.endTime}` : ''}`}
                        </span>
                        {ev.addedByMes && (
                          <span className="font-sans px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                            Added by Mes
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-slate-900 leading-snug">
                        {ev.title}
                      </p>
                      {ev.location && (
                        <p className="text-xs text-slate-500 flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{ev.location}</span>
                        </p>
                      )}
                    </div>
                    {ev.htmlLink && (
                      <a
                        href={ev.htmlLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open in Google Calendar"
                        className="p-2 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg shrink-0 transition-colors"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* REMINDERS (Google Tasks Synced) */}
          <section className="mes-card rounded-2xl overflow-hidden">
            <div className="mes-card-header px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Bell className="w-4 h-4 text-amber-600 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Reminders</h2>
                  <p className="text-xs text-slate-500">
                    {isConnected ? 'Synced with Google Tasks' : 'Tap circle to complete'}
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900">
                {openReminders.length} open
              </span>
            </div>

            {openReminders.length === 0 ? (
              <div className="px-5 py-6 text-sm text-slate-500">
                All caught up. Text Mes to set a reminder or add one below.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {openReminders.slice(0, 6).map((r) => (
                  <div
                    key={r.id}
                    className="px-5 py-3.5 hover:bg-slate-50/80 transition-colors flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => void onToggleReminder(r)}
                        aria-label={`Mark "${r.title}" complete`}
                        className="mt-0.5 w-5 h-5 rounded-full border-2 border-slate-300 hover:border-emerald-600 hover:bg-emerald-50 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                      />
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-medium text-slate-900 leading-snug">
                          {r.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          {r.dueDate && (
                            <span className="font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                              {formatFriendlyDate(r.dueDate)}
                              {r.dueTime ? ` ${r.dueTime}` : ''}
                            </span>
                          )}
                          {r.urgency === 'urgent' && (
                            <span className="text-rose-700 font-semibold">Urgent</span>
                          )}
                          {r.urgency === 'high' && (
                            <span className="text-amber-700 font-semibold">Priority</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void onSnoozeReminder(r)}
                      title="Snooze to tomorrow 09:00"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 border border-slate-200/90 rounded-lg hover:bg-slate-200/70 cursor-pointer shrink-0 transition-colors"
                    >
                      <Clock className="w-3 h-3" />
                      <span>Snooze</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Inline Quick Reminder Input */}
            <form
              onSubmit={handleQuickReminderSubmit}
              className="p-3.5 bg-[#f4f7fb] border-t border-slate-200/80 flex items-center gap-2"
            >
              <input
                type="text"
                value={quickReminderText}
                onChange={(e) => setQuickReminderText(e.target.value)}
                placeholder="Add a quick reminder for today..."
                className="flex-1 px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300/90 rounded-xl focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
              />
              <button
                type="submit"
                disabled={addingQuick || !quickReminderText.trim()}
                className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 cursor-pointer disabled:opacity-45 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
