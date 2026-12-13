import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { SearchDocKind, SearchDocument } from '../hooks/useGlobalSearch';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  searchAll: (
    queryText: string,
    filterKind?: 'all' | SearchDocKind
  ) => Array<SearchDocument & { score: number }>;
  totalIndexed: number;
  onSelectResult: (doc: SearchDocument) => void;
}

export function GlobalSearchModal({
  open,
  onClose,
  searchAll,
  totalIndexed,
  onSelectResult,
}: GlobalSearchModalProps) {
  const [queryText, setQueryText] = useState('');
  const [filterKind, setFilterKind] = useState<'all' | SearchDocKind>('all');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQueryText('');
    setFilterKind('all');
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const results = useMemo(
    () => searchAll(queryText, filterKind),
    [searchAll, queryText, filterKind]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-start justify-center pt-[10vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Global workspace search"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xl"
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-3">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder={`Search ${totalIndexed} records (people, companies, tasks, meetings, notes, vault)...`}
            className="flex-1 text-sm bg-transparent focus:outline-none text-slate-900 placeholder:text-slate-400"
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

        <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'entity', label: 'Entities' },
              { id: 'task', label: 'Tasks' },
              { id: 'meeting', label: 'Schedule' },
              { id: 'note', label: 'Notes' },
              { id: 'vault', label: 'Vault' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterKind(tab.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                filterKind === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="max-h-[55vh] overflow-y-auto divide-y divide-slate-100">
          {!queryText.trim() ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Type a name, company, venue zone, briefing, or keyword to jump directly to any record.
            </div>
          ) : results.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No matches for &ldquo;{queryText.trim()}&rdquo;.
            </div>
          ) : (
            results.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => {
                  onSelectResult(doc);
                  onClose();
                }}
                className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-start justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {doc.title}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{doc.subtitle}</p>
                  {doc.body && (
                    <p className="text-xs text-slate-600 line-clamp-1">{doc.body}</p>
                  )}
                </div>
                <span className="text-xs font-medium text-blue-700 shrink-0">
                  Jump
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
