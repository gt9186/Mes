import { GoogleGenAI } from '@google/genai';
import type {
  DreamBriefMetadata,
  DreamEntityMetadata,
  DreamFileMetadata,
  DreamNewEntity,
  DreamNewRelation,
  DreamProposal,
  KnowledgeBaseStore,
} from '../types/mes';
import {
  AI_PROVIDER_PRESETS,
  sanitizeApiKey,
  type AiProvider,
} from './geminiAssistant';

function parseJsonResponse(rawText: string): Record<string, unknown> {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try {
        const sliced: unknown = JSON.parse(cleaned.slice(first, last + 1));
        if (sliced && typeof sliced === 'object') return sliced as Record<string, unknown>;
      } catch {
        // ignore
      }
    }
  }
  throw new Error('AI returned unreadable JSON during Dream consolidation.');
}

function buildDreamPrompt(store: KnowledgeBaseStore): string {
  const briefPayload = store.briefs.slice(0, 60).map((b) => ({
    id: b.id,
    title: b.title,
    summary: b.summary.slice(0, 500),
    category: b.category,
    topicCluster: b.topicCluster || '',
  }));

  const filePayload = store.keptFiles.slice(0, 40).map((f) => ({
    id: f.id,
    title: f.title,
    fileName: f.fileName,
    summary: f.summary.slice(0, 400),
    category: f.category,
    topicCluster: f.topicCluster || '',
  }));

  const entityPayload = store.entities.slice(0, 60).map((e) => ({
    id: e.id,
    name: e.name,
    kind: e.kind,
    roleOrSector: e.roleOrSector,
    notes: e.notes.slice(0, 300),
    aliases: e.aliases || [],
  }));

  const relationPayload = store.entityRelations.slice(0, 80).map((r) => ({
    sourceId: r.sourceId,
    targetId: r.targetId,
    relationLabel: r.relationLabel,
  }));

  return [
    'You are Mes running a NON-DESTRUCTIVE "Dream" memory consolidation pass for Gary (Manager, Event Security).',
    'STRICT RULE: You are ONLY building organization, linkage, bilingual semantic tags, and higher-level topic overviews. You NEVER delete or alter original ground-level notes.',
    '',
    'Your tasks:',
    '1. `briefUpdates`: For each brief ID, assign a crisp operational `topicCluster` (2–5 words, grouping related notes together into 2–6 clean Topic Hubs), 4–8 bilingual English/Traditional Chinese `semanticTags` (synonyms & concepts for fundamental search), and `linkedEntityIds` (IDs of existing entities mentioned or relevant to that brief).',
    '2. `fileUpdates`: Same (`id`, `topicCluster`, `semanticTags`, `linkedEntityIds`) for each kept file/link.',
    '3. `entityUpdates`: For each existing entity ID, add helpful `aliases` (short names, alternate spellings, or Chinese equivalents) and `semanticTags`.',
    '4. `newEntities`: Extract any clearly named Person or Organization appearing in briefs/files that is NOT yet in `entities` (use empty array [] if none).',
    '5. `newRelations`: Infer any missing explicit relationships between entities (using exact entity names in `sourceName` and `targetName`).',
    '6. `topicSummaries`: For each `topicCluster` you assigned, write a sharp 2–4 bullet executive overview (lines starting with "- ") synthesizing how the notes in that hub connect.',
    '7. `insights`: List 1–4 high-value advisory observations: flag any contradictions/outdated overlaps across notes (e.g., conflicting times/channels), operational gaps, or key cross-cutting connections. Keep each bullet concise.',
    '8. `summaryLine`: A 1-sentence executive summary of what this Dream pass organized.',
    '',
    'Respond ONLY with a valid JSON object matching this exact schema:',
    '{',
    '  "summaryLine": "string",',
    '  "briefUpdates": [{"id":"string","topicCluster":"string","semanticTags":["string"],"linkedEntityIds":["string"]}],',
    '  "fileUpdates": [{"id":"string","topicCluster":"string","semanticTags":["string"],"linkedEntityIds":["string"]}],',
    '  "entityUpdates": [{"id":"string","aliases":["string"],"semanticTags":["string"]}],',
    '  "newEntities": [{"name":"string","kind":"person|corporation","roleOrSector":"string","notes":"- bullet","aliases":["string"],"semanticTags":["string"]}],',
    '  "newRelations": [{"sourceName":"string","targetName":"string","relationLabel":"string","notes":"string"}],',
    '  "topicSummaries": {"Topic Name": "- bullet 1\\n- bullet 2"},',
    '  "insights": ["string"]',
    '}',
    '',
    '--- CURRENT KNOWLEDGE BASE SNAPSHOT ---',
    JSON.stringify(
      {
        briefs: briefPayload,
        keptFiles: filePayload,
        entities: entityPayload,
        existingRelations: relationPayload,
      },
      null,
      2
    ),
  ].join('\n');
}

function normalizeStringList(val: unknown, maxItems = 10, maxLen = 48): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of val) {
    const s = String(item || '').trim().slice(0, maxLen);
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

function normalizeDreamProposal(
  raw: Record<string, unknown>,
  store: KnowledgeBaseStore
): DreamProposal {
  const validBriefIds = new Set(store.briefs.map((b) => b.id));
  const validFileIds = new Set(store.keptFiles.map((f) => f.id));
  const validEntityIds = new Set(store.entities.map((e) => e.id));
  const entityIdByName = new Map(
    store.entities.map((e) => [e.name.trim().toLowerCase(), e.id])
  );

  function resolveEntityIds(val: unknown): string[] {
    if (!Array.isArray(val)) return [];
    const out = new Set<string>();
    for (const entry of val) {
      const s = String(entry || '').trim();
      if (!s) continue;
      if (validEntityIds.has(s)) {
        out.add(s);
      } else {
        const mapped = entityIdByName.get(s.toLowerCase());
        if (mapped) out.add(mapped);
      }
    }
    return Array.from(out);
  }

  const briefUpdates: DreamBriefMetadata[] = (
    Array.isArray(raw.briefUpdates) ? raw.briefUpdates : []
  )
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((u) => ({
      id: String(u.id || '').trim(),
      topicCluster: String(u.topicCluster || '').trim().slice(0, 72),
      semanticTags: normalizeStringList(u.semanticTags, 10, 40),
      linkedEntityIds: resolveEntityIds(u.linkedEntityIds),
    }))
    .filter((u) => validBriefIds.has(u.id));

  const fileUpdates: DreamFileMetadata[] = (
    Array.isArray(raw.fileUpdates) ? raw.fileUpdates : []
  )
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((u) => ({
      id: String(u.id || '').trim(),
      topicCluster: String(u.topicCluster || '').trim().slice(0, 72),
      semanticTags: normalizeStringList(u.semanticTags, 10, 40),
      linkedEntityIds: resolveEntityIds(u.linkedEntityIds),
    }))
    .filter((u) => validFileIds.has(u.id));

  const entityUpdates: DreamEntityMetadata[] = (
    Array.isArray(raw.entityUpdates) ? raw.entityUpdates : []
  )
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((u) => ({
      id: String(u.id || '').trim(),
      aliases: normalizeStringList(u.aliases, 8, 60),
      semanticTags: normalizeStringList(u.semanticTags, 10, 40),
    }))
    .filter((u) => validEntityIds.has(u.id));

  const newEntities: DreamNewEntity[] = (
    Array.isArray(raw.newEntities) ? raw.newEntities : []
  )
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((e) => ({
      name: String(e.name || '').trim().slice(0, 120),
      kind: e.kind === 'corporation' ? ('corporation' as const) : ('person' as const),
      roleOrSector: String(e.roleOrSector || '').trim().slice(0, 140),
      notes: String(e.notes || '').trim().slice(0, 1000),
      aliases: normalizeStringList(e.aliases, 6, 60),
      semanticTags: normalizeStringList(e.semanticTags, 8, 40),
    }))
    .filter(
      (e) =>
        e.name.length >= 2 && !entityIdByName.has(e.name.toLowerCase())
    );

  const newRelations: DreamNewRelation[] = (
    Array.isArray(raw.newRelations) ? raw.newRelations : []
  )
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((r) => ({
      sourceName: String(r.sourceName || '').trim().slice(0, 120),
      targetName: String(r.targetName || '').trim().slice(0, 120),
      relationLabel: String(r.relationLabel || '').trim().slice(0, 60),
      notes: String(r.notes || '').trim().slice(0, 200),
    }))
    .filter(
      (r) =>
        r.sourceName.length >= 2 &&
        r.targetName.length >= 2 &&
        r.relationLabel.length >= 2
    );

  const topicSummaries: Record<string, string> = {};
  if (raw.topicSummaries && typeof raw.topicSummaries === 'object') {
    for (const [k, v] of Object.entries(raw.topicSummaries as Record<string, unknown>)) {
      const topic = k.trim().slice(0, 72);
      const summary = String(v || '').trim().slice(0, 1500);
      if (topic && summary) topicSummaries[topic] = summary;
    }
  }

  const insights = Array.isArray(raw.insights)
    ? raw.insights.map((i) => String(i || '').trim().slice(0, 400)).filter(Boolean).slice(0, 6)
    : [];

  return {
    generatedAt: new Date().toISOString(),
    summaryLine:
      String(raw.summaryLine || '').trim() ||
      `Organized ${briefUpdates.length} briefs & ${fileUpdates.length} files into ${Object.keys(topicSummaries).length} Topic Hubs without modifying original notes.`,
    briefUpdates,
    fileUpdates,
    entityUpdates,
    newEntities,
    newRelations,
    topicSummaries,
    insights,
  };
}

export async function runKnowledgeDream(params: {
  provider: AiProvider;
  apiKey: string;
  model?: string;
  baseUrl?: string;
  store: KnowledgeBaseStore;
}): Promise<DreamProposal> {
  const { provider, store } = params;
  const apiKey = sanitizeApiKey(params.apiKey);

  if (store.briefs.length === 0 && store.keptFiles.length === 0 && store.entities.length === 0) {
    throw new Error('Your Knowledge Base is empty — send Mes a few notes or files first.');
  }

  // Deterministic preview dream when no AI key is configured yet
  if (!apiKey) {
    return runKnowledgeDreamLocally(store);
  }

  const preset = AI_PROVIDER_PRESETS[provider] || AI_PROVIDER_PRESETS.deepseek;
  const model = (params.model || preset.defaultModel).trim() || preset.defaultModel;
  const prompt = buildDreamPrompt(store);

  if (provider === 'gemini') {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: { responseMimeType: 'application/json' },
    });
    return normalizeDreamProposal(parseJsonResponse(response.text || '{}'), store);
  }

  const base = (params.baseUrl || preset.defaultBaseUrl).trim().replace(/\/+$/, '');
  const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if (provider === 'openrouter' && typeof window !== 'undefined') {
    headers['HTTP-Referer'] = window.location.origin;
    headers['X-Title'] = 'Mes Assistant';
  }

  const body: Record<string, unknown> = {
    model,
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content:
          'You are Mes performing non-destructive knowledge consolidation. Return strictly valid JSON only.',
      },
      { role: 'user', content: prompt },
    ],
  };

  if (provider === 'deepseek' || provider === 'groq') {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Dream failed (${preset.label} HTTP ${res.status}): ${errText.slice(0, 220) || res.statusText}`
    );
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content || '{}';
  return normalizeDreamProposal(parseJsonResponse(content), store);
}

const CATEGORY_TO_HUB: Record<string, string> = {
  vip_access: 'VIP & Gate Access',
  perimeter: 'Perimeter & Comms',
  vendor: 'Vendors & Freight',
  incident: 'Incidents & Risk',
  briefing: 'Briefings & Ops',
  general: 'General Knowledge',
};

function runKnowledgeDreamLocally(store: KnowledgeBaseStore): DreamProposal {
  const briefUpdates: DreamBriefMetadata[] = store.briefs.map((b) => {
    const haystack = `${b.title} ${b.summary}`.toLowerCase();
    const linked = store.entities
      .filter((e) => {
        const names = [e.name, ...(e.aliases || [])].map((n) => n.toLowerCase());
        return names.some((n) => n.length >= 3 && haystack.includes(n));
      })
      .map((e) => e.id);

    return {
      id: b.id,
      topicCluster: b.topicCluster || CATEGORY_TO_HUB[b.category] || 'General Knowledge',
      semanticTags: b.semanticTags || [],
      linkedEntityIds: Array.from(new Set([...(b.linkedEntityIds || []), ...linked])),
    };
  });

  const fileUpdates: DreamFileMetadata[] = store.keptFiles.map((f) => {
    const haystack = `${f.title} ${f.summary} ${f.contentExcerpt}`.toLowerCase();
    const linked = store.entities
      .filter((e) => {
        const names = [e.name, ...(e.aliases || [])].map((n) => n.toLowerCase());
        return names.some((n) => n.length >= 3 && haystack.includes(n));
      })
      .map((e) => e.id);

    return {
      id: f.id,
      topicCluster: f.topicCluster || CATEGORY_TO_HUB[f.category] || 'General Knowledge',
      semanticTags: f.semanticTags || [],
      linkedEntityIds: Array.from(new Set([...(f.linkedEntityIds || []), ...linked])),
    };
  });

  const grouped = new Map<string, string[]>();
  for (const u of briefUpdates) {
    const b = store.briefs.find((item) => item.id === u.id);
    if (!b) continue;
    const arr = grouped.get(u.topicCluster) || [];
    arr.push(`- ${b.title}`);
    grouped.set(u.topicCluster, arr);
  }
  const topicSummaries: Record<string, string> = {};
  for (const [hub, bullets] of grouped.entries()) {
    topicSummaries[hub] = store.topicSummaries?.[hub] || bullets.slice(0, 4).join('\n');
  }

  return {
    generatedAt: new Date().toISOString(),
    summaryLine: `Preview Dream linked ${briefUpdates.length} briefs & ${fileUpdates.length} files across ${Object.keys(topicSummaries).length} Topic Hubs (connect DeepSeek in Settings for full AI synthesis & bilingual tagging).`,
    briefUpdates,
    fileUpdates,
    entityUpdates: [],
    newEntities: [],
    newRelations: [],
    topicSummaries,
    insights: [
      'Preview Dream linked entities by name match. Add your DeepSeek API key in Settings to unlock AI topic synthesis, bilingual semantic tagging, and conflict detection.',
    ],
  };
}
