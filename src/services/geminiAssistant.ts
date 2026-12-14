import { GoogleGenAI, Type } from '@google/genai';
import {
  makeId,
  todayDateKey,
  type CalendarEvent,
  type KnowledgeBaseStore,
  type KnowledgeCategory,
  type ProposedCalendarEvent,
  type ProposedReminder,
  type ReminderItem,
  type ReminderUrgency,
} from '../types/mes';

export const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest';

const MAX_INLINE_BYTES = 18 * 1024 * 1024;
const TEXT_MIME_PREFIXES = ['text/'];
const TEXT_EXT_RE = /\.(txt|md|markdown|csv|json|log|tsv|yml|yaml)$/i;
const INLINE_MIME_ALLOWLIST = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export interface AssistantExtractedBrief {
  title: string;
  summary: string;
  category: KnowledgeCategory;
  pinned: boolean;
}

export interface AssistantExtractedLink {
  title: string;
  url: string;
  summary: string;
  category: KnowledgeCategory;
}

export interface AssistantExtractedEntity {
  name: string;
  kind: 'person' | 'corporation';
  roleOrSector: string;
  notes: string;
  externalUrl: string;
}

export interface AssistantExtractedRelation {
  sourceName: string;
  targetName: string;
  relationLabel: string;
  notes: string;
}

export interface AssistantProcessResult {
  reply: string;
  citations: string[];
  calendarProposals: ProposedCalendarEvent[];
  reminderProposals: ProposedReminder[];
  briefs: AssistantExtractedBrief[];
  links: AssistantExtractedLink[];
  entities: AssistantExtractedEntity[];
  entityRelations: AssistantExtractedRelation[];
  fileSummary: string;
  fileCategory: KnowledgeCategory;
  fileExcerpt: string;
}

const VALID_CATEGORIES = new Set<KnowledgeCategory>([
  'vip_access',
  'perimeter',
  'vendor',
  'incident',
  'briefing',
  'general',
]);

function normalizeCategory(val?: string): KnowledgeCategory {
  if (val && VALID_CATEGORIES.has(val as KnowledgeCategory)) {
    return val as KnowledgeCategory;
  }
  return 'general';
}

function normalizeUrgency(val?: string): ReminderUrgency {
  if (val === 'urgent' || val === 'high' || val === 'normal') return val;
  return 'normal';
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING },
    citations: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    fileSummary: { type: Type.STRING },
    fileCategory: {
      type: Type.STRING,
      enum: ['vip_access', 'perimeter', 'vendor', 'incident', 'briefing', 'general'],
    },
    calendarProposals: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          dateKey: { type: Type.STRING },
          startTime: { type: Type.STRING },
          endTime: { type: Type.STRING },
          location: { type: Type.STRING },
          attendees: { type: Type.STRING },
          notes: { type: Type.STRING },
        },
        required: ['title', 'dateKey'],
      },
    },
    reminderProposals: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          notes: { type: Type.STRING },
          dueDate: { type: Type.STRING },
          dueTime: { type: Type.STRING },
          urgency: { type: Type.STRING, enum: ['urgent', 'high', 'normal'] },
        },
        required: ['title'],
      },
    },
    briefs: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: ['vip_access', 'perimeter', 'vendor', 'incident', 'briefing', 'general'],
          },
          pinned: { type: Type.BOOLEAN },
        },
        required: ['title', 'summary'],
      },
    },
    links: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          url: { type: Type.STRING },
          summary: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: ['vip_access', 'perimeter', 'vendor', 'incident', 'briefing', 'general'],
          },
        },
        required: ['title', 'url'],
      },
    },
    entities: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          kind: { type: Type.STRING, enum: ['person', 'corporation'] },
          roleOrSector: { type: Type.STRING },
          notes: { type: Type.STRING },
          externalUrl: { type: Type.STRING },
        },
        required: ['name', 'kind'],
      },
    },
    entityRelations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          sourceName: { type: Type.STRING },
          targetName: { type: Type.STRING },
          relationLabel: { type: Type.STRING },
          notes: { type: Type.STRING },
        },
        required: ['sourceName', 'targetName', 'relationLabel'],
      },
    },
  },
  required: [
    'reply',
    'citations',
    'calendarProposals',
    'reminderProposals',
    'briefs',
    'links',
    'entities',
    'entityRelations',
  ],
};

function buildContextDigest(
  store: KnowledgeBaseStore,
  events: CalendarEvent[],
  reminders: ReminderItem[]
): string {
  const today = todayDateKey(0);
  const upcomingEvents = events
    .slice(0, 15)
    .map(
      (e) =>
        `- ${e.dateKey} ${e.isAllDay ? 'All day' : `${e.startTime}-${e.endTime}`}: ${e.title}${e.location ? ` (${e.location})` : ''}`
    )
    .join('\n');

  const openReminders = reminders
    .filter((r) => r.status !== 'completed')
    .slice(0, 20)
    .map(
      (r) =>
        `- [${r.urgency}] ${r.title}${r.dueDate ? ` (due ${r.dueDate}${r.dueTime ? ` ${r.dueTime}` : ''})` : ''}`
    )
    .join('\n');

  const briefs = store.briefs
    .slice(0, 30)
    .map((b) => `- [${b.category}] ${b.title}: ${b.summary.slice(0, 260)}`)
    .join('\n');

  const entities = store.entities
    .slice(0, 40)
    .map(
      (e) =>
        `- ${e.name} (${e.kind}${e.roleOrSector ? `, ${e.roleOrSector}` : ''}): ${e.notes.slice(0, 180)}`
    )
    .join('\n');

  const relations = store.entityRelations
    .slice(0, 40)
    .map((rel) => {
      const s = store.entities.find((e) => e.id === rel.sourceId)?.name || rel.sourceId;
      const t = store.entities.find((e) => e.id === rel.targetId)?.name || rel.targetId;
      return `- ${s} — ${rel.relationLabel} → ${t}`;
    })
    .join('\n');

  const files = store.keptFiles
    .slice(0, 25)
    .map(
      (f) =>
        `- ${f.title}${f.fileName ? ` (${f.fileName})` : ''}: ${f.summary.slice(0, 220)}`
    )
    .join('\n');

  return [
    `Current local date: ${today} (${new Date().toLocaleDateString([], { weekday: 'long' })})`,
    `Local timezone: ${Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'}`,
    '',
    '### Upcoming Google Calendar Events',
    upcomingEvents || '(none)',
    '',
    '### Active Reminders',
    openReminders || '(none)',
    '',
    '### Knowledge Base Briefs',
    briefs || '(none)',
    '',
    '### People & Organizations',
    entities || '(none)',
    relations ? `\nRelationships:\n${relations}` : '',
    '',
    '### Kept Files & Links',
    files || '(none)',
  ].join('\n');
}

export async function processMessageWithGemini(params: {
  apiKey: string;
  model?: string;
  userText: string;
  file?: File | null;
  store: KnowledgeBaseStore;
  events: CalendarEvent[];
  reminders: ReminderItem[];
}): Promise<AssistantProcessResult> {
  const { apiKey, userText, file, store, events, reminders } = params;
  const model = (params.model || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
  const today = todayDateKey(0);

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });

  const instructions = [
    'You are Mes, a sharp, calm executive personal assistant for a Manager (Event Security).',
    'The user talks to you like texting a trusted assistant: they may send messy field notes, schedule updates, reminders, files to keep, OR ask questions about their schedule, reminders, contacts, and Knowledge Base.',
    '',
    'Rules:',
    '1. If the user is ASKING a question (e.g. "what channel...", "who is...", "what is on my schedule..."), answer concisely and accurately in `reply` using the provided context, list referenced item titles in `citations`, and leave `calendarProposals`, `reminderProposals`, `briefs`, `links`, `entities`, and `entityRelations` EMPTY.',
    '2. If the user is SHARING a note, update, instruction, or file:',
    '   - Write a warm, concise 1–2 sentence executive confirmation in `reply` summarizing what you organized.',
    '   - Extract any scheduled meeting/briefing/walkthrough/call into `calendarProposals` (dateKey YYYY-MM-DD resolving relative dates like "today"/"tomorrow" using the current local date, startTime HH:MM 24h, endTime HH:MM defaulting to +45m if unspecified, location, attendees, notes).',
    '   - Extract any action item, follow-up, or reminder into `reminderProposals` (title, notes, dueDate YYYY-MM-DD, dueTime HH:MM if mentioned, urgency urgent|high|normal).',
    '   - Cleanse operational facts, protocols, decisions, or reference memos into concise `briefs` for the Knowledge Base (do NOT create redundant briefs for trivial one-line reminders unless there is durable reference knowledge).',
    '   - Extract distinct people and organizations into `entities` and explicit links between them into `entityRelations`.',
    '   - Extract any http/https URLs into `links`.',
    '   - If a file is attached, provide a clean 1–2 sentence `fileSummary` and `fileCategory`.',
    '3. Never invent facts, times, or contacts not present in the message, file, or context.',
    '',
    '--- CURRENT WORKSPACE CONTEXT ---',
    buildContextDigest(store, events, reminders),
  ].join('\n');

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: instructions },
    {
      text: userText.trim()
        ? `User message:\n${userText.trim()}`
        : `User attached a file to process and keep: "${file?.name || 'attachment'}"`,
    },
  ];

  let fileExcerpt = '';
  if (file) {
    const isText =
      TEXT_MIME_PREFIXES.some((p) => (file.type || '').startsWith(p)) ||
      TEXT_EXT_RE.test(file.name);

    if (isText) {
      const text = await file.text();
      fileExcerpt = text.slice(0, 4000);
      parts.push({
        text: `Attached text file "${file.name}":\n${text.slice(0, 24000)}`,
      });
    } else if (
      file.size <= MAX_INLINE_BYTES &&
      INLINE_MIME_ALLOWLIST.has(file.type || '')
    ) {
      const buf = await file.arrayBuffer();
      parts.push({
        inlineData: {
          mimeType: file.type,
          data: arrayBufferToBase64(buf),
        },
      });
    } else {
      parts.push({
        text: `Attached binary file metadata: name="${file.name}", type="${file.type || 'application/octet-stream'}", size=${file.size} bytes.`,
      });
    }
  }

  const response = await ai.models.generateContent({
    model,
    contents: [{ role: 'user', parts }],
    config: {
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  });

  const raw = JSON.parse(response.text || '{}') as Record<string, unknown>;

  const rawCal = Array.isArray(raw.calendarProposals) ? raw.calendarProposals : [];
  const calendarProposals: ProposedCalendarEvent[] = rawCal
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((c) => ({
      id: makeId('calprop'),
      title: String(c.title || '').trim().slice(0, 140),
      dateKey: /^\d{4}-\d{2}-\d{2}$/.test(String(c.dateKey || ''))
        ? String(c.dateKey)
        : today,
      startTime: /^\d{2}:\d{2}$/.test(String(c.startTime || '')) ? String(c.startTime) : '09:00',
      endTime: /^\d{2}:\d{2}$/.test(String(c.endTime || '')) ? String(c.endTime) : '',
      location: String(c.location || '').trim().slice(0, 160),
      attendees: String(c.attendees || '').trim().slice(0, 240),
      notes: String(c.notes || '').trim().slice(0, 1200),
      status: 'pending' as const,
    }))
    .filter((c) => c.title.length >= 2);

  const rawRem = Array.isArray(raw.reminderProposals) ? raw.reminderProposals : [];
  const reminderProposals: ProposedReminder[] = rawRem
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((r) => ({
      id: makeId('remprop'),
      title: String(r.title || '').trim().slice(0, 160),
      notes: String(r.notes || '').trim().slice(0, 1000),
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(r.dueDate || '')) ? String(r.dueDate) : today,
      dueTime: /^\d{2}:\d{2}$/.test(String(r.dueTime || '')) ? String(r.dueTime) : '',
      urgency: normalizeUrgency(String(r.urgency || 'normal')),
      status: 'pending' as const,
    }))
    .filter((r) => r.title.length >= 2);

  const rawBriefs = Array.isArray(raw.briefs) ? raw.briefs : [];
  const briefs: AssistantExtractedBrief[] = rawBriefs
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((b) => ({
      title: String(b.title || '').trim().slice(0, 140),
      summary: String(b.summary || '').trim().slice(0, 2400),
      category: normalizeCategory(String(b.category || 'general')),
      pinned: Boolean(b.pinned),
    }))
    .filter((b) => b.title.length >= 2 && b.summary.length >= 2);

  const rawLinks = Array.isArray(raw.links) ? raw.links : [];
  const links: AssistantExtractedLink[] = rawLinks
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((l) => ({
      title: String(l.title || '').trim().slice(0, 140),
      url: String(l.url || '').trim().slice(0, 500),
      summary: String(l.summary || '').trim().slice(0, 1000),
      category: normalizeCategory(String(l.category || 'general')),
    }))
    .filter((l) => /^https?:\/\//i.test(l.url));

  const rawEntities = Array.isArray(raw.entities) ? raw.entities : [];
  const entities: AssistantExtractedEntity[] = rawEntities
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((e) => ({
      name: String(e.name || '').trim().slice(0, 120),
      kind: e.kind === 'corporation' ? ('corporation' as const) : ('person' as const),
      roleOrSector: String(e.roleOrSector || '').trim().slice(0, 140),
      notes: String(e.notes || '').trim().slice(0, 1200),
      externalUrl: String(e.externalUrl || '').trim().slice(0, 500),
    }))
    .filter((e) => e.name.length >= 2);

  const rawRels = Array.isArray(raw.entityRelations) ? raw.entityRelations : [];
  const entityRelations: AssistantExtractedRelation[] = rawRels
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((r) => ({
      sourceName: String(r.sourceName || '').trim().slice(0, 120),
      targetName: String(r.targetName || '').trim().slice(0, 120),
      relationLabel: String(r.relationLabel || '').trim().slice(0, 60),
      notes: String(r.notes || '').trim().slice(0, 240),
    }))
    .filter((r) => r.sourceName.length >= 2 && r.targetName.length >= 2 && r.relationLabel.length >= 2);

  const citations = Array.isArray(raw.citations)
    ? raw.citations.map((c) => String(c || '').trim()).filter(Boolean)
    : [];

  return {
    reply:
      String(raw.reply || '').trim() ||
      'Got it — I processed your message and updated your desk.',
    citations,
    calendarProposals,
    reminderProposals,
    briefs,
    links,
    entities,
    entityRelations,
    fileSummary: String(raw.fileSummary || '').trim().slice(0, 1000),
    fileCategory: normalizeCategory(String(raw.fileCategory || 'general')),
    fileExcerpt,
  };
}

/**
 * Local fallback parser used when the user explores Mes in Demo / Preview Mode
 * before adding a Gemini API key.
 */
export async function processMessageInDemoMode(params: {
  userText: string;
  file?: File | null;
  store: KnowledgeBaseStore;
}): Promise<AssistantProcessResult> {
  const { userText, file, store } = params;
  const text = userText.trim();
  const lower = text.toLowerCase();
  const today = todayDateKey(0);
  const tomorrow = todayDateKey(1);

  let fileExcerpt = '';
  if (file && (file.type.startsWith('text/') || TEXT_EXT_RE.test(file.name))) {
    fileExcerpt = (await file.text()).slice(0, 4000);
  }

  // Question lookup in demo mode
  if (text.endsWith('?') || /^(who|what|when|where)\b/i.test(text)) {
    const tokens = lower.split(/\W+/).filter((t) => t.length > 2);
    const matchingBrief = store.briefs.find((b) =>
      tokens.some((t) => `${b.title} ${b.summary}`.toLowerCase().includes(t))
    );
    const matchingEntity = store.entities.find((e) =>
      tokens.some((t) => `${e.name} ${e.roleOrSector} ${e.notes}`.toLowerCase().includes(t))
    );

    if (matchingEntity) {
      return {
        reply: `${matchingEntity.name} (${matchingEntity.roleOrSector || matchingEntity.kind}): ${matchingEntity.notes}`,
        citations: [matchingEntity.name],
        calendarProposals: [],
        reminderProposals: [],
        briefs: [],
        links: [],
        entities: [],
        entityRelations: [],
        fileSummary: '',
        fileCategory: 'general',
        fileExcerpt,
      };
    }
    if (matchingBrief) {
      return {
        reply: `${matchingBrief.title}: ${matchingBrief.summary}`,
        citations: [matchingBrief.title],
        calendarProposals: [],
        reminderProposals: [],
        briefs: [],
        links: [],
        entities: [],
        entityRelations: [],
        fileSummary: '',
        fileCategory: 'general',
        fileExcerpt,
      };
    }
    return {
      reply:
        'Demo mode found no exact match for that question. Connect your Gemini API key in Settings for full AI Q&A across your Knowledge Base, Calendar, and files.',
      citations: [],
      calendarProposals: [],
      reminderProposals: [],
      briefs: [],
      links: [],
      entities: [],
      entityRelations: [],
      fileSummary: '',
      fileCategory: 'general',
      fileExcerpt,
    };
  }

  const timeMatch = text.match(/\b(\d{1,2}:\d{2})\b/);
  const parsedTime = timeMatch
    ? timeMatch[1].padStart(5, '0')
    : '';
  const targetDate = lower.includes('tomorrow') ? tomorrow : today;

  const calendarProposals: ProposedCalendarEvent[] = [];
  const reminderProposals: ProposedReminder[] = [];
  const briefs: AssistantExtractedBrief[] = [];

  if (/\b(meet|meeting|briefing|call|schedule|walkthrough|debrief|rehearsal)\b/i.test(text)) {
    calendarProposals.push({
      id: makeId('calprop'),
      title: text.replace(/^(schedule|add)\s+/i, '').slice(0, 72) || 'Scheduled Briefing',
      dateKey: targetDate,
      startTime: parsedTime || '14:00',
      endTime: '',
      location: '',
      attendees: '',
      notes: text,
      status: 'pending',
    });
  }

  if (/\b(remind|reminder|check|confirm|verify|follow\s*up|send)\b/i.test(text)) {
    reminderProposals.push({
      id: makeId('remprop'),
      title: text.replace(/^remind me\s*(tomorrow\s*)?(today\s*)?(at\s*\d{1,2}:\d{2}\s*)?(to\s*)?/i, '').slice(0, 90) || text,
      notes: '',
      dueDate: targetDate,
      dueTime: parsedTime,
      urgency: /\b(urgent|asap|critical)\b/i.test(text) ? 'urgent' : 'high',
      status: 'pending',
    });
  }

  if (!file && calendarProposals.length === 0 && reminderProposals.length === 0 && text) {
    briefs.push({
      title: text.slice(0, 64),
      summary: text,
      category: 'general',
      pinned: false,
    });
  }

  return {
    reply: file
      ? `Kept "${file.name}" in preview mode${calendarProposals.length || reminderProposals.length ? ' and prepared action cards below' : ''}. Connect Google + Gemini in Settings to store files privately in Google Drive.`
      : calendarProposals.length || reminderProposals.length
        ? 'Got it — review and confirm the proposed actions below (Demo Mode; connect Google + Gemini in Settings for live sync).'
        : 'Filed to your Knowledge Base (Demo Mode; connect Google + Gemini in Settings for full AI cleansing and private Drive storage).',
    citations: [],
    calendarProposals,
    reminderProposals,
    briefs,
    links: [],
    entities: [],
    entityRelations: [],
    fileSummary: text || (file ? `Uploaded ${file.name} for safekeeping.` : ''),
    fileCategory: 'general',
    fileExcerpt,
  };
}
