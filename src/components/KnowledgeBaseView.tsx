import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileText,
  GitBranch,
  Layers,
  Link2,
  Loader2,
  Pencil,
  Pin,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { tokenizeQuery } from '../services/smartRetriever';
import {
  safeHttpUrl,
  type CalendarEvent,
  type DreamProposal,
  type EntityItem,
  type EntityRelation,
  type KeptFile,
  type KnowledgeBrief,
  type KnowledgeCategory,
  type ReminderItem,
} from '../types/mes';
import { DreamReportModal } from './DreamReportModal';
import { EntityDossierDrawer } from './EntityDossierDrawer';
import { KnowledgeLinkMap } from './KnowledgeLinkMap';

interface KnowledgeBaseViewProps {
  briefs: KnowledgeBrief[];
  keptFiles: KeptFile[];
  entities: EntityItem[];
  entityRelations: EntityRelation[];
  topicSummaries?: Record<string, string>;
  dreamInsights?: string[];
  lastDreamAt?: string;
  dreamInsightsDismissedAt?: string;
  events: CalendarEvent[];
  reminders: ReminderItem[];
  dreaming: boolean;
  dreamProposal: DreamProposal | null;
  canUndoDream: boolean;
  focusTarget: { query?: string; entityId?: string } | null;
  onClearFocusTarget: () => void;
  onToggleBriefPin: (briefId: string) => Promise<void>;
  onUpdateBrief: (
    briefId: string,
    patch: {
      title: string;
      summary: string;
      category: KnowledgeCategory;
      topicCluster?: string;
    }
  ) => Promise<void>;
  onDeleteBrief: (briefId: string) => Promise<void>;
  onUpdateEntity: (
    entityId: string,
    patch: {
      name: string;
      kind: EntityItem['kind'];
      roleOrSector: string;
      notes: string;
      externalUrl: string;
    }
  ) => Promise<void>;
  onDeleteEntity: (entityId: string) => Promise<void>;
  onStartDream: () => Promise<void>;
  onApplyDream: () => Promise<void>;
  onDismissDream: () => void;
  onDismissDreamInsights: () => Promise<void>;
  onUndoDream: () => Promise<void>;
  onFetchKeptFileBlob: (
    fileId: string,
    driveFileId: string,
    mimeType: string,
    fallbackExcerpt: string
  ) => Promise<Blob>;
}

const CATEGORY_STYLE: Record<KnowledgeCategory, { label: string; cls: string }> = {
  vip_access: { label: 'VIP & Access', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  perimeter: { label: 'Perimeter', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  vendor: { label: 'Vendor / Freight', cls: 'bg-amber-50 text-amber-900 border-amber-200' },
  incident: { label: 'Incident / Risk', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
  briefing: { label: 'Briefing', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  general: { label: 'General', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
};

function toBulletPoints(raw: string): string[] {
  const trimmed = (raw || '').trim();
  if (!trimmed) return [];

  const lines = trimmed
    .split(/\r?\n+/)
    .map((line) => line.replace(/^\s*(?:[-•*–—]+|\d+[.)])\s*/, '').trim())
    .filter(Boolean);

  if (lines.length > 1) return lines;

  const sentences = lines[0]
    .split(/(?<=[.!?。！？])\s+(?=[A-Z0-9\u4e00-\u9fff])/)
    .map((s) => s.trim())
    .filter(Boolean);

  return sentences.length > 0 ? sentences : [lines[0]];
}

function BulletNotes({
  text,
  accent = 'slate',
}: {
  text: string;
  accent?: 'slate' | 'emerald' | 'indigo';
}) {
  const points = toBulletPoints(text);
  if (points.length === 0) return null;

  const dotCls =
    accent === 'emerald'
      ? 'bg-emerald-500'
      : accent === 'indigo'
        ? 'bg-indigo-500'
        : 'bg-slate-400';

  return (
    <ul className="space-y-2 text-sm text-slate-700 leading-relaxed">
      {points.map((point, idx) => (
        <li key={idx} className="flex items-start gap-2.5">
          <span className={`w-1.5 h-1.5 rounded-full ${dotCls} shrink-0 mt-2.5`} aria-hidden="true" />
          <span className="min-w-0">{point}</span>
        </li>
      ))}
    </ul>
  );
}

interface PreviewState {
  title: string;
  fileName: string;
  mimeType: string;
  objectUrl: string;
  textPreview?: string;
}

type KbLens = 'hubs' | 'entities' | 'files' | 'map';

function matchReasonForItem(
  tokens: string[],
  directText: string,
  tags?: string[],
  aliases?: string[]
): { matched: boolean; reason: string } {
  if (tokens.length === 0) return { matched: true, reason: '' };
  const lowerDirect = directText.toLowerCase();
  const directHits = tokens.filter((t) => lowerDirect.includes(t));
  if (directHits.length > 0) {
    return { matched: true, reason: '' };
  }

  const matchedAlias = (aliases || []).find((a) =>
    tokens.some((t) => a.toLowerCase().includes(t))
  );
  if (matchedAlias) {
    return { matched: true, reason: `Alias: ${matchedAlias}` };
  }

  const matchedTag = (tags || []).find((tag) =>
    tokens.some((t) => tag.toLowerCase().includes(t))
  );
  if (matchedTag) {
    return { matched: true, reason: `Concept: ${matchedTag}` };
  }

  return { matched: false, reason: '' };
}

export function KnowledgeBaseView({
  briefs,
  keptFiles,
  entities,
  entityRelations,
  topicSummaries = {},
  dreamInsights = [],
  lastDreamAt,
  dreamInsightsDismissedAt,
  events,
  reminders,
  dreaming,
  dreamProposal,
  canUndoDream,
  focusTarget,
  onClearFocusTarget,
  onToggleBriefPin,
  onUpdateBrief,
  onDeleteBrief,
  onUpdateEntity,
  onDeleteEntity,
  onStartDream,
  onApplyDream,
  onDismissDream,
  onDismissDreamInsights,
  onUndoDream,
  onFetchKeptFileBlob,
}: KnowledgeBaseViewProps) {
  const [lens, setLens] = useState<KbLens>('hubs');
  const [query, setQuery] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [collapsedHubs, setCollapsedHubs] = useState<Record<string, boolean>>({});
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [peekInsights, setPeekInsights] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [editingBriefId, setEditingBriefId] = useState<string | null>(null);
  const [briefTitleDraft, setBriefTitleDraft] = useState('');
  const [briefSummaryDraft, setBriefSummaryDraft] = useState('');
  const [briefCatDraft, setBriefCatDraft] = useState<KnowledgeCategory>('general');
  const [briefTopicDraft, setBriefTopicDraft] = useState('');
  const [savingBrief, setSavingBrief] = useState(false);

  function startEditBrief(b: KnowledgeBrief) {
    setEditingBriefId(b.id);
    setBriefTitleDraft(b.title);
    setBriefSummaryDraft(b.summary);
    setBriefCatDraft(b.category);
    setBriefTopicDraft(b.topicCluster || '');
  }

  async function handleSaveBrief(briefId: string) {
    if (!briefTitleDraft.trim() || !briefSummaryDraft.trim()) return;
    setSavingBrief(true);
    try {
      await onUpdateBrief(briefId, {
        title: briefTitleDraft.trim(),
        summary: briefSummaryDraft.trim(),
        category: briefCatDraft,
        topicCluster: briefTopicDraft.trim() || undefined,
      });
      setEditingBriefId(null);
    } finally {
      setSavingBrief(false);
    }
  }

  const insightsDismissed = Boolean(
    dreamInsightsDismissedAt &&
      (!lastDreamAt || dreamInsightsDismissedAt >= lastDreamAt)
  );
  const showInsights = !insightsDismissed || peekInsights;

  useEffect(() => {
    return () => {
      if (preview?.objectUrl) URL.revokeObjectURL(preview.objectUrl);
    };
  }, [preview]);

  // Apply deep-link focus when clicking a citation from Message Mes
  useEffect(() => {
    if (!focusTarget) return;
    if (focusTarget.entityId) {
      setSelectedEntityId(focusTarget.entityId);
    } else if (focusTarget.query) {
      setQuery(focusTarget.query);
      setLens('hubs');
      setPinnedOnly(false);
    }
    onClearFocusTarget();
  }, [focusTarget, onClearFocusTarget]);

  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const selectedEntity = selectedEntityId ? entityMap.get(selectedEntityId) || null : null;
  const tokens = useMemo(() => tokenizeQuery(query), [query]);

  // Count how many briefs/files arrived after lastDreamAt
  const undreamedCount = useMemo(() => {
    if (!lastDreamAt) return briefs.length + keptFiles.length;
    return (
      briefs.filter((b) => b.createdAt > lastDreamAt).length +
      keptFiles.filter((f) => f.createdAt > lastDreamAt).length
    );
  }, [briefs, keptFiles, lastDreamAt]);

  // Filtered Briefs (fundamental verbatim + semanticTags matching)
  const matchedBriefs = useMemo(() => {
    return briefs
      .filter((b) => (pinnedOnly ? b.pinned : true))
      .map((b) => {
        const res = matchReasonForItem(
          tokens,
          `${b.title} ${b.summary} ${b.category} ${b.topicCluster || ''} ${b.sourceLabel}`,
          b.semanticTags
        );
        return { brief: b, matched: res.matched, reason: res.reason };
      })
      .filter((x) => x.matched)
      .sort((a, b) => Number(b.brief.pinned) - Number(a.brief.pinned));
  }, [briefs, pinnedOnly, tokens]);

  // Filtered Entities
  const matchedEntities = useMemo(() => {
    return entities
      .map((e) => {
        const res = matchReasonForItem(
          tokens,
          `${e.name} ${e.roleOrSector} ${e.notes}`,
          e.semanticTags,
          e.aliases
        );
        return { entity: e, matched: res.matched, reason: res.reason };
      })
      .filter((x) => x.matched);
  }, [entities, tokens]);

  // Filtered Kept Files
  const matchedFiles = useMemo(() => {
    return keptFiles
      .filter((f) => (pinnedOnly ? f.pinned : true))
      .map((f) => {
        const res = matchReasonForItem(
          tokens,
          `${f.title} ${f.summary} ${f.fileName} ${f.topicCluster || ''} ${f.contentExcerpt} ${f.url}`,
          f.semanticTags
        );
        return { file: f, matched: res.matched, reason: res.reason };
      })
      .filter((x) => x.matched);
  }, [keptFiles, pinnedOnly, tokens]);

  // Group matched briefs & kept files into Topic Hubs
  const topicHubs = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        overview?: string;
        briefs: { brief: KnowledgeBrief; reason: string }[];
        files: { file: KeptFile; reason: string }[];
        entityIds: Set<string>;
      }
    >();

    function ensureHub(name: string) {
      let hub = map.get(name);
      if (!hub) {
        hub = {
          name,
          overview: topicSummaries[name],
          briefs: [],
          files: [],
          entityIds: new Set<string>(),
        };
        map.set(name, hub);
      }
      return hub;
    }

    for (const item of matchedBriefs) {
      const hubName =
        item.brief.topicCluster ||
        CATEGORY_STYLE[item.brief.category]?.label ||
        'General';
      const hub = ensureHub(hubName);
      hub.briefs.push({ brief: item.brief, reason: item.reason });
      for (const eid of item.brief.linkedEntityIds || []) {
        if (entityMap.has(eid)) hub.entityIds.add(eid);
      }
    }

    for (const item of matchedFiles) {
      const hubName =
        item.file.topicCluster ||
        CATEGORY_STYLE[item.file.category]?.label ||
        'General';
      const hub = ensureHub(hubName);
      hub.files.push({ file: item.file, reason: item.reason });
      for (const eid of item.file.linkedEntityIds || []) {
        if (entityMap.has(eid)) hub.entityIds.add(eid);
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => b.briefs.length + b.files.length - (a.briefs.length + a.files.length)
    );
  }, [entityMap, matchedBriefs, matchedFiles, topicSummaries]);

  async function handlePreviewFile(item: KeptFile) {
    setFileError(null);
    setBusyFileId(item.id);
    try {
      const isText =
        item.mimeType.startsWith('text/') ||
        item.mimeType === 'application/json' ||
        /\.(txt|md|markdown|csv|json|log|tsv|yml|yaml)$/i.test(item.fileName || item.title);
      const mimeType =
        item.mimeType || (isText ? 'text/plain' : 'application/octet-stream');
      const blob = await onFetchKeptFileBlob(
        item.id,
        item.driveFileId,
        mimeType,
        item.contentExcerpt
      );
      const objectUrl = URL.createObjectURL(blob);
      const textPreview = isText ? await blob.text() : undefined;
      setPreview({
        title: item.title,
        fileName: item.fileName || item.title,
        mimeType,
        objectUrl,
        textPreview,
      });
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Unable to open file.');
    } finally {
      setBusyFileId(null);
    }
  }

  async function handleDownloadFile(item: KeptFile) {
    setFileError(null);
    setBusyFileId(item.id);
    try {
      const blob = await onFetchKeptFileBlob(
        item.id,
        item.driveFileId,
        item.mimeType || 'application/octet-stream',
        item.contentExcerpt
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.fileName || item.title || 'kept-file';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Unable to download file.');
    } finally {
      setBusyFileId(null);
    }
  }

  function toggleHub(name: string) {
    setCollapsedHubs((prev) => ({ ...prev, [name]: !prev[name] }));
  }

  return (
    <div className="space-y-6">
      {/* Header + 1-Click Dream Action */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700/80">
            Ground-Truth Vault
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-0.5">
            Knowledge Base
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Verbatim ground-level notes organized into Topic Hubs &amp; Entity Dossiers. Use <strong>Dream</strong> to link entities and sharpen Mes&apos;s recall without altering your notes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {canUndoDream && (
            <button
              type="button"
              onClick={() => void onUndoDream()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 shadow-xs cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Undo Dream</span>
            </button>
          )}
          <button
            type="button"
            disabled={dreaming || (briefs.length === 0 && keptFiles.length === 0)}
            onClick={() => void onStartDream()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-violet-600 rounded-xl hover:brightness-110 shadow-sm cursor-pointer disabled:opacity-50 transition"
          >
            {dreaming ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{dreaming ? 'Dreaming...' : 'Dream & Link'}</span>
            {!dreaming && undreamedCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-xs font-mono">
                {undreamedCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Fundamental Ground-Level Search Bar + View Lenses */}
      <div className="mes-card rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Fundamental search: exact terms, names, gate numbers, or EN/中文 concepts..."
              className="w-full pl-10 pr-9 py-2.5 text-sm bg-slate-50 border border-slate-300/90 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setPinnedOnly((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
              pinnedOnly
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-white border-slate-300 text-slate-600 hover:text-slate-900'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
            <span>Pinned only</span>
          </button>
        </div>

        {/* 4 Smart Lenses */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'hubs', label: `Topic Hubs (${topicHubs.length})`, icon: Layers },
                { id: 'entities', label: `People & Orgs (${matchedEntities.length})`, icon: Users },
                { id: 'files', label: `Kept Files (${matchedFiles.length})`, icon: FileText },
                { id: 'map', label: 'Link Map', icon: GitBranch },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLens(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    lens === tab.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100/80 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {dreamInsights.length > 0 && !showInsights && !query && (
              <button
                type="button"
                onClick={() => setPeekInsights(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Advisory notes ({dreamInsights.length})</span>
              </button>
            )}
            {lastDreamAt && (
              <span className="text-xs font-mono text-slate-400">
                Last dreamed {lastDreamAt.slice(0, 10)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Dream Advisory Insights Strip */}
      {dreamInsights.length > 0 && showInsights && !query && (
        <section className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Dream Insights &amp; Advisory Notes</span>
            </h2>
            <button
              type="button"
              onClick={() => {
                setPeekInsights(false);
                if (!insightsDismissed) {
                  void onDismissDreamInsights();
                }
              }}
              aria-label="Hide Dream insights"
              className="p-1 text-amber-700 hover:text-amber-950 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <ul className="space-y-1 text-xs sm:text-sm text-amber-950">
            {dreamInsights.map((line, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-600 shrink-0 mt-2" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {fileError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 text-xs text-rose-700 flex items-center justify-between gap-2">
          <span>{fileError}</span>
          <button
            type="button"
            onClick={() => setFileError(null)}
            className="text-rose-700 hover:text-rose-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ======================================================= */}
      {/* LENS 1: TOPIC HUBS (Smart Structured Ground-Truth View) */}
      {/* ======================================================= */}
      {lens === 'hubs' && (
        <div className="space-y-5">
          {topicHubs.length === 0 ? (
            <div className="mes-card rounded-2xl p-10 text-center space-y-2">
              <p className="text-base font-semibold text-slate-900">
                No matching ground-level notes.
              </p>
              <p className="text-sm text-slate-500">
                Text notes or attach files in Message — they will be preserved here in bullet form.
              </p>
            </div>
          ) : (
            topicHubs.map((hub) => {
              const collapsed = Boolean(collapsedHubs[hub.name]) && !query;
              const hubEntities = Array.from(hub.entityIds)
                .map((id) => entityMap.get(id))
                .filter((e): e is EntityItem => Boolean(e));

              return (
                <section
                  key={hub.name}
                  className="mes-card rounded-2xl overflow-hidden"
                >
                  {/* Hub Header */}
                  <div className="mes-card-header px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => toggleHub(hub.name)}
                      className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
                    >
                      {collapsed ? (
                        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                      <h2 className="text-base font-bold text-slate-900 truncate">
                        {hub.name}
                      </h2>
                      <span className="text-xs font-mono text-slate-500 shrink-0">
                        {hub.briefs.length} briefs
                        {hub.files.length > 0 ? ` · ${hub.files.length} files` : ''}
                      </span>
                    </button>

                    {/* Linked Entity Pills for 1-tap Dossier jump */}
                    {hubEntities.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {hubEntities.map((ent) => (
                          <button
                            key={ent.id}
                            type="button"
                            onClick={() => setSelectedEntityId(ent.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-medium hover:bg-indigo-100 cursor-pointer"
                          >
                            {ent.kind === 'corporation' ? (
                              <Building2 className="w-3 h-3" />
                            ) : (
                              <User className="w-3 h-3" />
                            )}
                            <span>{ent.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {!collapsed && (
                    <div className="p-5 space-y-5">
                      {/* Dream Formulated Overview (clearly labeled separate from ground notes) */}
                      {hub.overview && !query && (
                        <div className="rounded-xl bg-indigo-50/60 border border-indigo-200/80 p-4 space-y-1.5">
                          <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-indigo-800">
                            <Sparkles className="w-3 h-3" />
                            Dream Overview
                          </span>
                          <BulletNotes text={hub.overview} accent="indigo" />
                        </div>
                      )}

                      {/* Ground-Level Briefs Grid */}
                      {hub.briefs.length > 0 && (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {hub.briefs.map(({ brief, reason }) => {
                            const cat = CATEGORY_STYLE[brief.category] || CATEGORY_STYLE.general;
                            const briefEntities = (brief.linkedEntityIds || [])
                              .map((id) => entityMap.get(id))
                              .filter((e): e is EntityItem => Boolean(e));

                            return (
                              <article
                                key={brief.id}
                                className="rounded-xl bg-[#fafcfe] border border-slate-200/90 p-4 flex flex-col justify-between gap-3 hover:border-slate-300 transition-colors"
                              >
                                <div className="space-y-2.5">
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={`px-2.5 py-0.5 rounded-full border font-semibold ${cat.cls}`}
                                      >
                                        {cat.label}
                                      </span>
                                      {reason && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 font-medium">
                                          <Tag className="w-3 h-3" />
                                          {reason}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          editingBriefId === brief.id
                                            ? setEditingBriefId(null)
                                            : startEditBrief(brief)
                                        }
                                        title="Edit brief"
                                        aria-label={`Edit ${brief.title}`}
                                        className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                                          editingBriefId === brief.id
                                            ? 'bg-indigo-600 text-white'
                                            : 'text-slate-400 hover:text-indigo-700 hover:bg-indigo-50'
                                        }`}
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void onToggleBriefPin(brief.id)}
                                        title={brief.pinned ? 'Unpin brief' : 'Pin brief'}
                                        className={`p-1.5 rounded-lg hover:bg-slate-200/60 cursor-pointer ${
                                          brief.pinned
                                            ? 'text-emerald-600'
                                            : 'text-slate-400 hover:text-slate-700'
                                        }`}
                                      >
                                        <Pin className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void onDeleteBrief(brief.id)}
                                        title="Delete brief"
                                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  {editingBriefId === brief.id ? (
                                    <div className="space-y-2.5 pt-1 text-xs">
                                      <input
                                        type="text"
                                        value={briefTitleDraft}
                                        onChange={(e) => setBriefTitleDraft(e.target.value)}
                                        placeholder="Brief title"
                                        className="w-full px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                                      />
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        <select
                                          value={briefCatDraft}
                                          onChange={(e) =>
                                            setBriefCatDraft(e.target.value as KnowledgeCategory)
                                          }
                                          aria-label="Brief category"
                                          className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                                        >
                                          <option value="vip_access">VIP &amp; Access</option>
                                          <option value="perimeter">Perimeter</option>
                                          <option value="vendor">Vendor / Freight</option>
                                          <option value="incident">Incident / Risk</option>
                                          <option value="briefing">Briefing</option>
                                          <option value="general">General</option>
                                        </select>
                                        <input
                                          type="text"
                                          value={briefTopicDraft}
                                          onChange={(e) => setBriefTopicDraft(e.target.value)}
                                          placeholder="Topic hub (optional)"
                                          className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                                        />
                                      </div>
                                      <textarea
                                        rows={4}
                                        value={briefSummaryDraft}
                                        onChange={(e) => setBriefSummaryDraft(e.target.value)}
                                        placeholder="- Bullet point 1"
                                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500 resize-y"
                                      />
                                      <div className="flex items-center justify-end gap-2">
                                        <button
                                          type="button"
                                          onClick={() => setEditingBriefId(null)}
                                          className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          type="button"
                                          disabled={
                                            savingBrief ||
                                            !briefTitleDraft.trim() ||
                                            !briefSummaryDraft.trim()
                                          }
                                          onClick={() => void handleSaveBrief(brief.id)}
                                          className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer disabled:opacity-50"
                                        >
                                          <Check className="w-3.5 h-3.5" />
                                          <span>{savingBrief ? 'Saving...' : 'Save Brief'}</span>
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <>
                                      <h3 className="text-base font-semibold text-slate-900">
                                        {brief.title}
                                      </h3>
                                      <BulletNotes text={brief.summary} accent="emerald" />
                                    </>
                                  )}
                                </div>

                                <div className="pt-2.5 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="text-slate-400 font-mono">
                                    {brief.sourceLabel} · {brief.createdAt.slice(0, 10)}
                                  </span>
                                  {briefEntities.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                      {briefEntities.map((ent) => (
                                        <button
                                          key={ent.id}
                                          type="button"
                                          onClick={() => setSelectedEntityId(ent.id)}
                                          className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-medium cursor-pointer"
                                        >
                                          {ent.name}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      )}

                      {/* Kept Files in this Hub */}
                      {hub.files.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                            Kept Files in {hub.name}
                          </h3>
                          <div className="rounded-xl border border-slate-200/90 divide-y divide-slate-200/80 bg-white overflow-hidden">
                            {hub.files.map(({ file, reason }) => {
                              const cleanUrl = safeHttpUrl(file.url);
                              const isBusy = busyFileId === file.id;
                              return (
                                <div
                                  key={file.id}
                                  className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                                >
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                      {file.kind === 'link' ? (
                                        <Link2 className="w-3.5 h-3.5 text-indigo-600" />
                                      ) : (
                                        <FileText className="w-3.5 h-3.5 text-slate-500" />
                                      )}
                                      <span className="font-semibold text-slate-900 text-sm">
                                        {cleanUrl ? (
                                          <a
                                            href={cleanUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-indigo-700 hover:underline inline-flex items-center gap-1"
                                          >
                                            <span>{file.title}</span>
                                            <ExternalLink className="w-3.5 h-3.5" />
                                          </a>
                                        ) : (
                                          file.title
                                        )}
                                      </span>
                                      {reason && (
                                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-medium">
                                          {reason}
                                        </span>
                                      )}
                                    </div>
                                    {file.summary && (
                                      <BulletNotes text={file.summary} accent="slate" />
                                    )}
                                  </div>

                                  {file.kind === 'file' && (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handlePreviewFile(file)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 cursor-pointer disabled:opacity-50"
                                      >
                                        {isBusy ? (
                                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                          <Eye className="w-3.5 h-3.5" />
                                        )}
                                        <span>Preview</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleDownloadFile(file)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                        <span>Download</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      )}

      {/* ======================================================= */}
      {/* LENS 2: PEOPLE & ORGANIZATIONS (Click → Full Dossier)   */}
      {/* ======================================================= */}
      {lens === 'entities' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {matchedEntities.length === 0 ? (
            <div className="lg:col-span-2 mes-card rounded-2xl p-10 text-center text-sm text-slate-500">
              No matching people or organizations.
            </div>
          ) : (
            matchedEntities.map(({ entity, reason }) => {
              const rels = entityRelations.filter(
                (r) => r.sourceId === entity.id || r.targetId === entity.id
              );
              const linkedBriefCount = briefs.filter(
                (b) =>
                  (b.linkedEntityIds || []).includes(entity.id) ||
                  `${b.title} ${b.summary}`.toLowerCase().includes(entity.name.toLowerCase())
              ).length;

              return (
                <article
                  key={entity.id}
                  onClick={() => setSelectedEntityId(entity.id)}
                  className="mes-card rounded-2xl p-5 space-y-3 hover:border-indigo-300 transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
                        {entity.kind === 'corporation' ? (
                          <Building2 className="w-5 h-5" />
                        ) : (
                          <User className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-slate-900 truncate">
                          {entity.name}
                        </h3>
                        <p className="text-xs text-slate-500 truncate">
                          {entity.roleOrSector ||
                            (entity.kind === 'corporation' ? 'Organization' : 'Person')}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {reason && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-medium">
                          {reason}
                        </span>
                      )}
                      <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        {linkedBriefCount} notes
                      </span>
                    </div>
                  </div>

                  {entity.notes && <BulletNotes text={entity.notes} accent="indigo" />}

                  {rels.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                      {rels.map((r) => {
                        const isSource = r.sourceId === entity.id;
                        const other = entityMap.get(isSource ? r.targetId : r.sourceId);
                        if (!other) return null;
                        return (
                          <span
                            key={r.id}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-medium"
                          >
                            {isSource
                              ? `${r.relationLabel} → ${other.name}`
                              : `${other.name} · ${r.relationLabel}`}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* ======================================================= */}
      {/* LENS 3: KEPT FILES & LINKS                              */}
      {/* ======================================================= */}
      {lens === 'files' && (
        <div className="mes-card rounded-2xl divide-y divide-slate-200/80 overflow-hidden">
          {matchedFiles.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No matching kept files or links. Attach files in Message to archive them privately in your Google Drive.
            </div>
          ) : (
            matchedFiles.map(({ file, reason }) => {
              const cleanUrl = safeHttpUrl(file.url);
              const isBusy = busyFileId === file.id;
              return (
                <div
                  key={file.id}
                  className="px-5 py-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      {file.kind === 'link' ? (
                        <Link2 className="w-3.5 h-3.5 text-indigo-600" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-slate-500" />
                      )}
                      <span className="font-semibold text-slate-700">
                        {file.topicCluster || (file.kind === 'file' ? 'Kept File' : 'Saved Link')}
                      </span>
                      {file.fileSize > 0 && (
                        <>
                          <span>·</span>
                          <span className="font-mono">
                            {Math.max(1, Math.round(file.fileSize / 1024))} KB
                          </span>
                        </>
                      )}
                      {file.driveFileId && (
                        <>
                          <span>·</span>
                          <span className="text-emerald-700 font-medium">
                            Private Google Drive
                          </span>
                        </>
                      )}
                      {reason && (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-medium">
                          {reason}
                        </span>
                      )}
                    </div>

                    {cleanUrl ? (
                      <a
                        href={cleanUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-base font-semibold text-indigo-700 hover:underline"
                      >
                        <span>{file.title}</span>
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    ) : (
                      <h3 className="text-base font-semibold text-slate-900">{file.title}</h3>
                    )}

                    {file.summary && <BulletNotes text={file.summary} accent="slate" />}
                  </div>

                  {file.kind === 'file' && (
                    <div className="shrink-0 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePreviewFile(file)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 cursor-pointer disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDownloadFile(file)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ======================================================= */}
      {/* LENS 4: VISUAL KNOWLEDGE LINK MAP                       */}
      {/* ======================================================= */}
      {lens === 'map' && (
        <KnowledgeLinkMap
          briefs={briefs}
          keptFiles={keptFiles}
          entities={entities}
          entityRelations={entityRelations}
          onSelectEntity={(id) => setSelectedEntityId(id)}
          onSelectTopic={(topic) => {
            setQuery(topic);
            setLens('hubs');
          }}
        />
      )}

      {/* Entity Dossier Drawer */}
      <EntityDossierDrawer
        entity={selectedEntity}
        entities={entities}
        entityRelations={entityRelations}
        briefs={briefs}
        keptFiles={keptFiles}
        events={events}
        reminders={reminders}
        onClose={() => setSelectedEntityId(null)}
        onSelectEntity={(id) => setSelectedEntityId(id)}
        onPreviewFile={handlePreviewFile}
        onUpdateEntity={onUpdateEntity}
        onDeleteEntity={onDeleteEntity}
      />

      {/* Dream Report Preview Modal */}
      <DreamReportModal
        proposal={dreamProposal}
        onApply={onApplyDream}
        onDismiss={onDismissDream}
      />

      {/* Inline File Preview Modal */}
      {preview && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={preview.title}
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 truncate">
                  {preview.title}
                </h3>
                <p className="text-xs font-mono text-slate-500 truncate">
                  {preview.fileName} · {preview.mimeType}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={preview.objectUrl}
                  download={preview.fileName}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  aria-label="Close preview"
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-auto flex-1 bg-slate-50 flex items-center justify-center">
              {preview.mimeType.startsWith('image/') ? (
                <img
                  src={preview.objectUrl}
                  alt={preview.fileName}
                  className="max-w-full max-h-[70vh] object-contain rounded border border-slate-200 bg-white"
                />
              ) : preview.mimeType === 'application/pdf' ? (
                <iframe
                  src={preview.objectUrl}
                  title={preview.fileName}
                  className="w-full h-[68vh] rounded border border-slate-200 bg-white"
                />
              ) : preview.textPreview !== undefined ? (
                <pre className="w-full text-xs font-mono text-slate-800 bg-white border border-slate-200 rounded p-4 whitespace-pre-wrap overflow-auto max-h-[68vh]">
                  {preview.textPreview}
                </pre>
              ) : (
                <div className="text-center space-y-2 py-8">
                  <FileText className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-sm text-slate-700">
                    Inline preview is not supported for this file format.
                  </p>
                  <a
                    href={preview.objectUrl}
                    download={preview.fileName}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download {preview.fileName}</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
