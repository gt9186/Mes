import {
  safeHttpUrl,
  type CalendarEvent,
  type EntityItem,
  type KnowledgeBaseStore,
  type ReminderItem,
} from '../types/mes';
import type {
  AssistantBriefUpdate,
  AssistantCalendarUpdate,
  AssistantEntityUpdate,
  AssistantGlobalReplacement,
  AssistantReminderUpdate,
} from './geminiAssistant';

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function replaceTextSafely(
  source: string,
  find: string,
  replace: string
): { value: string; changed: boolean } {
  if (!source || !find || find === replace) {
    return { value: source, changed: false };
  }
  const escaped = escapeRegExp(find);
  const asciiWordLike = /^[A-Za-z0-9]+(?:[\s'-][A-Za-z0-9]+)*$/.test(find);
  const regex = new RegExp(asciiWordLike ? `\\b${escaped}\\b` : escaped, 'gi');
  const updated = source.replace(regex, replace);
  return { value: updated, changed: updated !== source };
}

function replaceInStringArray(
  arr: string[] | undefined,
  find: string,
  replace: string
): { value: string[] | undefined; changed: boolean } {
  if (!arr || arr.length === 0) return { value: arr, changed: false };
  let changed = false;
  const next = arr.map((item) => {
    const res = replaceTextSafely(item, find, replace);
    if (res.changed) changed = true;
    return res.value;
  });
  return { value: changed ? Array.from(new Set(next)) : arr, changed };
}

function findByIdOrText<T>(
  items: T[],
  id: string,
  matchText: string | undefined,
  getId: (item: T) => string,
  getLabel: (item: T) => string
): number {
  if (id) {
    const exactIdx = items.findIndex((item) => getId(item) === id);
    if (exactIdx >= 0) return exactIdx;
  }
  const needle = (matchText || '').trim().toLowerCase();
  if (!needle) return -1;
  const exactLabel = items.findIndex((item) => getLabel(item).trim().toLowerCase() === needle);
  if (exactLabel >= 0) return exactLabel;
  return items.findIndex((item) => getLabel(item).toLowerCase().includes(needle));
}

export interface AppliedModificationResult {
  store: KnowledgeBaseStore;
  events: CalendarEvent[];
  reminders: ReminderItem[];
  calendarEventsToPatch: CalendarEvent[];
  calendarEventIdsToDelete: string[];
  remindersToPatch: ReminderItem[];
  reminderIdsToDelete: string[];
  appliedChanges: string[];
  unmatchedWarnings: string[];
  calendarChangeLabels: Record<string, string>;
  hadDeletions: boolean;
}

export function applyAssistantModifications(params: {
  store: KnowledgeBaseStore;
  events: CalendarEvent[];
  reminders: ReminderItem[];
  globalTextReplacements: AssistantGlobalReplacement[];
  briefUpdates: AssistantBriefUpdate[];
  entityUpdates: AssistantEntityUpdate[];
  calendarUpdates: AssistantCalendarUpdate[];
  reminderUpdates: AssistantReminderUpdate[];
}): AppliedModificationResult {
  let nextBriefs = [...params.store.briefs];
  let nextFiles = [...params.store.keptFiles];
  let nextEntities = [...params.store.entities];
  let nextRelations = [...params.store.entityRelations];
  let nextTopicSummaries = params.store.topicSummaries ? { ...params.store.topicSummaries } : undefined;
  let nextDreamInsights = params.store.dreamInsights ? [...params.store.dreamInsights] : undefined;
  let nextEvents = [...params.events];
  let nextReminders = [...params.reminders];

  const calendarPatchMap = new Map<string, CalendarEvent>();
  const calendarDeleteSet = new Set<string>();
  const reminderPatchMap = new Map<string, ReminderItem>();
  const reminderDeleteSet = new Set<string>();
  const appliedChanges: string[] = [];
  const unmatchedWarnings: string[] = [];
  const calendarChangeLabels: Record<string, string> = {};
  let hadDeletions = false;

  // 1. Global Find & Replace across all KB briefs, contacts, kept files, Dream notes, Calendar events, and Reminders
  for (const rep of params.globalTextReplacements) {
    let briefHits = 0;
    let fileHits = 0;
    let entityHits = 0;
    let calHits = 0;
    let remHits = 0;

    nextBriefs = nextBriefs.map((b) => {
      const t = replaceTextSafely(b.title, rep.find, rep.replace);
      const s = replaceTextSafely(b.summary, rep.find, rep.replace);
      const c = b.topicCluster
        ? replaceTextSafely(b.topicCluster, rep.find, rep.replace)
        : { value: undefined, changed: false };
      const tags = replaceInStringArray(b.semanticTags, rep.find, rep.replace);
      if (t.changed || s.changed || c.changed || tags.changed) {
        briefHits += 1;
        return {
          ...b,
          title: t.value,
          summary: s.value,
          topicCluster: c.value,
          semanticTags: tags.value,
        };
      }
      return b;
    });

    nextFiles = nextFiles.map((f) => {
      const t = replaceTextSafely(f.title, rep.find, rep.replace);
      const s = replaceTextSafely(f.summary, rep.find, rep.replace);
      const c = f.topicCluster
        ? replaceTextSafely(f.topicCluster, rep.find, rep.replace)
        : { value: undefined, changed: false };
      const tags = replaceInStringArray(f.semanticTags, rep.find, rep.replace);
      if (t.changed || s.changed || c.changed || tags.changed) {
        fileHits += 1;
        return {
          ...f,
          title: t.value,
          summary: s.value,
          topicCluster: c.value,
          semanticTags: tags.value,
        };
      }
      return f;
    });

    nextEntities = nextEntities.map((e) => {
      const n = replaceTextSafely(e.name, rep.find, rep.replace);
      const r = replaceTextSafely(e.roleOrSector, rep.find, rep.replace);
      const notes = replaceTextSafely(e.notes, rep.find, rep.replace);
      const aliases = replaceInStringArray(e.aliases, rep.find, rep.replace);
      const tags = replaceInStringArray(e.semanticTags, rep.find, rep.replace);
      if (n.changed || r.changed || notes.changed || aliases.changed || tags.changed) {
        entityHits += 1;
        return {
          ...e,
          name: n.value,
          roleOrSector: r.value,
          notes: notes.value,
          aliases: aliases.value,
          semanticTags: tags.value,
        };
      }
      return e;
    });

    // Deduplicate entities if renaming merged two records with the same name
    const mergedByName = new Map<string, EntityItem>();
    const idRemap = new Map<string, string>();
    for (const ent of nextEntities) {
      const key = ent.name.trim().toLowerCase();
      const existing = mergedByName.get(key);
      if (!existing) {
        mergedByName.set(key, ent);
      } else {
        idRemap.set(ent.id, existing.id);
        mergedByName.set(key, {
          ...existing,
          roleOrSector: existing.roleOrSector || ent.roleOrSector,
          notes:
            ent.notes && !existing.notes.includes(ent.notes)
              ? [existing.notes, ent.notes].filter(Boolean).join('\n')
              : existing.notes,
          aliases: Array.from(new Set([...(existing.aliases || []), ...(ent.aliases || [])])),
          semanticTags: Array.from(
            new Set([...(existing.semanticTags || []), ...(ent.semanticTags || [])])
          ),
        });
      }
    }
    if (idRemap.size > 0) {
      hadDeletions = true;
      nextEntities = Array.from(mergedByName.values());
      nextRelations = nextRelations
        .map((rel) => ({
          ...rel,
          sourceId: idRemap.get(rel.sourceId) || rel.sourceId,
          targetId: idRemap.get(rel.targetId) || rel.targetId,
        }))
        .filter((rel) => rel.sourceId !== rel.targetId);
      nextBriefs = nextBriefs.map((b) =>
        b.linkedEntityIds
          ? {
              ...b,
              linkedEntityIds: Array.from(
                new Set(b.linkedEntityIds.map((id) => idRemap.get(id) || id))
              ),
            }
          : b
      );
      nextFiles = nextFiles.map((f) =>
        f.linkedEntityIds
          ? {
              ...f,
              linkedEntityIds: Array.from(
                new Set(f.linkedEntityIds.map((id) => idRemap.get(id) || id))
              ),
            }
          : f
      );
    }

    nextRelations = nextRelations.map((rel) => {
      const lbl = replaceTextSafely(rel.relationLabel, rep.find, rep.replace);
      const n = replaceTextSafely(rel.notes, rep.find, rep.replace);
      if (lbl.changed || n.changed) {
        return { ...rel, relationLabel: lbl.value, notes: n.value };
      }
      return rel;
    });

    if (nextTopicSummaries) {
      const rebuilt: Record<string, string> = {};
      for (const [topic, summary] of Object.entries(nextTopicSummaries)) {
        const k = replaceTextSafely(topic, rep.find, rep.replace).value;
        const v = replaceTextSafely(summary, rep.find, rep.replace).value;
        rebuilt[k] = v;
      }
      nextTopicSummaries = rebuilt;
    }

    if (nextDreamInsights) {
      nextDreamInsights = nextDreamInsights.map(
        (line) => replaceTextSafely(line, rep.find, rep.replace).value
      );
    }

    nextEvents = nextEvents.map((ev) => {
      const t = replaceTextSafely(ev.title, rep.find, rep.replace);
      const loc = replaceTextSafely(ev.location, rep.find, rep.replace);
      const desc = replaceTextSafely(ev.description, rep.find, rep.replace);
      if (t.changed || loc.changed || desc.changed) {
        calHits += 1;
        const updatedEv: CalendarEvent = {
          ...ev,
          title: t.value,
          location: loc.value,
          description: desc.value,
        };
        calendarPatchMap.set(ev.id, updatedEv);
        return updatedEv;
      }
      return ev;
    });

    nextReminders = nextReminders.map((rem) => {
      const t = replaceTextSafely(rem.title, rep.find, rep.replace);
      const n = replaceTextSafely(rem.notes, rep.find, rep.replace);
      if (t.changed || n.changed) {
        remHits += 1;
        const updatedRem: ReminderItem = { ...rem, title: t.value, notes: n.value };
        reminderPatchMap.set(rem.id, updatedRem);
        return updatedRem;
      }
      return rem;
    });

    const parts = [
      briefHits ? `${briefHits} brief${briefHits > 1 ? 's' : ''}` : '',
      entityHits ? `${entityHits} contact${entityHits > 1 ? 's' : ''}` : '',
      fileHits ? `${fileHits} file${fileHits > 1 ? 's' : ''}` : '',
      calHits ? `${calHits} calendar event${calHits > 1 ? 's' : ''}` : '',
      remHits ? `${remHits} reminder${remHits > 1 ? 's' : ''}` : '',
    ].filter(Boolean);

    if (parts.length > 0) {
      appliedChanges.push(`Replaced "${rep.find}" → "${rep.replace}" (${parts.join(', ')})`);
    }
  }

  // 2. Targeted Knowledge Base Brief updates / deletes
  for (const upd of params.briefUpdates) {
    const idx = findByIdOrText(
      nextBriefs,
      upd.briefId,
      upd.matchTitle,
      (b) => b.id,
      (b) => b.title
    );
    if (idx < 0) continue;
    const target = nextBriefs[idx];
    if (upd.action === 'delete') {
      nextBriefs.splice(idx, 1);
      hadDeletions = true;
      appliedChanges.push(`Deleted brief: ${target.title}`);
    } else {
      const updated = {
        ...target,
        title: upd.title ?? target.title,
        summary: upd.summary ?? target.summary,
        category: upd.category ?? target.category,
        pinned: upd.pinned ?? target.pinned,
        topicCluster: upd.topicCluster ?? target.topicCluster,
      };
      nextBriefs[idx] = updated;
      appliedChanges.push(`Updated brief: ${updated.title}`);
    }
  }

  // 3. Targeted Entity updates / deletes
  for (const upd of params.entityUpdates) {
    const idx = findByIdOrText(
      nextEntities,
      upd.entityId,
      upd.matchName,
      (e) => e.id,
      (e) => e.name
    );
    if (idx < 0) continue;
    const target = nextEntities[idx];
    if (upd.action === 'delete') {
      nextEntities.splice(idx, 1);
      nextRelations = nextRelations.filter(
        (r) => r.sourceId !== target.id && r.targetId !== target.id
      );
      nextBriefs = nextBriefs.map((b) =>
        b.linkedEntityIds
          ? { ...b, linkedEntityIds: b.linkedEntityIds.filter((id) => id !== target.id) }
          : b
      );
      hadDeletions = true;
      appliedChanges.push(`Deleted contact: ${target.name}`);
    } else {
      const updated: EntityItem = {
        ...target,
        name: upd.name ?? target.name,
        kind: upd.kind ?? target.kind,
        roleOrSector: upd.roleOrSector ?? target.roleOrSector,
        notes: upd.notes ?? target.notes,
        externalUrl:
          upd.externalUrl !== undefined ? safeHttpUrl(upd.externalUrl) : target.externalUrl,
      };
      nextEntities[idx] = updated;
      appliedChanges.push(`Updated contact: ${updated.name}`);
    }
  }

  // 4. Targeted or Batch Calendar ("Diary") event updates / deletes
  const normalizeHhMm = (val?: string) => {
    const s = (val || '').trim();
    if (/^\d{2}:\d{2}$/.test(s)) return s;
    const m = s.match(/^(\d{2})(\d{2})$/);
    return m ? `${m[1]}:${m[2]}` : '';
  };

  for (const upd of params.calendarUpdates) {
    const needle = (upd.matchTitle || '').trim().toLowerCase();
    const filterTime = normalizeHhMm(upd.matchStartTime);
    const matchesTime = (ev: CalendarEvent) => !filterTime || ev.startTime === filterTime;

    let targetIndices: number[] = [];
    if (upd.eventId) {
      const idx = nextEvents.findIndex((e) => e.id === upd.eventId);
      if (idx >= 0) targetIndices = [idx];
    }
    if (targetIndices.length === 0) {
      if (upd.matchAll) {
        // Support comma/pipe-separated keywords or single keyword
        const keywords = needle
          ? needle
              .split(/[,|/]/)
              .map((k) => k.trim())
              .filter(Boolean)
          : [];
        targetIndices = nextEvents
          .map((e, i) => ({ e, i }))
          .filter(({ e }) => {
            if (!matchesTime(e)) return false;
            if (keywords.length === 0) return true;
            const hay = `${e.title} ${e.location} ${e.description}`.toLowerCase();
            return keywords.some((kw) => {
              if (kw === 'concert' || kw === 'concerts') {
                return hay.includes('concert') || hay.includes('演唱') || hay.includes('音樂會');
              }
              return hay.includes(kw);
            });
          })
          .map(({ i }) => i);
      } else {
        const idx = findByIdOrText(
          nextEvents,
          '',
          upd.matchTitle,
          (e) => e.id,
          (e) => e.title
        );
        if (idx >= 0 && matchesTime(nextEvents[idx])) targetIndices = [idx];
      }
    }

    if (targetIndices.length === 0) {
      unmatchedWarnings.push(
        `No matching calendar event found for "${upd.matchTitle || upd.eventId || filterTime}".`
      );
      continue;
    }

    if (upd.action === 'delete') {
      // Delete in descending index order so splices don't shift indices
      for (const idx of [...targetIndices].sort((a, b) => b - a)) {
        const target = nextEvents[idx];
        nextEvents.splice(idx, 1);
        calendarPatchMap.delete(target.id);
        calendarDeleteSet.add(target.id);
        const label = `Deleted calendar event: ${target.title}`;
        appliedChanges.push(label);
        calendarChangeLabels[target.id] = label;
      }
    } else {
      for (const idx of targetIndices) {
        const target = nextEvents[idx];
        const nextIsAllDay =
          upd.isAllDay === true
            ? true
            : upd.isAllDay === false
              ? false
              : upd.startTime === ''
                ? true
                : upd.startTime
                  ? false
                  : target.isAllDay;
        const nextStartTime = nextIsAllDay ? '' : (upd.startTime ?? target.startTime);
        const nextEndTime = nextIsAllDay ? '' : (upd.endTime ?? target.endTime);

        const updated: CalendarEvent = {
          ...target,
          title: upd.title ?? target.title,
          dateKey: upd.dateKey ?? target.dateKey,
          startTime: nextStartTime,
          endTime: nextEndTime,
          isAllDay: nextIsAllDay,
          location: upd.location ?? target.location,
          description: upd.notes ?? target.description,
        };

        const changed =
          updated.title !== target.title ||
          updated.dateKey !== target.dateKey ||
          updated.startTime !== target.startTime ||
          updated.endTime !== target.endTime ||
          updated.isAllDay !== target.isAllDay ||
          updated.location !== target.location ||
          updated.description !== target.description;

        if (!changed) continue;

        nextEvents[idx] = updated;
        calendarPatchMap.set(updated.id, updated);
        const timeSuffix =
          updated.isAllDay && !target.isAllDay
            ? ' → All day'
            : !updated.isAllDay && updated.startTime !== target.startTime
              ? ` → ${updated.startTime}`
              : '';
        const label = `Updated calendar: ${updated.title}${timeSuffix}`;
        appliedChanges.push(label);
        calendarChangeLabels[updated.id] = label;
      }
    }
  }

  // 5. Targeted Reminder updates / completions / deletes
  for (const upd of params.reminderUpdates) {
    const idx = findByIdOrText(
      nextReminders,
      upd.reminderId,
      upd.matchTitle,
      (r) => r.id,
      (r) => r.title
    );
    if (idx < 0) continue;
    const target = nextReminders[idx];
    if (upd.action === 'delete') {
      nextReminders.splice(idx, 1);
      reminderPatchMap.delete(target.id);
      reminderDeleteSet.add(target.id);
      appliedChanges.push(`Deleted reminder: ${target.title}`);
    } else {
      const isComplete = upd.action === 'complete';
      const updated: ReminderItem = {
        ...target,
        title: upd.title ?? target.title,
        notes: upd.notes ?? target.notes,
        dueDate: upd.dueDate ?? target.dueDate,
        dueTime: upd.dueTime ?? target.dueTime,
        urgency: upd.urgency ?? target.urgency,
        status: isComplete ? 'completed' : target.status,
        completedAt: isComplete ? new Date().toISOString() : target.completedAt,
      };
      nextReminders[idx] = updated;
      reminderPatchMap.set(updated.id, updated);
      appliedChanges.push(
        isComplete ? `Completed reminder: ${updated.title}` : `Updated reminder: ${updated.title}`
      );
    }
  }

  return {
    store: {
      ...params.store,
      briefs: nextBriefs,
      keptFiles: nextFiles,
      entities: nextEntities,
      entityRelations: nextRelations,
      topicSummaries: nextTopicSummaries,
      dreamInsights: nextDreamInsights,
    },
    events: nextEvents,
    reminders: nextReminders,
    calendarEventsToPatch: Array.from(calendarPatchMap.values()),
    calendarEventIdsToDelete: Array.from(calendarDeleteSet),
    remindersToPatch: Array.from(reminderPatchMap.values()),
    reminderIdsToDelete: Array.from(reminderDeleteSet),
    appliedChanges,
    unmatchedWarnings,
    calendarChangeLabels,
    hadDeletions,
  };
}
