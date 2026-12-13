export type TaskPriority = 'critical' | 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'in_progress' | 'blocked' | 'completed';
export type MeetingStatus = 'scheduled' | 'completed' | 'cancelled';

export type IntelCategory =
  | 'vip_access'
  | 'perimeter'
  | 'vendor'
  | 'incident'
  | 'briefing'
  | 'general';
export type IntelUrgency = 'urgent' | 'attention' | 'routine';

export type VaultItemKind = 'link' | 'file';
export type EntityKind = 'person' | 'corporation';

export interface TaskItem {
  id: string;
  title: string;
  details: string;
  priority: TaskPriority;
  status: TaskStatus;
  venueZone: string;
  assignee: string;
  dueDate: string;
  dueTime: string;
  createdAt: string;
}

export interface MeetingItem {
  id: string;
  title: string;
  dateKey: string;
  startTime: string;
  endTime: string;
  location: string;
  participants: string;
  agenda: string;
  status: MeetingStatus;
  createdAt: string;
}

export interface IntelLogItem {
  id: string;
  headline: string;
  summary: string;
  category: IntelCategory;
  urgency: IntelUrgency;
  source: string;
  pinned: boolean;
  createdAt: string;
}

export interface VaultItem {
  id: string;
  kind: VaultItemKind;
  title: string;
  summary: string;
  url: string;
  originalPath: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  contentExcerpt: string;
  category: IntelCategory;
  pinned: boolean;
  sourceDropFile: string;
  createdAt: string;
}

export interface EntityItem {
  id: string;
  kind: EntityKind;
  name: string;
  roleOrSector: string;
  notes: string;
  externalUrl: string;
  createdAt: string;
}

export interface EntityRelation {
  id: string;
  sourceId: string;
  targetId: string;
  relationLabel: string;
  notes: string;
  createdAt: string;
}

export interface InboxHistoryItem {
  id: string;
  sourceFile: string;
  processedAt: string;
  summary: string;
  extractedCounts: {
    tasks: number;
    meetings: number;
    intelLogs: number;
    links: number;
    entities: number;
  };
}

export interface MesStore {
  version: number;
  updatedAt: string;
  lastProcessedAt: string;
  tasks: TaskItem[];
  meetings: MeetingItem[];
  intelLogs: IntelLogItem[];
  vaultItems: VaultItem[];
  entities: EntityItem[];
  entityRelations: EntityRelation[];
  inboxHistory: InboxHistoryItem[];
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

/**
 * Ensures relative asset paths under originals/ cannot traverse directories or inject schemes.
 */
export function safeOriginalAssetUrl(originalPath: string): string {
  const clean = (originalPath || '').trim().replace(/^\/+/, '');
  if (!clean || clean.includes('..') || !clean.startsWith('originals/')) {
    return '';
  }
  return `./${clean}`;
}

export function todayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeGitHubRepoUrl(raw: string): string {
  const safe = safeHttpUrl(raw);
  if (!safe) return '';
  try {
    const u = new URL(safe);
    if (u.hostname !== 'github.com' && u.hostname !== 'www.github.com') {
      return '';
    }
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return '';
    return `https://github.com/${parts[0]}/${parts[1]}`;
  } catch {
    return '';
  }
}

export function detectGitHubRepoUrl(savedUrl: string): string {
  const savedClean = normalizeGitHubRepoUrl(savedUrl);
  if (savedClean) return savedClean;

  const envUrl = normalizeGitHubRepoUrl(
    (import.meta.env.VITE_GITHUB_REPO_URL as string | undefined) || ''
  );
  if (envUrl) return envUrl;

  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host.endsWith('.github.io')) {
      const owner = host.replace(/\.github\.io$/, '');
      const segments = window.location.pathname.split('/').filter(Boolean);
      const repo = segments[0] || `${owner}.github.io`;
      return `https://github.com/${owner}/${repo}`;
    }
  }

  return '';
}

export function buildGitHubLinks(repoUrl: string) {
  const clean = normalizeGitHubRepoUrl(repoUrl);
  if (!clean) {
    return {
      configured: false,
      repoUrl: '',
      uploadInboxUrl: 'https://github.com',
      newFileInboxUrl: 'https://github.com',
      actionsUrl: 'https://github.com',
    };
  }
  return {
    configured: true,
    repoUrl: clean,
    uploadInboxUrl: `${clean}/upload/main/inbox`,
    newFileInboxUrl: `${clean}/new/main/inbox`,
    actionsUrl: `${clean}/actions/workflows/cron-publish.yml`,
  };
}

export function buildGoogleCalendarUrl(params: {
  title: string;
  dateKey: string;
  startTime?: string;
  endTime?: string;
  details?: string;
  location?: string;
}): string {
  const dateCompact = params.dateKey.replace(/-/g, '');
  let datesParam: string;
  if (params.startTime && /^\d{2}:\d{2}$/.test(params.startTime)) {
    const startCompact = `${dateCompact}T${params.startTime.replace(':', '')}00`;
    const endRaw =
      params.endTime && /^\d{2}:\d{2}$/.test(params.endTime)
        ? params.endTime
        : params.startTime;
    const endCompact = `${dateCompact}T${endRaw.replace(':', '')}00`;
    datesParam = `${startCompact}/${endCompact}`;
  } else {
    datesParam = `${dateCompact}/${dateCompact}`;
  }

  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: params.title,
    dates: datesParam,
  });
  if (params.details) query.set('details', params.details);
  if (params.location) query.set('location', params.location);

  return `https://calendar.google.com/calendar/render?${query.toString()}`;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function downloadCalendarIcs(params: {
  id: string;
  title: string;
  dateKey: string;
  startTime?: string;
  endTime?: string;
  details?: string;
  location?: string;
}) {
  const dateCompact = params.dateKey.replace(/-/g, '');
  const hasTime = Boolean(params.startTime && /^\d{2}:\d{2}$/.test(params.startTime));
  const dtStart = hasTime
    ? `DTSTART:${dateCompact}T${params.startTime!.replace(':', '')}00`
    : `DTSTART;VALUE=DATE:${dateCompact}`;
  const endTime =
    params.endTime && /^\d{2}:\d{2}$/.test(params.endTime)
      ? params.endTime
      : params.startTime || '09:30';
  const dtEnd = hasTime
    ? `DTEND:${dateCompact}T${endTime.replace(':', '')}00`
    : `DTEND;VALUE=DATE:${dateCompact}`;

  const nowStamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mes Assistant//EN',
    'BEGIN:VEVENT',
    `UID:${params.id}@mes.local`,
    `DTSTAMP:${nowStamp}`,
    dtStart,
    dtEnd,
    `SUMMARY:${escapeIcsText(params.title)}`,
    params.location ? `LOCATION:${escapeIcsText(params.location)}` : '',
    params.details ? `DESCRIPTION:${escapeIcsText(params.details)}` : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  const blob = new Blob([lines.join('\r\n')], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${params.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'event'}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadStoreJsonBackup(store: MesStore) {
  const json = JSON.stringify(store, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mes-store-backup-${todayDateKey()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
