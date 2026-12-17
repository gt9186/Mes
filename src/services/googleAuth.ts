import type { GoogleUserProfile } from '../types/mes';

export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
].join(' ');

const SESSION_TOKEN_KEY = 'mes.googleAuthSession.v2';
const HINT_EMAIL_KEY = 'mes.googleHintEmail.v2';
// Expire client tokens 3 minutes before Google's hard 60-minute cutoff so slow AI calls + Drive saves never race 401
export const TOKEN_EXPIRY_BUFFER_MS = 180_000;

interface StoredAuthSession {
  accessToken: string;
  expiresAt: number;
  clientId: string;
  profile: GoogleUserProfile | null;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            hint?: string;
            callback: (response: GisTokenResponse) => void;
            error_callback?: (error: { type?: string; message?: string }) => void;
          }) => GisTokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

let gisLoadPromise: Promise<void> | null = null;

export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser environment required for Google Sign-In.'));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      const check = () => {
        if (window.google?.accounts?.oauth2) {
          resolve();
        } else {
          setTimeout(check, 100);
        }
      };
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Google Sign-In script.')),
        { once: true }
      );
      setTimeout(check, 150);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Failed to load Google Sign-In script. Check your network connection.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export async function fetchGoogleUserProfile(
  accessToken: string
): Promise<GoogleUserProfile | null> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      email?: string;
      name?: string;
      picture?: string;
    };
    if (!data.email) return null;
    return {
      email: data.email,
      name: data.name || data.email,
      picture: data.picture,
    };
  } catch {
    return null;
  }
}

export function readSavedGoogleHintEmail(): string {
  try {
    return localStorage.getItem(HINT_EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

export function readCachedGoogleSession(expectedClientId: string): StoredAuthSession | null {
  try {
    let raw = localStorage.getItem(SESSION_TOKEN_KEY);
    // Migrate any still-valid legacy sessionStorage token seamlessly
    if (!raw) {
      const legacy = sessionStorage.getItem('mes.googleAuthSession.v1');
      if (legacy) {
        raw = legacy;
        localStorage.setItem(SESSION_TOKEN_KEY, legacy);
        sessionStorage.removeItem('mes.googleAuthSession.v1');
      }
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthSession>;
    if (
      !parsed.accessToken ||
      !parsed.expiresAt ||
      parsed.clientId !== expectedClientId ||
      Date.now() > parsed.expiresAt - TOKEN_EXPIRY_BUFFER_MS
    ) {
      localStorage.removeItem(SESSION_TOKEN_KEY);
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      expiresAt: parsed.expiresAt,
      clientId: parsed.clientId,
      profile: parsed.profile ?? null,
    };
  } catch {
    return null;
  }
}

export function clearCachedGoogleSession(): void {
  try {
    localStorage.removeItem(SESSION_TOKEN_KEY);
    sessionStorage.removeItem('mes.googleAuthSession.v1');
  } catch {
    // Ignore storage errors
  }
}

/**
 * Only removes the cached token if it is actually expired (or matches a specific dead token),
 * preventing a stale Chrome tab from wiping a fresh token created by another open tab.
 */
export function clearExpiredOrMatchingSession(deadToken?: string | null): void {
  try {
    const raw = localStorage.getItem(SESSION_TOKEN_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<StoredAuthSession>;
    const isExpired = !parsed.expiresAt || Date.now() > parsed.expiresAt - TOKEN_EXPIRY_BUFFER_MS;
    const matchesDead = Boolean(deadToken && parsed.accessToken === deadToken);
    if (isExpired || matchesDead) {
      localStorage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function requestGoogleAccessToken(
  clientId: string,
  prompt: '' | 'none' | 'consent' | 'select_account' = '',
  hintEmail?: string,
  timeoutMs?: number
): Promise<StoredAuthSession> {
  const trimmed = clientId.trim();
  if (!trimmed) {
    throw new Error('Google OAuth Client ID is required before signing in.');
  }

  // Only await script loading if GIS isn't already loaded — keeps click-triggered calls 100% synchronous
  if (!window.google?.accounts?.oauth2) {
    await loadGoogleIdentityScript();
  }

  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Identity Services failed to initialize.');
  }

  const effectiveHint = (hintEmail || readSavedGoogleHintEmail()).trim() || undefined;

  const tokenResp = await new Promise<GisTokenResponse>((resolve, reject) => {
    let settled = false;
    let timerId: number | null = null;

    const finishResolve = (resp: GisTokenResponse) => {
      if (settled) return;
      settled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      resolve(resp);
    };

    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      reject(err);
    };

    if (timeoutMs && timeoutMs > 0) {
      timerId = window.setTimeout(() => {
        finishReject(new Error('Automatic Google sign-in was paused by the browser.'));
      }, timeoutMs);
    }

    const client = oauth2.initTokenClient({
      client_id: trimmed,
      scope: GOOGLE_SCOPES,
      hint: effectiveHint,
      callback: (resp) => {
        if (resp.error) {
          finishReject(new Error(resp.error_description || resp.error));
        } else if (!resp.access_token) {
          finishReject(new Error('Google did not return an access token.'));
        } else {
          finishResolve(resp);
        }
      },
      error_callback: (err) => {
        finishReject(new Error(err.message || err.type || 'Google sign-in popup closed or blocked.'));
      },
    });
    client.requestAccessToken({ prompt });
  });

  const accessToken = tokenResp.access_token!;
  const expiresInSec = Number(tokenResp.expires_in) || 3500;
  const expiresAt = Date.now() + expiresInSec * 1000;
  const profile = await fetchGoogleUserProfile(accessToken);

  const session: StoredAuthSession = {
    accessToken,
    expiresAt,
    clientId: trimmed,
    profile,
  };

  try {
    localStorage.setItem(SESSION_TOKEN_KEY, JSON.stringify(session));
    if (profile?.email) {
      localStorage.setItem(HINT_EMAIL_KEY, profile.email);
    }
  } catch {
    // Ignore storage errors
  }

  return session;
}

export function revokeGoogleSession(accessToken: string | null): void {
  clearCachedGoogleSession();
  if (accessToken && window.google?.accounts?.oauth2) {
    try {
      window.google.accounts.oauth2.revoke(accessToken);
    } catch {
      // Ignore revoke errors
    }
  }
}
