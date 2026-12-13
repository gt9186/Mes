import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';

const ROOT_DIR = process.cwd();
const INBOX_DIR = path.resolve(ROOT_DIR, 'inbox');
const ORIGINALS_DIR = path.resolve(ROOT_DIR, 'vault', 'originals');
const STORE_PATH = path.resolve(ROOT_DIR, 'public', 'data', 'store.json');

const MODEL_ID = 'gemini-4-hydrogen';
const DELAY_MS = 4500; // Respect Gemini Free Tier RPM limits
const MAX_INLINE_BYTES = 18 * 1024 * 1024;

const TEXT_EXTS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.json',
  '.log',
  '.tsv',
  '.yml',
  '.yaml',
]);

const MIME_BY_EXT = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.log': 'text/plain',
  '.tsv': 'text/tab-separated-values',
  '.yml': 'text/yaml',
  '.yaml': 'text/yaml',
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

function clampText(val, max) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function safeHttpUrl(val) {
  const s = clampText(val, 500);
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

function todayDateKey() {
  return new Date().toISOString().slice(0, 10);
}

function sanitizeFileName(name) {
  const base = path.basename(name);
  return base.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'file';
}

function defaultStore() {
  const now = new Date().toISOString();
  return {
    version: 1,
    updatedAt: now,
    lastProcessedAt: '',
    tasks: [],
    meetings: [],
    intelLogs: [],
    vaultItems: [],
    entities: [],
    entityRelations: [],
    inboxHistory: [],
  };
}

async function readStore() {
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      ...defaultStore(),
      ...parsed,
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      meetings: Array.isArray(parsed.meetings) ? parsed.meetings : [],
      intelLogs: Array.isArray(parsed.intelLogs) ? parsed.intelLogs : [],
      vaultItems: Array.isArray(parsed.vaultItems) ? parsed.vaultItems : [],
      entities: Array.isArray(parsed.entities) ? parsed.entities : [],
      entityRelations: Array.isArray(parsed.entityRelations) ? parsed.entityRelations : [],
      inboxHistory: Array.isArray(parsed.inboxHistory) ? parsed.inboxHistory : [],
    };
  } catch {
    return defaultStore();
  }
}

async function writeStore(store) {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  store.updatedAt = new Date().toISOString();
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
}

async function listInboxFiles() {
  await fs.mkdir(INBOX_DIR, { recursive: true });
  const entries = await fs.readdir(INBOX_DIR, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
}

async function moveToVaultOriginals(fileName) {
  await fs.mkdir(ORIGINALS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const safeName = sanitizeFileName(fileName);
  let targetName = `${stamp}-${safeName}`;
  let targetPath = path.join(ORIGINALS_DIR, targetName);

  // Avoid collision if same timestamp & filename
  try {
    await fs.access(targetPath);
    targetName = `${stamp}-${crypto.randomBytes(2).toString('hex')}-${safeName}`;
    targetPath = path.join(ORIGINALS_DIR, targetName);
  } catch {
    // Does not exist, good to go
  }

  const srcPath = path.join(INBOX_DIR, fileName);
  try {
    await fs.rename(srcPath, targetPath);
  } catch {
    await fs.copyFile(srcPath, targetPath);
    await fs.unlink(srcPath);
  }

  return {
    targetName,
    targetPath,
    originalPath: `originals/${targetName}`,
  };
}

const EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    category: {
      type: Type.STRING,
      enum: ['vip_access', 'perimeter', 'vendor', 'incident', 'briefing', 'general'],
    },
    tasks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          details: { type: Type.STRING },
          priority: { type: Type.STRING, enum: ['critical', 'high', 'medium', 'low'] },
          venueZone: { type: Type.STRING },
          assignee: { type: Type.STRING },
          dueDate: { type: Type.STRING },
          dueTime: { type: Type.STRING },
        },
        required: ['title'],
      },
    },
    meetings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          dateKey: { type: Type.STRING },
          startTime: { type: Type.STRING },
          endTime: { type: Type.STRING },
          location: { type: Type.STRING },
          participants: { type: Type.STRING },
          agenda: { type: Type.STRING },
        },
        required: ['title'],
      },
    },
    intelLogs: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING },
          summary: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: ['vip_access', 'perimeter', 'vendor', 'incident', 'briefing', 'general'],
          },
          urgency: { type: Type.STRING, enum: ['urgent', 'attention', 'routine'] },
          source: { type: Type.STRING },
          pinned: { type: Type.BOOLEAN },
        },
        required: ['headline', 'summary'],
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
  required: ['summary', 'tasks', 'meetings', 'intelLogs', 'links', 'entities', 'entityRelations'],
};

async function extractWithGemini(ai, fileName, ext, buffer) {
  const mimeType = MIME_BY_EXT[ext] || 'application/octet-stream';
  const isText = TEXT_EXTS.has(ext);
  const today = todayDateKey();

  const promptText = [
    'You are Mes, an executive personal assistant for a Manager (Event Security).',
    `Current date reference: ${today}.`,
    `Incoming inbox file name: "${fileName}"`,
    'Cleanse and summarize this incoming drop, and extract structured records:',
    '- tasks: actionable items with priority (critical|high|medium|low), dueDate (YYYY-MM-DD, default today if unspecified), dueTime (HH:MM or empty).',
    '- meetings: scheduled briefings/calls with dateKey (YYYY-MM-DD), startTime (HH:MM, default 09:00), endTime (HH:MM, default 09:30), location, participants, agenda.',
    '- intelLogs: operational notes, incidents, announcements, or vendor memos with urgency (urgent|attention|routine).',
    '- links: any http/https URLs present in the file with title and context summary.',
    '- entities: distinct people ("person") and companies/organizations ("corporation") mentioned, with roleOrSector and concise notes.',
    '- entityRelations: explicit relationships between extracted or named entities (e.g., sourceName "Alex Mercer", relationLabel "Works for", targetName "Apex Event Security Corp").',
    'Return clean JSON matching the schema. Do not invent facts.',
  ].join('\n');

  const parts = [{ text: promptText }];
  let textExcerpt = '';

  if (isText) {
    const text = buffer.toString('utf8');
    textExcerpt = text.slice(0, 6000);
    parts.push({
      text: `File text content:\n${text.slice(0, 24000)}`,
    });
  } else if (buffer.length <= MAX_INLINE_BYTES && mimeType !== 'application/octet-stream') {
    parts.push({
      inlineData: {
        mimeType,
        data: buffer.toString('base64'),
      },
    });
  } else {
    parts.push({
      text: `Binary file metadata only (size: ${buffer.length} bytes, mimeType: ${mimeType}). Summarize based on filename.`,
    });
  }

  const response = await ai.models.generateContent({
    model: MODEL_ID,
    contents: [{ role: 'user', parts }],
    config: {
      responseMimeType: 'application/json',
      responseSchema: EXTRACTION_SCHEMA,
    },
  });

  const rawJson = response.text || '{}';
  const parsed = JSON.parse(rawJson);
  return { parsed, mimeType, textExcerpt };
}

function upsertEntity(store, candidate, now) {
  const name = clampText(candidate.name, 140);
  if (name.length < 2) return null;

  const existing = store.entities.find(
    (e) => e.name.trim().toLowerCase() === name.toLowerCase()
  );
  const kind = candidate.kind === 'corporation' ? 'corporation' : 'person';
  const roleOrSector = clampText(candidate.roleOrSector, 160);
  const notes = clampText(candidate.notes, 1500);
  const externalUrl = safeHttpUrl(candidate.externalUrl);

  if (existing) {
    if (!existing.roleOrSector && roleOrSector) existing.roleOrSector = roleOrSector;
    if (!existing.externalUrl && externalUrl) existing.externalUrl = externalUrl;
    if (notes && !existing.notes.includes(notes)) {
      existing.notes = existing.notes ? `${existing.notes}\n${notes}`.slice(0, 3000) : notes;
    }
    return existing;
  }

  const created = {
    id: makeId('ent'),
    kind,
    name,
    roleOrSector,
    notes,
    externalUrl,
    createdAt: now,
  };
  store.entities.push(created);
  return created;
}

async function main() {
  const files = await listInboxFiles();
  if (files.length === 0) {
    console.log('inbox/ is empty. Exiting cleanly without calling Gemini.');
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    console.error('Error: GEMINI_API_KEY environment variable is required to process inbox files.');
    process.exit(1);
  }

  const ai = new GoogleGenAI({ apiKey });
  const store = await readStore();
  const today = todayDateKey();

  console.log(`Found ${files.length} file(s) in inbox/. Processing with ${MODEL_ID}...`);

  for (let idx = 0; idx < files.length; idx += 1) {
    const fileName = files[idx];
    const srcPath = path.join(INBOX_DIR, fileName);
    const ext = path.extname(fileName).toLowerCase();
    const stat = await fs.stat(srcPath);
    const buffer = await fs.readFile(srcPath);

    console.log(`[${idx + 1}/${files.length}] Processing ${fileName} (${stat.size} bytes)...`);

    const { parsed, mimeType, textExcerpt } = await extractWithGemini(
      ai,
      fileName,
      ext,
      buffer
    );
    const now = new Date().toISOString();

    const tasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
    const meetings = Array.isArray(parsed.meetings) ? parsed.meetings : [];
    const intelLogs = Array.isArray(parsed.intelLogs) ? parsed.intelLogs : [];
    const links = Array.isArray(parsed.links) ? parsed.links : [];
    const entities = Array.isArray(parsed.entities) ? parsed.entities : [];
    const relations = Array.isArray(parsed.entityRelations) ? parsed.entityRelations : [];

    for (const t of tasks) {
      const title = clampText(t.title, 140);
      if (title.length < 2) continue;
      store.tasks.unshift({
        id: makeId('task'),
        title,
        details: clampText(t.details, 1200),
        priority: ['critical', 'high', 'medium', 'low'].includes(t.priority)
          ? t.priority
          : 'medium',
        status: 'pending',
        venueZone: clampText(t.venueZone, 80),
        assignee: clampText(t.assignee, 80),
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate || '') ? t.dueDate : today,
        dueTime: /^\d{2}:\d{2}$/.test(t.dueTime || '') ? t.dueTime : '',
        createdAt: now,
      });
    }

    for (const m of meetings) {
      const title = clampText(m.title, 140);
      if (title.length < 2) continue;
      store.meetings.push({
        id: makeId('mtg'),
        title,
        dateKey: /^\d{4}-\d{2}-\d{2}$/.test(m.dateKey || '') ? m.dateKey : today,
        startTime: /^\d{2}:\d{2}$/.test(m.startTime || '') ? m.startTime : '09:00',
        endTime: /^\d{2}:\d{2}$/.test(m.endTime || '') ? m.endTime : '09:30',
        location: clampText(m.location, 160),
        participants: clampText(m.participants, 240),
        agenda: clampText(m.agenda, 1500),
        status: 'scheduled',
        createdAt: now,
      });
    }

    for (const n of intelLogs) {
      const headline = clampText(n.headline, 160);
      const summary = clampText(n.summary, 2500);
      if (headline.length < 2 || summary.length < 2) continue;
      store.intelLogs.unshift({
        id: makeId('intel'),
        headline,
        summary,
        category: [
          'vip_access',
          'perimeter',
          'vendor',
          'incident',
          'briefing',
          'general',
        ].includes(n.category)
          ? n.category
          : 'general',
        urgency: ['urgent', 'attention', 'routine'].includes(n.urgency)
          ? n.urgency
          : 'routine',
        source: clampText(n.source, 100) || fileName,
        pinned: Boolean(n.pinned || n.urgency === 'urgent'),
        createdAt: now,
      });
    }

    for (const l of links) {
      const url = safeHttpUrl(l.url);
      if (!url) continue;
      store.vaultItems.unshift({
        id: makeId('vault'),
        kind: 'link',
        title: clampText(l.title, 160) || url,
        summary: clampText(l.summary, 1500),
        url,
        originalPath: '',
        fileName: '',
        mimeType: '',
        fileSize: 0,
        contentExcerpt: '',
        category: [
          'vip_access',
          'perimeter',
          'vendor',
          'incident',
          'briefing',
          'general',
        ].includes(l.category)
          ? l.category
          : 'general',
        pinned: true,
        sourceDropFile: fileName,
        createdAt: now,
      });
    }

    let upsertedEntityCount = 0;
    for (const e of entities) {
      if (upsertEntity(store, e, now)) {
        upsertedEntityCount += 1;
      }
    }

    for (const rel of relations) {
      const srcName = clampText(rel.sourceName, 140);
      const tgtName = clampText(rel.targetName, 140);
      const label = clampText(rel.relationLabel, 60);
      if (srcName.length < 2 || tgtName.length < 2 || label.length < 2) continue;

      const srcEntity = upsertEntity(store, { name: srcName, kind: 'person' }, now);
      const tgtEntity = upsertEntity(store, { name: tgtName, kind: 'corporation' }, now);
      if (!srcEntity || !tgtEntity || srcEntity.id === tgtEntity.id) continue;

      const duplicate = store.entityRelations.some(
        (existing) =>
          existing.sourceId === srcEntity.id &&
          existing.targetId === tgtEntity.id &&
          existing.relationLabel.toLowerCase() === label.toLowerCase()
      );
      if (!duplicate) {
        store.entityRelations.push({
          id: makeId('rel'),
          sourceId: srcEntity.id,
          targetId: tgtEntity.id,
          relationLabel: label,
          notes: clampText(rel.notes, 200),
          createdAt: now,
        });
      }
    }

    const moved = await moveToVaultOriginals(fileName);
    const dropSummary =
      clampText(parsed.summary, 1000) || `Processed and archived ${fileName}.`;

    store.vaultItems.unshift({
      id: makeId('vault'),
      kind: 'file',
      title: fileName,
      summary: dropSummary,
      url: '',
      originalPath: moved.originalPath,
      fileName,
      mimeType,
      fileSize: stat.size,
      contentExcerpt: textExcerpt,
      category: [
        'vip_access',
        'perimeter',
        'vendor',
        'incident',
        'briefing',
        'general',
      ].includes(parsed.category)
        ? parsed.category
        : 'general',
      pinned: false,
      sourceDropFile: fileName,
      createdAt: now,
    });

    store.inboxHistory.unshift({
      id: makeId('drop'),
      sourceFile: fileName,
      processedAt: now,
      summary: dropSummary,
      extractedCounts: {
        tasks: tasks.length,
        meetings: meetings.length,
        intelLogs: intelLogs.length,
        links: links.length,
        entities: upsertedEntityCount,
      },
    });
    store.inboxHistory = store.inboxHistory.slice(0, 60);
    store.lastProcessedAt = now;

    await writeStore(store);
    console.log(`Archived ${fileName} -> vault/originals/${moved.targetName}`);

    if (idx < files.length - 1) {
      await sleep(DELAY_MS);
    }
  }

  console.log('Batch inbox processing complete.');
}

main().catch((err) => {
  console.error('Batch inbox processing failed:', err);
  process.exit(1);
});
