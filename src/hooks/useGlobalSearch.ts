import { useCallback, useMemo } from 'react';
import MiniSearch from 'minisearch';
import type {
  CalendarEvent,
  EntityItem,
  EntityRelation,
  KeptFile,
  KnowledgeBrief,
  ReminderItem,
} from '../types/mes';

export type SearchDocKind = 'brief' | 'entity' | 'file' | 'event' | 'reminder';

export interface SearchDocument {
  id: string;
  recordId: string;
  kind: SearchDocKind;
  title: string;
  body: string;
  subtitle: string;
}

export interface SearchHit extends SearchDocument {
  score: number;
}

export function useGlobalSearch(params: {
  briefs: KnowledgeBrief[];
  keptFiles: KeptFile[];
  entities: EntityItem[];
  entityRelations: EntityRelation[];
  events: CalendarEvent[];
  reminders: ReminderItem[];
}) {
  const { briefs, keptFiles, entities, entityRelations, events, reminders } = params;

  const docs = useMemo<SearchDocument[]>(() => {
    const entityById = new Map(entities.map((e) => [e.id, e]));
    const list: SearchDocument[] = [];

    for (const b of briefs) {
      list.push({
        id: `brief:${b.id}`,
        recordId: b.id,
        kind: 'brief',
        title: b.title,
        body: `${b.summary} ${b.category} ${b.topicCluster || ''} ${(b.semanticTags || []).join(' ')} ${b.sourceLabel}`,
        subtitle: `Brief · ${b.topicCluster || b.sourceLabel || b.category}`,
      });
    }

    for (const e of entities) {
      const relSummary = entityRelations
        .filter((r) => r.sourceId === e.id || r.targetId === e.id)
        .map((r) => {
          const other = entityById.get(r.sourceId === e.id ? r.targetId : r.sourceId);
          return `${r.relationLabel} ${other?.name || ''}`;
        })
        .join(' ');

      list.push({
        id: `entity:${e.id}`,
        recordId: e.id,
        kind: 'entity',
        title: e.name,
        body: `${(e.aliases || []).join(' ')} ${(e.semanticTags || []).join(' ')} ${e.roleOrSector} ${e.notes} ${relSummary}`,
        subtitle: `${e.kind === 'person' ? 'Person' : 'Organization'}${e.roleOrSector ? ` · ${e.roleOrSector}` : ''}`,
      });
    }

    for (const f of keptFiles) {
      list.push({
        id: `file:${f.id}`,
        recordId: f.id,
        kind: 'file',
        title: f.title,
        body: `${f.summary} ${f.fileName} ${f.topicCluster || ''} ${(f.semanticTags || []).join(' ')} ${f.contentExcerpt} ${f.url}`,
        subtitle: f.kind === 'link' ? 'Saved Link' : `Kept File · ${f.fileName}`,
      });
    }

    for (const ev of events) {
      list.push({
        id: `event:${ev.id}`,
        recordId: ev.id,
        kind: 'event',
        title: ev.title,
        body: `${ev.location} ${ev.description} ${ev.attendees.join(' ')}`,
        subtitle: `Calendar · ${ev.dateKey}${ev.startTime ? ` ${ev.startTime}` : ''}`,
      });
    }

    for (const r of reminders) {
      list.push({
        id: `reminder:${r.id}`,
        recordId: r.id,
        kind: 'reminder',
        title: r.title,
        body: `${r.notes} ${r.urgency}`,
        subtitle: `Reminder${r.dueDate ? ` · ${r.dueDate}` : ''}${r.dueTime ? ` ${r.dueTime}` : ''}`,
      });
    }

    return list;
  }, [briefs, keptFiles, entities, entityRelations, events, reminders]);

  const index = useMemo(() => {
    const ms = new MiniSearch<SearchDocument>({
      fields: ['title', 'body', 'subtitle'],
      storeFields: ['id', 'recordId', 'kind', 'title', 'body', 'subtitle'],
      searchOptions: {
        boost: { title: 3, subtitle: 1.5 },
        prefix: true,
        fuzzy: 0.2,
      },
    });
    if (docs.length > 0) {
      ms.addAll(docs);
    }
    return ms;
  }, [docs]);

  const searchAll = useCallback(
    (query: string, limit = 20): SearchHit[] => {
      const q = query.trim();
      if (!q) return [];
      const hits = index.search(q).slice(0, limit);
      return hits.map((h) => ({
        id: String(h.id),
        recordId: String(h.recordId),
        kind: h.kind as SearchDocKind,
        title: String(h.title || ''),
        body: String(h.body || ''),
        subtitle: String(h.subtitle || ''),
        score: h.score,
      }));
    },
    [index]
  );

  return { searchAll, totalIndexed: docs.length };
}
