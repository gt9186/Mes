import type {
  CalendarEvent,
  EntityItem,
  KeptFile,
  KnowledgeBaseStore,
  KnowledgeBrief,
  ReminderItem,
} from '../types/mes';

/**
 * Extracts English/alphanumeric tokens AND CJK bigrams/characters so fundamental
 * and graph-aware search works cleanly across both English and Traditional Chinese.
 */
export function tokenizeQuery(text: string): string[] {
  const lower = (text || '').toLowerCase();
  const tokens = new Set<string>();

  // Latin / numeric tokens (length >= 2)
  const wordMatches = lower.match(/[a-z0-9]{2,}/g) || [];
  for (const w of wordMatches) tokens.add(w);

  // CJK characters & bigrams
  const cjkRuns = lower.match(/[\u4e00-\u9fff]+/g) || [];
  for (const run of cjkRuns) {
    if (run.length === 1) {
      tokens.add(run);
    } else {
      for (let i = 0; i < run.length - 1; i += 1) {
        tokens.add(run.slice(i, i + 2));
      }
      if (run.length <= 4) tokens.add(run);
    }
  }

  return Array.from(tokens);
}

function scoreTextMatch(tokens: string[], haystack: string, boost = 1): number {
  if (tokens.length === 0 || !haystack) return 0;
  const lower = haystack.toLowerCase();
  let score = 0;
  for (const t of tokens) {
    if (lower.includes(t)) {
      score += boost * (t.length >= 4 ? 1.5 : 1);
    }
  }
  return score;
}

export interface RetrievedKnowledgeContext {
  digest: string;
  matchedTitles: string[];
}

/**
 * Graph-aware smart retriever for Message Mes:
 * 1. Scores briefs, entities, kept files, calendar events, and reminders using
 *    text + bilingual semanticTags + entity aliases + topicCluster.
 * 2. Expands 1-hop links across entityRelations, linkedEntityIds, and shared Topic Hubs.
 * 3. Includes Dream Topic Overviews and Dream Insights alongside verbatim ground notes.
 */
export function buildSmartRetrievedContext(params: {
  queryText: string;
  store: KnowledgeBaseStore;
  events: CalendarEvent[];
  reminders: ReminderItem[];
  todayDate: string;
}): RetrievedKnowledgeContext {
  const { queryText, store, events, reminders, todayDate } = params;
  const tokens = tokenizeQuery(queryText);

  const entityById = new Map(store.entities.map((e) => [e.id, e]));

  // 1. Score Entities
  const entityScores = new Map<string, number>();
  for (const e of store.entities) {
    const score =
      scoreTextMatch(tokens, e.name, 4) +
      scoreTextMatch(tokens, (e.aliases || []).join(' '), 3.5) +
      scoreTextMatch(tokens, (e.semanticTags || []).join(' '), 2.5) +
      scoreTextMatch(tokens, `${e.roleOrSector} ${e.notes}`, 1.5);
    if (score > 0) entityScores.set(e.id, score);
  }

  // 2. Score Briefs
  const briefScores = new Map<string, number>();
  for (const b of store.briefs) {
    const score =
      scoreTextMatch(tokens, b.title, 3.5) +
      scoreTextMatch(tokens, b.topicCluster || '', 2.5) +
      scoreTextMatch(tokens, (b.semanticTags || []).join(' '), 2.5) +
      scoreTextMatch(tokens, `${b.summary} ${b.category} ${b.sourceLabel}`, 1.5) +
      (b.pinned ? 0.5 : 0);
    if (score > 0) briefScores.set(b.id, score);
  }

  // 3. Score Kept Files
  const fileScores = new Map<string, number>();
  for (const f of store.keptFiles) {
    const score =
      scoreTextMatch(tokens, `${f.title} ${f.fileName}`, 3.5) +
      scoreTextMatch(tokens, f.topicCluster || '', 2.5) +
      scoreTextMatch(tokens, (f.semanticTags || []).join(' '), 2.5) +
      scoreTextMatch(tokens, `${f.summary} ${f.contentExcerpt}`, 1.5);
    if (score > 0) fileScores.set(f.id, score);
  }

  // 4. 1-Hop Graph Expansion (propagate relevance across linked entities & shared Topic Hubs)
  const matchedTopics = new Set<string>();
  const topEntityIds = new Set(
    Array.from(entityScores.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([id]) => id)
  );

  // Pull neighbor entities via entityRelations
  for (const rel of store.entityRelations) {
    if (topEntityIds.has(rel.sourceId) && !entityScores.has(rel.targetId)) {
      entityScores.set(rel.targetId, 1.5);
    }
    if (topEntityIds.has(rel.targetId) && !entityScores.has(rel.sourceId)) {
      entityScores.set(rel.sourceId, 1.5);
    }
  }

  // Boost briefs & files linked to matched entities, and collect matched topics
  for (const b of store.briefs) {
    const linksMatched = (b.linkedEntityIds || []).some((eid) => topEntityIds.has(eid));
    if (linksMatched) {
      briefScores.set(b.id, (briefScores.get(b.id) || 0) + 2);
    }
    if ((briefScores.get(b.id) || 0) > 1 && b.topicCluster) {
      matchedTopics.add(b.topicCluster);
    }
  }

  for (const f of store.keptFiles) {
    const linksMatched = (f.linkedEntityIds || []).some((eid) => topEntityIds.has(eid));
    if (linksMatched) {
      fileScores.set(f.id, (fileScores.get(f.id) || 0) + 2);
    }
    if ((fileScores.get(f.id) || 0) > 1 && f.topicCluster) {
      matchedTopics.add(f.topicCluster);
    }
  }

  // Also check Dream topicSummaries directly for query hits
  const topicSummaries = store.topicSummaries || {};
  for (const [topic, overview] of Object.entries(topicSummaries)) {
    if (scoreTextMatch(tokens, `${topic} ${overview}`, 2) > 0) {
      matchedTopics.add(topic);
    }
  }

  // Boost sibling briefs in matched Topic Hubs
  for (const b of store.briefs) {
    if (b.topicCluster && matchedTopics.has(b.topicCluster)) {
      briefScores.set(b.id, (briefScores.get(b.id) || 0) + 1.2);
    }
  }

  // Select top ranked items, falling back to recent/pinned so context is never empty
  const selectedBriefs: KnowledgeBrief[] =
    briefScores.size > 0
      ? [...store.briefs]
          .sort((a, b) => (briefScores.get(b.id) || 0) - (briefScores.get(a.id) || 0))
          .slice(0, 28)
      : store.briefs.slice(0, 28);

  const selectedEntities: EntityItem[] =
    entityScores.size > 0
      ? [...store.entities]
          .sort((a, b) => (entityScores.get(b.id) || 0) - (entityScores.get(a.id) || 0))
          .slice(0, 35)
      : store.entities.slice(0, 35);

  const selectedFiles: KeptFile[] =
    fileScores.size > 0
      ? [...store.keptFiles]
          .sort((a, b) => (fileScores.get(b.id) || 0) - (fileScores.get(a.id) || 0))
          .slice(0, 20)
      : store.keptFiles.slice(0, 20);

  // Expand bilingual event hints so English "concert" matches Chinese "演唱會" and "0900" matches "09:00"
  const eventTokens = [...tokens];
  const lowerQuery = queryText.toLowerCase();
  if (/\bconcert|concerts|show|shows\b/i.test(lowerQuery)) {
    eventTokens.push('演唱', '音樂', 'show', 'live', 'kts', '主場');
  }
  const compactTime = lowerQuery.match(/\b(\d{2})(\d{2})\b/);
  if (compactTime) {
    eventTokens.push(`${compactTime[1]}:${compactTime[2]}`);
  }

  // Always include matched events across the entire 6-month window plus the nearest upcoming events (up to 80 total)
  const matchedEvents = events.filter(
    (e) =>
      scoreTextMatch(
        eventTokens,
        `${e.title} ${e.location} ${e.description} ${e.dateKey} ${e.startTime}`
      ) > 0
  );
  const selectedEventMap = new Map<string, CalendarEvent>();
  for (const e of matchedEvents.slice(0, 60)) selectedEventMap.set(e.id, e);
  for (const e of events.slice(0, 35)) {
    if (selectedEventMap.size >= 80) break;
    selectedEventMap.set(e.id, e);
  }
  const upcomingEvents = Array.from(selectedEventMap.values())
    .sort((a, b) =>
      `${a.dateKey} ${a.startTime || '00:00'}`.localeCompare(`${b.dateKey} ${b.startTime || '00:00'}`)
    )
    .map(
      (e) =>
        `- [id:${e.id}] ${e.dateKey} ${e.isAllDay ? 'All day' : `${e.startTime}${e.endTime ? `-${e.endTime}` : ''}`}: ${e.title}${e.location ? ` (${e.location})` : ''}`
    )
    .join('\n');

  const importanceLabel = (u: ReminderItem['urgency']) =>
    u === 'urgent' ? 'High Importance' : u === 'high' ? 'Medium Importance' : 'Low Importance';

  const openReminders = reminders
    .filter((r) => r.status !== 'completed')
    .slice(0, 30)
    .map(
      (r) =>
        `- [id:${r.id}] [${importanceLabel(r.urgency)}] ${r.title}${r.dueDate ? ` (due ${r.dueDate}${r.dueTime ? ` ${r.dueTime}` : ''})` : ''}`
    )
    .join('\n');

  const topicSummaryLines = Object.entries(topicSummaries)
    .sort(([a], [b]) => Number(matchedTopics.has(b)) - Number(matchedTopics.has(a)))
    .slice(0, 12)
    .map(([topic, summary]) => `### Topic Hub: ${topic}\n${summary}`)
    .join('\n\n');

  const briefLines = selectedBriefs
    .map((b) => {
      const linkedNames = (b.linkedEntityIds || [])
        .map((id) => entityById.get(id)?.name)
        .filter(Boolean);
      const meta = [
        b.topicCluster || b.category,
        linkedNames.length > 0 ? `Linked: ${linkedNames.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      return `- [id:${b.id}] [${meta}] ${b.title}: ${b.summary.slice(0, 420)}`;
    })
    .join('\n');

  const entityLines = selectedEntities
    .map((e) => {
      const aliasStr = e.aliases?.length ? ` (aka ${e.aliases.join(', ')})` : '';
      return `- [id:${e.id}] ${e.name}${aliasStr} (${e.kind}${e.roleOrSector ? `, ${e.roleOrSector}` : ''}): ${e.notes.slice(0, 240)}`;
    })
    .join('\n');

  const relationLines = store.entityRelations
    .slice(0, 50)
    .map((rel) => {
      const s = entityById.get(rel.sourceId)?.name || rel.sourceId;
      const t = entityById.get(rel.targetId)?.name || rel.targetId;
      return `- ${s} — ${rel.relationLabel} → ${t}${rel.notes ? ` (${rel.notes})` : ''}`;
    })
    .join('\n');

  const fileLines = selectedFiles
    .map((f) => {
      const excerpt = f.contentExcerpt ? ` | Excerpt: ${f.contentExcerpt.slice(0, 240)}` : '';
      return `- ${f.title}${f.fileName ? ` (${f.fileName})` : ''}: ${f.summary.slice(0, 240)}${excerpt}`;
    })
    .join('\n');

  const insightLines = (store.dreamInsights || []).map((i) => `- ${i}`).join('\n');

  const digest = [
    `Current local date: ${todayDate} (${new Date().toLocaleDateString([], { weekday: 'long' })})`,
    `Local timezone: ${Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'}`,
    '',
    '### Upcoming Google Calendar Events',
    upcomingEvents || '(none)',
    '',
    '### Active Reminders',
    openReminders || '(none)',
    topicSummaryLines ? `\n### Dreamed Topic Hub Overviews\n${topicSummaryLines}` : '',
    insightLines ? `\n### Dream Insights & Flagged Conflicts\n${insightLines}` : '',
    '',
    '### Ground-Level Knowledge Base Briefs (Verbatim Truth)',
    briefLines || '(none)',
    '',
    '### People & Organizations',
    entityLines || '(none)',
    relationLines ? `\nEntity Relationships:\n${relationLines}` : '',
    '',
    '### Kept Files & Links',
    fileLines || '(none)',
  ]
    .filter((section) => section !== '')
    .join('\n');

  return {
    digest,
    matchedTitles: [
      ...selectedBriefs.slice(0, 5).map((b) => b.title),
      ...selectedEntities.slice(0, 3).map((e) => e.name),
    ],
  };
}
