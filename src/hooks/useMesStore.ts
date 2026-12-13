import { useCallback, useEffect, useState } from 'react';
import {
  buildGitHubLinks,
  detectGitHubRepoUrl,
  normalizeGitHubRepoUrl,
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

export function useMesStore() {
  const [store, setStore] = useState<MesStore>(EMPTY_STORE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedRepoUrl, setSavedRepoUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(REPO_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const loadStore = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`./data/store.json?t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error(`Failed to load store.json (HTTP ${response.status}).`);
      }
      const data = (await response.json()) as Partial<MesStore>;
      setStore({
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
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStore();
  }, [loadStore]);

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
    reload: loadStore,
    savedRepoUrl,
    githubLinks,
    updateRepoUrl,
  };
}
