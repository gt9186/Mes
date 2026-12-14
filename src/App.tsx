import { useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  MessageSquare,
  Search,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import { CalendarRemindersView } from './components/CalendarRemindersView';
import { DeskView } from './components/DeskView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { KnowledgeBaseView } from './components/KnowledgeBaseView';
import { SettingsView } from './components/SettingsView';
import { useGlobalSearch, type SearchDocument } from './hooks/useGlobalSearch';
import { useMesAssistant } from './hooks/useMesAssistant';
import { AI_PROVIDER_PRESETS } from './services/geminiAssistant';

type NavView = 'desk' | 'knowledge' | 'schedule' | 'settings';

function MesWorkspace() {
  const mes = useMesAssistant();
  const [activeView, setActiveView] = useState<NavView>('desk');
  const [searchModalOpen, setSearchModalOpen] = useState(false);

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
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen((v) => !v);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  function handleSelectSearchResult(doc: SearchDocument) {
    if (doc.kind === 'event' || doc.kind === 'reminder') {
      setActiveView('schedule');
      return;
    }
    setActiveView('knowledge');
  }

  const navItems: { id: Exclude<NavView, 'settings'>; label: string; icon: typeof MessageSquare }[] = [
    { id: 'desk', label: 'Desk & Mes', icon: MessageSquare },
    { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen },
    { id: 'schedule', label: 'Calendar & Reminders', icon: CalendarClock },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Clean Executive Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        {/* Brand */}
        <button
          type="button"
          onClick={() => setActiveView('desk')}
          className="flex items-center gap-2.5 shrink-0 cursor-pointer"
        >
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
            <Shield className="w-4 h-4" />
          </div>
          <div className="text-left hidden sm:block">
            <span className="text-sm font-bold tracking-tight text-slate-900 block leading-none">
              Mes
            </span>
            <span className="text-[11px] text-slate-500 block mt-0.5">
              Event Security Assistant
            </span>
          </div>
        </button>

        {/* 3 Focused Views */}
        <nav
          className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 overflow-x-auto whitespace-nowrap"
          aria-label="Primary navigation"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Utility Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSearchModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            title="Search everything (⌘K)"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Search</span>
            <span className="hidden lg:inline font-mono text-[11px] text-slate-400">
              ⌘K
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('settings')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              activeView === 'settings'
                ? 'bg-slate-900 text-white border-slate-900'
                : mes.isConnected
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
            title="Settings & Google Connections"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                mes.isConnected ? 'bg-emerald-500' : 'bg-amber-400'
              }`}
            />
            <span className="hidden md:inline">
              {mes.isConnected ? 'Google Synced' : 'Connect'}
            </span>
            <Settings className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6">
        {mes.syncError && (
          <div className="mb-4 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 text-xs text-red-700 flex items-center justify-between gap-3">
            <span>{mes.syncError}</span>
            <button
              type="button"
              onClick={mes.clearSyncError}
              aria-label="Dismiss error"
              className="p-0.5 text-red-600 hover:text-red-900 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {activeView === 'desk' && (
          <DeskView
            messages={mes.store.messages}
            events={mes.events}
            reminders={mes.reminders}
            briefs={mes.store.briefs}
            entities={mes.store.entities}
            keptFilesCount={mes.store.keptFiles.length}
            isConnected={mes.isConnected}
            hasAiKey={Boolean(mes.aiApiKey.trim())}
            aiProviderLabel={AI_PROVIDER_PRESETS[mes.aiProvider].label.split(' (')[0]}
            syncing={mes.syncing}
            sending={mes.sending}
            onSendMessage={mes.sendMessage}
            onConfirmCalendar={mes.confirmCalendarProposal}
            onDismissCalendar={mes.dismissCalendarProposal}
            onConfirmReminder={mes.confirmReminderProposal}
            onDismissReminder={mes.dismissReminderProposal}
            onToggleReminder={mes.toggleReminder}
            onSnoozeReminder={mes.snoozeReminderToTomorrow}
            onAddQuickReminder={(title) => mes.addQuickReminder(title)}
            onRefreshSync={mes.refreshSync}
            onNavigate={(view) => setActiveView(view)}
          />
        )}

        {activeView === 'knowledge' && (
          <KnowledgeBaseView
            briefs={mes.store.briefs}
            keptFiles={mes.store.keptFiles}
            entities={mes.store.entities}
            entityRelations={mes.store.entityRelations}
            onToggleBriefPin={mes.toggleBriefPin}
            onDeleteBrief={mes.deleteBrief}
            onFetchKeptFileBlob={mes.fetchKeptFileBlob}
          />
        )}

        {activeView === 'schedule' && (
          <CalendarRemindersView
            events={mes.events}
            reminders={mes.reminders}
            isConnected={mes.isConnected}
            syncing={mes.syncing}
            onRefreshSync={mes.refreshSync}
            onToggleReminder={mes.toggleReminder}
            onSnoozeReminder={mes.snoozeReminderToTomorrow}
            onAddReminder={mes.addQuickReminder}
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
