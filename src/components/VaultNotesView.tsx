import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Pin,
  Search,
  X,
} from 'lucide-react';
import {
  safeHttpUrl,
  safeOriginalAssetUrl,
  type IntelCategory,
  type IntelLogItem,
  type VaultItem,
} from '../types/mes';

interface VaultNotesViewProps {
  intelLogs: IntelLogItem[];
  vaultItems: VaultItem[];
  loading: boolean;
  fetchOriginalBlob: (originalPath: string, mimeType?: string) => Promise<Blob>;
}

const CATEGORY_LABEL: Record<IntelCategory, string> = {
  vip_access: 'VIP & Access',
  perimeter: 'Perimeter',
  vendor: 'Vendor / Freight',
  incident: 'Incident / Risk',
  briefing: 'Briefing Note',
  general: 'General',
};

interface PreviewState {
  title: string;
  fileName: string;
  mimeType: string;
  objectUrl: string;
  textPreview?: string;
}

export function VaultNotesView({
  intelLogs,
  vaultItems,
  loading,
  fetchOriginalBlob,
}: VaultNotesViewProps) {
  const [tab, setTab] = useState<'all' | 'notes' | 'links' | 'files'>('all');
  const [search, setSearch] = useState('');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);

  useEffect(() => {
    return () => {
      if (preview?.objectUrl) {
        URL.revokeObjectURL(preview.objectUrl);
      }
    };
  }, [preview]);

  function closePreview() {
    setPreview(null);
  }

  const filteredNotes = useMemo(() => {
    if (tab === 'links' || tab === 'files') return [];
    const q = search.trim().toLowerCase();
    return intelLogs
      .filter((n) => {
        if (!q) return true;
        return `${n.headline} ${n.summary} ${n.source}`.toLowerCase().includes(q);
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [intelLogs, search, tab]);

  const filteredVault = useMemo(() => {
    if (tab === 'notes') return [];
    const q = search.trim().toLowerCase();
    return vaultItems
      .filter((v) => {
        if (tab === 'links' && v.kind !== 'link') return false;
        if (tab === 'files' && v.kind !== 'file') return false;
        if (!q) return true;
        return `${v.title} ${v.summary} ${v.url} ${v.fileName} ${v.contentExcerpt}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [vaultItems, search, tab]);

  async function handlePreviewOriginal(item: VaultItem) {
    const assetUrl = safeOriginalAssetUrl(item.originalPath);
    if (!assetUrl) return;
    setPreviewError(null);

    const isText =
      item.mimeType.startsWith('text/') ||
      item.mimeType === 'application/json' ||
      /\.(txt|md|markdown|csv|json|log|tsv|yml|yaml)$/i.test(item.fileName || item.title);

    setLoadingId(item.id);
    try {
      const mimeType =
        item.mimeType || (isText ? 'text/plain' : 'application/octet-stream');
      const blob = await fetchOriginalBlob(item.originalPath, mimeType);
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
      setPreviewError(
        err instanceof Error ? err.message : 'Unable to preview original file.'
      );
    } finally {
      setLoadingId(null);
    }
  }

  async function handleDownloadOriginal(item: VaultItem) {
    if (!safeOriginalAssetUrl(item.originalPath)) return;
    setPreviewError(null);
    setDownloadingId(item.id);
    try {
      const blob = await fetchOriginalBlob(
        item.originalPath,
        item.mimeType || 'application/octet-stream'
      );
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = item.fileName || item.title || 'original-file';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (err) {
      setPreviewError(
        err instanceof Error ? err.message : 'Unable to download original file.'
      );
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'notes', label: 'Notes' },
              { id: 'links', label: 'Links' },
              { id: 'files', label: 'Originals & Files' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 sm:flex-initial sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes, links, archived files..."
            aria-label="Search notes and vault"
            className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
          />
        </div>
      </div>

      {previewError && (
        <div className="bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-700 flex items-center justify-between gap-2">
          <span>{previewError}</span>
          <button
            type="button"
            onClick={() => setPreviewError(null)}
            className="text-red-700 hover:text-red-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Vault Links & Archived Originals */}
      {filteredVault.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Links &amp; Archived Original Files
            </h2>
          </div>
          <div className="divide-y divide-slate-200">
            {filteredVault.map((item) => {
              const cleanUrl = safeHttpUrl(item.url);
              const originalAssetUrl = safeOriginalAssetUrl(item.originalPath);
              const isBusy = loadingId === item.id;

              return (
                <div
                  key={item.id}
                  className="px-5 py-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-700 capitalize">
                        {item.kind}
                      </span>
                      {item.fileName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{item.fileName}</span>
                        </>
                      )}
                      {item.fileSize > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {Math.max(1, Math.round(item.fileSize / 1024))} KB
                          </span>
                        </>
                      )}
                      {originalAssetUrl && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 font-medium">
                            Original archived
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
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    ) : (
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                        <h3 className="text-sm font-semibold text-slate-900">
                          {item.title}
                        </h3>
                      </div>
                    )}

                    {item.summary && (
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {item.summary}
                      </p>
                    )}

                    {item.contentExcerpt && (
                      <pre className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded text-xs font-mono text-slate-700 whitespace-pre-wrap max-h-40 overflow-y-auto">
                        {item.contentExcerpt}
                      </pre>
                    )}
                  </div>

                  <div className="shrink-0 flex items-center gap-1.5">
                    {originalAssetUrl && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handlePreviewOriginal(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer whitespace-nowrap disabled:opacity-60"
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
                          disabled={downloadingId === item.id}
                          onClick={() => void handleDownloadOriginal(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer whitespace-nowrap disabled:opacity-60"
                        >
                          {downloadingId === item.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>Download</span>
                        </button>
                      </>
                    )}
                    {item.pinned && (
                      <Pin className="w-3.5 h-3.5 text-blue-700 ml-1" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Operational Notes */}
      {filteredNotes.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Briefing &amp; Operational Notes
            </h2>
          </div>
          <div className="divide-y divide-slate-200">
            {filteredNotes.map((note) => (
              <article
                key={note.id}
                className="px-5 py-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-4"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                    <span
                      className={
                        note.urgency === 'urgent'
                          ? 'text-red-700 font-semibold'
                          : note.urgency === 'attention'
                            ? 'text-amber-700 font-semibold'
                            : 'text-slate-600'
                      }
                    >
                      {note.urgency === 'urgent'
                        ? 'Urgent'
                        : note.urgency === 'attention'
                          ? 'Attention'
                          : 'Routine'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{CATEGORY_LABEL[note.category] || 'General'}</span>
                    {note.source && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{note.source}</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {note.headline}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                    {note.summary}
                  </p>
                </div>

                {note.pinned && (
                  <Pin className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-1" />
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {!loading && filteredNotes.length === 0 && filteredVault.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">
            No matching notes, links, or archived files.
          </p>
          <p className="text-xs text-slate-500">
            Drop notes, links, PDFs, or images into <span className="font-mono">inbox/</span> on GitHub to archive them here.
          </p>
        </div>
      )}

      {/* Inline Original Preview Modal */}
      {preview && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={preview.title}
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
                <button
                  type="button"
                  onClick={closePreview}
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
