import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createDemoCalendarEvents,
  createDemoKnowledgeBase,
  createDemoReminders,
} from '../data/demoData';
import { runKnowledgeDream } from '../services/dreamEngine';
import {
  AI_PROVIDER_PRESETS,
  DEFAULT_AI_PROVIDER,
  processMessageInDemoMode,
  processMessageWithAi,
  sanitizeApiKey,
  type AiProvider,
} from '../services/geminiAssistant';
import {
  clearExpiredOrMatchingSession,
  loadGoogleIdentityScript,
  readCachedGoogleSession,
  requestGoogleAccessToken,
  revokeGoogleSession,
  TOKEN_EXPIRY_BUFFER_MS,
} from '../services/googleAuth';
import {
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  listUpcomingCalendarEvents,
  updateGoogleCalendarEvent,
} from '../services/googleCalendar';
import { applyAssistantModifications } from '../services/recordEditor';
import {
  downloadFileFromDriveVault,
  fetchLatestKnowledgeBaseFromDrive,
  initializeDriveVault,
  saveKnowledgeBaseToDrive,
  saveSettingsToDrive,
  uploadFileToDriveVault,
  type DriveVaultHandles,
} from '../services/googleDrive';
import {
  createGoogleReminder,
  deleteGoogleReminder,
  listGoogleReminders,
  updateGoogleReminder,
} from '../services/googleTasks';
import {
  makeId,
  safeHttpUrl,
  type CalendarEvent,
  type ChatMessage,
  type DreamProposal,
  type EntityItem,
  type GoogleUserProfile,
  type KnowledgeBaseStore,
  type ProposedCalendarEvent,
  type ProposedReminder,
  type ReminderItem,
} from '../types/mes';

const LS_GOOGLE_CLIENT_ID = 'mes.googleClientId.v2';
const LS_AI_PROVIDER = 'mes.aiProvider.v2';
const LS_AI_API_KEY = 'mes.aiApiKey.v2';
const LS_AI_MODEL = 'mes.aiModel.v2';
const LS_AI_BASE_URL = 'mes.aiBaseUrl.v2';
const LS_CACHED_WORKSPACE = 'mes.cachedWorkspace.v1';
const LS_PENDING_DRIVE_SYNC = 'mes.pendingDriveSync.v1';

function setPendingDriveSyncFlag(pending: boolean): void {
  try {
    if (pending) localStorage.setItem(LS_PENDING_DRIVE_SYNC, '1');
    else localStorage.removeItem(LS_PENDING_DRIVE_SYNC);
  } catch {
    // ignore
  }
}

function hasPendingDriveSyncFlag(): boolean {
  try {
    return localStorage.getItem(LS_PENDING_DRIVE_SYNC) === '1';
  } catch {
    return false;
  }
}

function isAuthExpiredError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return msg.includes('HTTP 401') || msg.includes('401');
}

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const seen = new Set(primary.map((item) => item.id));
  const merged = [...primary];
  for (const item of secondary) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

/**
 * Non-destructive union merge so an older stale Chrome tab can NEVER erase
 * briefs, files, entities, or messages saved from another tab or device.
 */
function mergeKnowledgeBases(
  remote: KnowledgeBaseStore,
  local: KnowledgeBaseStore
): KnowledgeBaseStore {
  const remoteNewer = (remote.updatedAt || '') >= (local.updatedAt || '');
  const primary = remoteNewer ? remote : local;
  const secondary = remoteNewer ? local : remote;

  const mergedMessages = mergeById(primary.messages, secondary.messages)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(-20);

  return {
    version: Math.max(remote.version || 2, local.version || 2),
    updatedAt: new Date().toISOString(),
    briefs: mergeById(primary.briefs, secondary.briefs),
    keptFiles: mergeById(primary.keptFiles, secondary.keptFiles),
    entities: mergeById(primary.entities, secondary.entities),
    entityRelations: mergeById(primary.entityRelations, secondary.entityRelations),
    messages: mergedMessages,
    topicSummaries: {
      ...(secondary.topicSummaries || {}),
      ...(primary.topicSummaries || {}),
    },
    dreamInsights:
      primary.dreamInsights && primary.dreamInsights.length > 0
        ? primary.dreamInsights
        : secondary.dreamInsights,
    lastDreamAt:
      (primary.lastDreamAt || '') >= (secondary.lastDreamAt || '')
        ? primary.lastDreamAt
        : secondary.lastDreamAt,
    dreamInsightsDismissedAt:
      (primary.dreamInsightsDismissedAt || '') >= (secondary.dreamInsightsDismissedAt || '')
        ? primary.dreamInsightsDismissedAt
        : secondary.dreamInsightsDismissedAt,
  };
}

interface CachedWorkspaceSnapshot {
  store: KnowledgeBaseStore;
  events: CalendarEvent[];
  reminders: ReminderItem[];
  cachedAt: string;
}

function readCachedWorkspace(): CachedWorkspaceSnapshot | null {
  try {
    const raw = localStorage.getItem(LS_CACHED_WORKSPACE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedWorkspaceSnapshot>;
    if (!parsed.store || !Array.isArray(parsed.events) || !Array.isArray(parsed.reminders)) {
      return null;
    }
    return {
      store: normalizeKnowledgeBase(parsed.store),
      events: parsed.events,
      reminders: parsed.reminders,
      cachedAt: parsed.cachedAt || '',
    };
  } catch {
    return null;
  }
}

function writeCachedWorkspace(
  store: KnowledgeBaseStore,
  events: CalendarEvent[],
  reminders: ReminderItem[]
): void {
  try {
    const payload: CachedWorkspaceSnapshot = {
      store,
      events,
      reminders,
      cachedAt: new Date().toISOString(),
    };
    localStorage.setItem(LS_CACHED_WORKSPACE, JSON.stringify(payload));
  } catch {
    // Ignore quota/storage errors
  }
}

function clearCachedWorkspace(): void {
  try {
    localStorage.removeItem(LS_CACHED_WORKSPACE);
  } catch {
    // Ignore
  }
}

function isAiProvider(val: unknown): val is AiProvider {
  return (
    val === 'deepseek' ||
    val === 'openrouter' ||
    val === 'groq' ||
    val === 'gemini' ||
    val === 'custom'
  );
}

function createFreshLiveKnowledgeBase(): KnowledgeBaseStore {
  const now = new Date().toISOString();
  return {
    version: 2,
    updatedAt: now,
    briefs: [],
    keptFiles: [],
    entities: [],
    entityRelations: [],
    messages: [
      {
        id: 'msg_live_welcome',
        role: 'mes',
        text: 'Connected to your private Google Drive vault, Google Calendar, and Google Tasks. Text me a note, schedule change, reminder, or drop a file to keep — I will organize everything for you.',
        createdAt: now,
      },
    ],
  };
}

function normalizeKnowledgeBase(raw: Partial<KnowledgeBaseStore> | null): KnowledgeBaseStore {
  if (!raw) return createFreshLiveKnowledgeBase();
  return {
    version: raw.version ?? 2,
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
    briefs: Array.isArray(raw.briefs) ? raw.briefs : [],
    keptFiles: Array.isArray(raw.keptFiles) ? raw.keptFiles : [],
    entities: Array.isArray(raw.entities) ? raw.entities : [],
    entityRelations: Array.isArray(raw.entityRelations) ? raw.entityRelations : [],
    messages: Array.isArray(raw.messages) ? raw.messages : [],
    topicSummaries:
      raw.topicSummaries && typeof raw.topicSummaries === 'object'
        ? raw.topicSummaries
        : undefined,
    dreamInsights: Array.isArray(raw.dreamInsights) ? raw.dreamInsights : undefined,
    lastDreamAt: typeof raw.lastDreamAt === 'string' ? raw.lastDreamAt : undefined,
    dreamInsightsDismissedAt:
      typeof raw.dreamInsightsDismissedAt === 'string'
        ? raw.dreamInsightsDismissedAt
        : undefined,
  };
}

function upsertEntityInList(
  entities: EntityItem[],
  candidate: {
    name: string;
    kind: 'person' | 'corporation';
    roleOrSector?: string;
    notes?: string;
    externalUrl?: string;
  },
  now: string
): { entities: EntityItem[]; entity: EntityItem | null } {
  const name = (candidate.name || '').trim().slice(0, 120);
  if (name.length < 2) return { entities, entity: null };

  const idx = entities.findIndex((e) => e.name.trim().toLowerCase() === name.toLowerCase());
  const roleOrSector = (candidate.roleOrSector || '').trim().slice(0, 140);
  const notes = (candidate.notes || '').trim().slice(0, 1200);
  const externalUrl = safeHttpUrl(candidate.externalUrl || '');

  if (idx >= 0) {
    const existing = entities[idx];
    const updated: EntityItem = {
      ...existing,
      roleOrSector: existing.roleOrSector || roleOrSector,
      externalUrl: existing.externalUrl || externalUrl,
      notes:
        notes && !existing.notes.includes(notes)
          ? existing.notes
            ? `${existing.notes}\n${notes}`.slice(0, 2400)
            : notes
          : existing.notes,
    };
    const next = [...entities];
    next[idx] = updated;
    return { entities: next, entity: updated };
  }

  const created: EntityItem = {
    id: makeId('ent'),
    kind: candidate.kind === 'corporation' ? 'corporation' : 'person',
    name,
    roleOrSector,
    notes,
    externalUrl,
    createdAt: now,
  };
  return { entities: [created, ...entities], entity: created };
}

export function useMesAssistant() {
  const envClientId =
    ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '').trim();

  const [googleClientId, setGoogleClientIdState] = useState<string>(() => {
    try {
      return localStorage.getItem(LS_GOOGLE_CLIENT_ID) || envClientId;
    } catch {
      return envClientId;
    }
  });

  const [aiProvider, setAiProviderState] = useState<AiProvider>(() => {
    try {
      const saved = localStorage.getItem(LS_AI_PROVIDER);
      return isAiProvider(saved) ? saved : DEFAULT_AI_PROVIDER;
    } catch {
      return DEFAULT_AI_PROVIDER;
    }
  });

  const [aiApiKey, setAiApiKeyState] = useState<string>(() => {
    try {
      return sanitizeApiKey(localStorage.getItem(LS_AI_API_KEY) || '');
    } catch {
      return '';
    }
  });

  const [aiModel, setAiModelState] = useState<string>(() => {
    try {
      const savedModel = localStorage.getItem(LS_AI_MODEL);
      if (savedModel) return savedModel;
      const savedProvider = localStorage.getItem(LS_AI_PROVIDER);
      const p = isAiProvider(savedProvider) ? savedProvider : DEFAULT_AI_PROVIDER;
      return AI_PROVIDER_PRESETS[p].defaultModel;
    } catch {
      return AI_PROVIDER_PRESETS[DEFAULT_AI_PROVIDER].defaultModel;
    }
  });

  const [aiBaseUrl, setAiBaseUrlState] = useState<string>(() => {
    try {
      return localStorage.getItem(LS_AI_BASE_URL) || '';
    } catch {
      return '';
    }
  });

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<GoogleUserProfile | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [hasSyncedSession, setHasSyncedSession] = useState(false);
  const [hasPendingSync, setHasPendingSync] = useState<boolean>(() => hasPendingDriveSyncFlag());
  const [sending, setSending] = useState(false);
  const [dreaming, setDreaming] = useState(false);
  const [dreamProposal, setDreamProposal] = useState<DreamProposal | null>(null);
  const [preDreamSnapshot, setPreDreamSnapshot] = useState<KnowledgeBaseStore | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');

  const initialSnapshot = useRef<CachedWorkspaceSnapshot | null>(readCachedWorkspace());

  const [store, setStore] = useState<KnowledgeBaseStore>(
    () => initialSnapshot.current?.store ?? createDemoKnowledgeBase()
  );
  const [events, setEvents] = useState<CalendarEvent[]>(
    () => initialSnapshot.current?.events ?? createDemoCalendarEvents()
  );
  const [reminders, setReminders] = useState<ReminderItem[]>(
    () => initialSnapshot.current?.reminders ?? createDemoReminders()
  );

  const driveHandlesRef = useRef<DriveVaultHandles | null>(null);
  const tokenExpiresAtRef = useRef<number>(0);
  const lastSyncMsRef = useRef<number>(0);
  const autoConnectTriedRef = useRef<boolean>(false);
  // In-memory local blobs for preview/download in demo mode before Drive is connected
  const demoBlobsRef = useRef<Map<string, Blob>>(new Map());

  const isConnected = Boolean(accessToken);

  const markSessionExpired = useCallback(
    (message?: string, deadToken?: string | null, silent = false) => {
      // Never wipe a fresh token written to localStorage by another Chrome tab
      clearExpiredOrMatchingSession(deadToken ?? accessToken);
      tokenExpiresAtRef.current = 0;
      setAccessToken(null);
      setUserProfile(null);
      setHasSyncedSession(false);
      if (!silent) {
        setSyncError(
          message ||
            'Your Google session expired (Google browser tokens last 1 hour). Sign in with Google to sync.'
        );
      }
    },
    [accessToken]
  );

  /**
   * Returns a valid access token. Always checks localStorage first so if another Chrome tab
   * already refreshed the token, this older tab adopts it silently with zero popup.
   */
  const ensureFreshAccessToken = useCallback(async (): Promise<string | null> => {
    const trimmedId = googleClientId.trim();
    if (trimmedId) {
      const shared = readCachedGoogleSession(trimmedId);
      if (shared && Date.now() < shared.expiresAt - TOKEN_EXPIRY_BUFFER_MS) {
        if (shared.accessToken !== accessToken) {
          tokenExpiresAtRef.current = shared.expiresAt;
          setAccessToken(shared.accessToken);
          setUserProfile(shared.profile);
        }
        return shared.accessToken;
      }
    }

    if (accessToken && Date.now() < tokenExpiresAtRef.current - TOKEN_EXPIRY_BUFFER_MS) {
      return accessToken;
    }
    if (!trimmedId) return null;

    // Attempt a fresh Google sign-in right inside the user's click gesture
    try {
      const session = await requestGoogleAccessToken(trimmedId, '');
      tokenExpiresAtRef.current = session.expiresAt;
      setAccessToken(session.accessToken);
      setUserProfile(session.profile);
      return session.accessToken;
    } catch {
      markSessionExpired(undefined, accessToken);
      return null;
    }
  }, [accessToken, googleClientId, markSessionExpired]);

  // Keep local snapshot fresh whenever connected data changes
  useEffect(() => {
    if (isConnected) {
      writeCachedWorkspace(store, events, reminders);
    }
  }, [isConnected, store, events, reminders]);

  const persistKbToDrive = useCallback(
    async (
      nextStore: KnowledgeBaseStore,
      tokenOverride?: string,
      skipLocalMerge = false
    ): Promise<boolean> => {
      // Merge against any newer localStorage snapshot written by another Chrome tab before saving
      const latestShared = skipLocalMerge ? null : readCachedWorkspace();
      const safeStore =
        latestShared && latestShared.store.updatedAt > store.updatedAt
          ? mergeKnowledgeBases(latestShared.store, nextStore)
          : nextStore;

      // Always preserve locally first so zero data is ever lost on 401
      writeCachedWorkspace(safeStore, events, reminders);

      const token =
        tokenOverride ||
        (googleClientId.trim() ? readCachedGoogleSession(googleClientId.trim())?.accessToken : null) ||
        accessToken;
      if (!token) {
        if (googleClientId.trim()) {
          setPendingDriveSyncFlag(true);
          setHasPendingSync(true);
        }
        return false;
      }

      try {
        let handles = driveHandlesRef.current;
        if (!handles) {
          const init = await initializeDriveVault(token);
          handles = init.handles;
          driveHandlesRef.current = handles;
        }
        const updatedHandles = await saveKnowledgeBaseToDrive(token, handles, safeStore);
        driveHandlesRef.current = updatedHandles;
        setPendingDriveSyncFlag(false);
        setHasPendingSync(false);
        return true;
      } catch (err) {
        if (isAuthExpiredError(err)) {
          setPendingDriveSyncFlag(true);
          setHasPendingSync(true);
          markSessionExpired(
            'Your Google session expired after 1 hour. Your latest note is safely kept on this device — tap Sign in with Google to sync it to Google Drive.',
            token
          );
          return false;
        }
        throw err;
      }
    },
    [accessToken, events, googleClientId, markSessionExpired, reminders, store.updatedAt]
  );

  const syncAllWithGoogle = useCallback(
    async (token: string) => {
      setSyncing(true);
      setSyncError(null);
      try {
        const [calEvents, taskReminders, driveData] = await Promise.all([
          listUpcomingCalendarEvents(token, 180),
          listGoogleReminders(token),
          initializeDriveVault(token),
        ]);

        driveHandlesRef.current = driveData.handles;
        setEvents(calEvents);
        setReminders(taskReminders);

        const driveKb = normalizeKnowledgeBase(driveData.store);
        let finalKb = driveKb;

        // Zero-data-loss recovery: merge any unsynced local notes from a stale/offline tab with Drive
        if (hasPendingDriveSyncFlag()) {
          const localSnap = readCachedWorkspace();
          if (localSnap) {
            finalKb = mergeKnowledgeBases(driveKb, localSnap.store);
            driveHandlesRef.current = await saveKnowledgeBaseToDrive(
              token,
              driveData.handles,
              finalKb
            );
          }
          setPendingDriveSyncFlag(false);
          setHasPendingSync(false);
        } else if (!driveData.handles.kbFileId) {
          // Brand new Drive vault: persist initial file
          driveHandlesRef.current = await saveKnowledgeBaseToDrive(
            token,
            driveData.handles,
            finalKb
          );
        } else {
          // Preserve a fresher local dismissal if a sync was already in flight when closed
          const localSnap = readCachedWorkspace();
          const localDismissedAt = localSnap?.store.dreamInsightsDismissedAt;
          if (
            localDismissedAt &&
            localDismissedAt > (finalKb.dreamInsightsDismissedAt || '') &&
            (!finalKb.lastDreamAt || localDismissedAt >= finalKb.lastDreamAt)
          ) {
            finalKb = { ...finalKb, dreamInsightsDismissedAt: localDismissedAt };
          }
        }

        setStore(finalKb);
        writeCachedWorkspace(finalKb, calEvents, taskReminders);

        // Sync AI settings bidirectionally with private Drive settings
        if (driveData.settings?.aiApiKey) {
          if (driveData.settings.aiProvider && isAiProvider(driveData.settings.aiProvider)) {
            const p = driveData.settings.aiProvider;
            setAiProviderState(p);
            try {
              localStorage.setItem(LS_AI_PROVIDER, p);
            } catch {
              // ignore
            }
          }
          const clean = sanitizeApiKey(driveData.settings.aiApiKey);
          if (clean) {
            setAiApiKeyState(clean);
            try {
              localStorage.setItem(LS_AI_API_KEY, clean);
            } catch {
              // ignore
            }
          }
          if (driveData.settings.aiModel) {
            setAiModelState(driveData.settings.aiModel);
            try {
              localStorage.setItem(LS_AI_MODEL, driveData.settings.aiModel);
            } catch {
              // ignore
            }
          }
          if (typeof driveData.settings.aiBaseUrl === 'string') {
            setAiBaseUrlState(driveData.settings.aiBaseUrl);
            try {
              localStorage.setItem(LS_AI_BASE_URL, driveData.settings.aiBaseUrl);
            } catch {
              // ignore
            }
          }
        } else {
          // If user saved an AI key locally before signing into Google, push it up to Drive now
          let localKey = '';
          let localProv: AiProvider = DEFAULT_AI_PROVIDER;
          let localMod = AI_PROVIDER_PRESETS[DEFAULT_AI_PROVIDER].defaultModel;
          let localBase = '';
          try {
            localKey = sanitizeApiKey(localStorage.getItem(LS_AI_API_KEY) || '');
            const p = localStorage.getItem(LS_AI_PROVIDER);
            if (isAiProvider(p)) localProv = p;
            localMod =
              localStorage.getItem(LS_AI_MODEL) || AI_PROVIDER_PRESETS[localProv].defaultModel;
            localBase = localStorage.getItem(LS_AI_BASE_URL) || '';
          } catch {
            // ignore
          }
          if (localKey && driveHandlesRef.current) {
            driveHandlesRef.current = await saveSettingsToDrive(
              token,
              driveHandlesRef.current,
              {
                aiProvider: localProv,
                aiApiKey: localKey,
                aiModel: localMod,
                aiBaseUrl: localBase,
              }
            );
          }
        }

        lastSyncMsRef.current = Date.now();
        setLastSyncedAt(new Date().toISOString());
        setHasSyncedSession(true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Google sync failed.';
        if (isAuthExpiredError(err)) {
          markSessionExpired('Your Google session expired. Tap Connect Google Account to sign in again.');
        } else {
          setSyncError(msg);
        }
      } finally {
        setSyncing(false);
      }
    },
    [markSessionExpired]
  );

  // Preload Google Identity Services script early so user clicks fire requestAccessToken synchronously
  useEffect(() => {
    void loadGoogleIdentityScript().catch(() => {});
  }, []);

  // Auto-resume cached session OR attempt Google reconnect on open when Client ID is already saved
  useEffect(() => {
    const trimmedId = googleClientId.trim();
    if (!trimmedId) return;

    const cached = readCachedGoogleSession(trimmedId);
    if (cached) {
      tokenExpiresAtRef.current = cached.expiresAt;
      setAccessToken(cached.accessToken);
      setUserProfile(cached.profile);
      void syncAllWithGoogle(cached.accessToken);
      return;
    }

    // Attempt automatic reconnect once on page load.
    // Works automatically when browser permits popups for this origin; degrades silently if blocked.
    if (autoConnectTriedRef.current) return;
    autoConnectTriedRef.current = true;

    let cancelled = false;
    setSyncing(true);
    requestGoogleAccessToken(trimmedId, '', undefined, 3000)
      .then((session) => {
        if (cancelled) return;
        tokenExpiresAtRef.current = session.expiresAt;
        setAccessToken(session.accessToken);
        setUserProfile(session.profile);
        return syncAllWithGoogle(session.accessToken);
      })
      .catch((err) => {
        console.info(
          '[Mes] Auto-connect paused (browser blocked unprompted popup or interaction required):',
          err instanceof Error ? err.message : err
        );
        if (!cancelled) setSyncing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [googleClientId, syncAllWithGoogle]);

  // Cross-tab live sync + aggressive Safari/iPhone idle-logout & sleep-wake watcher
  useEffect(() => {
    const trimmedId = googleClientId.trim();
    let lastInteractionCheckMs = 0;

    function expireIfStaleOrAdoptShared(triggerSyncIfIdleMs: number) {
      // 1. Check if another tab already signed in with a valid token
      if (trimmedId) {
        const shared = readCachedGoogleSession(trimmedId);
        if (shared && Date.now() < shared.expiresAt - TOKEN_EXPIRY_BUFFER_MS) {
          const tokenChanged = shared.accessToken !== accessToken;
          tokenExpiresAtRef.current = shared.expiresAt;
          if (tokenChanged) {
            setAccessToken(shared.accessToken);
            setUserProfile(shared.profile);
            setSyncError(null);
            void syncAllWithGoogle(shared.accessToken);
            return;
          }
          if (Date.now() - lastSyncMsRef.current > triggerSyncIfIdleMs) {
            void syncAllWithGoogle(shared.accessToken);
          }
          return;
        }
      }

      // 2. If React still thinks we're connected, but cached session is gone or within 3 min of expiry -> lock immediately!
      if (accessToken) {
        const localExpired =
          tokenExpiresAtRef.current <= 0 ||
          Date.now() >= tokenExpiresAtRef.current - TOKEN_EXPIRY_BUFFER_MS;
        const missingShared = Boolean(trimmedId && !readCachedGoogleSession(trimmedId));
        if (localExpired || missingShared) {
          markSessionExpired(
            'Your Google session timed out while idle. Sign in with Google to load your latest workspace before continuing.',
            accessToken
          );
          return;
        }
      }

      // 3. Even while disconnected, adopt any newer Knowledge Base snapshot saved by another tab
      const latestSnap = readCachedWorkspace();
      if (latestSnap && latestSnap.store.updatedAt > store.updatedAt) {
        setStore(latestSnap.store);
        setEvents(latestSnap.events);
        setReminders(latestSnap.reminders);
      }
    }

    function adoptSharedSessionOrRefresh() {
      if (document.visibilityState !== 'visible') return;
      expireIfStaleOrAdoptShared(15_000);
    }

    function handleUserInteraction() {
      const nowMs = Date.now();
      if (nowMs - lastInteractionCheckMs < 2_000) return;
      lastInteractionCheckMs = nowMs;
      // On the very first touch/click/keystroke after returning to an idle Safari window:
      // lock immediately if expired, or verify live with Google if idle > 3 minutes.
      expireIfStaleOrAdoptShared(3 * 60_000);
    }

    function handleStorageChange(e: StorageEvent) {
      if (e.key === 'mes.googleAuthSession.v2' && trimmedId) {
        const shared = readCachedGoogleSession(trimmedId);
        if (shared) {
          tokenExpiresAtRef.current = shared.expiresAt;
          setAccessToken(shared.accessToken);
          setUserProfile(shared.profile);
          setSyncError(null);
          void syncAllWithGoogle(shared.accessToken);
        } else if (e.newValue === null) {
          tokenExpiresAtRef.current = 0;
          setAccessToken(null);
          setUserProfile(null);
          setHasSyncedSession(false);
        }
      } else if (e.key === LS_CACHED_WORKSPACE) {
        const latestSnap = readCachedWorkspace();
        if (latestSnap) {
          setStore(latestSnap.store);
          setEvents(latestSnap.events);
          setReminders(latestSnap.reminders);
        }
      }
    }

    // Fast 10-second wall-clock check catches expiry & Mac sleep/wake promptly
    const timer = window.setInterval(() => {
      if (!accessToken) return;
      expireIfStaleOrAdoptShared(10 * 60_000);
    }, 10_000);

    document.addEventListener('visibilitychange', adoptSharedSessionOrRefresh);
    window.addEventListener('focus', adoptSharedSessionOrRefresh);
    window.addEventListener('pageshow', adoptSharedSessionOrRefresh);
    window.addEventListener('online', adoptSharedSessionOrRefresh);
    window.addEventListener('pointerdown', handleUserInteraction, { passive: true });
    window.addEventListener('keydown', handleUserInteraction);
    window.addEventListener('focusin', handleUserInteraction);
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', adoptSharedSessionOrRefresh);
      window.removeEventListener('focus', adoptSharedSessionOrRefresh);
      window.removeEventListener('pageshow', adoptSharedSessionOrRefresh);
      window.removeEventListener('online', adoptSharedSessionOrRefresh);
      window.removeEventListener('pointerdown', handleUserInteraction);
      window.removeEventListener('keydown', handleUserInteraction);
      window.removeEventListener('focusin', handleUserInteraction);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [accessToken, googleClientId, markSessionExpired, store.updatedAt, syncAllWithGoogle]);

  const connectGoogle = useCallback(async () => {
    if (!googleClientId.trim()) {
      setSyncError('Enter your Google OAuth Client ID in Settings first.');
      return false;
    }
    setSyncing(true);
    setSyncError(null);
    try {
      const session = await requestGoogleAccessToken(googleClientId.trim(), '');
      tokenExpiresAtRef.current = session.expiresAt;
      setAccessToken(session.accessToken);
      setUserProfile(session.profile);
      await syncAllWithGoogle(session.accessToken);
      return true;
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Google sign-in failed.');
      setSyncing(false);
      return false;
    }
  }, [googleClientId, syncAllWithGoogle]);

  const disconnectGoogle = useCallback(() => {
    revokeGoogleSession(accessToken);
    clearCachedWorkspace();
    setPendingDriveSyncFlag(false);
    setHasPendingSync(false);
    tokenExpiresAtRef.current = 0;
    setAccessToken(null);
    setUserProfile(null);
    setHasSyncedSession(false);
    driveHandlesRef.current = null;
    setSyncError(null);
    setLastSyncedAt('');
    setStore(createDemoKnowledgeBase());
    setEvents(createDemoCalendarEvents());
    setReminders(createDemoReminders());
  }, [accessToken]);

  const refreshSync = useCallback(async () => {
    if (!accessToken) return;
    await syncAllWithGoogle(accessToken);
  }, [accessToken, syncAllWithGoogle]);

  const saveCredentials = useCallback(
    async (params: {
      googleClientId: string;
      aiProvider: AiProvider;
      aiApiKey: string;
      aiModel: string;
      aiBaseUrl: string;
    }) => {
      const cleanClient = params.googleClientId.trim();
      const cleanProvider = isAiProvider(params.aiProvider)
        ? params.aiProvider
        : DEFAULT_AI_PROVIDER;
      const cleanKey = sanitizeApiKey(params.aiApiKey);
      const cleanModel =
        params.aiModel.trim() || AI_PROVIDER_PRESETS[cleanProvider].defaultModel;
      const cleanBaseUrl = params.aiBaseUrl.trim();

      setGoogleClientIdState(cleanClient);
      setAiProviderState(cleanProvider);
      setAiApiKeyState(cleanKey);
      setAiModelState(cleanModel);
      setAiBaseUrlState(cleanBaseUrl);

      try {
        if (cleanClient) localStorage.setItem(LS_GOOGLE_CLIENT_ID, cleanClient);
        else localStorage.removeItem(LS_GOOGLE_CLIENT_ID);

        localStorage.setItem(LS_AI_PROVIDER, cleanProvider);

        if (cleanKey) localStorage.setItem(LS_AI_API_KEY, cleanKey);
        else localStorage.removeItem(LS_AI_API_KEY);

        localStorage.setItem(LS_AI_MODEL, cleanModel);

        if (cleanBaseUrl) localStorage.setItem(LS_AI_BASE_URL, cleanBaseUrl);
        else localStorage.removeItem(LS_AI_BASE_URL);
      } catch {
        // ignore storage errors
      }

      // Sync AI settings privately to user's Google Drive if connected
      if (accessToken && driveHandlesRef.current) {
        try {
          driveHandlesRef.current = await saveSettingsToDrive(
            accessToken,
            driveHandlesRef.current,
            {
              aiProvider: cleanProvider,
              aiApiKey: cleanKey,
              aiModel: cleanModel,
              aiBaseUrl: cleanBaseUrl,
            }
          );
        } catch (err) {
          setSyncError(
            err instanceof Error
              ? err.message
              : 'Saved locally, but could not sync settings to Google Drive.'
          );
        }
      }
    },
    [accessToken]
  );

  const sendMessage = useCallback(
    async (userText: string, file?: File | null): Promise<boolean> => {
      const trimmed = userText.trim();
      if (!trimmed && !file) return false;

      setSending(true);
      setSyncError(null);
      const now = new Date().toISOString();

      // Pre-flight token refresh inside the user's Send click gesture before async AI calls
      const activeToken = await ensureFreshAccessToken();
      if (googleClientId.trim() && !activeToken) {
        markSessionExpired(
          'Please sign in with Google before sending — your draft text is safely kept in the box.'
        );
        setSending(false);
        return false;
      }

      // Live Google Drive verification & fresh merge before processing:
      // Confirms the token is genuinely accepted by Google right now (no silent 401 after AI runs)
      // AND ensures an idle Safari tab merges any newer notes from iPhone before writing.
      let baseStore = store;
      if (activeToken && (!driveHandlesRef.current || Date.now() - lastSyncMsRef.current > 30_000)) {
        try {
          if (driveHandlesRef.current) {
            const latest = await fetchLatestKnowledgeBaseFromDrive(
              activeToken,
              driveHandlesRef.current
            );
            driveHandlesRef.current = latest.handles;
            if (latest.store) {
              baseStore = mergeKnowledgeBases(normalizeKnowledgeBase(latest.store), store);
              setStore(baseStore);
            }
          } else {
            const init = await initializeDriveVault(activeToken);
            driveHandlesRef.current = init.handles;
            if (init.store) {
              baseStore = mergeKnowledgeBases(normalizeKnowledgeBase(init.store), store);
              setStore(baseStore);
            }
          }
          lastSyncMsRef.current = Date.now();
        } catch (err) {
          if (isAuthExpiredError(err)) {
            markSessionExpired(
              'Your Google session expired while idle. Sign in with Google — your draft text is safely kept in the box.',
              activeToken
            );
            setSending(false);
            return false;
          }
          // Non-auth transient network blip: warn clearly and keep draft intact rather than risking data loss
          setSyncError(
            err instanceof Error
              ? `Could not verify Google Drive before sending: ${err.message}`
              : 'Could not reach Google Drive before sending. Your draft text is still in the box.'
          );
          setSending(false);
          return false;
        }
      }

      let uploadedDriveId = '';
      if (file) {
        if (activeToken && driveHandlesRef.current) {
          try {
            const uploaded = await uploadFileToDriveVault(
              activeToken,
              driveHandlesRef.current,
              file
            );
            uploadedDriveId = uploaded.driveFileId;
          } catch (err) {
            if (isAuthExpiredError(err)) {
              markSessionExpired(
                'Your Google session expired. Tap Connect Google Account, then resend the file.'
              );
            } else {
              setSyncError(
                err instanceof Error
                  ? err.message
                  : 'Could not upload file to private Google Drive vault.'
              );
            }
            setSending(false);
            return false;
          }
        }
      }

      const userMsg: ChatMessage = {
        id: makeId('msg'),
        role: 'user',
        text: trimmed,
        attachment: file
          ? {
              fileName: file.name,
              mimeType: file.type || 'application/octet-stream',
              fileSize: file.size,
              driveFileId: uploadedDriveId || undefined,
            }
          : undefined,
        createdAt: now,
      };

      // Optimistically render the user message immediately (keep concise rolling record of 20)
      setStore((prev) => ({
        ...prev,
        messages: [...prev.messages, userMsg].slice(-20),
      }));

      try {
        const result = aiApiKey.trim()
          ? await processMessageWithAi({
              provider: aiProvider,
              apiKey: aiApiKey,
              model: aiModel,
              baseUrl: aiBaseUrl,
              userText: trimmed,
              file,
              store: baseStore,
              events,
              reminders,
            })
          : await processMessageInDemoMode({
              userText: trimmed,
              file,
              store: baseStore,
            });

        const replyTime = new Date().toISOString();

        // 1. Apply any explicit modifications (global rename/replace, brief/entity/calendar/reminder updates or deletes)
        const modResult = applyAssistantModifications({
          store: baseStore,
          events,
          reminders,
          globalTextReplacements: result.globalTextReplacements,
          briefUpdates: result.briefUpdates,
          entityUpdates: result.entityUpdates,
          calendarUpdates: result.calendarUpdates,
          reminderUpdates: result.reminderUpdates,
        });

        let syncedEvents = modResult.events;
        let syncedReminders = modResult.reminders;
        const originalEventsById = new Map(events.map((e) => [e.id, e]));
        const originalRemindersById = new Map(reminders.map((r) => [r.id, r]));
        const failedChangeLabels = new Set<string>();
        const syncWarnings: string[] = [...modResult.unmatchedWarnings];

        if (
          modResult.calendarEventsToPatch.length > 0 ||
          modResult.calendarEventIdsToDelete.length > 0
        ) {
          setEvents(syncedEvents);
          if (activeToken) {
            for (const ev of modResult.calendarEventsToPatch) {
              try {
                const updated = await updateGoogleCalendarEvent(activeToken, ev);
                syncedEvents = syncedEvents.map((e) => (e.id === updated.id ? updated : e));
              } catch (err) {
                // Roll back the failed event so the Diary UI never shows an unsaved edit
                const orig = originalEventsById.get(ev.id);
                if (orig) syncedEvents = syncedEvents.map((e) => (e.id === orig.id ? orig : e));
                if (modResult.calendarChangeLabels[ev.id]) {
                  failedChangeLabels.add(modResult.calendarChangeLabels[ev.id]);
                }
                syncWarnings.push(
                  err instanceof Error ? err.message : `Could not update calendar event "${ev.title}".`
                );
              }
            }
            for (const evId of modResult.calendarEventIdsToDelete) {
              try {
                await deleteGoogleCalendarEvent(activeToken, evId);
              } catch (err) {
                const orig = originalEventsById.get(evId);
                if (orig) syncedEvents = [...syncedEvents, orig];
                if (modResult.calendarChangeLabels[evId]) {
                  failedChangeLabels.add(modResult.calendarChangeLabels[evId]);
                }
                syncWarnings.push(
                  err instanceof Error ? err.message : 'Could not delete calendar event.'
                );
              }
            }
            setEvents(syncedEvents);
          }
        }

        if (
          modResult.remindersToPatch.length > 0 ||
          modResult.reminderIdsToDelete.length > 0
        ) {
          setReminders(syncedReminders);
          if (activeToken) {
            for (const rem of modResult.remindersToPatch) {
              if (rem.source !== 'google_tasks') continue;
              try {
                const updated = await updateGoogleReminder(activeToken, rem);
                syncedReminders = syncedReminders.map((r) => (r.id === updated.id ? updated : r));
              } catch (err) {
                const orig = originalRemindersById.get(rem.id);
                if (orig) syncedReminders = syncedReminders.map((r) => (r.id === orig.id ? orig : r));
                syncWarnings.push(
                  err instanceof Error ? err.message : `Could not update reminder "${rem.title}".`
                );
              }
            }
            for (const remId of modResult.reminderIdsToDelete) {
              const orig = originalRemindersById.get(remId);
              if (orig && orig.source !== 'google_tasks') continue;
              try {
                await deleteGoogleReminder(activeToken, remId);
              } catch (err) {
                if (orig) syncedReminders = [...syncedReminders, orig];
                syncWarnings.push(
                  err instanceof Error ? err.message : 'Could not delete reminder.'
                );
              }
            }
            setReminders(syncedReminders);
          }
        }

        const verifiedAppliedChanges = modResult.appliedChanges.filter(
          (lbl) => !failedChangeLabels.has(lbl)
        );

        // Guard against optimistic AI replies claiming "done" when 0 real changes were executed
        const requestedModificationCount =
          result.globalTextReplacements.length +
          result.briefUpdates.length +
          result.entityUpdates.length +
          result.calendarUpdates.length +
          result.reminderUpdates.length;
        const looksLikeEditRequest =
          /\b(change|update|modify|edit|rename|replace|move|reschedule|switch|convert|delete|remove|fix)\b|改|更新|修改|調整|刪/i.test(
            trimmed
          );

        let finalReplyText = result.reply;
        if (syncWarnings.length > 0) {
          setSyncError(syncWarnings.join(' '));
          finalReplyText += `\n\n⚠️ Sync warning: ${syncWarnings.join(' ')}`;
        } else if (
          (requestedModificationCount > 0 || looksLikeEditRequest) &&
          verifiedAppliedChanges.length === 0 &&
          result.calendarProposals.length === 0 &&
          result.reminderProposals.length === 0 &&
          result.briefs.length === 0
        ) {
          finalReplyText +=
            '\n\n⚠️ Note: No existing records were actually changed (nothing matched or all matched events already had that value).';
        }

        const workingStore = modResult.store;

        let nextBriefs = [...workingStore.briefs];
        const savedBriefTitles: string[] = [];
        for (const b of result.briefs) {
          nextBriefs = [
            {
              id: makeId('brief'),
              title: b.title,
              summary: b.summary,
              category: b.category,
              pinned: b.pinned,
              sourceLabel: file ? file.name : 'Message to Mes',
              createdAt: replyTime,
              topicCluster: b.topicCluster,
              semanticTags: b.semanticTags,
            },
            ...nextBriefs,
          ];
          savedBriefTitles.push(b.title);
        }

        let nextFiles = [...workingStore.keptFiles];
        let savedFileName = '';
        if (file) {
          const keptId = makeId('file');
          if (!uploadedDriveId) {
            demoBlobsRef.current.set(keptId, file);
          }
          nextFiles = [
            {
              id: keptId,
              kind: 'file',
              title: file.name,
              summary: result.fileSummary || trimmed || `Kept file: ${file.name}`,
              url: '',
              driveFileId: uploadedDriveId,
              fileName: file.name,
              mimeType: file.type || 'application/octet-stream',
              fileSize: file.size,
              contentExcerpt: result.fileExcerpt,
              category: result.fileCategory,
              pinned: false,
              createdAt: replyTime,
            },
            ...nextFiles,
          ];
          savedFileName = file.name;
        }

        for (const l of result.links) {
          const cleanUrl = safeHttpUrl(l.url);
          if (!cleanUrl) continue;
          nextFiles = [
            {
              id: makeId('link'),
              kind: 'link',
              title: l.title || cleanUrl,
              summary: l.summary,
              url: cleanUrl,
              driveFileId: '',
              fileName: '',
              mimeType: '',
              fileSize: 0,
              contentExcerpt: '',
              category: l.category,
              pinned: false,
              createdAt: replyTime,
            },
            ...nextFiles,
          ];
        }

        let nextEntities = [...workingStore.entities];
        const savedEntityNames: string[] = [];
        for (const e of result.entities) {
          const res = upsertEntityInList(nextEntities, e, replyTime);
          nextEntities = res.entities;
          if (res.entity) savedEntityNames.push(res.entity.name);
        }

        let nextRelations = [...workingStore.entityRelations];
        for (const rel of result.entityRelations) {
          const srcRes = upsertEntityInList(
            nextEntities,
            { name: rel.sourceName, kind: 'person' },
            replyTime
          );
          nextEntities = srcRes.entities;
          const tgtRes = upsertEntityInList(
            nextEntities,
            { name: rel.targetName, kind: 'corporation' },
            replyTime
          );
          nextEntities = tgtRes.entities;

          if (!srcRes.entity || !tgtRes.entity || srcRes.entity.id === tgtRes.entity.id) {
            continue;
          }
          const dup = nextRelations.some(
            (r) =>
              r.sourceId === srcRes.entity!.id &&
              r.targetId === tgtRes.entity!.id &&
              r.relationLabel.toLowerCase() === rel.relationLabel.toLowerCase()
          );
          if (!dup) {
            nextRelations = [
              ...nextRelations,
              {
                id: makeId('rel'),
                sourceId: srcRes.entity.id,
                targetId: tgtRes.entity.id,
                relationLabel: rel.relationLabel,
                notes: rel.notes,
                createdAt: replyTime,
              },
            ];
          }
        }

        const mesMsg: ChatMessage = {
          id: makeId('msg'),
          role: 'mes',
          text: finalReplyText,
          createdAt: replyTime,
          calendarProposals:
            result.calendarProposals.length > 0 ? result.calendarProposals : undefined,
          reminderProposals:
            result.reminderProposals.length > 0 ? result.reminderProposals : undefined,
          savedBriefTitles: savedBriefTitles.length > 0 ? savedBriefTitles : undefined,
          savedEntityNames: savedEntityNames.length > 0 ? savedEntityNames : undefined,
          savedFileName: savedFileName || undefined,
          appliedChanges:
            verifiedAppliedChanges.length > 0 ? verifiedAppliedChanges : undefined,
          citations: result.citations.length > 0 ? result.citations : undefined,
        };

        const nextStore: KnowledgeBaseStore = {
          ...workingStore,
          updatedAt: replyTime,
          briefs: nextBriefs,
          keptFiles: nextFiles,
          entities: nextEntities,
          entityRelations: nextRelations,
          messages: [...workingStore.messages, userMsg, mesMsg].slice(-20),
        };

        setStore(nextStore);
        await persistKbToDrive(
          nextStore,
          activeToken || undefined,
          modResult.appliedChanges.length > 0 || modResult.hadDeletions
        );
        return true;
      } catch (err) {
        const errMsg =
          err instanceof Error ? err.message : 'Mes could not process that message.';
        setSyncError(errMsg);
        const failReply: ChatMessage = {
          id: makeId('msg'),
          role: 'mes',
          text: `I ran into an issue processing that: ${errMsg}`,
          createdAt: new Date().toISOString(),
        };
        setStore((prev) => ({
          ...prev,
          messages: [...prev.messages, failReply].slice(-20),
        }));
        return true;
      } finally {
        setSending(false);
      }
    },
    [
      aiApiKey,
      aiBaseUrl,
      aiModel,
      aiProvider,
      ensureFreshAccessToken,
      events,
      googleClientId,
      markSessionExpired,
      persistKbToDrive,
      reminders,
      store,
    ]
  );

  const confirmCalendarProposal = useCallback(
    async (messageId: string, proposal: ProposedCalendarEvent) => {
      setSyncError(null);
      try {
        const activeToken = await ensureFreshAccessToken();
        if (googleClientId.trim() && !activeToken) {
          markSessionExpired('Please sign in with Google before adding this event to Google Calendar.');
          return;
        }
        let createdEvent: CalendarEvent;
        if (activeToken) {
          createdEvent = await createGoogleCalendarEvent(activeToken, proposal);
        } else {
          createdEvent = {
            id: makeId('demo_ev'),
            title: proposal.title,
            dateKey: proposal.dateKey,
            startTime: proposal.startTime || '09:00',
            endTime: proposal.endTime || proposal.startTime || '09:45',
            isAllDay: !proposal.startTime,
            location: proposal.location,
            description: proposal.notes,
            attendees: proposal.attendees
              ? proposal.attendees.split(',').map((s) => s.trim()).filter(Boolean)
              : [],
            htmlLink: '',
            addedByMes: true,
          };
        }

        setEvents((prev) =>
          [...prev, createdEvent].sort((a, b) =>
            `${a.dateKey} ${a.startTime}`.localeCompare(`${b.dateKey} ${b.startTime}`)
          )
        );

        const nextStore: KnowledgeBaseStore = {
          ...store,
          updatedAt: new Date().toISOString(),
          messages: store.messages.map((m) =>
            m.id !== messageId
              ? m
              : {
                  ...m,
                  calendarProposals: m.calendarProposals?.map((p) =>
                    p.id !== proposal.id
                      ? p
                      : {
                          ...proposal,
                          status: 'added',
                          calendarEventId: createdEvent.id,
                          htmlLink: createdEvent.htmlLink,
                        }
                  ),
                }
          ),
        };
        setStore(nextStore);
        await persistKbToDrive(nextStore, activeToken || undefined);
      } catch (err) {
        if (isAuthExpiredError(err)) {
          markSessionExpired('Your Google session expired. Tap Connect Google Account, then add the event again.');
        } else {
          setSyncError(
            err instanceof Error ? err.message : 'Failed to add event to Google Calendar.'
          );
        }
      }
    },
    [ensureFreshAccessToken, googleClientId, markSessionExpired, persistKbToDrive, store]
  );

  const dismissCalendarProposal = useCallback(
    async (messageId: string, proposalId: string) => {
      const nextStore: KnowledgeBaseStore = {
        ...store,
        updatedAt: new Date().toISOString(),
        messages: store.messages.map((m) =>
          m.id !== messageId
            ? m
            : {
                ...m,
                calendarProposals: m.calendarProposals?.map((p) =>
                  p.id !== proposalId ? p : { ...p, status: 'dismissed' }
                ),
              }
        ),
      };
      setStore(nextStore);
      await persistKbToDrive(nextStore);
    },
    [persistKbToDrive, store]
  );

  const confirmReminderProposal = useCallback(
    async (messageId: string, proposal: ProposedReminder) => {
      setSyncError(null);
      try {
        const activeToken = await ensureFreshAccessToken();
        let createdReminder: ReminderItem;
        if (activeToken) {
          createdReminder = await createGoogleReminder(activeToken, proposal);
        } else {
          createdReminder = {
            id: makeId('demo_rem'),
            title: proposal.title,
            notes: proposal.notes,
            dueDate: proposal.dueDate,
            dueTime: proposal.dueTime,
            urgency: proposal.urgency,
            status: 'needsAction',
            completedAt: '',
            source: 'local',
            createdAt: new Date().toISOString(),
          };
        }

        setReminders((prev) => [createdReminder, ...prev]);

        const nextStore: KnowledgeBaseStore = {
          ...store,
          updatedAt: new Date().toISOString(),
          messages: store.messages.map((m) =>
            m.id !== messageId
              ? m
              : {
                  ...m,
                  reminderProposals: m.reminderProposals?.map((p) =>
                    p.id !== proposal.id
                      ? p
                      : { ...proposal, status: 'added', taskId: createdReminder.id }
                  ),
                }
          ),
        };
        setStore(nextStore);
        await persistKbToDrive(nextStore, activeToken || undefined);
      } catch (err) {
        if (isAuthExpiredError(err)) {
          markSessionExpired('Your Google session expired. Tap Connect Google Account, then save the reminder again.');
        } else {
          setSyncError(
            err instanceof Error ? err.message : 'Failed to create reminder in Google Tasks.'
          );
        }
      }
    },
    [ensureFreshAccessToken, markSessionExpired, persistKbToDrive, store]
  );

  const dismissReminderProposal = useCallback(
    async (messageId: string, proposalId: string) => {
      const nextStore: KnowledgeBaseStore = {
        ...store,
        updatedAt: new Date().toISOString(),
        messages: store.messages.map((m) =>
          m.id !== messageId
            ? m
            : {
                ...m,
                reminderProposals: m.reminderProposals?.map((p) =>
                  p.id !== proposalId ? p : { ...p, status: 'dismissed' }
                ),
              }
        ),
      };
      setStore(nextStore);
      await persistKbToDrive(nextStore);
    },
    [persistKbToDrive, store]
  );

  const toggleReminder = useCallback(
    async (item: ReminderItem) => {
      const nextStatus = item.status === 'completed' ? 'needsAction' : 'completed';
      const updated: ReminderItem = {
        ...item,
        status: nextStatus,
        completedAt: nextStatus === 'completed' ? new Date().toISOString() : '',
      };

      setReminders((prev) => prev.map((r) => (r.id === item.id ? updated : r)));

      if (item.source === 'google_tasks') {
        const activeToken = await ensureFreshAccessToken();
        if (!activeToken) {
          setReminders((prev) => prev.map((r) => (r.id === item.id ? item : r)));
          return;
        }
        try {
          const synced = await updateGoogleReminder(activeToken, updated);
          setReminders((prev) => prev.map((r) => (r.id === item.id ? synced : r)));
        } catch (err) {
          if (isAuthExpiredError(err)) {
            markSessionExpired();
          } else {
            setSyncError(err instanceof Error ? err.message : 'Could not sync reminder.');
          }
          setReminders((prev) => prev.map((r) => (r.id === item.id ? item : r)));
        }
      }
    },
    [ensureFreshAccessToken, markSessionExpired]
  );

  const rescheduleReminder = useCallback(
    async (item: ReminderItem, dueDate: string, dueTime: string) => {
      const updated: ReminderItem = {
        ...item,
        dueDate: dueDate.trim(),
        dueTime: dueTime.trim(),
      };

      setReminders((prev) => prev.map((r) => (r.id === item.id ? updated : r)));

      if (item.source === 'google_tasks') {
        const activeToken = await ensureFreshAccessToken();
        if (!activeToken) {
          setReminders((prev) => prev.map((r) => (r.id === item.id ? item : r)));
          return;
        }
        try {
          const synced = await updateGoogleReminder(activeToken, updated);
          setReminders((prev) => prev.map((r) => (r.id === item.id ? synced : r)));
        } catch (err) {
          if (isAuthExpiredError(err)) {
            markSessionExpired();
          } else {
            setSyncError(
              err instanceof Error ? err.message : 'Could not update reminder date.'
            );
          }
          setReminders((prev) => prev.map((r) => (r.id === item.id ? item : r)));
        }
      }
    },
    [ensureFreshAccessToken, markSessionExpired]
  );

  const removeReminder = useCallback(
    async (item: ReminderItem) => {
      setReminders((prev) => prev.filter((r) => r.id !== item.id));
      if (item.source === 'google_tasks') {
        const activeToken = await ensureFreshAccessToken();
        if (!activeToken) return;
        try {
          await deleteGoogleReminder(activeToken, item.id);
        } catch (err) {
          if (isAuthExpiredError(err)) {
            markSessionExpired();
          } else {
            setSyncError(err instanceof Error ? err.message : 'Could not delete reminder.');
          }
        }
      }
    },
    [ensureFreshAccessToken, markSessionExpired]
  );

  const toggleBriefPin = useCallback(
    async (briefId: string) => {
      const nextStore: KnowledgeBaseStore = {
        ...store,
        updatedAt: new Date().toISOString(),
        briefs: store.briefs.map((b) =>
          b.id === briefId ? { ...b, pinned: !b.pinned } : b
        ),
      };
      setStore(nextStore);
      await persistKbToDrive(nextStore);
    },
    [persistKbToDrive, store]
  );

  const deleteBrief = useCallback(
    async (briefId: string) => {
      const nextStore: KnowledgeBaseStore = {
        ...store,
        updatedAt: new Date().toISOString(),
        briefs: store.briefs.filter((b) => b.id !== briefId),
      };
      setStore(nextStore);
      await persistKbToDrive(nextStore, undefined, true);
    },
    [persistKbToDrive, store]
  );

  const updateBrief = useCallback(
    async (
      briefId: string,
      patch: {
        title: string;
        summary: string;
        category: KnowledgeBaseStore['briefs'][number]['category'];
        topicCluster?: string;
      }
    ) => {
      const nextStore: KnowledgeBaseStore = {
        ...store,
        updatedAt: new Date().toISOString(),
        briefs: store.briefs.map((b) =>
          b.id === briefId
            ? {
                ...b,
                title: patch.title.trim() || b.title,
                summary: patch.summary.trim() || b.summary,
                category: patch.category,
                topicCluster: patch.topicCluster?.trim() || undefined,
              }
            : b
        ),
      };
      setStore(nextStore);
      await persistKbToDrive(nextStore, undefined, true);
    },
    [persistKbToDrive, store]
  );

  const updateEntity = useCallback(
    async (
      entityId: string,
      patch: {
        name: string;
        kind: EntityItem['kind'];
        roleOrSector: string;
        notes: string;
        externalUrl: string;
      }
    ) => {
      const nextStore: KnowledgeBaseStore = {
        ...store,
        updatedAt: new Date().toISOString(),
        entities: store.entities.map((e) =>
          e.id === entityId
            ? {
                ...e,
                name: patch.name.trim() || e.name,
                kind: patch.kind,
                roleOrSector: patch.roleOrSector.trim(),
                notes: patch.notes.trim(),
                externalUrl: safeHttpUrl(patch.externalUrl),
              }
            : e
        ),
      };
      setStore(nextStore);
      await persistKbToDrive(nextStore, undefined, true);
    },
    [persistKbToDrive, store]
  );

  const deleteEntity = useCallback(
    async (entityId: string) => {
      const nextStore: KnowledgeBaseStore = {
        ...store,
        updatedAt: new Date().toISOString(),
        entities: store.entities.filter((e) => e.id !== entityId),
        entityRelations: store.entityRelations.filter(
          (r) => r.sourceId !== entityId && r.targetId !== entityId
        ),
        briefs: store.briefs.map((b) =>
          b.linkedEntityIds
            ? { ...b, linkedEntityIds: b.linkedEntityIds.filter((id) => id !== entityId) }
            : b
        ),
      };
      setStore(nextStore);
      await persistKbToDrive(nextStore, undefined, true);
    },
    [persistKbToDrive, store]
  );

  const updateCalendarEvent = useCallback(
    async (updatedEvent: CalendarEvent) => {
      const previous = events.find((e) => e.id === updatedEvent.id);
      setEvents((prev) => prev.map((e) => (e.id === updatedEvent.id ? updatedEvent : e)));
      if (!googleClientId.trim()) return;
      const activeToken = await ensureFreshAccessToken();
      if (!activeToken) {
        if (previous) setEvents((prev) => prev.map((e) => (e.id === previous.id ? previous : e)));
        return;
      }
      try {
        const synced = await updateGoogleCalendarEvent(activeToken, updatedEvent);
        setEvents((prev) => prev.map((e) => (e.id === synced.id ? synced : e)));
      } catch (err) {
        if (isAuthExpiredError(err)) {
          markSessionExpired();
        } else {
          setSyncError(
            err instanceof Error ? err.message : 'Could not update Google Calendar event.'
          );
        }
        if (previous) setEvents((prev) => prev.map((e) => (e.id === previous.id ? previous : e)));
      }
    },
    [ensureFreshAccessToken, events, googleClientId, markSessionExpired]
  );

  const deleteCalendarEvent = useCallback(
    async (eventId: string) => {
      const previous = events.find((e) => e.id === eventId);
      setEvents((prev) => prev.filter((e) => e.id !== eventId));
      if (!googleClientId.trim()) return;
      const activeToken = await ensureFreshAccessToken();
      if (!activeToken) {
        if (previous) setEvents((prev) => [...prev, previous]);
        return;
      }
      try {
        await deleteGoogleCalendarEvent(activeToken, eventId);
      } catch (err) {
        if (isAuthExpiredError(err)) {
          markSessionExpired();
        } else {
          setSyncError(
            err instanceof Error ? err.message : 'Could not delete Google Calendar event.'
          );
        }
        if (previous) setEvents((prev) => [...prev, previous]);
      }
    },
    [ensureFreshAccessToken, events, googleClientId, markSessionExpired]
  );

  const updateReminderDetails = useCallback(
    async (updated: ReminderItem) => {
      const previous = reminders.find((r) => r.id === updated.id);
      setReminders((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (updated.source === 'google_tasks') {
        const activeToken = await ensureFreshAccessToken();
        if (!activeToken) {
          if (previous) setReminders((prev) => prev.map((r) => (r.id === previous.id ? previous : r)));
          return;
        }
        try {
          const synced = await updateGoogleReminder(activeToken, updated);
          setReminders((prev) => prev.map((r) => (r.id === synced.id ? synced : r)));
        } catch (err) {
          if (isAuthExpiredError(err)) {
            markSessionExpired();
          } else {
            setSyncError(err instanceof Error ? err.message : 'Could not update reminder.');
          }
          if (previous) setReminders((prev) => prev.map((r) => (r.id === previous.id ? previous : r)));
        }
      }
    },
    [ensureFreshAccessToken, markSessionExpired, reminders]
  );

  const startDream = useCallback(async () => {
    setDreaming(true);
    setSyncError(null);
    try {
      const proposal = await runKnowledgeDream({
        provider: aiProvider,
        apiKey: aiApiKey,
        model: aiModel,
        baseUrl: aiBaseUrl,
        store,
      });
      setDreamProposal(proposal);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Dream consolidation failed.');
    } finally {
      setDreaming(false);
    }
  }, [aiApiKey, aiBaseUrl, aiModel, aiProvider, store]);

  const applyDream = useCallback(async () => {
    if (!dreamProposal) return;
    const now = new Date().toISOString();

    // Save snapshot for 1-tap Undo before applying non-destructive Dream layer
    setPreDreamSnapshot(store);

    // 1. Add any newly discovered entities & merge aliases/semanticTags onto existing entities
    let nextEntities = [...store.entities];
    const entityUpdateMap = new Map(dreamProposal.entityUpdates.map((u) => [u.id, u]));

    nextEntities = nextEntities.map((e) => {
      const upd = entityUpdateMap.get(e.id);
      if (!upd) return e;
      return {
        ...e,
        aliases: Array.from(new Set([...(e.aliases || []), ...upd.aliases])),
        semanticTags: Array.from(new Set([...(e.semanticTags || []), ...upd.semanticTags])),
      };
    });

    for (const ne of dreamProposal.newEntities) {
      const res = upsertEntityInList(nextEntities, ne, now);
      nextEntities = res.entities;
      if (res.entity) {
        nextEntities = nextEntities.map((item) =>
          item.id === res.entity!.id
            ? {
                ...item,
                aliases: Array.from(new Set([...(item.aliases || []), ...ne.aliases])),
                semanticTags: Array.from(
                  new Set([...(item.semanticTags || []), ...ne.semanticTags])
                ),
              }
            : item
        );
      }
    }

    // 2. Add newly inferred relations (deduplicated)
    let nextRelations = [...store.entityRelations];
    for (const rel of dreamProposal.newRelations) {
      const srcRes = upsertEntityInList(nextEntities, { name: rel.sourceName, kind: 'person' }, now);
      nextEntities = srcRes.entities;
      const tgtRes = upsertEntityInList(
        nextEntities,
        { name: rel.targetName, kind: 'corporation' },
        now
      );
      nextEntities = tgtRes.entities;
      if (!srcRes.entity || !tgtRes.entity || srcRes.entity.id === tgtRes.entity.id) continue;

      const dup = nextRelations.some(
        (r) =>
          r.sourceId === srcRes.entity!.id &&
          r.targetId === tgtRes.entity!.id &&
          r.relationLabel.toLowerCase() === rel.relationLabel.toLowerCase()
      );
      if (!dup) {
        nextRelations = [
          ...nextRelations,
          {
            id: makeId('rel'),
            sourceId: srcRes.entity.id,
            targetId: tgtRes.entity.id,
            relationLabel: rel.relationLabel,
            notes: rel.notes,
            createdAt: now,
          },
        ];
      }
    }

    // 3. Apply non-destructive metadata to briefs & kept files (NEVER touches original title or summary!)
    const briefUpdateMap = new Map(dreamProposal.briefUpdates.map((u) => [u.id, u]));
    const nextBriefs = store.briefs.map((b) => {
      const upd = briefUpdateMap.get(b.id);
      if (!upd) return b;
      return {
        ...b,
        topicCluster: upd.topicCluster || b.topicCluster,
        semanticTags: Array.from(new Set([...(b.semanticTags || []), ...upd.semanticTags])),
        linkedEntityIds: Array.from(
          new Set([...(b.linkedEntityIds || []), ...upd.linkedEntityIds])
        ),
      };
    });

    const fileUpdateMap = new Map(dreamProposal.fileUpdates.map((u) => [u.id, u]));
    const nextFiles = store.keptFiles.map((f) => {
      const upd = fileUpdateMap.get(f.id);
      if (!upd) return f;
      return {
        ...f,
        topicCluster: upd.topicCluster || f.topicCluster,
        semanticTags: Array.from(new Set([...(f.semanticTags || []), ...upd.semanticTags])),
        linkedEntityIds: Array.from(
          new Set([...(f.linkedEntityIds || []), ...upd.linkedEntityIds])
        ),
      };
    });

    const nextStore: KnowledgeBaseStore = {
      ...store,
      updatedAt: now,
      briefs: nextBriefs,
      keptFiles: nextFiles,
      entities: nextEntities,
      entityRelations: nextRelations,
      topicSummaries: {
        ...(store.topicSummaries || {}),
        ...dreamProposal.topicSummaries,
      },
      dreamInsights: dreamProposal.insights,
      lastDreamAt: now,
      dreamInsightsDismissedAt: undefined,
    };

    setStore(nextStore);
    setDreamProposal(null);
    await persistKbToDrive(nextStore);
  }, [dreamProposal, persistKbToDrive, store]);

  const dismissDream = useCallback(() => {
    setDreamProposal(null);
  }, []);

  const dismissDreamInsights = useCallback(async () => {
    const now = new Date().toISOString();
    const dismissedAt =
      store.lastDreamAt && store.lastDreamAt > now ? store.lastDreamAt : now;
    const nextStore: KnowledgeBaseStore = {
      ...store,
      updatedAt: now,
      dreamInsightsDismissedAt: dismissedAt,
    };
    setStore(nextStore);
    try {
      await persistKbToDrive(nextStore);
    } catch {
      // Dismissal is already saved locally; do not disrupt closing the strip.
    }
  }, [persistKbToDrive, store]);

  const undoLastDream = useCallback(async () => {
    if (!preDreamSnapshot) return;
    const restored: KnowledgeBaseStore = {
      ...preDreamSnapshot,
      updatedAt: new Date().toISOString(),
    };
    setStore(restored);
    setPreDreamSnapshot(null);
    await persistKbToDrive(restored);
  }, [persistKbToDrive, preDreamSnapshot]);

  const fetchKeptFileBlob = useCallback(
    async (fileId: string, driveFileId: string, mimeType: string, fallbackExcerpt: string): Promise<Blob> => {
      if (driveFileId && accessToken) {
        return downloadFileFromDriveVault(accessToken, driveFileId, mimeType);
      }
      const localBlob = demoBlobsRef.current.get(fileId);
      if (localBlob) return localBlob;
      if (fallbackExcerpt) {
        return new Blob([fallbackExcerpt], { type: mimeType || 'text/plain;charset=utf-8' });
      }
      throw new Error('Original file is stored in your private Google Drive. Sign in with Google to open it.');
    },
    [accessToken]
  );

  return {
    store,
    events,
    reminders,
    isConnected,
    hasSyncedSession,
    hasPendingSync,
    userProfile,
    syncing,
    sending,
    dreaming,
    dreamProposal,
    canUndoDream: Boolean(preDreamSnapshot),
    syncError,
    clearSyncError: () => setSyncError(null),
    lastSyncedAt,
    googleClientId,
    aiProvider,
    aiApiKey,
    aiModel,
    aiBaseUrl,
    connectGoogle,
    disconnectGoogle,
    refreshSync,
    saveCredentials,
    sendMessage,
    confirmCalendarProposal,
    dismissCalendarProposal,
    confirmReminderProposal,
    dismissReminderProposal,
    toggleReminder,
    rescheduleReminder,
    updateReminderDetails,
    removeReminder,
    updateCalendarEvent,
    deleteCalendarEvent,
    toggleBriefPin,
    updateBrief,
    deleteBrief,
    updateEntity,
    deleteEntity,
    startDream,
    applyDream,
    dismissDream,
    dismissDreamInsights,
    undoLastDream,
    fetchKeptFileBlob,
  };
}
