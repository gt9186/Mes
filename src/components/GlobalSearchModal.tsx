import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  FileText,
  Search,
  Users,
  X,
} from 'lucide-react';
import type { SearchDocKind, SearchDocument, SearchHit } from '../hooks/useGlobalSearch';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  searchAll: (query: string, limit?: number) => SearchHit[];
  totalIndexed: number;
  onSelectResult: (doc: SearchDocument) => void;
}

const KIND_META: Record<SearchDocKind, { label: string; icon: typeof FileText }> = {
  brief: { label: 'Brief', icon: BookOpen },
  entity: { label: 'Entity', icon: Users },
  file: { label: 'File', icon: FileText },
  event: { label: 'Calendar', icon: Calendar },
  reminder: { label: 'Reminder', icon: Bell },
};

export function GlobalSearchModal({
  open,
  onClose,
  searchAll,
  totalIndexed,
  onSelectResult,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const hits = query.trim() ? searchAll(query, 15) : [];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Global workspace search"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-3">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${totalIndexed} briefs, people, kept files, calendar & reminders...`}
            className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1 text-slate-400 hover:text-slate-800 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto divide-y divide-slate-100">
          {!query.trim() ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              Type a person, organization, gate, radio channel, event, or filename.
            </div>
          ) : hits.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              No matches for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            hits.map((hit) => {
              const meta = KIND_META[hit.kind];
              const Icon = meta.icon;
              return (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => {
                    onSelectResult(hit);
                    onClose();
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-start gap-3 cursor-pointer"
                >
                  <Icon className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {hit.title}
                      </p>
                      <span className="text-[11px] font-mono text-slate-400 shrink-0">
                        {meta.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate">{hit.subtitle}</p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
