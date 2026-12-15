import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  AI_PROVIDER_PRESETS,
  testAiConnection,
  type AiProvider,
} from '../services/geminiAssistant';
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
  aiProvider: AiProvider;
  aiApiKey: string;
  aiModel: string;
  aiBaseUrl: string;
  onConnectGoogle: () => Promise<boolean>;
  onDisconnectGoogle: () => void;
  onRefreshSync: () => Promise<void>;
  onSaveCredentials: (params: {
    googleClientId: string;
    aiProvider: AiProvider;
    aiApiKey: string;
    aiModel: string;
    aiBaseUrl: string;
  }) => Promise<void>;
}

const PROVIDER_LIST: AiProvider[] = [
  'deepseek',
  'openrouter',
  'groq',
  'custom',
  'gemini',
];

export function SettingsView({
  store,
  events,
  reminders,
  isConnected,
  userProfile,
  syncing,
  lastSyncedAt,
  googleClientId,
  aiProvider,
  aiApiKey,
  aiModel,
  aiBaseUrl,
  onConnectGoogle,
  onDisconnectGoogle,
  onRefreshSync,
  onSaveCredentials,
}: SettingsViewProps) {
  const [clientInput, setClientInput] = useState(googleClientId);
  const [providerInput, setProviderInput] = useState<AiProvider>(aiProvider);
  const [apiKeyInput, setApiKeyInput] = useState(aiApiKey);
  const [modelInput, setModelInput] = useState(aiModel);
  const [baseUrlInput, setBaseUrlInput] = useState(aiBaseUrl);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [copiedOrigin, setCopiedOrigin] = useState(false);

  // Sync inputs when private Drive settings load after mount
  useEffect(() => {
    setClientInput(googleClientId);
  }, [googleClientId]);

  useEffect(() => {
    setProviderInput(aiProvider);
  }, [aiProvider]);

  useEffect(() => {
    setApiKeyInput(aiApiKey);
  }, [aiApiKey]);

  useEffect(() => {
    setModelInput(aiModel);
  }, [aiModel]);

  useEffect(() => {
    setBaseUrlInput(aiBaseUrl);
  }, [aiBaseUrl]);

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://gt9186.github.io';
  const preset = AI_PROVIDER_PRESETS[providerInput];

  function handleProviderChange(nextProvider: AiProvider) {
    setProviderInput(nextProvider);
    setModelInput(AI_PROVIDER_PRESETS[nextProvider].defaultModel);
    setBaseUrlInput(
      nextProvider === 'custom' ? AI_PROVIDER_PRESETS.custom.defaultBaseUrl : ''
    );
    setTestResult(null);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await onSaveCredentials({
        googleClientId: clientInput,
        aiProvider: providerInput,
        aiApiKey: apiKeyInput,
        aiModel: modelInput,
        aiBaseUrl: baseUrlInput,
      });
      setSavedMsg(
        isConnected
          ? 'Saved locally and synced your AI settings privately to Google Drive.'
          : 'Saved in this browser. Click Connect Google Account above to sync Calendar, Tasks, and private Drive.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleTestKey() {
    setTesting(true);
    setTestResult(null);
    try {
      const msg = await testAiConnection({
        provider: providerInput,
        apiKey: apiKeyInput,
        model: modelInput,
        baseUrl: baseUrlInput,
      });
      setTestResult({ ok: true, msg });
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTesting(false);
    }
  }

  function handleCopyOrigin() {
    navigator.clipboard?.writeText(currentOrigin);
    setCopiedOrigin(true);
    setTimeout(() => setCopiedOrigin(false), 1800);
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700/80">
          Private Configuration
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-0.5">
          Settings &amp; Connections
        </h1>
        <p className="text-xs text-slate-600 mt-1">
          Zero-server private architecture: your Knowledge Base and kept files live privately in your own Google Drive — never in GitHub.
        </p>
      </div>

      {/* GOOGLE CONNECTION CARD */}
      <section className="mes-card rounded-2xl p-5 sm:p-6 space-y-4">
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
                  {lastSyncedAt ? ` · Synced ${lastSyncedAt.slice(11, 16)} UTC` : ''}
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
                      aiProvider: providerInput,
                      aiApiKey: apiKeyInput,
                      aiModel: modelInput,
                      aiBaseUrl: baseUrlInput,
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
      <section className="mes-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-2.5">
          <KeyRound className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              AI Assistant Engine &amp; Google OAuth Client ID
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              DeepSeek works natively from Hong Kong directly in your browser. Once signed into Google, your AI key is saved privately in <span className="font-mono">Mes Assistant/mes-settings.json</span> on Google Drive so it follows you across devices.
            </p>
          </div>
        </div>

        {savedMsg && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-xs text-emerald-800 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        {testResult && (
          <div
            className={`rounded-lg px-3 py-2 text-xs border flex items-center gap-1.5 ${
              testResult.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <span>{testResult.msg}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          {/* AI PROVIDER PICKER */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="ai-provider" className="block text-xs font-medium text-slate-700">
                AI Provider
              </label>
              {preset.keyHelpUrl && (
                <a
                  href={preset.keyHelpUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline"
                >
                  <span>Get API key</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <select
              id="ai-provider"
              value={providerInput}
              onChange={(e) => handleProviderChange(e.target.value as AiProvider)}
              className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            >
              {PROVIDER_LIST.map((id) => (
                <option key={id} value={id}>
                  {AI_PROVIDER_PRESETS[id].label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500">{preset.description}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="ai-api-key" className="block text-xs font-medium text-slate-700">
                {preset.label.split(' (')[0]} API Key
              </label>
              <div className="relative">
                <input
                  id="ai-api-key"
                  type={showKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => {
                    setApiKeyInput(e.target.value);
                    setTestResult(null);
                  }}
                  placeholder={preset.keyPlaceholder}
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
              <label htmlFor="ai-model" className="block text-xs font-medium text-slate-700">
                Model
              </label>
              <input
                id="ai-model"
                type="text"
                value={modelInput}
                onChange={(e) => setModelInput(e.target.value)}
                placeholder={preset.defaultModel}
                className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
            </div>
          </div>

          {providerInput === 'custom' && (
            <div className="space-y-1.5">
              <label htmlFor="ai-base-url" className="block text-xs font-medium text-slate-700">
                Custom OpenAI-Compatible Base URL
              </label>
              <input
                id="ai-base-url"
                type="url"
                value={baseUrlInput}
                onChange={(e) => setBaseUrlInput(e.target.value)}
                placeholder="https://dashscope-intl.aliyuncs.com/compatible-mode/v1"
                className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
            </div>
          )}

          {/* GOOGLE OAUTH CLIENT ID */}
          <div className="pt-3 border-t border-slate-100 space-y-1.5">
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
              <span>Authorized JavaScript Origin:</span>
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

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
            <button
              type="button"
              disabled={testing || !apiKeyInput.trim()}
              onClick={() => void handleTestKey()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              {testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Zap className="w-3.5 h-3.5 text-amber-600" />
              )}
              <span>{testing ? 'Testing...' : 'Test AI Key'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* BACKUP CARD */}
      <section className="mes-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
