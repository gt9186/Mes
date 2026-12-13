import { useState, type FormEvent } from 'react';
import { Check, Download, ExternalLink, FolderGit2, Lock, Upload } from 'lucide-react';
import { downloadStoreJsonBackup, type MesStore } from '../types/mes';

interface SettingsViewProps {
  store: MesStore;
  encrypted: boolean;
  onLock: () => void;
  savedRepoUrl: string;
  githubLinks: {
    configured: boolean;
    repoUrl: string;
    uploadInboxUrl: string;
    newFileInboxUrl: string;
    actionsUrl: string;
  };
  onSaveRepoUrl: (url: string) => boolean;
}

export function SettingsView({
  store,
  encrypted,
  onLock,
  savedRepoUrl,
  githubLinks,
  onSaveRepoUrl,
}: SettingsViewProps) {
  const [repoInput, setRepoInput] = useState(savedRepoUrl || githubLinks.repoUrl);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  function handleSaveRepo(e: FormEvent) {
    e.preventDefault();
    setSaveMessage(null);
    setSaveError(null);
    const ok = onSaveRepoUrl(repoInput);
    if (!ok) {
      setSaveError('Enter a valid GitHub repository URL like https://github.com/username/repo');
      return;
    }
    setSaveMessage(
      repoInput.trim()
        ? 'GitHub repository URL saved in this browser.'
        : 'Cleared custom repository URL.'
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Architecture & Sync Summary */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-start gap-3">
          <FolderGit2 className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              GitHub Pages + Actions Static Architecture
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              This dashboard runs 100% statically from <span className="font-mono">public/data/store.json</span> and <span className="font-mono">vault/originals/</span>. GitHub Actions runs <span className="font-mono">scripts/process-inbox.mjs</span> every 6 hours and on any commit to <span className="font-mono">inbox/</span>.
            </p>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="flex items-center justify-between gap-2 py-1">
            <span className="text-slate-500">Last Batch Run</span>
            <span className="font-mono tabular-nums text-slate-900">
              {store.lastProcessedAt
                ? store.lastProcessedAt.slice(0, 19).replace('T', ' ')
                : 'Not yet run'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 py-1">
            <span className="text-slate-500">Tasks &amp; Schedule</span>
            <span className="font-mono tabular-nums text-slate-700">
              {store.tasks.length} tasks · {store.meetings.length} meetings
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 py-1">
            <span className="text-slate-500">Knowledge &amp; Vault</span>
            <span className="font-mono tabular-nums text-slate-700">
              {store.intelLogs.length} notes · {store.vaultItems.length} vault
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 py-1">
            <span className="text-slate-500">Entities &amp; Relations</span>
            <span className="font-mono tabular-nums text-slate-700">
              {store.entities.length} entities · {store.entityRelations.length} links
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 py-1 sm:col-span-2 border-t border-slate-100 pt-2.5">
            <span className="text-slate-500">Client-Side Encryption</span>
            <div className="flex items-center gap-2">
              <span
                className={`font-mono ${
                  encrypted ? 'text-emerald-700 font-medium' : 'text-amber-700'
                }`}
              >
                {encrypted ? 'Enabled (PBKDF2 + AES-256-GCM)' : 'Off (Local Dev Mode)'}
              </span>
              {encrypted && (
                <button
                  type="button"
                  onClick={onLock}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                >
                  <Lock className="w-3 h-3" />
                  <span>Lock now</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* GitHub Repository Link for Quick Inbox Uploads */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-slate-900">
            GitHub Repository Link (Inbox Drop Shortcut)
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            When hosted on <span className="font-mono">*.github.io</span>, Mes auto-detects your repository. You can also set it manually here for local or preview sessions.
          </p>
        </div>

        {saveError && (
          <div className="bg-red-50 border border-red-200 rounded p-2.5 text-xs text-red-700">
            {saveError}
          </div>
        )}
        {saveMessage && (
          <div className="bg-emerald-50 border border-emerald-200 rounded p-2.5 text-xs text-emerald-800 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{saveMessage}</span>
          </div>
        )}

        <form onSubmit={handleSaveRepo} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder="https://github.com/your-username/your-mes-repo"
            aria-label="GitHub Repository URL"
            className="flex-1 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
          />
          <button
            type="submit"
            className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            Save URL
          </button>
        </form>

        {githubLinks.configured && (
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
            <a
              href={githubLinks.uploadInboxUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Open inbox/ upload</span>
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </a>
            <a
              href={githubLinks.actionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-50"
            >
              <span>Run workflow on GitHub</span>
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </a>
          </div>
        )}
      </section>

      {/* Download Full JSON Backup */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-slate-900">
            Download Full JSON Backup
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Export the complete <span className="font-mono">store.json</span> dataset (tasks, schedule, notes, vault metadata, entities, relationships, and inbox history) as a single portable JSON file.
          </p>
        </div>

        <div>
          <button
            type="button"
            onClick={() => downloadStoreJsonBackup(store)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download Full JSON Backup</span>
          </button>
        </div>
      </section>
    </div>
  );
}
