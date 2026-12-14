import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Link2,
  Loader2,
  Pin,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  safeHttpUrl,
  type EntityItem,
  type EntityRelation,
  type KeptFile,
  type KnowledgeBrief,
  type KnowledgeCategory,
} from '../types/mes';

interface KnowledgeBaseViewProps {
  briefs: KnowledgeBrief[];
  keptFiles: KeptFile[];
  entities: EntityItem[];
  entityRelations: EntityRelation[];
  onToggleBriefPin: (briefId: string) => Promise<void>;
  onDeleteBrief: (briefId: string) => Promise<void>;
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

  // Split by newlines first
  const lines = trimmed
    .split(/\r?\n+/)
    .map((line) => line.replace(/^\s*(?:[-•*–—]+|\d+[.)])\s*/, '').trim())
    .filter(Boolean);

  if (lines.length > 1) {
    return lines;
  }

  // Convert multi-sentence single paragraph into clean scannable bullets
  const sentences = lines[0]
    .split(/(?<=[.!?。！？])\s+(?=[A-Z0-9\u4e00-\u9fff])/)
    .map((s) => s.trim())
    .filter(Boolean);

  return sentences.length > 0 ? sentences : [lines[0]];
}

function BulletNotes({ text, accent = 'slate' }: { text: string; accent?: 'slate' | 'emerald' | 'indigo' }) {
  const points = toBulletPoints(text);
  if (points.length === 0) return null;

  const dotCls =
    accent === 'emerald'
      ? 'bg-emerald-500'
      : accent === 'indigo'
        ? 'bg-indigo-500'
        : 'bg-slate-400';

  return (
    <ul className="space-y-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
      {points.map((point, idx) => (
        <li key={idx} className="flex items-start gap-2">
          <span className={`w-1.5 h-1.5 rounded-full ${dotCls} shrink-0 mt-2`} aria-hidden="true" />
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

export function KnowledgeBaseView({
  briefs,
  keptFiles,
  entities,
  entityRelations,
  onToggleBriefPin,
  onDeleteBrief,
  onFetchKeptFileBlob,
}: KnowledgeBaseViewProps) {
  const [filter, setFilter] = useState<'all' | 'briefs' | 'entities' | 'files'>('all');
  const [query, setQuery] = useState('');
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);

  useEffect(() => {
    return () => {
      if (preview?.objectUrl) URL.revokeObjectURL(preview.objectUrl);
    };
  }, [preview]);

  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const q = query.trim().toLowerCase();

  const filteredBriefs = useMemo(() => {
    if (filter !== 'all' && filter !== 'briefs') return [];
    return briefs
      .filter((b) => {
        if (!q) return true;
        return `${b.title} ${b.summary} ${b.category} ${b.sourceLabel}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [briefs, filter, q]);

  const filteredEntities = useMemo(() => {
    if (filter !== 'all' && filter !== 'entities') return [];
    return entities.filter((e) => {
      if (!q) return true;
      return `${e.name} ${e.roleOrSector} ${e.notes}`.toLowerCase().includes(q);
    });
  }, [entities, filter, q]);

  const filteredFiles = useMemo(() => {
    if (filter !== 'all' && filter !== 'files') return [];
    return keptFiles.filter((f) => {
      if (!q) return true;
      return `${f.title} ${f.summary} ${f.fileName} ${f.contentExcerpt} ${f.url}`
        .toLowerCase()
        .includes(q);
    });
  }, [keptFiles, filter, q]);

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

  const totalShown =
    filteredBriefs.length + filteredEntities.length + filteredFiles.length;

  return (
    <div className="space-y-5">
      {/* Header & Search */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700/80">
            Private Vault
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-0.5">
            Knowledge Base
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Cleansed briefs, key people &amp; organizations, and kept original files organized by Mes
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search briefs, people, or kept files..."
            className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300/90 rounded-xl shadow-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: `All (${briefs.length + entities.length + keptFiles.length})` },
            { id: 'briefs', label: `Cleansed Briefs (${briefs.length})` },
            { id: 'entities', label: `People & Orgs (${entities.length})` },
            { id: 'files', label: `Kept Files (${keptFiles.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              filter === tab.id
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white border border-slate-200/90 text-slate-600 hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {fileError && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700 flex items-center justify-between gap-2">
          <span>{fileError}</span>
          <button
            type="button"
            onClick={() => setFileError(null)}
            className="text-red-700 hover:text-red-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* CLEANSED BRIEFS */}
      {filteredBriefs.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Cleansed Briefs
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredBriefs.map((brief) => {
              const cat = CATEGORY_STYLE[brief.category] || CATEGORY_STYLE.general;
              return (
              <article
                key={brief.id}
                className="mes-card rounded-2xl p-5 flex flex-col justify-between gap-3.5 hover:border-slate-300 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`px-2.5 py-0.5 rounded-full border font-semibold ${cat.cls}`}>
                      {cat.label}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void onToggleBriefPin(brief.id)}
                        title={brief.pinned ? 'Unpin brief' : 'Pin brief to top'}
                        className={`p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer ${
                          brief.pinned ? 'text-emerald-600' : 'text-slate-400 hover:text-slate-700'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteBrief(brief.id)}
                        title="Delete brief"
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-slate-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">{brief.title}</h3>
                  <BulletNotes text={brief.summary} accent="emerald" />
                </div>
                <p className="text-[11px] text-slate-400 pt-2.5 border-t border-slate-100 font-mono">
                  {brief.sourceLabel} · {brief.createdAt.slice(0, 10)}
                </p>
              </article>
              );
            })}
          </div>
        </section>
      )}

      {/* PEOPLE & ORGANIZATIONS */}
      {filteredEntities.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            People &amp; Organizations
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredEntities.map((entity) => {
              const rels = entityRelations.filter(
                (r) => r.sourceId === entity.id || r.targetId === entity.id
              );
              return (
                <article
                  key={entity.id}
                  className="mes-card rounded-2xl p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                        {entity.kind === 'corporation' ? (
                          <Building2 className="w-4 h-4" />
                        ) : (
                          <User className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 truncate">
                          {entity.name}
                        </h3>
                        <p className="text-xs text-slate-500 truncate">
                          {entity.roleOrSector ||
                            (entity.kind === 'corporation' ? 'Organization' : 'Person')}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 capitalize shrink-0">
                      {entity.kind === 'corporation' ? 'Org' : 'Person'}
                    </span>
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
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 text-xs"
                          >
                            <span>
                              {isSource
                                ? `${r.relationLabel} → ${other.name}`
                                : `${other.name} · ${r.relationLabel}`}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* KEPT FILES & LINKS */}
      {filteredFiles.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Kept Files &amp; Links
          </h2>
          <div className="mes-card rounded-2xl divide-y divide-slate-200/80 overflow-hidden">
            {filteredFiles.map((item) => {
              const cleanUrl = safeHttpUrl(item.url);
              const isBusy = busyFileId === item.id;
              return (
                <div
                  key={item.id}
                  className="px-5 py-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      {item.kind === 'link' ? (
                        <Link2 className="w-3.5 h-3.5 text-blue-700" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-slate-500" />
                      )}
                      <span className="capitalize font-medium text-slate-700">
                        {item.kind === 'file' ? 'Kept File' : 'Saved Link'}
                      </span>
                      {item.fileSize > 0 && (
                        <>
                          <span>·</span>
                          <span className="font-mono">
                            {Math.max(1, Math.round(item.fileSize / 1024))} KB
                          </span>
                        </>
                      )}
                      {item.driveFileId && (
                        <>
                          <span>·</span>
                          <span className="text-emerald-700 font-medium">
                            Private Google Drive
                          </span>
                        </>
                      )}
                    </div>

                    {cleanUrl ? (
                      <a
                        href={cleanUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"
                      >
                        <span>{item.title}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <h3 className="text-sm font-semibold text-slate-900">
                        {item.title}
                      </h3>
                    )}

                    {item.summary && (
                      <div className="pt-0.5">
                        <BulletNotes text={item.summary} accent="slate" />
                      </div>
                    )}
                  </div>

                  {item.kind === 'file' && (
                    <div className="shrink-0 flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePreviewFile(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-50"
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
                        onClick={() => void handleDownloadFile(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-50"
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
        </section>
      )}

      {totalShown === 0 && (
        <div className="mes-card rounded-2xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">No matching knowledge items.</p>
          <p className="text-xs text-slate-500">
            Text notes or attach files in Message — they will be cleaned and indexed here automatically.
          </p>
        </div>
      )}

      {/* Inline File Preview Modal */}
      {preview && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={preview.title}
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  aria-label="Close preview"
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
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
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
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
