export type KnowledgeCategory =
  | 'vip_access'
  | 'perimeter'
  | 'vendor'
  | 'incident'
  | 'briefing'
  | 'general';

export type ReminderUrgency = 'urgent' | 'high' | 'normal';
export type ReminderStatus = 'needsAction' | 'completed';
export type EntityKind = 'person' | 'corporation';

export const IMPORTANCE_META: Record<
  ReminderUrgency,
  { label: string; shortLabel: string; badgeCls: string }
> = {
  urgent: {
    label: 'High Importance',
    shortLabel: 'High',
    badgeCls: 'bg-rose-50 border-rose-200 text-rose-700',
  },
  high: {
    label: 'Medium Importance',
    shortLabel: 'Medium',
    badgeCls: 'bg-amber-50 border-amber-200 text-amber-800',
  },
  normal: {
    label: 'Low Importance',
    shortLabel: 'Low',
    badgeCls: 'bg-slate-100 border-slate-200 text-slate-600',
  },
};

export interface CalendarEvent {
  id: string;
  title: string;
  dateKey: string; // YYYY-MM-DD in local time
  startTime: string; // HH:MM or '' for all-day
  endTime: string; // HH:MM or ''
  isAllDay: boolean;
  location: string;
  description: string;
  attendees: string[];
  htmlLink: string;
  addedByMes: boolean;
}

export interface ReminderItem {
  id: string;
  title: string;
  notes: string;
  dueDate: string; // YYYY-MM-DD or ''
  dueTime: string; // HH:MM or ''
  urgency: ReminderUrgency;
  status: ReminderStatus;
  completedAt: string;
  source: 'google_tasks' | 'local';
  createdAt: string;
}

export interface KnowledgeBrief {
  id: string;
  title: string;
  summary: string;
  category: KnowledgeCategory;
  pinned: boolean;
  sourceLabel: string;
  createdAt: string;
  // Non-destructive Dream / organization metadata (ground note text stays untouched)
  topicCluster?: string;
  semanticTags?: string[];
  linkedEntityIds?: string[];
}

export interface KeptFile {
  id: string;
  kind: 'file' | 'link';
  title: string;
  summary: string;
  url: string;
  driveFileId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  contentExcerpt: string;
  category: KnowledgeCategory;
  pinned: boolean;
  createdAt: string;
  // Non-destructive Dream / organization metadata
  topicCluster?: string;
  semanticTags?: string[];
  linkedEntityIds?: string[];
}

export interface EntityItem {
  id: string;
  kind: EntityKind;
  name: string;
  roleOrSector: string;
  notes: string;
  externalUrl: string;
  createdAt: string;
  aliases?: string[];
  semanticTags?: string[];
}

export interface EntityRelation {
  id: string;
  sourceId: string;
  targetId: string;
  relationLabel: string;
  notes: string;
  createdAt: string;
}

export interface ProposedCalendarEvent {
  id: string;
  title: string;
  dateKey: string;
  startTime: string;
  endTime: string;
  location: string;
  attendees: string;
  notes: string;
  status: 'pending' | 'added' | 'dismissed';
  calendarEventId?: string;
  htmlLink?: string;
}

export interface ProposedReminder {
  id: string;
  title: string;
  notes: string;
  dueDate: string;
  dueTime: string;
  urgency: ReminderUrgency;
  status: 'pending' | 'added' | 'dismissed';
  taskId?: string;
}

export interface ChatAttachmentMeta {
  fileName: string;
  mimeType: string;
  fileSize: number;
  driveFileId?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'mes';
  text: string;
  attachment?: ChatAttachmentMeta;
  createdAt: string;
  calendarProposals?: ProposedCalendarEvent[];
  reminderProposals?: ProposedReminder[];
  savedBriefTitles?: string[];
  savedEntityNames?: string[];
  savedFileName?: string;
  appliedChanges?: string[];
  citations?: string[];
}

export interface DreamBriefMetadata {
  id: string;
  topicCluster: string;
  semanticTags: string[];
  linkedEntityIds: string[];
}

export interface DreamFileMetadata {
  id: string;
  topicCluster: string;
  semanticTags: string[];
  linkedEntityIds: string[];
}

export interface DreamEntityMetadata {
  id: string;
  aliases: string[];
  semanticTags: string[];
}

export interface DreamNewEntity {
  name: string;
  kind: EntityKind;
  roleOrSector: string;
  notes: string;
  aliases: string[];
  semanticTags: string[];
}

export interface DreamNewRelation {
  sourceName: string;
  targetName: string;
  relationLabel: string;
  notes: string;
}

export interface DreamProposal {
  generatedAt: string;
  summaryLine: string;
  briefUpdates: DreamBriefMetadata[];
  fileUpdates: DreamFileMetadata[];
  entityUpdates: DreamEntityMetadata[];
  newEntities: DreamNewEntity[];
  newRelations: DreamNewRelation[];
  topicSummaries: Record<string, string>;
  insights: string[];
}

export interface KnowledgeBaseStore {
  version: number;
  updatedAt: string;
  briefs: KnowledgeBrief[];
  keptFiles: KeptFile[];
  entities: EntityItem[];
  entityRelations: EntityRelation[];
  messages: ChatMessage[];
  // Non-destructive Dream intelligence layer
  topicSummaries?: Record<string, string>;
  dreamInsights?: string[];
  lastDreamAt?: string;
  dreamInsightsDismissedAt?: string;
}

export interface GoogleUserProfile {
  email: string;
  name: string;
  picture?: string;
}

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function safeHttpUrl(value: string): string {
  const s = (value || '').trim().slice(0, 500);
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString().slice(0, 500);
    }
    return '';
  } catch {
    return '';
  }
}

export function todayDateKey(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addMonthsDateKey(months: number): string {
  const now = new Date();
  const targetMonth = now.getMonth() + months;
  const target = new Date(now.getFullYear(), targetMonth, 1, 12, 0, 0);
  const lastDayOfTargetMonth = new Date(
    target.getFullYear(),
    target.getMonth() + 1,
    0,
    12,
    0,
    0
  ).getDate();
  target.setDate(Math.min(now.getDate(), lastDayOfTargetMonth));
  return formatLocalDateKey(target);
}

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatLocalTime(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function formatFriendlyDate(dateKey: string): string {
  if (!dateKey) return 'No date';
  const today = todayDateKey(0);
  const tomorrow = todayDateKey(1);
  if (dateKey === today) return 'Today';
  if (dateKey === tomorrow) return 'Tomorrow';
  const parsed = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  return parsed.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

export function downloadKnowledgeBaseBackup(
  store: KnowledgeBaseStore,
  reminders: ReminderItem[],
  events: CalendarEvent[]
) {
  const payload = {
    exportedAt: new Date().toISOString(),
    knowledgeBase: store,
    remindersSnapshot: reminders,
    calendarSnapshot: events,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mes-backup-${todayDateKey()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
