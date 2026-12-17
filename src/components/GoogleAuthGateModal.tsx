import { AlertCircle, Loader2, Lock, RefreshCw, Settings, ShieldCheck } from 'lucide-react';

interface GoogleAuthGateModalProps {
  open: boolean;
  isConnected: boolean;
  hasSyncedSession: boolean;
  hasGoogleClientId: boolean;
  hasPendingSync: boolean;
  syncing: boolean;
  syncError: string | null;
  onConnectGoogle: () => Promise<boolean>;
  onRetrySync: () => Promise<void>;
  onOpenSettings: () => void;
  onContinueDemo?: () => void;
}

export function GoogleAuthGateModal({
  open,
  isConnected,
  hasSyncedSession,
  hasGoogleClientId,
  hasPendingSync,
  syncing,
  syncError,
  onConnectGoogle,
  onRetrySync,
  onOpenSettings,
  onContinueDemo,
}: GoogleAuthGateModalProps) {
  if (!open) return null;

  const isInitialSync = isConnected && !hasSyncedSession;
  const isWorking = syncing || (isInitialSync && !syncError);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-auth-gate-title"
    >
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200/90 shadow-2xl overflow-hidden">
        {/* Top Navy Accent Strip */}
        <div className="bg-[#0f172a] px-6 py-5 text-white flex items-center gap-3.5">
          <img
            src="./mes-icon.png"
            alt="Mes"
            className="w-12 h-12 rounded-2xl object-cover ring-1 ring-white/20 shadow-md shrink-0"
          />
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-indigo-300 flex items-center gap-1.5">
              {isInitialSync ? (
                <>
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>Live Google Sync</span>
                </>
              ) : (
                <>
                  <Lock className="w-3 h-3" />
                  <span>Google Sign-In Required</span>
                </>
              )}
            </p>
            <h2 id="google-auth-gate-title" className="text-lg font-bold tracking-tight mt-0.5">
              {isInitialSync
                ? 'Syncing Latest Workspace...'
                : hasGoogleClientId
                  ? syncing
                    ? 'Connecting to Google...'
                    : 'Sign in with Google to Continue'
                  : 'Connect Your Google Account'}
            </h2>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {isWorking ? (
            <div className="flex items-start gap-3 bg-indigo-50/80 border border-indigo-200/80 rounded-2xl p-4 text-sm text-indigo-950">
              <Loader2 className="w-5 h-5 text-indigo-600 animate-spin shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                {isInitialSync
                  ? 'Pulling your latest Calendar, Reminders, and Drive Knowledge Base so nothing is entered into an outdated copy.'
                  : 'Checking your Google session automatically. If Safari or iPhone pauses the popup, tap the button below.'}
              </p>
            </div>
          ) : hasGoogleClientId ? (
            <p className="text-sm text-slate-600 leading-relaxed">
              Your Google connection timed out (Google browser sessions expire every 1 hour, and
              Safari / iPhone blocks automatic background popups). Sign in to load your latest
              workspace before adding notes or changes.
            </p>
          ) : (
            <p className="text-sm text-slate-600 leading-relaxed">
              This browser isn&apos;t connected to your Google Account yet. Add your Google OAuth
              Client ID in Settings and sign in so Mes loads your live Calendar, Reminders, and
              private Drive Knowledge Base.
            </p>
          )}

          {hasPendingSync && !isInitialSync && (
            <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
              <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                You have unsynced local updates on this device — they will automatically merge into
                Google Drive as soon as you sign in.
              </span>
            </div>
          )}

          {syncError && (
            <div className="flex items-start gap-2.5 bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{syncError}</span>
            </div>
          )}

          {/* Actions */}
          <div className="space-y-2.5 pt-1">
            {isInitialSync && syncError ? (
              <>
                <button
                  type="button"
                  onClick={() => void onRetrySync()}
                  disabled={syncing}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors cursor-pointer shadow-sm disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                  <span>Retry Google Sync</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onConnectGoogle()}
                  disabled={syncing}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  <span>Sign in with Google Again</span>
                </button>
              </>
            ) : hasGoogleClientId ? (
              <>
                <button
                  type="button"
                  onClick={() => void onConnectGoogle()}
                  disabled={isWorking}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 active:scale-[0.99] transition-all cursor-pointer shadow-sm disabled:opacity-60"
                >
                  {isWorking ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  <span>
                    {isInitialSync
                      ? 'Loading Latest Data...'
                      : syncing
                        ? 'Connecting...'
                        : 'Sign in with Google'}
                  </span>
                </button>
                {!isInitialSync && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 rounded-xl transition-colors cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Open Settings</span>
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors cursor-pointer shadow-sm"
                >
                  <Settings className="w-4 h-4" />
                  <span>Set Up Google in Settings</span>
                </button>
                {onContinueDemo && (
                  <button
                    type="button"
                    onClick={onContinueDemo}
                    className="w-full px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 rounded-xl transition-colors cursor-pointer"
                  >
                    Preview Demo Mode (changes are not saved)
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
