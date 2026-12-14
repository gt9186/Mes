import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  GitBranch,
  Layers,
  Loader2,
  ShieldCheck,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type { DreamProposal } from '../types/mes';

interface DreamReportModalProps {
  proposal: DreamProposal | null;
  onApply: () => Promise<void>;
  onDismiss: () => void;
}

export function DreamReportModal({
  proposal,
  onApply,
  onDismiss,
}: DreamReportModalProps) {
  const [applying, setApplying] = useState(false);

  if (!proposal) return null;

  const topicEntries = Object.entries(proposal.topicSummaries);
  const totalTags =
    proposal.briefUpdates.reduce((acc, u) => acc + u.semanticTags.length, 0) +
    proposal.fileUpdates.reduce((acc, u) => acc + u.semanticTags.length, 0) +
    proposal.entityUpdates.reduce((acc, u) => acc + u.semanticTags.length, 0);
  const totalBacklinks =
    proposal.briefUpdates.reduce((acc, u) => acc + u.linkedEntityIds.length, 0) +
    proposal.fileUpdates.reduce((acc, u) => acc + u.linkedEntityIds.length, 0);

  async function handleApply() {
    setApplying(true);
    try {
      await onApply();
    } finally {
      setApplying(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Dream Consolidation Report"
      onClick={onDismiss}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] bg-white border border-slate-200 rounded-2xl shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#0f172a] text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/40 text-indigo-200 flex items-center justify-center shrink-0">
              <Sparkles className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight truncate">
                Dream Consolidation Report
              </h2>
              <p className="text-xs text-slate-300 truncate">
                Non-destructive preview — your original ground-level notes stay untouched
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close Dream report"
            className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 bg-[#f7f9fc]">
          {/* Summary + Guarantee */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <p className="text-sm font-medium text-slate-900 leading-relaxed">
              {proposal.summaryLine}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-medium">
                <Layers className="w-3.5 h-3.5" />
                {topicEntries.length} Topic Hubs
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
                <GitBranch className="w-3.5 h-3.5" />
                {totalBacklinks} note-entity links · {proposal.newRelations.length} new relations
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-medium">
                <Tag className="w-3.5 h-3.5" />
                {totalTags} semantic tags
              </span>
            </div>
            <p className="text-xs text-emerald-700 flex items-center gap-1.5 pt-1">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Zero ground-level notes will be deleted or rewritten. 1-tap Undo stays available after applying.</span>
            </p>
          </div>

          {/* Flagged Insights & Conflicts */}
          {proposal.insights.length > 0 && (
            <section className="bg-amber-50/85 border border-amber-200 rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Insights, Patterns &amp; Flagged Conflicts</span>
              </h3>
              <ul className="space-y-1.5 text-sm text-amber-950">
                {proposal.insights.map((insight, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-600 shrink-0 mt-2" />
                    <span>{insight}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Topic Hubs & Formulated Overviews */}
          {topicEntries.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Formulated Topic Hubs ({topicEntries.length})
              </h3>
              <div className="grid grid-cols-1 gap-3">
                {topicEntries.map(([topic, summary]) => (
                  <div
                    key={topic}
                    className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5"
                  >
                    <h4 className="text-sm font-semibold text-slate-900">{topic}</h4>
                    <p className="text-xs sm:text-sm text-slate-600 whitespace-pre-line leading-relaxed">
                      {summary}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Discovered Entities & New Relations */}
          {(proposal.newEntities.length > 0 || proposal.newRelations.length > 0) && (
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                New Entities &amp; Connections Discovered
              </h3>
              {proposal.newEntities.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {proposal.newEntities.map((ne) => (
                    <span
                      key={ne.name}
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs font-medium"
                    >
                      + {ne.name} ({ne.kind === 'corporation' ? 'Org' : 'Person'})
                    </span>
                  ))}
                </div>
              )}
              {proposal.newRelations.length > 0 && (
                <ul className="space-y-1 text-xs sm:text-sm text-slate-700">
                  {proposal.newRelations.map((r, idx) => (
                    <li key={idx}>
                      <span className="font-semibold text-slate-900">{r.sourceName}</span>{' '}
                      <span className="text-indigo-700 font-medium">— {r.relationLabel} →</span>{' '}
                      <span className="font-semibold text-slate-900">{r.targetName}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-white border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={applying}
            onClick={onDismiss}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={applying}
            onClick={() => void handleApply()}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 cursor-pointer disabled:opacity-50"
          >
            {applying ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Check className="w-4 h-4" />
            )}
            <span>{applying ? 'Applying to Vault...' : 'Apply Dream'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
