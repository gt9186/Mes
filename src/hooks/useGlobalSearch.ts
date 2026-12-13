import { useMemo } from 'react';
import MiniSearch from 'minisearch';
import type {
  EntityItem,
  EntityRelation,
  IntelLogItem,
  MeetingItem,
  TaskItem,
  VaultItem,
} from '../types/mes';

export type SearchDocKind = 'entity' | 'task' | 'meeting' | 'note' | 'vault';

export interface SearchDocument {
  id: string;
  recordId: string;
  kind: SearchDocKind;
  title: string;
  subtitle: string;
  body: string;
}

interface UseGlobalSearchParams {
  entities: EntityItem[];
  entityRelations: EntityRelation[];
  tasks: TaskItem[];
  meetings: MeetingItem[];
  intelLogs: IntelLogItem[];
  vaultItems: VaultItem[];
}

export function useGlobalSearch({
  entities,
  entityRelations,
  tasks,
  meetings,
  intelLogs,
  vaultItems,
}: UseGlobalSearchParams) {
  const docs = useMemo<SearchDocument[]>(() => {
    const list: SearchDocument[] = [];
    const entityById = new Map(entities.map((e) => [e.id, e]));

    for (const e of entities) {
      const relParts: string[] = [];
      for (const rel of entityRelations) {
        if (rel.sourceId === e.id) {
          const peer = entityById.get(rel.targetId);
          relParts.push(`${rel.relationLabel} ${peer?.name || ''} ${rel.notes}`);
        } else if (rel.targetId === e.id) {
          const peer = entityById.get(rel.sourceId);
          relParts.push(`${rel.relationLabel} ${peer?.name || ''} ${rel.notes}`);
        }
      }

      list.push({
        id: `entity:${e.id}`,
        recordId: e.id,
        kind: 'entity',
        title: e.name,
        subtitle: `${e.kind === 'corporation' ? 'Corporation' : 'Person'}${e.roleOrSector ? ` · ${e.roleOrSector}` : ''}`,
        body: `${e.notes} ${relParts.join(' ')}`.trim(),
      });
    }

    for (const t of tasks) {
      list.push({
        id: `task:${t.id}`,
        recordId: t.id,
        kind: 'task',
        title: t.title,
        subtitle: `Task · ${t.priority} · ${t.dueDate}${t.venueZone ? ` · ${t.venueZone}` : ''}`,
        body: `${t.details} ${t.assignee}`.trim(),
      });
    }

    for (const m of meetings) {
      list.push({
        id: `meeting:${m.id}`,
        recordId: m.id,
        kind: 'meeting',
        title: m.title,
        subtitle: `Meeting · ${m.dateKey} ${m.startTime}${m.location ? ` · ${m.location}` : ''}`,
        body: `${m.participants} ${m.agenda}`.trim(),
      });
    }

    for (const n of intelLogs) {
      list.push({
        id: `note:${n.id}`,
        recordId: n.id,
        kind: 'note',
        title: n.headline,
        subtitle: `Note · ${n.urgency}${n.source ? ` · ${n.source}` : ''}`,
        body: n.summary,
      });
    }

    for (const v of vaultItems) {
      list.push({
        id: `vault:${v.id}`,
        recordId: v.id,
        kind: 'vault',
        title: v.title,
        subtitle: `${v.kind === 'link' ? 'Link' : 'File'}${v.fileName ? ` · ${v.fileName}` : ''}`,
        body: `${v.summary} ${v.url} ${v.contentExcerpt}`.trim(),
      });
    }

    return list;
  }, [entities, entityRelations, tasks, meetings, intelLogs, vaultItems]);

  const miniSearch = useMemo(() => {
    const ms = new MiniSearch<SearchDocument>({
      fields: ['title', 'subtitle', 'body'],
      storeFields: ['recordId', 'kind', 'title', 'subtitle', 'body'],
      searchOptions: {
        boost: { title: 3, subtitle: 1.5 },
        fuzzy: 0.2,
        prefix: true,
      },
    });
    ms.addAll(docs);
    return ms;
  }, [docs]);

  function searchAll(queryText: string, filterKind: 'all' | SearchDocKind = 'all') {
    const q = queryText.trim();
    if (!q) return [];
    const results = miniSearch.search(q);
    return results
      .filter((r) => filterKind === 'all' || r.kind === filterKind)
      .slice(0, 30) as unknown as Array<SearchDocument & { score: number }>;
  }

  return { searchAll, totalIndexed: docs.length };
}
