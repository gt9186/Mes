import { useState } from 'react';
import {
  Bell,
  BookOpen,
  Building2,
  Calendar,
  Check,
  Eye,
  FileText,
  GitBranch,
  Pencil,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  formatFriendlyDate,
  type CalendarEvent,
  type EntityItem,
  type EntityRelation,
  type KeptFile,
  type KnowledgeBrief,
  type ReminderItem,
} from '../types/mes';

interface EntityDossierDrawerProps {
  entity: EntityItem | null;
  entities: EntityItem[];
  entityRelations: EntityRelation[];
  briefs: KnowledgeBrief[];
  keptFiles: KeptFile[];
  events: CalendarEvent[];
  reminders: ReminderItem[];
  onClose: () => void;
  onSelectEntity: (entityId: string) => void;
  onPreviewFile: (item: KeptFile) => Promise<void>;
  onUpdateEntity?: (
    entityId: string,
    patch: {
      name: string;
      kind: EntityItem['kind'];
      roleOrSector: string;
      notes: string;
      externalUrl: string;
    }
  ) => Promise<void>;
  onDeleteEntity?: (entityId: string) => Promise<void>;
}

function splitBullets(raw: string): string[] {
  const trimmed = (raw || '').trim();
  if (!trimmed) return [];
  const lines = trimmed
    .split(/\r?\n+/)
    .map((line) => line.replace(/^\s*(?:[-•*–—]+|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
  if (lines.length > 1) return lines;
  return lines[0]
    .split(/(?<=[.!?。！？])\s+(?=[A-Z0-9\u4e00-\u9fff])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function EntityDossierDrawer({
  entity,
  entities,
  entityRelations,
  briefs,
  keptFiles,
  events,
  reminders,
  onClose,
  onSelectEntity,
  onPreviewFile,
  onUpdateEntity,
  onDeleteEntity,
}: EntityDossierDrawerProps) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftKind, setDraftKind] = useState<EntityItem['kind']>('person');
  const [draftRole, setDraftRole] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftUrl, setDraftUrl] = useState('');
  const [saving, setSaving] = useState(false);

  if (!entity) return null;

  function startEditing() {
    if (!entity) return;
    setDraftName(entity.name);
    setDraftKind(entity.kind);
    setDraftRole(entity.roleOrSector);
    setDraftNotes(entity.notes);
    setDraftUrl(entity.externalUrl);
    setEditing(true);
  }

  async function handleSaveEntity() {
    if (!entity || !onUpdateEntity || !draftName.trim()) return;
    setSaving(true);
    try {
      await onUpdateEntity(entity.id, {
        name: draftName.trim(),
        kind: draftKind,
        roleOrSector: draftRole.trim(),
        notes: draftNotes.trim(),
        externalUrl: draftUrl.trim(),
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  const entityMap = new Map(entities.map((e) => [e.id, e]));
  const matchTokens = [entity.name, ...(entity.aliases || [])]
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 2);

  const mentionsEntity = (haystack: string) => {
    const lower = haystack.toLowerCase();
    return matchTokens.some((t) => lower.includes(t));
  };

  const rels = entityRelations.filter(
    (r) => r.sourceId === entity.id || r.targetId === entity.id
  );

  const linkedBriefs = briefs.filter(
    (b) =>
      (b.linkedEntityIds || []).includes(entity.id) ||
      mentionsEntity(`${b.title} ${b.summary}`)
  );

  const linkedFiles = keptFiles.filter(
    (f) =>
      (f.linkedEntityIds || []).includes(entity.id) ||
      mentionsEntity(`${f.title} ${f.summary} ${f.fileName} ${f.contentExcerpt}`)
  );

  const linkedEvents = events.filter((ev) =>
    mentionsEntity(`${ev.title} ${ev.location} ${ev.description} ${ev.attendees.join(' ')}`)
  );

  const linkedReminders = reminders.filter(
    (r) => r.status !== 'completed' && mentionsEntity(`${r.title} ${r.notes}`)
  );

  const noteBullets = splitBullets(entity.notes);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`${entity.name} Dossier`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dossier Header */}
        <div className="px-6 py-5 bg-[#0f172a] text-white flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-indigo-500/25 border border-indigo-400/40 text-indigo-100 flex items-center justify-center shrink-0">
              {entity.kind === 'corporation' ? (
                <Building2 className="w-5 h-5" />
              ) : (
                <User className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold tracking-tight truncate">
                  {entity.name}
                </h2>
                <span className="text-xs px-2 py-0.5 rounded-full bg-white/15 text-slate-100 capitalize">
                  {entity.kind === 'corporation' ? 'Organization' : 'Person'}
                </span>
              </div>
              {entity.roleOrSector && (
                <p className="text-xs text-slate-300 mt-0.5">{entity.roleOrSector}</p>
              )}
              {entity.aliases && entity.aliases.length > 0 && (
                <p className="text-xs text-slate-400 mt-1">
                  Also known as: {entity.aliases.join(' · ')}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onUpdateEntity && (
              <button
                type="button"
                onClick={() => (editing ? setEditing(false) : startEditing())}
                title="Edit contact"
                aria-label="Edit contact"
                className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                  editing
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
            {onDeleteEntity && (
              <button
                type="button"
                onClick={() => {
                  void onDeleteEntity(entity.id);
                  onClose();
                }}
                title="Delete contact"
                aria-label="Delete contact"
                className="p-1.5 text-slate-300 hover:text-rose-300 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dossier"
              className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Dossier Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-[#f7f9fc]">
          {editing && (
            <section className="bg-white border border-indigo-200 rounded-xl p-4 space-y-3 text-xs shadow-xs">
              <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-800">
                Edit Contact / Organization
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="Name"
                  className="sm:col-span-2 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                />
                <select
                  value={draftKind}
                  onChange={(e) => setDraftKind(e.target.value as EntityItem['kind'])}
                  aria-label="Entity type"
                  className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                >
                  <option value="person">Person</option>
                  <option value="corporation">Organization</option>
                </select>
              </div>
              <input
                type="text"
                value={draftRole}
                onChange={(e) => setDraftRole(e.target.value)}
                placeholder="Role or sector"
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
              />
              <textarea
                rows={4}
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                placeholder="Notes (one bullet per line)"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500 resize-y"
              />
              <input
                type="url"
                value={draftUrl}
                onChange={(e) => setDraftUrl(e.target.value)}
                placeholder="External URL (optional)"
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving || !draftName.trim()}
                  onClick={() => void handleSaveEntity()}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </section>
          )}
          {/* Profile Notes */}
          {noteBullets.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Profile Notes
              </h3>
              <ul className="space-y-1.5 text-sm text-slate-700 leading-relaxed">
                {noteBullets.map((pt, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0 mt-2.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
              {entity.semanticTags && entity.semanticTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                  {entity.semanticTags.map((tag) => (
                    <span
                      key={tag}
                      className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-600"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Connected Relationships */}
          {rels.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-indigo-600" />
                <span>Connected Entities ({rels.length})</span>
              </h3>
              <div className="flex flex-wrap gap-2">
                {rels.map((r) => {
                  const isSource = r.sourceId === entity.id;
                  const other = entityMap.get(isSource ? r.targetId : r.sourceId);
                  if (!other) return null;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onSelectEntity(other.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs font-medium hover:bg-indigo-100 transition-colors cursor-pointer"
                    >
                      <span>
                        {isSource
                          ? `${r.relationLabel} → ${other.name}`
                          : `${other.name} · ${r.relationLabel}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Backlinked Ground-Level Briefs */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-emerald-600" />
              <span>Linked Ground-Level Briefs ({linkedBriefs.length})</span>
            </h3>
            {linkedBriefs.length === 0 ? (
              <p className="text-xs text-slate-500 bg-white border border-slate-200 rounded-xl p-4">
                No briefs linked yet. Click <strong>Dream</strong> to auto-discover cross-note links.
              </p>
            ) : (
              <div className="space-y-2.5">
                {linkedBriefs.map((b) => (
                  <article
                    key={b.id}
                    className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-slate-900 text-sm">{b.title}</span>
                      <span className="font-mono shrink-0">{b.createdAt.slice(0, 10)}</span>
                    </div>
                    <ul className="space-y-1 text-sm text-slate-600">
                      {splitBullets(b.summary).map((pt, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0 mt-2" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Linked Kept Files */}
          {linkedFiles.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-600" />
                <span>Linked Kept Files ({linkedFiles.length})</span>
              </h3>
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
                {linkedFiles.map((f) => (
                  <div
                    key={f.id}
                    className="p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {f.title}
                      </p>
                      <p className="text-xs text-slate-500 truncate">{f.fileName}</p>
                    </div>
                    {f.kind === 'file' && (
                      <button
                        type="button"
                        onClick={() => void onPreviewFile(f)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 cursor-pointer shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Preview</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Cross-referenced Schedule & Reminders */}
          {(linkedEvents.length > 0 || linkedReminders.length > 0) && (
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Upcoming Schedule &amp; Reminders
              </h3>
              <div className="space-y-2 text-sm">
                {linkedEvents.map((ev) => (
                  <div key={ev.id} className="flex items-center gap-2 text-slate-700">
                    <Calendar className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span className="font-mono text-xs text-slate-500">
                      {formatFriendlyDate(ev.dateKey)} {ev.startTime}
                    </span>
                    <span className="font-medium truncate">{ev.title}</span>
                  </div>
                ))}
                {linkedReminders.map((r) => (
                  <div key={r.id} className="flex items-center gap-2 text-slate-700">
                    <Bell className="w-4 h-4 text-amber-600 shrink-0" />
                    {r.dueDate && (
                      <span className="font-mono text-xs text-slate-500">
                        {formatFriendlyDate(r.dueDate)}
                      </span>
                    )}
                    <span className="truncate">{r.title}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
