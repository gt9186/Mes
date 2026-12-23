import { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarDays,
  MessageSquare,
  RefreshCw,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { CalendarView } from './components/CalendarView';
import { DeskView } from './components/DeskView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { GoogleAuthGateModal } from './components/GoogleAuthGateModal';
import { KnowledgeBaseView } from './components/KnowledgeBaseView';
import { RemindersView } from './components/RemindersView';
import { SettingsView } from './components/SettingsView';
import { useGlobalSearch, type SearchDocument } from './hooks/useGlobalSearch';
import { useMesAssistant } from './hooks/useMesAssistant';
import { AI_PROVIDER_PRESETS } from './services/geminiAssistant';

import { todayDateKey } from './types/mes';

declare const __MES_BUILD_ID__: string;

type NavView = 'desk' | 'knowledge' | 'calendar' | 'reminders' | 'settings';

function MesWorkspace() {
  const mes = useMesAssistant();
  const [activeView, setActiveView] = useState<NavView>('desk');
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [demoPreviewAccepted, setDemoPreviewAccepted] = useState(false);
  const [availableBuildId, setAvailableBuildId] = useState<string | null>(null);
  const [kbFocusTarget, setKbFocusTarget] = useState<{
    query?: string;
    entityId?: string;
  } | null>(null);

  const hasGoogleClientId = Boolean(mes.googleClientId.trim());
  const isFullyReady = mes.isConnected && mes.hasSyncedSession;
  const authGateOpen =
    activeView !== 'settings' &&
    !isFullyReady &&
    !(demoPreviewAccepted && !hasGoogleClientId);

  const { searchAll, totalIndexed } = useGlobalSearch({
    briefs: mes.store.briefs,
    keptFiles: mes.store.keptFiles,
    entities: mes.store.entities,
    entityRelations: mes.store.entityRelations,
    events: mes.events,
    reminders: mes.reminders,
  });

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (authGateOpen) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen((v) => !v);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [authGateOpen]);

  // Immediately blur any focused input & update browser tab title when session locks
  useEffect(() => {
    if (authGateOpen) {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      document.title = mes.isConnected
        ? 'Syncing... — Mes'
        : 'Sign in required — Mes';
    } else {
      document.title = 'Mes — Personal Assistant';
    }
  }, [authGateOpen, mes.isConnected]);

  // Detect newly deployed GitHub Pages builds so iPhone/Safari never stay stuck on a cached index.html
  useEffect(() => {
    const currentBuild = typeof __MES_BUILD_ID__ === 'string' ? __MES_BUILD_ID__ : '';
    if (!currentBuild) return;

    let cancelled = false;
    async function checkForNewBuild() {
      try {
        const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { buildId?: string };
        if (!cancelled && data.buildId && data.buildId !== currentBuild) {
          setAvailableBuildId(data.buildId);
        }
      } catch {
        // Ignore offline/dev check errors
      }
    }

    void checkForNewBuild();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void checkForNewBuild();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
    };
  }, []);

  function handleSelectSearchResult(doc: SearchDocument) {
    if (doc.kind === 'event') {
      setActiveView('calendar');
      return;
    }
    if (doc.kind === 'reminder') {
      setActiveView('reminders');
      return;
    }
    if (doc.kind === 'entity') {
      setKbFocusTarget({ entityId: doc.recordId });
    } else {
      setKbFocusTarget({ query: doc.title });
    }
    setActiveView('knowledge');
  }

  function handleOpenCitation(citationTitle: string) {
    const clean = citationTitle.trim().toLowerCase();
    const matchedEntity = mes.store.entities.find(
      (e) =>
        e.name.toLowerCase() === clean ||
        (e.aliases || []).some((a) => a.toLowerCase() === clean)
    );
    if (matchedEntity) {
      setKbFocusTarget({ entityId: matchedEntity.id });
    } else {
      setKbFocusTarget({ query: citationTitle });
    }
    setActiveView('knowledge');
  }

  const primaryTabs: {
    id: Exclude<NavView, 'settings'>;
    label: string;
    shortLabel: string;
    icon: typeof MessageSquare;
  }[] = [
    { id: 'desk', label: 'Message', shortLabel: 'Message', icon: MessageSquare },
    { id: 'knowledge', label: 'Knowledge Base', shortLabel: 'Knowledge', icon: BookOpen },
    { id: 'calendar', label: 'Calendar', shortLabel: 'Calendar', icon: CalendarDays },
    { id: 'reminders', label: 'Reminders', shortLabel: 'Tasks', icon: Bell },
  ];

  const today = todayDateKey(0);
  const sevenDayCutoff = todayDateKey(7);
  const todaysEventCount = mes.events.filter((e) => e.dateKey === today).length;
  const openReminderCount = mes.reminders.filter(
    (r) => r.status !== 'completed' && (!r.dueDate || r.dueDate <= sevenDayCutoff)
  ).length;
  const knowledgeCount =
    mes.store.briefs.length + mes.store.entities.length + mes.store.keptFiles.length;

  return (
    <div className="min-h-dvh bg-[#e9eef5] flex flex-col">
      {/* LAYER 1: Deep Navy Executive Command Bar */}
      <header className="sticky top-0 z-30 bg-[#0f172a] text-white border-b border-slate-800/90 shadow-md">
        <div className="max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setActiveView('desk')}
            className="flex items-center gap-3 shrink-0 cursor-pointer group"
          >
            <img
              src="./mes-icon.png"
              alt="Mes"
              className="w-10 h-10 rounded-xl object-cover shadow-sm ring-1 ring-white/15 group-hover:brightness-110 transition shrink-0"
            />
            <div className="text-left">
              <span className="text-base font-bold tracking-tight text-white block leading-none">
                Mes
              </span>
              <span className="text-xs text-slate-400 block mt-0.5">
                Event Security Desk
              </span>
            </div>
          </button>

          {/* Desktop Centered Segmented Navigation (hidden on phone — phone uses spacious Bottom Bar) */}
          <nav
            className="hidden md:flex items-center gap-1.5 p-1 rounded-xl bg-slate-800/80 border border-slate-700/70"
            aria-label="Primary navigation"
          >
            {primaryTabs.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === 'reminders' && openReminderCount > 0 && (
                    <span
                      className={`text-xs font-mono px-1.5 py-0.5 rounded-full leading-none ${
                        active
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-slate-700 text-slate-200'
                      }`}
                    >
                      {openReminderCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Controls (clean & uncrowded on both phone and desktop) */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-200 bg-slate-800/90 border border-slate-700/80 rounded-xl hover:bg-slate-700/90 hover:text-white transition-colors cursor-pointer"
              title="Search everything (⌘K)"
              aria-label="Search workspace"
            >
              <Search className="w-4 h-4" />
              <span className="hidden sm:inline">Search</span>
              <span className="hidden lg:inline font-mono text-xs px-1.5 py-0.5 rounded bg-slate-900/70 text-slate-400">
                ⌘K
              </span>
            </button>

            {mes.isConnected && (
              <button
                type="button"
                onClick={() => void mes.refreshSync()}
                disabled={mes.syncing}
                title="Sync Calendar, Tasks & Drive"
                aria-label="Sync now"
                className="p-2 text-slate-300 bg-slate-800/90 border border-slate-700/80 rounded-xl hover:bg-slate-700/90 hover:text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${mes.syncing ? 'animate-spin' : ''}`} />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (!mes.isConnected && mes.googleClientId.trim()) {
                  void mes.connectGoogle();
                } else {
                  setActiveView('settings');
                }
              }}
              disabled={mes.syncing && !mes.isConnected}
              className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer disabled:opacity-60 ${
                activeView === 'settings'
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : mes.isConnected
                    ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/30 hover:bg-emerald-500/25'
                    : 'bg-amber-500/15 text-amber-200 border-amber-500/30 hover:bg-amber-500/25'
              }`}
              title={
                !mes.isConnected && mes.googleClientId.trim()
                  ? 'Tap to connect Google Account'
                  : 'Settings & Google Connections'
              }
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  mes.isConnected ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span className="hidden sm:inline">
                {mes.isConnected
                  ? 'Synced'
                  : mes.syncing
                    ? 'Connecting...'
                    : !hasGoogleClientId && demoPreviewAccepted
                      ? 'Demo (Unsaved)'
                      : 'Connect'}
              </span>
              <Settings className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>
      </header>

      {/* LAYER 0 -> 2: Main Canvas with wider desktop footprint & generous breathing room */}
      <main className="flex-1 w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-10 pt-5 sm:pt-7 pb-28 md:pb-12">
        {availableBuildId && (
          <div className="mb-5 bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-3 text-xs text-indigo-950 shadow-xs flex items-center justify-between gap-3">
            <span className="leading-relaxed font-medium">
              A newer version of Mes is ready. Tap Update to load the latest changes.
            </span>
            <button
              type="button"
              onClick={() => {
                const url = new URL(window.location.href);
                url.searchParams.set('v', availableBuildId);
                window.location.replace(url.toString());
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 cursor-pointer shrink-0"
            >
              Update Now
            </button>
          </div>
        )}

        {mes.syncError && (
          <div className="mb-5 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-800 shadow-xs flex items-center justify-between gap-3">
            <span className="leading-relaxed">{mes.syncError}</span>
            <button
              type="button"
              onClick={mes.clearSyncError}
              aria-label="Dismiss error"
              className="p-1 text-rose-600 hover:text-rose-900 rounded cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeView === 'desk' && (
          <DeskView
            messages={mes.store.messages}
            todaysEventCount={todaysEventCount}
            openReminderCount={openReminderCount}
            knowledgeCount={knowledgeCount}
            isConnected={mes.isConnected}
            hasGoogleClientId={Boolean(mes.googleClientId.trim())}
            hasAiKey={Boolean(mes.aiApiKey.trim())}
            aiProviderLabel={AI_PROVIDER_PRESETS[mes.aiProvider].label.split(' (')[0]}
            syncing={mes.syncing}
            sending={mes.sending}
            disabledByAuthGate={authGateOpen}
            onConnectGoogle={mes.connectGoogle}
            onSendMessage={mes.sendMessage}
            onConfirmCalendar={mes.confirmCalendarProposal}
            onDismissCalendar={mes.dismissCalendarProposal}
            onConfirmReminder={mes.confirmReminderProposal}
            onDismissReminder={mes.dismissReminderProposal}
            onOpenCitation={handleOpenCitation}
            onNavigate={(view) => setActiveView(view)}
          />
        )}

        {activeView === 'knowledge' && (
          <KnowledgeBaseView
            briefs={mes.store.briefs}
            keptFiles={mes.store.keptFiles}
            entities={mes.store.entities}
            entityRelations={mes.store.entityRelations}
            topicSummaries={mes.store.topicSummaries}
            dreamInsights={mes.store.dreamInsights}
            lastDreamAt={mes.store.lastDreamAt}
            dreamInsightsDismissedAt={mes.store.dreamInsightsDismissedAt}
            events={mes.events}
            reminders={mes.reminders}
            dreaming={mes.dreaming}
            dreamProposal={mes.dreamProposal}
            canUndoDream={mes.canUndoDream}
            focusTarget={kbFocusTarget}
            onClearFocusTarget={() => setKbFocusTarget(null)}
            onToggleBriefPin={mes.toggleBriefPin}
            onUpdateBrief={mes.updateBrief}
            onDeleteBrief={mes.deleteBrief}
            onUpdateEntity={mes.updateEntity}
            onDeleteEntity={mes.deleteEntity}
            onStartDream={mes.startDream}
            onApplyDream={mes.applyDream}
            onDismissDream={mes.dismissDream}
            onDismissDreamInsights={mes.dismissDreamInsights}
            onUndoDream={mes.undoLastDream}
            onFetchKeptFileBlob={mes.fetchKeptFileBlob}
          />
        )}

        {activeView === 'calendar' && (
          <CalendarView
            events={mes.events}
            isConnected={mes.isConnected}
            syncing={mes.syncing}
            onRefreshSync={mes.refreshSync}
            onUpdateCalendarEvent={mes.updateCalendarEvent}
            onDeleteCalendarEvent={mes.deleteCalendarEvent}
          />
        )}

        {activeView === 'reminders' && (
          <RemindersView
            reminders={mes.reminders}
            isConnected={mes.isConnected}
            syncing={mes.syncing}
            onRefreshSync={mes.refreshSync}
            onToggleReminder={mes.toggleReminder}
            onRescheduleReminder={mes.rescheduleReminder}
            onUpdateReminder={mes.updateReminderDetails}
            onDeleteReminder={mes.removeReminder}
          />
        )}

        {activeView === 'settings' && (
          <SettingsView
            store={mes.store}
            events={mes.events}
            reminders={mes.reminders}
            isConnected={mes.isConnected}
            userProfile={mes.userProfile}
            syncing={mes.syncing}
            lastSyncedAt={mes.lastSyncedAt}
            googleClientId={mes.googleClientId}
            aiProvider={mes.aiProvider}
            aiApiKey={mes.aiApiKey}
            aiModel={mes.aiModel}
            aiBaseUrl={mes.aiBaseUrl}
            onConnectGoogle={mes.connectGoogle}
            onDisconnectGoogle={mes.disconnectGoogle}
            onRefreshSync={mes.refreshSync}
            onSaveCredentials={mes.saveCredentials}
          />
        )}
      </main>

      {/* MOBILE NATIVE-STYLE BOTTOM TAB BAR (spacious, thumb-friendly) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(15,23,42,0.08)] pb-safe"
      >
        <div className="grid grid-cols-5 px-1.5 pt-1.5">
          {primaryTabs.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 py-2 rounded-xl transition-colors cursor-pointer ${
                  active ? 'text-indigo-700 font-semibold' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] leading-none">{item.shortLabel}</span>
                {item.id === 'reminders' && openReminderCount > 0 && (
                  <span className="absolute top-1 right-2.5 min-w-4 h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {openReminderCount}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setActiveView('settings')}
            className={`relative flex flex-col items-center justify-center gap-1 py-2 rounded-xl transition-colors cursor-pointer ${
              activeView === 'settings' ? 'text-indigo-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <Settings className="w-5 h-5" />
            <span className="text-[11px] leading-none">Settings</span>
            <span
              className={`absolute top-1.5 right-3.5 w-2 h-2 rounded-full ${
                mes.isConnected ? 'bg-emerald-500' : 'bg-amber-400'
              }`}
            />
          </button>
        </div>
      </nav>

      {/* Mandatory Google Sign-In Gate (blocks stale offline edits before login/sync) */}
      <GoogleAuthGateModal
        open={authGateOpen}
        isConnected={mes.isConnected}
        hasSyncedSession={mes.hasSyncedSession}
        hasGoogleClientId={hasGoogleClientId}
        hasPendingSync={mes.hasPendingSync}
        syncing={mes.syncing}
        syncError={mes.syncError}
        onConnectGoogle={mes.connectGoogle}
        onRetrySync={mes.refreshSync}
        onOpenSettings={() => setActiveView('settings')}
        onContinueDemo={!hasGoogleClientId ? () => setDemoPreviewAccepted(true) : undefined}
      />

      <GlobalSearchModal
        open={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        searchAll={searchAll}
        totalIndexed={totalIndexed}
        onSelectResult={handleSelectSearchResult}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MesWorkspace />
    </ErrorBoundary>
  );
}
