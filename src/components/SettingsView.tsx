import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  downloadKnowledgeBaseBackup,
  type CalendarEvent,
  type GoogleUserProfile,
  type KnowledgeBaseStore,
  type ReminderItem,
} from '../types/mes';

interface SettingsViewProps {
  store: KnowledgeBaseStore;
  events: CalendarEvent[];
  reminders: ReminderItem[];
  isConnected: boolean;
  userProfile: GoogleUserProfile | null;
  syncing: boolean;
  lastSyncedAt: string;
  googleClientId: string;
  geminiApiKey: string;
  geminiModel: string;
  onConnectGoogle: () => Promise<boolean>;
  onDisconnectGoogle: () => void;
  onRefreshSync: () => Promise<void>;
  onSaveCredentials: (params: {
    googleClientId: string;
    geminiApiKey: string;
    geminiModel: string;
  }) => Promise<void>;
}

export function SettingsView({
  store,
  events,
  reminders,
  isConnected,
  userProfile,
  syncing,
  lastSyncedAt,
  googleClientId,
  geminiApiKey,
  geminiModel,
  onConnectGoogle,
  onDisconnectGoogle,
  onRefreshSync,
  onSaveCredentials,
}: SettingsViewProps) {
  const [clientInput, setClientInput] = useState(googleClientId);
  const [apiKeyInput, setApiKeyInput] = useState(geminiApiKey);
  const [modelInput, setModelInput] = useState(geminiModel);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [copiedOrigin, setCopiedOrigin] = useState(false);

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://gt9186.github.io';

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await onSaveCredentials({
        googleClientId: clientInput,
        geminiApiKey: apiKeyInput,
        geminiModel: modelInput,
      });
      setSavedMsg(
        isConnected
          ? 'Saved locally and synced your Gemini settings to your private Google Drive folder.'
          : 'Saved in this browser. Click Connect Google Account below to sync Calendar, Tasks, and private Drive.'
      );
    } finally {
      setSaving(false);
    }
  }

  function handleCopyOrigin() {
    navigator.clipboard?.writeText(currentOrigin);
    setCopiedOrigin(true);
    setTimeout(() => setCopiedOrigin(false), 1800);
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="pb-4 border-b border-slate-200">
        <h1 className="text-xl font-bold tracking-tight text-slate-900">
          Settings &amp; Connections
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Zero-server private architecture: your Knowledge Base and kept files live privately in your own Google Drive — never in GitHub.
        </p>
      </div>

      {/* GOOGLE CONNECTION CARD */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Google Account (Calendar · Tasks · Private Drive)
              </h2>
              {isConnected ? (
                <p className="text-xs text-emerald-700 font-medium mt-0.5">
                  Connected{userProfile?.email ? ` as ${userProfile.email}` : ''}
                  {lastSyncedAt
                    ? ` · Synced ${lastSyncedAt.slice(11, 16)} UTC`
                    : ''}
                </p>
              ) : (
                <p className="text-xs text-slate-500 mt-0.5">
                  Not connected yet — currently showing preview data.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isConnected ? (
              <>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void onRefreshSync()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  <span>Sync Now</span>
                </button>
                <button
                  type="button"
                  onClick={onDisconnectGoogle}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-red-50 hover:text-red-700 hover:border-red-200 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={syncing || !clientInput.trim()}
                onClick={async () => {
                  if (clientInput.trim() !== googleClientId) {
                    await onSaveCredentials({
                      googleClientId: clientInput,
                      geminiApiKey: apiKeyInput,
                      geminiModel: modelInput,
                    });
                  }
                  await onConnectGoogle();
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{syncing ? 'Connecting...' : 'Connect Google Account'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-slate-100 text-xs">
          <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
            <p className="font-medium text-slate-800">Google Calendar</p>
            <p className="text-slate-500 mt-0.5">
              Pulls Today&apos;s Schedule &amp; adds confirmed events
            </p>
          </div>
          <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
            <p className="font-medium text-slate-800">Google Tasks</p>
            <p className="text-slate-500 mt-0.5">
              Syncs Reminders for phone alerts &amp; completion
            </p>
          </div>
          <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
            <p className="font-medium text-slate-800">Private Drive Vault</p>
            <p className="text-slate-500 mt-0.5">
              Only touches Mes&apos;s own <span className="font-mono">Mes Assistant/</span> folder
            </p>
          </div>
        </div>
      </section>

      {/* CREDENTIALS FORM */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-start gap-2.5">
          <KeyRound className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Google OAuth Client ID &amp; Gemini API Key
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              100% free tier — no Google Cloud billing required. Once signed into Google, your Gemini key is saved privately inside <span className="font-mono">Mes Assistant/mes-settings.json</span> in your Google Drive so it follows you across phone &amp; desktop.
            </p>
          </div>
        </div>

        {savedMsg && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-xs text-emerald-800 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="google-client-id" className="block text-xs font-medium text-slate-700">
              Google OAuth 2.0 Client ID (Web Application)
            </label>
            <input
              id="google-client-id"
              type="text"
              value={clientInput}
              onChange={(e) => setClientInput(e.target.value)}
              placeholder="1234567890-abcdefg.apps.googleusercontent.com"
              className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              <span>Add this Authorized JavaScript Origin in Google Cloud Console:</span>
              <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono">
                {currentOrigin}
              </code>
              <button
                type="button"
                onClick={handleCopyOrigin}
                className="inline-flex items-center gap-1 text-blue-700 hover:underline cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>{copiedOrigin ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="gemini-api-key" className="block text-xs font-medium text-slate-700">
                Gemini API Key (from Google AI Studio)
              </label>
              <div className="relative">
                <input
                  id="gemini-api-key"
                  type={showKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="AIza..."
                  className="w-full pl-3 pr-9 py-2 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="gemini-model" className="block text-xs font-medium text-slate-700">
                Gemini Model
              </label>
              <input
                id="gemini-model"
                type="text"
                value={modelInput}
                onChange={(e) => setModelInput(e.target.value)}
                placeholder="gemini-flash-latest"
                className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </form>
      </section>

      {/* BACKUP CARD */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-slate-900">Export Full Backup</h2>
          <p className="text-xs text-slate-500">
            Download a portable JSON snapshot of your Knowledge Base ({store.briefs.length} briefs,{' '}
            {store.entities.length} entities, {store.keptFiles.length} kept files), reminders, and calendar snapshot.
          </p>
        </div>
        <button
          type="button"
          onClick={() => downloadKnowledgeBaseBackup(store, reminders, events)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer shrink-0 self-start sm:self-center"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download JSON</span>
        </button>
      </section>
    </div>
  );
}
