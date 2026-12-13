import {
  ArrowRight,
  CalendarPlus,
  Download,
  ExternalLink,
  FilePlus2,
  Pin,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  buildGoogleCalendarUrl,
  downloadCalendarIcs,
  safeHttpUrl,
  safeOriginalAssetUrl,
  todayDateKey,
  type InboxHistoryItem,
  type IntelLogItem,
  type MeetingItem,
  type TaskItem,
  type VaultItem,
} from '../types/mes';

interface HolisticHomeViewProps {
  tasks: TaskItem[];
  meetings: MeetingItem[];
  intelLogs: IntelLogItem[];
  vaultItems: VaultItem[];
  inboxHistory: InboxHistoryItem[];
  lastProcessedAt: string;
  loading: boolean;
  githubLinks: {
    configured: boolean;
    repoUrl: string;
    uploadInboxUrl: string;
    newFileInboxUrl: string;
    actionsUrl: string;
  };
  fetchOriginalBlob: (originalPath: string, mimeType?: string) => Promise<Blob>;
  onRefresh: () => Promise<void>;
  onNavigate: (view: 'tasks' | 'meetings' | 'vault' | 'entities' | 'settings') => void;
}

const PRIORITY_TEXT: Record<TaskItem['priority'], { label: string; cls: string }> = {
  critical: { label: 'Critical', cls: 'text-red-700 font-semibold' },
  high: { label: 'High', cls: 'text-amber-700 font-semibold' },
  medium: { label: 'Medium', cls: 'text-slate-600' },
  low: { label: 'Low', cls: 'text-slate-400' },
};

export function HolisticHomeView({
  tasks,
  meetings,
  intelLogs,
  vaultItems,
  inboxHistory,
  lastProcessedAt,
  loading,
  githubLinks,
  fetchOriginalBlob,
  onRefresh,
  onNavigate,
}: HolisticHomeViewProps) {
  async function handleOpenOriginal(item: VaultItem) {
    try {
      const blob = await fetchOriginalBlob(
        item.originalPath,
        item.mimeType || 'application/octet-stream'
      );
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank', 'noopener,noreferrer');
      if (!win) {
        const a = document.createElement('a');
        a.href = url;
        a.download = item.fileName || item.title || 'original-file';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      onNavigate('vault');
    }
  }
  const today = todayDateKey();
  const formattedToday = new Date().toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const openTasks = tasks
    .filter((t) => t.status !== 'completed')
    .sort((a, b) => {
      const rank = { critical: 0, high: 1, medium: 2, low: 3 };
      return rank[a.priority] - rank[b.priority];
    });

  const todaysMeetings = meetings
    .filter((m) => m.dateKey === today && m.status !== 'cancelled')
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const upcomingMeetings = meetings
    .filter((m) => m.dateKey >= today && m.status === 'scheduled')
    .sort((a, b) => `${a.dateKey} ${a.startTime}`.localeCompare(`${b.dateKey} ${b.startTime}`));

  const pinnedNotes = intelLogs.filter((n) => n.pinned || n.urgency === 'urgent');
  const pinnedVault = vaultItems.filter((v) => v.pinned || v.kind === 'file' || v.kind === 'link');

  return (
    <div className="space-y-6">
      {/* Executive Briefing Header */}
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            {formattedToday}
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Manager Desk
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-700">
              {todaysMeetings.length} briefings today
            </span>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-700">
              {openTasks.length} open tasks
            </span>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-700">
              {vaultItems.length} vault items
            </span>
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500 font-mono tabular-nums">
          {lastProcessedAt && (
            <span>Synced {lastProcessedAt.slice(0, 16).replace('T', ' ')} UTC</span>
          )}
          <button
            type="button"
            onClick={() => void onRefresh()}
            title="Reload store.json"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-sans font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Holistic Split Layout: Left GitHub Inbox Drop & Log + Right Schedule/Tasks/Vault */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (5 cols): GitHub Inbox Drop & Processed History */}
        <div className="xl:col-span-5 space-y-5">
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                GitHub Inbox Drop
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Drop phone notes, links, PDFs, or images into <span className="font-mono">inbox/</span> on GitHub — Actions + Gemini organize them automatically.
              </p>
            </div>

            <div className="p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {githubLinks.configured ? (
                  <>
                    <a
                      href={githubLinks.uploadInboxUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                      <span>Upload to inbox/</span>
                      <ExternalLink className="w-3 h-3 shrink-0 opacity-80" />
                    </a>
                    <a
                      href={githubLinks.newFileInboxUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                      <span>New Note in inbox/</span>
                      <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                    </a>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('settings')}
                    className="sm:col-span-2 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>Set GitHub Repo URL in Settings to Enable 1-Click Upload</span>
                  </button>
                )}
              </div>

              {githubLinks.configured && (
                <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                  <span className="font-mono truncate">{githubLinks.repoUrl}</span>
                  <a
                    href={githubLinks.actionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 hover:underline shrink-0"
                  >
                    <span>Actions workflow</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          </section>

          {/* Processed Inbox Log */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Processed Drops
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {inboxHistory.length} logged
              </span>
            </div>

            {loading ? (
              <div className="divide-y divide-slate-200">
                {[0, 1].map((idx) => (
                  <div key={idx} className="p-4 space-y-2">
                    <div className="h-4 w-3/4 bg-slate-100 rounded animate-pulse" />
                    <div className="h-3 w-full bg-slate-100 rounded animate-pulse" />
                  </div>
                ))}
              </div>
            ) : inboxHistory.length === 0 ? (
              <div className="p-6 text-center space-y-1.5">
                <p className="text-sm font-medium text-slate-800">
                  No processed drops yet
                </p>
                <p className="text-xs text-slate-500">
                  Upload any file or markdown memo into <span className="font-mono">inbox/</span> on GitHub to populate this feed.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {inboxHistory.slice(0, 8).map((drop) => (
                  <div key={drop.id} className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-medium text-slate-800 truncate">
                        {drop.sourceFile}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400 shrink-0">
                        {drop.processedAt.slice(0, 10)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {drop.summary}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500">
                      {drop.extractedCounts.tasks} tasks · {drop.extractedCounts.meetings} meetings ·{' '}
                      {drop.extractedCounts.intelLogs} notes · {drop.extractedCounts.entities} entities
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (7 cols): Schedule, Action Queue & Reference Pinboard */}
        <div className="xl:col-span-7 space-y-6">
          {/* Today's Schedule */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-baseline gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Today&apos;s Schedule
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {today}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('meetings')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
              >
                <span>Full schedule</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {loading ? (
              <div className="divide-y divide-slate-200">
                {[0, 1].map((idx) => (
                  <div key={idx} className="px-5 py-3.5 flex gap-4">
                    <div className="h-4 w-24 bg-slate-100 rounded animate-pulse" />
                    <div className="h-4 w-1/2 bg-slate-100 rounded animate-pulse" />
                  </div>
                ))}
              </div>
            ) : todaysMeetings.length === 0 ? (
              <div className="px-5 py-5 space-y-2">
                <p className="text-sm text-slate-600">
                  No meetings or briefings scheduled for today.
                </p>
                {upcomingMeetings.length > 0 && (
                  <p className="text-xs text-slate-500">
                    Next up: <span className="font-medium text-slate-700">{upcomingMeetings[0].title}</span>
                    <span className="mx-1.5">·</span>
                    <span className="font-mono tabular-nums">
                      {upcomingMeetings[0].dateKey} {upcomingMeetings[0].startTime}
                    </span>
                  </p>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {todaysMeetings.map((meeting) => {
                  const gcalUrl = buildGoogleCalendarUrl({
                    title: meeting.title,
                    dateKey: meeting.dateKey,
                    startTime: meeting.startTime,
                    endTime: meeting.endTime,
                    details: [
                      meeting.agenda,
                      meeting.participants ? `Participants: ${meeting.participants}` : '',
                    ]
                      .filter(Boolean)
                      .join('\n'),
                    location: meeting.location,
                  });

                  return (
                    <div
                      key={meeting.id}
                      className="px-5 py-3.5 hover:bg-slate-50/70 transition-colors flex items-start justify-between gap-4"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        <span className="w-24 shrink-0 text-xs font-mono tabular-nums font-medium text-slate-700 pt-0.5">
                          {meeting.startTime}–{meeting.endTime}
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {meeting.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                            <span>{meeting.location || 'Location TBD'}</span>
                            {meeting.participants && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{meeting.participants}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={gcalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Add to Google Calendar"
                          aria-label={`Add ${meeting.title} to Google Calendar`}
                          className="p-1 text-slate-500 hover:text-blue-700 rounded transition-colors"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            downloadCalendarIcs({
                              id: meeting.id,
                              title: meeting.title,
                              dateKey: meeting.dateKey,
                              startTime: meeting.startTime,
                              endTime: meeting.endTime,
                              details: meeting.agenda,
                              location: meeting.location,
                            })
                          }
                          title="Download .ics"
                          aria-label={`Download .ics for ${meeting.title}`}
                          className="p-1 text-slate-500 hover:text-slate-900 rounded transition-colors cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Action List */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-baseline gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Priority Tasks
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {openTasks.length} active
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
              >
                <span>All tasks</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {loading ? (
              <div className="divide-y divide-slate-200">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="px-5 py-3 flex items-center gap-3">
                    <div className="h-4 w-2/3 bg-slate-100 rounded animate-pulse" />
                  </div>
                ))}
              </div>
            ) : openTasks.length === 0 ? (
              <div className="px-5 py-6 text-sm text-slate-500">
                No active tasks in store.json.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {openTasks.slice(0, 8).map((task) => {
                  const prio = PRIORITY_TEXT[task.priority] ?? PRIORITY_TEXT.medium;
                  const gcalUrl = task.dueDate
                    ? buildGoogleCalendarUrl({
                        title: task.title,
                        dateKey: task.dueDate,
                        startTime: task.dueTime || undefined,
                        details: task.details,
                        location: task.venueZone,
                      })
                    : '';

                  return (
                    <div
                      key={task.id}
                      className="px-5 py-3 hover:bg-slate-50/70 transition-colors flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {task.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                          <span className={prio.cls}>{prio.label}</span>
                          {task.venueZone && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{task.venueZone}</span>
                            </>
                          )}
                          {task.assignee && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{task.assignee}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pt-0.5">
                        <span className="text-xs font-mono tabular-nums text-slate-500">
                          {task.dueDate}
                          {task.dueTime ? ` ${task.dueTime}` : ''}
                        </span>
                        {gcalUrl && (
                          <a
                            href={gcalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Add to Google Calendar"
                            aria-label={`Add ${task.title} to Google Calendar`}
                            className="p-1 text-slate-400 hover:text-blue-700 rounded transition-colors"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Reference Pinboard: Notes, Saved Links & Originals */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Pinned Notes, Links &amp; Originals
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('vault')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
              >
                <span>Open vault</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {pinnedNotes.length === 0 && pinnedVault.length === 0 ? (
              <div className="px-5 py-5 text-sm text-slate-500">
                Saved links, archived original files, and pinned operational notes will appear here.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {pinnedNotes.slice(0, 3).map((note) => (
                  <div key={note.id} className="px-5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={
                            note.urgency === 'urgent'
                              ? 'text-red-700 font-semibold'
                              : 'text-slate-500'
                          }
                        >
                          {note.urgency === 'urgent' ? 'Urgent Note' : 'Pinned Note'}
                        </span>
                        {note.source && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="text-slate-500">{note.source}</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm font-medium text-slate-900">{note.headline}</p>
                      <p className="text-xs text-slate-600 line-clamp-2">{note.summary}</p>
                    </div>
                    {note.pinned && (
                      <Pin className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-1" />
                    )}
                  </div>
                ))}

                {pinnedVault.slice(0, 4).map((item) => {
                  const linkTarget = safeHttpUrl(item.url);
                  const originalAsset = safeOriginalAssetUrl(item.originalPath);

                  return (
                    <div key={item.id} className="px-5 py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-medium text-slate-700 capitalize">
                            {item.kind}
                          </span>
                          {item.fileName && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="font-mono">{item.fileName}</span>
                            </>
                          )}
                        </div>
                        {linkTarget ? (
                          <a
                            href={linkTarget}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline max-w-full"
                          >
                            <span className="truncate">{item.title}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          </a>
                        ) : originalAsset ? (
                          <button
                            type="button"
                            onClick={() => void handleOpenOriginal(item)}
                            className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline max-w-full cursor-pointer text-left"
                          >
                            <span className="truncate">{item.title}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        ) : (
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {item.title}
                          </p>
                        )}
                        {item.summary && (
                          <p className="text-xs text-slate-600 line-clamp-2">{item.summary}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
