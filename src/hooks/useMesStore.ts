import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearSessionKey,
  decryptVaultBytes,
  decryptVaultJson,
  deriveVaultKey,
  loadSessionKey,
  saveSessionKey,
  type VaultMeta,
} from '../lib/crypto';
import {
  buildGitHubLinks,
  detectGitHubRepoUrl,
  normalizeGitHubRepoUrl,
  safeOriginalAssetUrl,
  type MesStore,
} from '../types/mes';

const EMPTY_STORE: MesStore = {
  version: 1,
  updatedAt: '',
  lastProcessedAt: '',
  tasks: [],
  meetings: [],
  intelLogs: [],
  vaultItems: [],
  entities: [],
  entityRelations: [],
  inboxHistory: [],
};

const REPO_STORAGE_KEY = 'mes.githubRepoUrl';

function normalizeStore(data: Partial<MesStore>): MesStore {
  return {
    version: data.version ?? 1,
    updatedAt: data.updatedAt ?? '',
    lastProcessedAt: data.lastProcessedAt ?? '',
    tasks: Array.isArray(data.tasks) ? data.tasks : [],
    meetings: Array.isArray(data.meetings) ? data.meetings : [],
    intelLogs: Array.isArray(data.intelLogs) ? data.intelLogs : [],
    vaultItems: Array.isArray(data.vaultItems) ? data.vaultItems : [],
    entities: Array.isArray(data.entities) ? data.entities : [],
    entityRelations: Array.isArray(data.entityRelations) ? data.entityRelations : [],
    inboxHistory: Array.isArray(data.inboxHistory) ? data.inboxHistory : [],
  };
}

function isVaultMeta(value: unknown): value is VaultMeta {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<VaultMeta>;
  return (
    v.encrypted === true &&
    typeof v.salt === 'string' &&
    typeof v.iterations === 'number' &&
    typeof v.storeFile === 'string'
  );
}

export function useMesStore() {
  const [store, setStore] = useState<MesStore>(EMPTY_STORE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [encrypted, setEncrypted] = useState(false);
  const [locked, setLocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const vaultMetaRef = useRef<VaultMeta | null>(null);
  const cryptoKeyRef = useRef<CryptoKey | null>(null);

  const [savedRepoUrl, setSavedRepoUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(REPO_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const fetchAndDecryptStore = useCallback(async (meta: VaultMeta, key: CryptoKey) => {
    const cleanStorePath = meta.storeFile.replace(/^\/+/, '');
    const res = await fetch(`./${cleanStorePath}?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`Failed to load encrypted workspace (HTTP ${res.status}).`);
    }
    const buf = await res.arrayBuffer();
    const parsed = await decryptVaultJson<Partial<MesStore>>(key, buf);
    setStore(normalizeStore(parsed));
  }, []);

  const loadPlaintextStore = useCallback(async () => {
    const response = await fetch(`./data/store.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!response.ok) {
      throw new Error(`Failed to load store.json (HTTP ${response.status}).`);
    }
    const data = (await response.json()) as Partial<MesStore>;
    setStore(normalizeStore(data));
  }, []);

  const initialize = useCallback(async () => {
    setLoading(true);
    setError(null);
    setUnlockError(null);

    try {
      const metaRes = await fetch(`./data/vault-meta.json?t=${Date.now()}`, {
        cache: 'no-store',
      });

      if (metaRes.ok) {
        const contentType = metaRes.headers.get('content-type') || '';
        if (contentType.includes('application/json') || contentType.includes('text/plain')) {
          const maybeMeta: unknown = await metaRes.json();
          if (isVaultMeta(maybeMeta)) {
            vaultMetaRef.current = maybeMeta;
            setEncrypted(true);

            // Attempt automatic resume from in-memory key or tab sessionStorage
            const existingKey =
              cryptoKeyRef.current ?? (await loadSessionKey(maybeMeta.salt));
            if (existingKey) {
              try {
                await fetchAndDecryptStore(maybeMeta, existingKey);
                cryptoKeyRef.current = existingKey;
                setLocked(false);
                return;
              } catch {
                clearSessionKey();
                cryptoKeyRef.current = null;
              }
            }

            setStore(EMPTY_STORE);
            setLocked(true);
            return;
          }
        }
      }

      // Unencrypted build (e.g., local Vite dev without MES_PASSPHRASE)
      vaultMetaRef.current = null;
      cryptoKeyRef.current = null;
      setEncrypted(false);
      setLocked(false);
      await loadPlaintextStore();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace data.');
    } finally {
      setLoading(false);
    }
  }, [fetchAndDecryptStore, loadPlaintextStore]);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  const unlock = useCallback(
    async (passphrase: string, rememberSession: boolean) => {
      const meta = vaultMetaRef.current;
      if (!meta) return;

      setUnlocking(true);
      setUnlockError(null);
      try {
        const key = await deriveVaultKey(passphrase, meta.salt, meta.iterations);
        await fetchAndDecryptStore(meta, key);
        cryptoKeyRef.current = key;
        if (rememberSession) {
          await saveSessionKey(meta.salt, key);
        } else {
          clearSessionKey();
        }
        setLocked(false);
      } catch (err) {
        cryptoKeyRef.current = null;
        clearSessionKey();
        const message =
          err instanceof Error && err.message.includes('Web Crypto')
            ? err.message
            : 'Incorrect passphrase or corrupted vault data. Please try again.';
        setUnlockError(message);
      } finally {
        setUnlocking(false);
      }
    },
    [fetchAndDecryptStore]
  );

  const lock = useCallback(() => {
    if (!encrypted) return;
    cryptoKeyRef.current = null;
    clearSessionKey();
    setStore(EMPTY_STORE);
    setUnlockError(null);
    setLocked(true);
  }, [encrypted]);

  const fetchOriginalBlob = useCallback(
    async (originalPath: string, mimeType = 'application/octet-stream'): Promise<Blob> => {
      const baseUrl = safeOriginalAssetUrl(originalPath);
      if (!baseUrl) {
        throw new Error('Invalid original file path.');
      }

      if (encrypted) {
        const key = cryptoKeyRef.current;
        if (!key) {
          throw new Error('Vault is locked. Unlock Mes to access archived files.');
        }
        const res = await fetch(`${baseUrl}.enc?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          throw new Error(`Could not load encrypted original file (HTTP ${res.status}).`);
        }
        const encBuf = await res.arrayBuffer();
        const plainBytes = await decryptVaultBytes(key, encBuf);
        return new Blob([plainBytes], { type: mimeType || 'application/octet-stream' });
      }

      const res = await fetch(baseUrl);
      if (!res.ok) {
        throw new Error(`Could not load original file (HTTP ${res.status}).`);
      }
      const rawBuf = await res.arrayBuffer();
      return new Blob([rawBuf], {
        type: mimeType || res.headers.get('content-type') || 'application/octet-stream',
      });
    },
    [encrypted]
  );

  function updateRepoUrl(nextUrl: string): boolean {
    const trimmed = nextUrl.trim();
    if (!trimmed) {
      try {
        localStorage.removeItem(REPO_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      setSavedRepoUrl('');
      return true;
    }
    const normalized = normalizeGitHubRepoUrl(trimmed);
    if (!normalized) return false;
    try {
      localStorage.setItem(REPO_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage errors
    }
    setSavedRepoUrl(normalized);
    return true;
  }

  const effectiveRepoUrl = detectGitHubRepoUrl(savedRepoUrl);
  const githubLinks = buildGitHubLinks(effectiveRepoUrl);

  return {
    store,
    loading,
    error,
    encrypted,
    locked,
    unlocking,
    unlockError,
    unlock,
    lock,
    reload: initialize,
    fetchOriginalBlob,
    savedRepoUrl,
    githubLinks,
    updateRepoUrl,
  };
}
