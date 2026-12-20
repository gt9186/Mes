import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  Bell,
  Calendar,
  CalendarCheck,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Loader2,
  MapPin,
  Paperclip,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  formatFriendlyDate,
  type ChatMessage,
  type ProposedCalendarEvent,
  type ProposedReminder,
} from '../types/mes';

interface DeskViewProps {
  messages: ChatMessage[];
  todaysEventCount: number;
  openReminderCount: number;
  knowledgeCount: number;
  isConnected: boolean;
  hasGoogleClientId: boolean;
  hasAiKey: boolean;
  aiProviderLabel: string;
  syncing: boolean;
  sending: boolean;
  disabledByAuthGate?: boolean;
  onConnectGoogle: () => Promise<boolean>;
  onSendMessage: (text: string, file?: File | null) => Promise<boolean>;
  onConfirmCalendar: (messageId: string, proposal: ProposedCalendarEvent) => Promise<void>;
  onDismissCalendar: (messageId: string, proposalId: string) => Promise<void>;
  onConfirmReminder: (messageId: string, proposal: ProposedReminder) => Promise<void>;
  onDismissReminder: (messageId: string, proposalId: string) => Promise<void>;
  onOpenCitation: (citationTitle: string) => void;
  onNavigate: (view: 'knowledge' | 'calendar' | 'reminders' | 'settings') => void;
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
    const syncedToGoogle = Boolean(
      proposal.htmlLink ||
        (proposal.calendarEventId && !proposal.calendarEventId.startsWith('demo_'))
    );
    return (
      <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarCheck className="w-4 h-4 text-emerald-700 shrink-0" />
          <span className="font-medium text-emerald-900 truncate">
            Added to {syncedToGoogle ? 'Google Calendar' : 'Local Preview (not synced)'}:{' '}
            {proposal.title} · {formatFriendlyDate(proposal.dateKey)} {proposal.startTime}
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
  todaysEventCount,
  openReminderCount,
  knowledgeCount,
  isConnected,
  hasGoogleClientId,
  hasAiKey,
  aiProviderLabel,
  syncing,
  sending,
  disabledByAuthGate = false,
  onConnectGoogle,
  onSendMessage,
  onConfirmCalendar,
  onDismissCalendar,
  onConfirmReminder,
  onDismissReminder,
  onOpenCitation,
  onNavigate,
}: DeskViewProps) {
  const [input, setInput] = useState<string>(() => {
    try {
      return localStorage.getItem('mes.composerDraft.v1') || '';
    } catch {
      return '';
    }
  });
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [showAllRecent, setShowAllRecent] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-save unsent draft locally so an idle logout or Safari reload NEVER loses typed text
  useEffect(() => {
    try {
      if (input.trim()) {
        localStorage.setItem('mes.composerDraft.v1', input);
      } else {
        localStorage.removeItem('mes.composerDraft.v1');
      }
    } catch {
      // ignore storage errors
    }
  }, [input]);

  const formattedDate = new Date().toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  // Keep message record short & newest-first: latest 3 messages + any unconfirmed proposal cards
  const { visibleMessages, hiddenCount } = useMemo(() => {
    if (showAllRecent || messages.length <= 3) {
      return { visibleMessages: [...messages].reverse(), hiddenCount: 0 };
    }
    const recentIds = new Set(messages.slice(-3).map((m) => m.id));
    const kept = messages.filter((m) => {
      if (recentIds.has(m.id)) return true;
      const hasPendingCal = m.calendarProposals?.some((p) => p.status === 'pending');
      const hasPendingRem = m.reminderProposals?.some((p) => p.status === 'pending');
      return Boolean(hasPendingCal || hasPendingRem);
    });
    return {
      visibleMessages: [...kept].reverse(),
      hiddenCount: Math.max(0, messages.length - kept.length),
    };
  }, [messages, showAllRecent]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (disabledByAuthGate || (!input.trim() && !attachedFile) || sending) return;
    const textToSend = input;
    const fileToSend = attachedFile;
    const sent = await onSendMessage(textToSend, fileToSend);
    if (sent) {
      setInput('');
      setAttachedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      try {
        localStorage.removeItem('mes.composerDraft.v1');
      } catch {
        // ignore
      }
    }
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) setAttachedFile(file);
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Executive Greeting & 1-Tap Section Jump Pills */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700/80">
            {formattedDate}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-1">
            {greeting}, Gary!
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200/90 shadow-xs text-slate-700 hover:border-indigo-300 transition-colors cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-indigo-500" />
            <span className="font-mono font-semibold text-slate-900">{todaysEventCount}</span>
            <span>today</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reminders')}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200/90 shadow-xs text-slate-700 hover:border-amber-300 transition-colors cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            <span className="font-mono font-semibold text-slate-900">{openReminderCount}</span>
            <span>reminders</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('knowledge')}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200/90 shadow-xs text-slate-700 hover:border-emerald-300 transition-colors cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span className="font-mono font-semibold text-slate-900">{knowledgeCount}</span>
            <span>in KB</span>
          </button>
        </div>
      </div>

      {/* Slim Connection Prompt (1-tap direct Google connect when Client ID is already saved) */}
      {(!isConnected || !hasAiKey) && (
        <div className="mes-card rounded-2xl p-4 border-l-4 border-l-indigo-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 text-xs text-slate-700">
            <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {!isConnected && hasGoogleClientId
                ? 'Your Google credentials are ready. Tap Connect Google Account to sync your live Calendar, Reminders, and private Drive.'
                : !isConnected && !hasAiKey
                  ? 'Preview Mode is active. Connect your Google Account and DeepSeek API key in Settings to sync privately across desktop and phone.'
                  : !isConnected
                    ? `${aiProviderLabel} is configured. Sign in with Google in Settings to sync your real Calendar, Reminders, and private Drive Knowledge Base.`
                    : 'Google is connected. Add your DeepSeek API key in Settings to activate live note cleansing and Q&A.'}
            </p>
          </div>
          {!isConnected && hasGoogleClientId ? (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void onConnectGoogle()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors cursor-pointer shrink-0 self-start sm:self-center disabled:opacity-60"
            >
              {syncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{syncing ? 'Connecting...' : 'Connect Google Account'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors cursor-pointer shrink-0 self-start sm:self-center"
            >
              Open Settings
            </button>
          )}
        </div>
      )}

      {/* FOCUSED MESSAGE MES CARD */}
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
        <div className="mes-card-header px-5 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="./mes-icon.png"
              alt="Mes"
              className="w-10 h-10 rounded-xl object-cover shadow-xs shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 truncate">
                Message Mes
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Text notes, schedule changes, reminders, or attach files to keep
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full shrink-0">
            {hasAiKey ? `${aiProviderLabel} Live` : 'Preview'}
          </span>
        </div>

        {/* Composer */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-3.5 bg-white">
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

          <div className="mes-inset rounded-xl p-2.5 focus-within:bg-white focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15 transition-all">
            <textarea
              rows={3}
              value={input}
              enterKeyHint="enter"
              disabled={disabledByAuthGate || sending}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                disabledByAuthGate
                  ? 'Sign in with Google to continue...'
                  : 'Text Mes a note, meeting, reminder, or drop a file to keep...'
              }
              className="w-full px-3 py-2 text-base bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none disabled:opacity-50"
            />
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 px-1">
              <label
                title="Attach file (PDF, photo, note) to keep in Drive"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 cursor-pointer transition-colors"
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
                disabled={disabledByAuthGate || sending || (!input.trim() && !attachedFile)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-45"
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

          {messages.length <= 2 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={sending}
                  onClick={() => void onSendMessage(prompt)}
                  className="px-2.5 py-1.5 rounded-lg text-xs text-slate-600 bg-slate-100 border border-slate-200/80 hover:border-slate-400 hover:text-slate-900 transition-colors cursor-pointer text-left"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Short Message Record */}
        {(visibleMessages.length > 0 || sending) && (
          <div className="border-t border-slate-200/80 bg-[#f7f9fc] px-4 sm:px-6 py-4 sm:py-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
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
              {sending && (
                <div className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-xs text-slate-500 inline-flex items-center gap-2 shadow-xs">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                  <span>Mes is organizing your note...</span>
                </div>
              )}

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
                        (msg.savedEntityNames && msg.savedEntityNames.length > 0) ||
                        (msg.appliedChanges && msg.appliedChanges.length > 0)) && (
                        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                          {msg.appliedChanges?.map((change, idx) => (
                            <span
                              key={`${change}_${idx}`}
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium"
                            >
                              <Check className="w-3 h-3 shrink-0" />
                              <span>{change}</span>
                            </span>
                          ))}
                          {msg.savedFileName && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                              <FileText className="w-3 h-3" />
                              Kept: {msg.savedFileName}
                            </span>
                          )}
                          {msg.savedBriefTitles?.map((title) => (
                            <button
                              key={title}
                              type="button"
                              onClick={() => onOpenCitation(title)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 hover:border-emerald-300 hover:text-emerald-800 text-xs font-medium cursor-pointer"
                            >
                              KB: {title}
                            </button>
                          ))}
                          {msg.savedEntityNames?.map((name) => (
                            <button
                              key={name}
                              type="button"
                              onClick={() => onOpenCitation(name)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 hover:bg-indigo-100 text-xs font-medium cursor-pointer"
                            >
                              Indexed: {name}
                            </button>
                          ))}
                        </div>
                      )}

                      {msg.citations && msg.citations.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                          <span className="text-xs text-slate-400 font-medium">Sources:</span>
                          {msg.citations.map((cite) => (
                            <button
                              key={cite}
                              type="button"
                              onClick={() => onOpenCitation(cite)}
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 text-xs font-medium cursor-pointer transition-colors"
                            >
                              <span>{cite}</span>
                            </button>
                          ))}
                        </div>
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
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
