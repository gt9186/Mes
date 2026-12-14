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

export type AiProvider = 'deepseek' | 'openrouter' | 'groq' | 'gemini' | 'custom';

export interface AiProviderPreset {
  id: AiProvider;
  label: string;
  description: string;
  defaultBaseUrl: string;
  defaultModel: string;
  keyPlaceholder: string;
  keyHelpUrl: string;
}

export const AI_PROVIDER_PRESETS: Record<AiProvider, AiProviderPreset> = {
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek (Works in Hong Kong)',
    description: 'Fast, low-cost, great English & Traditional Chinese, direct browser CORS.',
    defaultBaseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-chat',
    keyPlaceholder: 'sk-...',
    keyHelpUrl: 'https://platform.deepseek.com/api_keys',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter (Free models · HK-friendly)',
    description: 'Access free and paid models (Llama, DeepSeek, Qwen, vision models) from HK.',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    keyPlaceholder: 'sk-or-v1-...',
    keyHelpUrl: 'https://openrouter.ai/keys',
  },
  groq: {
    id: 'groq',
    label: 'Groq (Free tier · Ultra-fast · HK-friendly)',
    description: 'High-speed free tier for Llama models with direct browser access.',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    keyPlaceholder: 'gsk_...',
    keyHelpUrl: 'https://console.groq.com/keys',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini (AI Studio)',
    description: 'Multimodal PDF & image reading (requires Gemini-supported region).',
    defaultBaseUrl: '',
    defaultModel: 'gemini-flash-latest',
    keyPlaceholder: 'AIzaSy...',
    keyHelpUrl: 'https://aistudio.google.com/apikey',
  },
  custom: {
    id: 'custom',
    label: 'Custom OpenAI-Compatible (Qwen / Ollama / etc.)',
    description: 'Any endpoint implementing POST /chat/completions.',
    defaultBaseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    keyPlaceholder: 'sk-...',
    keyHelpUrl: '',
  },
};

export const DEFAULT_AI_PROVIDER: AiProvider = 'deepseek';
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

export function sanitizeApiKey(raw: string): string {
  return (raw || '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();
}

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

const GEMINI_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING },
    citations: { type: Type.ARRAY, items: { type: Type.STRING } },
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

function buildSystemPrompt(
  store: KnowledgeBaseStore,
  events: CalendarEvent[],
  reminders: ReminderItem[],
  includeJsonSchemaText: boolean
): string {
  const lines = [
    'You are Mes, a sharp, calm executive personal assistant for a Manager (Event Security).',
    'The user talks to you like texting a trusted assistant: they may send messy field notes, schedule updates, reminders, files to keep, OR ask questions about their schedule, reminders, contacts, and Knowledge Base.',
    'Reply in the same language the user used (English or Traditional Chinese).',
    '',
    'Rules:',
    '1. If the user is ASKING a question (e.g. "what channel...", "who is...", "what is on my schedule..."), answer concisely and accurately in `reply` using the provided context, list referenced item titles in `citations`, and leave `calendarProposals`, `reminderProposals`, `briefs`, `links`, `entities`, and `entityRelations` as empty arrays [].',
    '2. If the user is SHARING a note, update, instruction, or file:',
    '   - Write a warm, concise 1–2 sentence executive confirmation in `reply` summarizing what you organized.',
    '   - Extract any scheduled meeting/briefing/walkthrough/call into `calendarProposals` (dateKey YYYY-MM-DD resolving relative dates like "today"/"tomorrow" using the current local date, startTime HH:MM 24h, endTime HH:MM defaulting to +45m if unspecified, location, attendees, notes).',
    '   - Extract any action item, follow-up, or reminder into `reminderProposals` (title, notes, dueDate YYYY-MM-DD, dueTime HH:MM if mentioned, urgency urgent|high|normal).',
    '   - Cleanse operational facts, protocols, decisions, or reference memos into concise `briefs` for the Knowledge Base. Format every `brief.summary`, `entity.notes`, and `fileSummary` as crisp bullet points (one short point per line starting with "- ", 2–5 bullets max) for fast executive scanning. Do NOT create redundant briefs for trivial one-line reminders unless there is durable reference knowledge.',
    '   - Extract distinct people and organizations into `entities` and explicit links between them into `entityRelations`.',
    '   - Extract any http/https URLs into `links`.',
    '   - If a file is attached, provide a clean 1–2 sentence `fileSummary` and `fileCategory`.',
    '3. Never invent facts, times, or contacts not present in the message, file, or context.',
  ];

  if (includeJsonSchemaText) {
    lines.push(
      '',
      'IMPORTANT: Respond ONLY with a valid JSON object matching this exact structure:',
      '{',
      '  "reply": "string",',
      '  "citations": ["string"],',
      '  "fileSummary": "string",',
      '  "fileCategory": "vip_access|perimeter|vendor|incident|briefing|general",',
      '  "calendarProposals": [{"title":"string","dateKey":"YYYY-MM-DD","startTime":"HH:MM","endTime":"HH:MM","location":"string","attendees":"string","notes":"string"}],',
      '  "reminderProposals": [{"title":"string","notes":"string","dueDate":"YYYY-MM-DD","dueTime":"HH:MM","urgency":"urgent|high|normal"}],',
      '  "briefs": [{"title":"string","summary":"string","category":"vip_access|perimeter|vendor|incident|briefing|general","pinned":false}],',
      '  "links": [{"title":"string","url":"https://...","summary":"string","category":"general"}],',
      '  "entities": [{"name":"string","kind":"person|corporation","roleOrSector":"string","notes":"string","externalUrl":""}],',
      '  "entityRelations": [{"sourceName":"string","targetName":"string","relationLabel":"string","notes":"string"}]',
      '}'
    );
  }

  lines.push('', '--- CURRENT WORKSPACE CONTEXT ---', buildContextDigest(store, events, reminders));
  return lines.join('\n');
}

function parseAiJson(rawText: string): Record<string, unknown> {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Attempt to extract first {...} block if extra prose surrounded JSON
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try {
        const sliced: unknown = JSON.parse(cleaned.slice(first, last + 1));
        if (sliced && typeof sliced === 'object') {
          return sliced as Record<string, unknown>;
        }
      } catch {
        // Fallback to plain reply below
      }
    }
  }
  return { reply: rawText.trim() };
}

function normalizeParsedResult(
  raw: Record<string, unknown>,
  today: string,
  fileExcerpt: string
): AssistantProcessResult {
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
    .filter(
      (r) => r.sourceName.length >= 2 && r.targetName.length >= 2 && r.relationLabel.length >= 2
    );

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

function buildChatCompletionsUrl(provider: AiProvider, customBaseUrl?: string): string {
  const preset = AI_PROVIDER_PRESETS[provider] || AI_PROVIDER_PRESETS.deepseek;
  const base = (customBaseUrl || preset.defaultBaseUrl).trim().replace(/\/+$/, '');
  if (base.endsWith('/chat/completions')) return base;
  return `${base}/chat/completions`;
}

export async function processMessageWithAi(params: {
  provider: AiProvider;
  apiKey: string;
  model?: string;
  baseUrl?: string;
  userText: string;
  file?: File | null;
  store: KnowledgeBaseStore;
  events: CalendarEvent[];
  reminders: ReminderItem[];
}): Promise<AssistantProcessResult> {
  const { provider, userText, file, store, events, reminders } = params;
  const apiKey = sanitizeApiKey(params.apiKey);
  const preset = AI_PROVIDER_PRESETS[provider] || AI_PROVIDER_PRESETS.deepseek;
  const model = (params.model || preset.defaultModel).trim() || preset.defaultModel;
  const today = todayDateKey(0);

  let fileExcerpt = '';
  let textFileBody = '';
  if (file) {
    const isText =
      TEXT_MIME_PREFIXES.some((p) => (file.type || '').startsWith(p)) ||
      TEXT_EXT_RE.test(file.name);
    if (isText) {
      const text = await file.text();
      fileExcerpt = text.slice(0, 4000);
      textFileBody = text.slice(0, 24000);
    }
  }

  // PATH A: Google Gemini SDK
  if (provider === 'gemini') {
    const ai = new GoogleGenAI({ apiKey });
    const systemPrompt = buildSystemPrompt(store, events, reminders, false);
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      { text: systemPrompt },
      {
        text: userText.trim()
          ? `User message:\n${userText.trim()}`
          : `User attached a file to process and keep: "${file?.name || 'attachment'}"`,
      },
    ];

    if (file) {
      if (textFileBody) {
        parts.push({ text: `Attached text file "${file.name}":\n${textFileBody}` });
      } else if (
        file.size <= MAX_INLINE_BYTES &&
        INLINE_MIME_ALLOWLIST.has(file.type || '')
      ) {
        const buf = await file.arrayBuffer();
        parts.push({
          inlineData: { mimeType: file.type, data: arrayBufferToBase64(buf) },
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
        responseSchema: GEMINI_RESPONSE_SCHEMA,
      },
    });

    return normalizeParsedResult(parseAiJson(response.text || '{}'), today, fileExcerpt);
  }

  // PATH B: OpenAI-Compatible API (DeepSeek, OpenRouter, Groq, Custom)
  const endpoint = buildChatCompletionsUrl(provider, params.baseUrl);
  const systemPrompt = buildSystemPrompt(store, events, reminders, true);

  const userChunks: string[] = [];
  if (userText.trim()) {
    userChunks.push(`User message:\n${userText.trim()}`);
  } else if (file) {
    userChunks.push(`User attached a file to process and keep: "${file.name}"`);
  }

  if (file) {
    if (textFileBody) {
      userChunks.push(`Attached text file "${file.name}":\n${textFileBody}`);
    } else {
      userChunks.push(
        `Attached binary file kept in private Google Drive: name="${file.name}", mimeType="${file.type || 'application/octet-stream'}", size=${file.size} bytes. Summarize and file it using its filename and the user's message.`
      );
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if (provider === 'openrouter' && typeof window !== 'undefined') {
    headers['HTTP-Referer'] = window.location.origin;
    headers['X-Title'] = 'Mes Assistant';
  }

  const requestBody: Record<string, unknown> = {
    model,
    temperature: 0.2,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userChunks.join('\n\n') },
    ],
  };

  // DeepSeek, Groq, and OpenRouter JSON mode
  if (provider === 'deepseek' || provider === 'groq') {
    requestBody.response_format = { type: 'json_object' };
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(requestBody),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `${preset.label} error (HTTP ${res.status}): ${errText.slice(0, 260) || res.statusText}`
    );
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content || '{}';
  return normalizeParsedResult(parseAiJson(content), today, fileExcerpt);
}

export async function testAiConnection(params: {
  provider: AiProvider;
  apiKey: string;
  model?: string;
  baseUrl?: string;
}): Promise<string> {
  const apiKey = sanitizeApiKey(params.apiKey);
  if (!apiKey) {
    throw new Error('Please enter an API key first.');
  }
  const preset = AI_PROVIDER_PRESETS[params.provider] || AI_PROVIDER_PRESETS.deepseek;
  const model = (params.model || preset.defaultModel).trim() || preset.defaultModel;

  if (params.provider === 'gemini') {
    const ai = new GoogleGenAI({ apiKey });
    const res = await ai.models.generateContent({
      model,
      contents: 'Reply with OK in 2 words.',
    });
    return `Connected to Gemini (${model}): ${(res.text || 'OK').trim().slice(0, 40)}`;
  }

  const endpoint = buildChatCompletionsUrl(params.provider, params.baseUrl);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if (params.provider === 'openrouter' && typeof window !== 'undefined') {
    headers['HTTP-Referer'] = window.location.origin;
    headers['X-Title'] = 'Mes Assistant';
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      max_tokens: 16,
      messages: [{ role: 'user', content: 'Reply with OK.' }],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 200) || res.statusText}`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const reply = (data.choices?.[0]?.message?.content || 'OK').trim().slice(0, 40);
  return `Connected to ${preset.label.split(' (')[0]} (${model}): "${reply}"`;
}

/**
 * Local fallback parser used when the user explores Mes in Demo / Preview Mode
 * before adding an AI API key.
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
        'Demo mode found no exact match for that question. Add your DeepSeek API key in Settings for full AI Q&A across your Knowledge Base, Calendar, and files.',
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
  const parsedTime = timeMatch ? timeMatch[1].padStart(5, '0') : '';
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
      title:
        text
          .replace(/^remind me\s*(tomorrow\s*)?(today\s*)?(at\s*\d{1,2}:\d{2}\s*)?(to\s*)?/i, '')
          .slice(0, 90) || text,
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
      ? `Kept "${file.name}"${calendarProposals.length || reminderProposals.length ? ' and prepared action cards below' : ''}. Add your DeepSeek API key in Settings for full AI cleansing.`
      : calendarProposals.length || reminderProposals.length
        ? 'Got it — review and confirm the proposed actions below (Demo Mode; add your DeepSeek API key in Settings for live AI).'
        : 'Filed to your Knowledge Base (Demo Mode; add your DeepSeek API key in Settings for full AI cleansing).',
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
