import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  ArrowRight,
  Bell,
  Calendar,
  CalendarCheck,
  Check,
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
      <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-400 line-through">
        Dismissed calendar suggestion: {proposal.title}
      </div>
    );
  }

  if (proposal.status === 'added') {
    return (
      <div className="px-3 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs flex items-center justify-between gap-2">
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
            className="text-emerald-800 hover:underline inline-flex items-center gap-1 shrink-0"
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
    <div className="rounded-lg bg-blue-50/70 border border-blue-200 p-3 text-xs space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 text-blue-800 font-semibold">
          <Calendar className="w-3.5 h-3.5 shrink-0" />
          <span>Proposed Calendar Event</span>
        </div>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="text-blue-700 hover:underline cursor-pointer font-medium"
        >
          {editing ? 'Done editing' : 'Edit'}
        </button>
      </div>

      {editing ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            placeholder="Event title"
            className="sm:col-span-2 px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs"
          />
          <input
            type="date"
            value={draft.dateKey}
            onChange={(e) => setDraft({ ...draft, dateKey: e.target.value })}
            className="px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs font-mono"
          />
          <div className="flex items-center gap-1.5">
            <input
              type="time"
              value={draft.startTime}
              onChange={(e) => setDraft({ ...draft, startTime: e.target.value })}
              className="flex-1 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs font-mono"
            />
            <span className="text-slate-400">–</span>
            <input
              type="time"
              value={draft.endTime}
              onChange={(e) => setDraft({ ...draft, endTime: e.target.value })}
              className="flex-1 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs font-mono"
            />
          </div>
          <input
            type="text"
            value={draft.location}
            onChange={(e) => setDraft({ ...draft, location: e.target.value })}
            placeholder="Location"
            className="sm:col-span-2 px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs"
          />
        </div>
      ) : (
        <div className="space-y-0.5">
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
          {draft.attendees && (
            <p className="text-slate-500">With: {draft.attendees}</p>
          )}
        </div>
      )}

      <div className="flex items-center gap-2 pt-0.5">
        <button
          type="button"
          disabled={busy || !draft.title.trim()}
          onClick={() => void handleConfirm()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 text-white font-medium hover:bg-slate-800 cursor-pointer disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          <span>{isConnected ? 'Add to Google Calendar' : 'Add to Schedule'}</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onDismiss(messageId, proposal.id)}
          className="px-2.5 py-1.5 rounded-md bg-white border border-slate-300 text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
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
      <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-400 line-through">
        Dismissed reminder: {proposal.title}
      </div>
    );
  }

  if (proposal.status === 'added') {
    return (
      <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs flex items-center gap-2 text-emerald-900 font-medium">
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
    <div className="rounded-lg bg-amber-50/80 border border-amber-200 p-3 text-xs space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-amber-900">
          <Bell className="w-3.5 h-3.5" />
          <span>Proposed Reminder</span>
        </span>
        {proposal.urgency !== 'normal' && (
          <span
            className={`font-semibold uppercase text-[11px] ${
              proposal.urgency === 'urgent' ? 'text-red-700' : 'text-amber-800'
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
        {proposal.notes && <p className="text-slate-600">{proposal.notes}</p>}
      </div>

      <div className="flex items-center gap-2 pt-0.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleConfirm()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 text-white font-medium hover:bg-slate-800 cursor-pointer disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          <span>{isConnected ? 'Save to Google Tasks' : 'Set Reminder'}</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onDismiss(messageId, proposal.id)}
          className="px-2.5 py-1.5 rounded-md bg-white border border-slate-300 text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

const STARTER_PROMPTS = [
  'Schedule East Plaza debrief with Alex Mercer today at 16:30',
  'Remind me tomorrow at 08:00 to verify K9 contractor badges',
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
  const [quickReminderText, setQuickReminderText] = useState('');
  const [addingQuick, setAddingQuick] = useState(false);

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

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

  const pinnedBriefs = briefs.filter((b) => b.pinned).slice(0, 3);
  const knowledgeTotal = briefs.length + entities.length + keptFilesCount;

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
    <div className="space-y-5">
      {/* Executive Greeting Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            {formattedDate}
          </p>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 mt-0.5">
            {greeting} — here&apos;s your desk.
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 font-medium font-mono tabular-nums">
            {todaysEvents.length} today
          </span>
          <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 font-medium font-mono tabular-nums">
            {openReminders.length} reminders
          </span>
          <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 font-medium font-mono tabular-nums">
            {knowledgeTotal} in KB
          </span>
        </div>
      </div>

      {/* Gentle Connection Prompt when in Demo/Preview Mode */}
      {(!isConnected || !hasAiKey) && (
        <div className="bg-white border border-blue-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-slate-700">
            <Sparkles className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {!isConnected && !hasAiKey
                ? 'You are viewing interactive Preview Mode. Connect your Google Account (Calendar, Tasks & private Drive) and an AI API key (DeepSeek works directly in Hong Kong) to go live.'
                : !isConnected
                  ? `${aiProviderLabel} is ready. Connect your Google Account in Settings to pull live Google Calendar events, sync Google Tasks, and save files privately in Google Drive.`
                  : 'Google is connected. Add your DeepSeek (or OpenRouter / Groq) API key in Settings so Mes can cleanse notes, answer questions, and propose Calendar events automatically.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer shrink-0 self-start sm:self-center"
          >
            Connect in Settings
          </button>
        </div>
      )}

      {/* Main Split: Left = Text Mes (7 cols), Right = Briefing Rail (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: MESSAGE MES CONVERSATIONAL WORKSPACE */}
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`lg:col-span-7 bg-white border rounded-xl flex flex-col overflow-hidden transition-colors ${
            dragging ? 'border-blue-600 ring-2 ring-blue-600/20' : 'border-slate-200'
          }`}
        >
          {/* Messenger Header */}
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-bold shrink-0">
                M
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 truncate">
                  Message Mes
                </h2>
                <p className="text-xs text-slate-500 truncate">
                  Text notes, drop files to keep, or ask anything in your Knowledge Base
                </p>
              </div>
            </div>
            <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full shrink-0">
              {hasAiKey ? `${aiProviderLabel} Live` : 'Preview'}
            </span>
          </div>

          {/* Messages Thread */}
          <div className="p-4 space-y-4 min-h-[360px] max-h-[540px] overflow-y-auto bg-slate-50/70">
            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm px-3.5 py-2.5 bg-slate-900 text-white text-sm leading-relaxed space-y-2">
                      {msg.text && <p className="whitespace-pre-wrap">{msg.text}</p>}
                      {msg.attachment && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/15 text-xs font-mono">
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{msg.attachment.fileName}</span>
                          <span className="opacity-75 shrink-0">
                            ({Math.max(1, Math.round(msg.attachment.fileSize / 1024))} KB)
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-full bg-slate-200 text-slate-800 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                    M
                  </div>
                  <div className="max-w-[90%] space-y-2.5">
                    <div className="rounded-2xl rounded-tl-sm bg-white border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 leading-relaxed space-y-2">
                      <p className="whitespace-pre-wrap">{msg.text}</p>

                      {/* Filed to Knowledge Base pills */}
                      {(msg.savedFileName ||
                        (msg.savedBriefTitles && msg.savedBriefTitles.length > 0) ||
                        (msg.savedEntityNames && msg.savedEntityNames.length > 0)) && (
                        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                          {msg.savedFileName && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                              <FileText className="w-3 h-3" />
                              Kept: {msg.savedFileName}
                            </span>
                          )}
                          {msg.savedBriefTitles?.map((title) => (
                            <span
                              key={title}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 text-xs font-medium"
                            >
                              KB Brief: {title}
                            </span>
                          ))}
                          {msg.savedEntityNames?.map((name) => (
                            <span
                              key={name}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 text-xs font-medium"
                            >
                              Indexed: {name}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Q&A Citations */}
                      {msg.citations && msg.citations.length > 0 && (
                        <p className="text-xs text-slate-500 pt-1 border-t border-slate-100">
                          Sources: {msg.citations.join(' · ')}
                        </p>
                      )}
                    </div>

                    {/* 1-Tap Google Calendar Proposals */}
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

                    {/* 1-Tap Google Tasks Reminder Proposals */}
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
                </div>
              );
            })}

            {sending && (
              <div className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-full bg-slate-200 text-slate-800 flex items-center justify-center text-xs font-bold shrink-0">
                  M
                </div>
                <div className="rounded-2xl rounded-tl-sm bg-white border border-slate-200 px-3.5 py-2.5 text-xs text-slate-500 inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-700" />
                  <span>Mes is reading and organizing...</span>
                </div>
              </div>
            )}
            <div ref={feedEndRef} />
          </div>

          {/* Quick Starter Suggestions when thread is short */}
          {messages.length <= 2 && (
            <div className="px-4 pt-2.5 pb-2 border-t border-slate-200 bg-white flex flex-wrap gap-1.5">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={sending}
                  onClick={() => void onSendMessage(prompt)}
                  className="px-2.5 py-1 rounded-full text-xs text-slate-600 bg-slate-50 border border-slate-200 hover:border-slate-400 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Composer */}
          <form onSubmit={handleSubmit} className="p-3 bg-white border-t border-slate-200 space-y-2">
            {attachedFile && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-md bg-blue-50 border border-blue-200 text-xs text-blue-900">
                <span className="flex items-center gap-1.5 min-w-0">
                  <Paperclip className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-mono truncate">{attachedFile.name}</span>
                  <span className="text-blue-700 shrink-0">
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
                  className="p-0.5 text-blue-700 hover:text-blue-950 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-end gap-2">
              <label
                title="Attach PDF, image, or note file for Mes to read and keep"
                className="p-2.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 cursor-pointer shrink-0 transition-colors"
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
                <Paperclip className="w-4 h-4" />
              </label>

              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmit(e);
                  }
                }}
                placeholder="Text Mes a note, meeting, reminder, or drop a file here..."
                className="flex-1 px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 resize-none"
              />

              <button
                type="submit"
                disabled={sending || (!input.trim() && !attachedFile)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </div>
          </form>
        </section>

        {/* RIGHT COLUMN: LIVE BRIEFING RAIL */}
        <div className="lg:col-span-5 space-y-5">
          {/* TODAY'S SCHEDULE (Pulled from Google Calendar) */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Today&apos;s Schedule
                </h2>
                <p className="text-xs text-slate-500">
                  {isConnected ? 'Synced from Google Calendar' : 'Sample schedule (connect Google to sync)'}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {isConnected && (
                  <button
                    type="button"
                    onClick={() => void onRefreshSync()}
                    title="Refresh Google Calendar"
                    className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('schedule')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  <span>Full</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            {todaysEvents.length === 0 ? (
              <div className="px-4 py-5 space-y-1.5 text-xs">
                <p className="text-sm text-slate-600">No events remaining for today.</p>
                {nextUpcomingEvent && (
                  <p className="text-slate-500">
                    Next up:{' '}
                    <span className="font-medium text-slate-700">
                      {nextUpcomingEvent.title}
                    </span>{' '}
                    · {formatFriendlyDate(nextUpcomingEvent.dateKey)}{' '}
                    {nextUpcomingEvent.startTime}
                  </p>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {todaysEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="px-4 py-3 hover:bg-slate-50/70 transition-colors flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 text-xs font-mono text-slate-600">
                        <span>
                          {ev.isAllDay
                            ? 'All day'
                            : `${ev.startTime}${ev.endTime ? `–${ev.endTime}` : ''}`}
                        </span>
                        {ev.addedByMes && (
                          <span className="font-sans px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-medium">
                            Added by Mes
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {ev.title}
                      </p>
                      {ev.location && (
                        <p className="text-xs text-slate-500 truncate">{ev.location}</p>
                      )}
                    </div>
                    {ev.htmlLink && (
                      <a
                        href={ev.htmlLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open in Google Calendar"
                        className="p-1 text-slate-400 hover:text-blue-700 shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* REMINDERS (Synced with Google Tasks) */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Reminders</h2>
                <p className="text-xs text-slate-500">
                  {isConnected ? 'Synced with Google Tasks' : 'Extracted from notes · tap to complete'}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {openReminders.length} open
              </span>
            </div>

            {openReminders.length === 0 ? (
              <div className="px-4 py-5 text-sm text-slate-500">
                All caught up. Text Mes to set a reminder or add one below.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {openReminders.slice(0, 6).map((r) => (
                  <div
                    key={r.id}
                    className="px-4 py-3 hover:bg-slate-50/70 transition-colors flex items-start justify-between gap-2.5"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => void onToggleReminder(r)}
                        aria-label={`Mark "${r.title}" complete`}
                        className="mt-0.5 w-4 h-4 rounded-full border border-slate-400 hover:border-slate-900 flex items-center justify-center shrink-0 cursor-pointer"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-medium text-slate-900 leading-snug">
                          {r.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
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

                    <button
                      type="button"
                      onClick={() => void onSnoozeReminder(r)}
                      title="Snooze to tomorrow 09:00"
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-500 hover:text-slate-900 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer shrink-0"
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
              className="p-2.5 bg-slate-50 border-t border-slate-200 flex items-center gap-2"
            >
              <input
                type="text"
                value={quickReminderText}
                onChange={(e) => setQuickReminderText(e.target.value)}
                placeholder="Quick reminder for today..."
                className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
              <button
                type="submit"
                disabled={addingQuick || !quickReminderText.trim()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </form>
          </section>

          {/* PINNED KNOWLEDGE */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Pinned Knowledge</h2>
              <button
                type="button"
                onClick={() => onNavigate('knowledge')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                <span>Knowledge Base</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {pinnedBriefs.length === 0 ? (
              <div className="px-4 py-4 text-xs text-slate-500">
                Pin key operational briefs in your Knowledge Base for instant glanceability here.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {pinnedBriefs.map((brief) => (
                  <div key={brief.id} className="px-4 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-medium text-slate-900">{brief.title}</p>
                      <p className="text-xs text-slate-600 line-clamp-2">{brief.summary}</p>
                    </div>
                    <Pin className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-1" />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
