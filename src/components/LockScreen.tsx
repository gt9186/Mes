import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Loader2, Lock, Shield } from 'lucide-react';

interface LockScreenProps {
  unlocking: boolean;
  error: string | null;
  onUnlock: (passphrase: string, rememberSession: boolean) => Promise<void>;
}

export function LockScreen({ unlocking, error, onUnlock }: LockScreenProps) {
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!passphrase || unlocking) return;
    await onUnlock(passphrase, rememberSession);
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900">
                Mes Command Vault
              </h1>
              <p className="text-xs text-slate-500">
                Manager (Event Security)
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono text-emerald-800 bg-emerald-50 border border-emerald-200 rounded">
            <Lock className="w-3 h-3" />
            AES-256-GCM
          </span>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            This workspace and all archived vault files are encrypted client-side. Enter your passphrase to decrypt and open Mes in this browser.
          </p>

          {error && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-md px-3 py-2.5 text-xs text-red-700"
            >
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="mes-passphrase"
              className="block text-xs font-medium text-slate-700"
            >
              Vault Passphrase
            </label>
            <div className="relative">
              <input
                id="mes-passphrase"
                type={showPassphrase ? 'text' : 'password'}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                autoFocus
                autoComplete="current-password"
                placeholder="Enter passphrase"
                disabled={unlocking}
                className="w-full pl-3 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 disabled:bg-slate-50"
              />
              <button
                type="button"
                onClick={() => setShowPassphrase((v) => !v)}
                aria-label={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPassphrase ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberSession}
              onChange={(e) => setRememberSession(e.target.checked)}
              className="rounded border-slate-300 text-slate-900 focus:ring-blue-700/30"
            />
            <span>Keep unlocked in this browser tab until closed</span>
          </label>

          <button
            type="submit"
            disabled={unlocking || !passphrase}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {unlocking ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Decrypting workspace...</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>Unlock Mes</span>
              </>
            )}
          </button>
        </form>

        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500">
          Decryption runs locally in your browser via Web Crypto API. Your passphrase never leaves this device.
        </div>
      </div>
    </div>
  );
}
