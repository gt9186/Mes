import { useEffect, useState } from 'react';
import {
  Archive,
  CalendarClock,
  CheckSquare,
  Download,
  ExternalLink,
  Inbox,
  Lock,
  Menu,
  Search,
  Settings,
  Shield,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { EntitiesSearchView } from './components/EntitiesSearchView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { HolisticHomeView } from './components/HolisticHomeView';
import { LockScreen } from './components/LockScreen';
import { MeetingsView } from './components/MeetingsView';
import { SettingsView } from './components/SettingsView';
import { TasksView } from './components/TasksView';
import { VaultNotesView } from './components/VaultNotesView';
import { useGlobalSearch, type SearchDocument } from './hooks/useGlobalSearch';
import { useMesStore } from './hooks/useMesStore';
import { downloadStoreJsonBackup } from './types/mes';

type NavView = 'home' | 'entities' | 'tasks' | 'meetings' | 'vault' | 'settings';

const VIEW_LABELS: Record<NavView, string> = {
  home: 'Today & Inbox',
  entities: 'Entities & Search',
  tasks: 'Tasks',
  meetings: 'Schedule',
  vault: 'Notes & Vault',
  settings: 'Settings & Backup',
};

function MesWorkspace() {
  const {
    store,
    loading,
    error,
    encrypted,
    locked,
    unlocking,
    unlockError,
    unlock,
    lock,
    reload,
    fetchOriginalBlob,
    savedRepoUrl,
    githubLinks,
    updateRepoUrl,
  } = useMesStore();

  const { searchAll, totalIndexed } = useGlobalSearch({
    entities: store.entities,
    entityRelations: store.entityRelations,
    tasks: store.tasks,
    meetings: store.meetings,
    intelLogs: store.intelLogs,
    vaultItems: store.vaultItems,
  });

  const [activeView, setActiveView] = useState<NavView>('home');
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);

  useEffect(() => {
    if (locked) return;
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen((v) => !v);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [locked]);

  if (locked) {
    return (
      <LockScreen
        unlocking={unlocking}
        error={unlockError}
        onUnlock={unlock}
      />
    );
  }

  const openTaskCount = store.tasks.filter((t) => t.status !== 'completed').length;

  function handleOpenSearchResult(doc: SearchDocument) {
    if (doc.kind === 'entity') {
      setSelectedEntityId(doc.recordId);
      setActiveView('entities');
      return;
    }
    if (doc.kind === 'task') {
      setActiveView('tasks');
      return;
    }
    if (doc.kind === 'meeting') {
      setActiveView('meetings');
      return;
    }
    setActiveView('vault');
  }

  const navItems: {
    id: NavView;
    label: string;
    icon: typeof Inbox;
    count?: number;
  }[] = [
    {
      id: 'home',
      label: 'Today & Inbox',
      icon: Inbox,
      count: store.inboxHistory.length,
    },
    {
      id: 'entities',
      label: 'Entities & Search',
      icon: Users,
      count: store.entities.length,
    },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare, count: openTaskCount },
    {
      id: 'meetings',
      label: 'Schedule',
      icon: CalendarClock,
      count: store.meetings.filter((m) => m.status === 'scheduled').length,
    },
    {
      id: 'vault',
      label: 'Notes & Vault',
      icon: Archive,
      count: store.intelLogs.length + store.vaultItems.length,
    },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <Shield className="w-4 h-4 text-blue-700 shrink-0" />
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Mes
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveView(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span
                  className={`text-xs font-mono tabular-nums ${
                    active ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-2.5 shrink-0">
        <div className="space-y-0.5 min-w-0">
          <p className="text-xs font-semibold text-slate-900 truncate">
            Manager (Event Security)
          </p>
          <p className="text-xs text-slate-500 truncate font-mono">
            {encrypted ? 'Encrypted · AES-256-GCM' : 'Local Dev (Unencrypted)'}
          </p>
        </div>

        {encrypted && (
          <button
            type="button"
            onClick={lock}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Lock Vault</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => downloadStoreJsonBackup(store)}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Download JSON Backup</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">Mes</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">
                {VIEW_LABELS[activeView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchModalOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Search</span>
              <span className="hidden md:inline text-[11px] font-mono text-slate-400">
                ⌘K
              </span>
            </button>

            {githubLinks.configured ? (
              <a
                href={githubLinks.uploadInboxUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>Drop to Inbox</span>
                <ExternalLink className="w-3 h-3 shrink-0 opacity-80 hidden sm:inline" />
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setActiveView('settings')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>Drop to Inbox</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {error && (
            <div className="mb-4 bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-700 flex items-center justify-between gap-2">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void reload()}
                className="underline font-medium cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {activeView === 'home' && (
            <HolisticHomeView
              tasks={store.tasks}
              meetings={store.meetings}
              intelLogs={store.intelLogs}
              vaultItems={store.vaultItems}
              inboxHistory={store.inboxHistory}
              lastProcessedAt={store.lastProcessedAt}
              loading={loading}
              githubLinks={githubLinks}
              fetchOriginalBlob={fetchOriginalBlob}
              onRefresh={reload}
              onNavigate={(view) => setActiveView(view)}
            />
          )}

          {activeView === 'entities' && (
            <EntitiesSearchView
              entities={store.entities}
              entityRelations={store.entityRelations}
              tasks={store.tasks}
              meetings={store.meetings}
              intelLogs={store.intelLogs}
              vaultItems={store.vaultItems}
              loading={loading}
              selectedEntityId={selectedEntityId}
              onSelectEntity={setSelectedEntityId}
              searchAll={searchAll}
              totalIndexed={totalIndexed}
              onOpenSearchResult={handleOpenSearchResult}
            />
          )}

          {activeView === 'tasks' && (
            <TasksView tasks={store.tasks} loading={loading} />
          )}

          {activeView === 'meetings' && (
            <MeetingsView meetings={store.meetings} loading={loading} />
          )}

          {activeView === 'vault' && (
            <VaultNotesView
              intelLogs={store.intelLogs}
              vaultItems={store.vaultItems}
              loading={loading}
              fetchOriginalBlob={fetchOriginalBlob}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              store={store}
              encrypted={encrypted}
              onLock={lock}
              savedRepoUrl={savedRepoUrl}
              githubLinks={githubLinks}
              onSaveRepoUrl={updateRepoUrl}
            />
          )}
        </main>
      </div>

      <GlobalSearchModal
        open={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        searchAll={searchAll}
        totalIndexed={totalIndexed}
        onSelectResult={handleOpenSearchResult}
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
