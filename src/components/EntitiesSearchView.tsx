import { useMemo, useState } from 'react';
import { Building2, ExternalLink, Search, User } from 'lucide-react';
import type { SearchDocKind, SearchDocument } from '../hooks/useGlobalSearch';
import {
  safeHttpUrl,
  type EntityItem,
  type EntityKind,
  type EntityRelation,
  type IntelLogItem,
  type MeetingItem,
  type TaskItem,
  type VaultItem,
} from '../types/mes';

interface EntitiesSearchViewProps {
  entities: EntityItem[];
  entityRelations: EntityRelation[];
  tasks: TaskItem[];
  meetings: MeetingItem[];
  intelLogs: IntelLogItem[];
  vaultItems: VaultItem[];
  loading: boolean;
  selectedEntityId: string | null;
  onSelectEntity: (entityId: string | null) => void;
  searchAll: (
    queryText: string,
    filterKind?: 'all' | SearchDocKind
  ) => Array<SearchDocument & { score: number }>;
  totalIndexed: number;
  onOpenSearchResult: (doc: SearchDocument) => void;
}

export function EntitiesSearchView({
  entities,
  entityRelations,
  tasks,
  meetings,
  intelLogs,
  vaultItems,
  loading,
  selectedEntityId,
  onSelectEntity,
  searchAll,
  totalIndexed,
  onOpenSearchResult,
}: EntitiesSearchViewProps) {
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchScope, setSearchScope] = useState<'all' | SearchDocKind>('all');
  const [kindFilter, setKindFilter] = useState<'all' | EntityKind>('all');

  const searchResults = useMemo(
    () => searchAll(globalQuery, searchScope),
    [searchAll, globalQuery, searchScope]
  );

  const entityById = useMemo(
    () => new Map(entities.map((e) => [e.id, e])),
    [entities]
  );

  const relationCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const rel of entityRelations) {
      counts.set(rel.sourceId, (counts.get(rel.sourceId) || 0) + 1);
      counts.set(rel.targetId, (counts.get(rel.targetId) || 0) + 1);
    }
    return counts;
  }, [entityRelations]);

  const filteredEntities = useMemo(() => {
    return entities
      .filter((e) => kindFilter === 'all' || e.kind === kindFilter)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [entities, kindFilter]);

  const activeEntity = useMemo(() => {
    if (selectedEntityId) {
      return entities.find((e) => e.id === selectedEntityId) || null;
    }
    return filteredEntities[0] || null;
  }, [entities, selectedEntityId, filteredEntities]);

  const activeConnections = useMemo(() => {
    if (!activeEntity) return [];
    const list: Array<{
      id: string;
      peer: EntityItem;
      relationLabel: string;
      notes: string;
    }> = [];

    for (const rel of entityRelations) {
      if (rel.sourceId === activeEntity.id) {
        const peer = entityById.get(rel.targetId);
        if (peer) {
          list.push({
            id: rel.id,
            peer,
            relationLabel: rel.relationLabel,
            notes: rel.notes,
          });
        }
      } else if (rel.targetId === activeEntity.id) {
        const peer = entityById.get(rel.sourceId);
        if (peer) {
          list.push({
            id: rel.id,
            peer,
            relationLabel: rel.relationLabel,
            notes: rel.notes,
          });
        }
      }
    }
    return list;
  }, [activeEntity, entityRelations, entityById]);

  const crossRefs = useMemo(() => {
    if (!activeEntity) return { tasks: [], meetings: [], notes: [], vault: [] };
    const needle = activeEntity.name.trim().toLowerCase();
    if (needle.length < 2) return { tasks: [], meetings: [], notes: [], vault: [] };

    return {
      tasks: tasks.filter((t) =>
        `${t.title} ${t.details} ${t.assignee}`.toLowerCase().includes(needle)
      ),
      meetings: meetings.filter((m) =>
        `${m.title} ${m.participants} ${m.agenda}`.toLowerCase().includes(needle)
      ),
      notes: intelLogs.filter((n) =>
        `${n.headline} ${n.summary} ${n.source}`.toLowerCase().includes(needle)
      ),
      vault: vaultItems.filter((v) =>
        `${v.title} ${v.summary} ${v.contentExcerpt}`.toLowerCase().includes(needle)
      ),
    };
  }, [activeEntity, tasks, meetings, intelLogs, vaultItems]);

  return (
    <div className="space-y-6">
      {/* Instant Client-Side MiniSearch Bar */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Global Workspace &amp; Entity Search
            </h2>
            <p className="text-xs text-slate-500">
              Instant local fuzzy search across{' '}
              <span className="font-mono tabular-nums text-slate-700">{totalIndexed}</span>{' '}
              indexed people, corporations, tasks, briefings, notes, and vault files.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'entity', label: 'Entities' },
                { id: 'task', label: 'Tasks' },
                { id: 'meeting', label: 'Schedule' },
                { id: 'note', label: 'Notes' },
                { id: 'vault', label: 'Vault' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSearchScope(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  searchScope === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={globalQuery}
            onChange={(e) => setGlobalQuery(e.target.value)}
            placeholder="Search a person, vendor corporation, relationship, briefing, or note..."
            aria-label="Global workspace search"
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50/70 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
          />
        </div>

        {globalQuery.trim().length > 0 && (
          <div className="border-t border-slate-200 pt-3">
            {searchResults.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No indexed records matched &ldquo;{globalQuery.trim()}&rdquo;.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {searchResults.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      if (doc.kind === 'entity') {
                        onSelectEntity(doc.recordId);
                      } else {
                        onOpenSearchResult(doc);
                      }
                    }}
                    className="w-full text-left py-2.5 px-2 hover:bg-slate-50 rounded transition-colors flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {doc.title}
                      </p>
                      <p className="text-xs text-slate-500 truncate">{doc.subtitle}</p>
                      {doc.body && (
                        <p className="text-xs text-slate-600 line-clamp-1">{doc.body}</p>
                      )}
                    </div>
                    <span className="text-xs font-medium text-blue-700 shrink-0">
                      Open
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* People & Corporations Directory + Entity Dossier */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Directory (5 cols) */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'person', label: 'People' },
                  { id: 'corporation', label: 'Corps' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setKindFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                    kindFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <span className="text-xs font-mono tabular-nums text-slate-500">
              {filteredEntities.length} profiles
            </span>
          </div>

          {loading ? (
            <div className="divide-y divide-slate-200">
              {[0, 1, 2].map((i) => (
                <div key={i} className="p-4 space-y-2">
                  <div className="h-4 w-1/2 bg-slate-100 rounded animate-pulse" />
                  <div className="h-3 w-3/4 bg-slate-100 rounded animate-pulse" />
                </div>
              ))}
            </div>
          ) : filteredEntities.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">
                No people or corporations indexed yet.
              </p>
              <p className="text-xs text-slate-500">
                Drop contacts, vendor lists, or briefings into <span className="font-mono">inbox/</span> on GitHub to extract entity profiles automatically.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[640px] overflow-y-auto">
              {filteredEntities.map((item) => {
                const selected = activeEntity?.id === item.id;
                const Icon = item.kind === 'corporation' ? Building2 : User;
                const linkCount = relationCountMap.get(item.id) || 0;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectEntity(item.id)}
                    className={`w-full text-left px-4 py-3 flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                      selected ? 'bg-slate-900 text-white' : 'hover:bg-slate-50 text-slate-900'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          selected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      />
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-medium truncate">{item.name}</p>
                        <p
                          className={`text-xs truncate ${
                            selected ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {item.kind === 'corporation' ? 'Corporation' : 'Person'}
                          {item.roleOrSector ? ` · ${item.roleOrSector}` : ''}
                        </p>
                      </div>
                    </div>
                    {linkCount > 0 && (
                      <span
                        className={`text-xs font-mono tabular-nums shrink-0 ${
                          selected ? 'text-slate-300' : 'text-slate-400'
                        }`}
                      >
                        {linkCount} links
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Dossier (7 cols) */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {!activeEntity ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">
                Select a person or corporation
              </p>
              <p className="text-xs text-slate-500">
                Inspect relationship links and cross-referenced tasks, briefings, and files.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {/* Dossier Header */}
              <div className="p-5 space-y-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">
                      {activeEntity.kind === 'corporation' ? 'Corporation' : 'Person'}
                    </span>
                    {activeEntity.roleOrSector && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{activeEntity.roleOrSector}</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-lg font-semibold text-slate-900">
                    {activeEntity.name}
                  </h3>
                  {activeEntity.externalUrl && safeHttpUrl(activeEntity.externalUrl) && (
                    <a
                      href={safeHttpUrl(activeEntity.externalUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-mono text-blue-700 hover:underline"
                    >
                      <span>{activeEntity.externalUrl}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  )}
                </div>

                {activeEntity.notes ? (
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {activeEntity.notes}
                  </p>
                ) : (
                  <p className="text-xs text-slate-400">
                    No dossier notes recorded yet.
                  </p>
                )}
              </div>

              {/* Relationships from entityRelations */}
              <div className="p-5 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Relationships ({activeConnections.length})
                </h4>

                {activeConnections.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No linked relationships recorded for {activeEntity.name}.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                    {activeConnections.map((conn) => (
                      <div key={conn.id} className="px-3.5 py-2.5 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 text-sm">
                          <span className="text-xs font-medium text-slate-500">
                            {conn.relationLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => onSelectEntity(conn.peer.id)}
                            className="font-semibold text-blue-700 hover:underline cursor-pointer truncate"
                          >
                            {conn.peer.name}
                          </button>
                          <span className="text-xs text-slate-400">
                            ({conn.peer.kind === 'corporation' ? 'Corp' : 'Person'})
                          </span>
                        </div>
                        {conn.notes && (
                          <p className="text-xs text-slate-500">{conn.notes}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Cross-References across Mes */}
              <div className="p-5 space-y-2.5 bg-slate-50/60">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Mentions in Workspace
                </h4>
                {crossRefs.tasks.length === 0 &&
                crossRefs.meetings.length === 0 &&
                crossRefs.notes.length === 0 &&
                crossRefs.vault.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No tasks, meetings, or notes currently mention {activeEntity.name}.
                  </p>
                ) : (
                  <div className="space-y-1.5 text-xs text-slate-700">
                    {crossRefs.tasks.map((t) => (
                      <div key={t.id}>
                        <span className="font-semibold text-blue-700">Task</span> · {t.title}{' '}
                        <span className="font-mono text-slate-400">({t.dueDate})</span>
                      </div>
                    ))}
                    {crossRefs.meetings.map((m) => (
                      <div key={m.id}>
                        <span className="font-semibold text-emerald-700">Meeting</span> · {m.title}{' '}
                        <span className="font-mono text-slate-400">({m.dateKey})</span>
                      </div>
                    ))}
                    {crossRefs.notes.map((n) => (
                      <div key={n.id}>
                        <span className="font-semibold text-amber-700">Note</span> · {n.headline}
                      </div>
                    ))}
                    {crossRefs.vault.map((v) => (
                      <div key={v.id}>
                        <span className="font-semibold text-slate-800">Vault</span> · {v.title}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
