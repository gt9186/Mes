export interface VaultMeta {
  version: number;
  encrypted: boolean;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-256-GCM';
  salt: string; // base64
  storeFile: string;
}

const MAGIC = new Uint8Array([0x4d, 0x45, 0x53, 0x31]); // "MES1"
const MAGIC_LEN = 4;
const IV_LEN = 12;
const MIN_CIPHERTEXT_LEN = MAGIC_LEN + IV_LEN + 16; // magic + iv + 16-byte GCM tag
const SESSION_KEY_STORAGE = 'mes.vaultSessionKey.v1';

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export async function deriveVaultKey(
  passphrase: string,
  saltBase64: string,
  iterations: number
): Promise<CryptoKey> {
  if (!window.crypto?.subtle) {
    throw new Error(
      'Web Crypto API is unavailable. Open Mes over HTTPS (GitHub Pages) or localhost.'
    );
  }

  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const salt = base64ToBytes(saltBase64);
  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    true,
    ['decrypt']
  );
}

export async function decryptVaultBytes(
  key: CryptoKey,
  encryptedBuffer: ArrayBuffer
): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = new Uint8Array(encryptedBuffer);
  if (bytes.byteLength < MIN_CIPHERTEXT_LEN) {
    throw new Error('Encrypted payload is truncated or invalid.');
  }

  for (let i = 0; i < MAGIC_LEN; i += 1) {
    if (bytes[i] !== MAGIC[i]) {
      throw new Error('Unrecognized encrypted file header.');
    }
  }

  const iv = bytes.slice(MAGIC_LEN, MAGIC_LEN + IV_LEN);
  const ciphertextWithTag = bytes.slice(MAGIC_LEN + IV_LEN);

  const plainBuffer = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    ciphertextWithTag
  );

  return new Uint8Array(plainBuffer);
}

export async function decryptVaultJson<T>(
  key: CryptoKey,
  encryptedBuffer: ArrayBuffer
): Promise<T> {
  const plainBytes = await decryptVaultBytes(key, encryptedBuffer);
  const jsonText = new TextDecoder().decode(plainBytes);
  return JSON.parse(jsonText) as T;
}

interface StoredSessionKey {
  salt: string;
  jwk: JsonWebKey;
}

export async function saveSessionKey(salt: string, key: CryptoKey): Promise<void> {
  try {
    const jwk = await window.crypto.subtle.exportKey('jwk', key);
    const payload: StoredSessionKey = { salt, jwk };
    sessionStorage.setItem(SESSION_KEY_STORAGE, JSON.stringify(payload));
  } catch {
    // Ignore sessionStorage / export failures
  }
}

export async function loadSessionKey(expectedSalt: string): Promise<CryptoKey | null> {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY_STORAGE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSessionKey>;
    if (parsed.salt !== expectedSalt || !parsed.jwk) {
      sessionStorage.removeItem(SESSION_KEY_STORAGE);
      return null;
    }
    return await window.crypto.subtle.importKey(
      'jwk',
      parsed.jwk,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
  } catch {
    clearSessionKey();
    return null;
  }
}

export function clearSessionKey(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY_STORAGE);
  } catch {
    // Ignore storage errors
  }
}
