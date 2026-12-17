import type { KnowledgeBaseStore } from '../types/mes';

const ROOT_FOLDER_NAME = 'Mes Assistant';
const FILES_FOLDER_NAME = 'Mes Kept Files';
const KB_FILE_NAME = 'mes-knowledge-base.json';
const SETTINGS_FILE_NAME = 'mes-settings.json';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface DriveVaultHandles {
  rootFolderId: string;
  filesFolderId: string;
  kbFileId: string | null;
  settingsFileId: string | null;
}

export interface DriveUserSettings {
  aiProvider?: 'deepseek' | 'openrouter' | 'groq' | 'gemini' | 'custom';
  aiApiKey?: string;
  aiModel?: string;
  aiBaseUrl?: string;
  // Legacy fields kept for backwards compatibility
  geminiApiKey?: string;
  geminiModel?: string;
}

async function driveJsonFetch<T>(
  accessToken: string,
  url: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    cache: 'no-store',
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google Drive error (HTTP ${res.status}). ${errText.slice(0, 160)}`);
  }
  return (await res.json()) as T;
}

async function findSingleDriveItem(
  accessToken: string,
  query: string
): Promise<string | null> {
  const params = new URLSearchParams({
    q: query,
    fields: 'files(id, name)',
    pageSize: '5',
    spaces: 'drive',
  });
  const data = await driveJsonFetch<{ files?: { id: string }[] }>(
    accessToken,
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`
  );
  return data.files?.[0]?.id || null;
}

async function ensureFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<string> {
  const parentClause = parentId ? ` and '${parentId}' in parents` : '';
  const query = `name = '${name.replace(/'/g, "\\'")}' and mimeType = '${FOLDER_MIME}' and trashed = false${parentClause}`;
  const existing = await findSingleDriveItem(accessToken, query);
  if (existing) return existing;

  const created = await driveJsonFetch<{ id: string }>(
    accessToken,
    'https://www.googleapis.com/drive/v3/files?fields=id',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mimeType: FOLDER_MIME,
        parents: parentId ? [parentId] : undefined,
      }),
    }
  );
  return created.id;
}

async function upsertJsonFile(
  accessToken: string,
  parentId: string,
  existingFileId: string | null,
  fileName: string,
  data: unknown
): Promise<string> {
  const jsonText = JSON.stringify(data, null, 2);

  if (existingFileId) {
    const res = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=media&fields=id`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: jsonText,
      }
    );
    if (!res.ok) {
      throw new Error(`Failed to save ${fileName} to Drive (HTTP ${res.status}).`);
    }
    return existingFileId;
  }

  const boundary = `mes_boundary_${Date.now()}`;
  const metadata = JSON.stringify({
    name: fileName,
    parents: [parentId],
    mimeType: 'application/json',
  });
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonText}\r\n` +
    `--${boundary}--`;

  const created = await driveJsonFetch<{ id: string }>(
    accessToken,
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  return created.id;
}

async function downloadJsonFile<T>(
  accessToken: string,
  fileId: string
): Promise<T | null> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Google Drive read error (HTTP ${res.status}).`);
  }
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Lightweight live Google Drive check + latest Knowledge Base fetch (~150ms).
 * Used before sending messages to confirm the OAuth token is genuinely accepted by Google
 * AND ensure a returning Safari tab merges the freshest Drive copy before writing.
 */
export async function fetchLatestKnowledgeBaseFromDrive(
  accessToken: string,
  handles: DriveVaultHandles
): Promise<{ handles: DriveVaultHandles; store: KnowledgeBaseStore | null }> {
  if (handles.kbFileId) {
    const store = await downloadJsonFile<KnowledgeBaseStore>(accessToken, handles.kbFileId);
    return { handles, store };
  }
  const init = await initializeDriveVault(accessToken);
  return { handles: init.handles, store: init.store };
}

export async function initializeDriveVault(accessToken: string): Promise<{
  handles: DriveVaultHandles;
  store: KnowledgeBaseStore | null;
  settings: DriveUserSettings | null;
}> {
  const rootFolderId = await ensureFolder(accessToken, ROOT_FOLDER_NAME);
  const filesFolderId = await ensureFolder(accessToken, FILES_FOLDER_NAME, rootFolderId);

  const [kbFileId, settingsFileId] = await Promise.all([
    findSingleDriveItem(
      accessToken,
      `name = '${KB_FILE_NAME}' and '${rootFolderId}' in parents and trashed = false`
    ),
    findSingleDriveItem(
      accessToken,
      `name = '${SETTINGS_FILE_NAME}' and '${rootFolderId}' in parents and trashed = false`
    ),
  ]);

  const [store, settings] = await Promise.all([
    kbFileId ? downloadJsonFile<KnowledgeBaseStore>(accessToken, kbFileId) : Promise.resolve(null),
    settingsFileId
      ? downloadJsonFile<DriveUserSettings>(accessToken, settingsFileId)
      : Promise.resolve(null),
  ]);

  return {
    handles: { rootFolderId, filesFolderId, kbFileId, settingsFileId },
    store,
    settings,
  };
}

export async function saveKnowledgeBaseToDrive(
  accessToken: string,
  handles: DriveVaultHandles,
  store: KnowledgeBaseStore
): Promise<DriveVaultHandles> {
  const kbFileId = await upsertJsonFile(
    accessToken,
    handles.rootFolderId,
    handles.kbFileId,
    KB_FILE_NAME,
    store
  );
  return { ...handles, kbFileId };
}

export async function saveSettingsToDrive(
  accessToken: string,
  handles: DriveVaultHandles,
  settings: DriveUserSettings
): Promise<DriveVaultHandles> {
  const settingsFileId = await upsertJsonFile(
    accessToken,
    handles.rootFolderId,
    handles.settingsFileId,
    SETTINGS_FILE_NAME,
    settings
  );
  return { ...handles, settingsFileId };
}

export async function uploadFileToDriveVault(
  accessToken: string,
  handles: DriveVaultHandles,
  file: File
): Promise<{ driveFileId: string }> {
  const boundary = `mes_file_${Date.now()}`;
  const metadata = JSON.stringify({
    name: file.name,
    parents: [handles.filesFolderId],
    mimeType: file.type || 'application/octet-stream',
  });

  const fileBytes = new Uint8Array(await file.arrayBuffer());
  const enc = new TextEncoder();
  const headerPart = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: ${file.type || 'application/octet-stream'}\r\n\r\n`
  );
  const footerPart = enc.encode(`\r\n--${boundary}--`);

  const multipartBody = new Blob([headerPart, fileBytes, footerPart], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Failed to save file to Drive (HTTP ${res.status}). ${errText.slice(0, 160)}`);
  }

  const created = (await res.json()) as { id: string };
  return { driveFileId: created.id };
}

export async function downloadFileFromDriveVault(
  accessToken: string,
  driveFileId: string,
  mimeType = 'application/octet-stream'
): Promise<Blob> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
    {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Could not download file from Drive (HTTP ${res.status}).`);
  }
  const buf = await res.arrayBuffer();
  return new Blob([buf], {
    type: mimeType || res.headers.get('content-type') || 'application/octet-stream',
  });
}
