import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';

const ROOT_DIR = process.cwd();
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const STORE_JSON_PATH = path.join(DIST_DIR, 'data', 'store.json');
const STORE_ENC_PATH = path.join(DIST_DIR, 'data', 'store.enc.bin');
const META_PATH = path.join(DIST_DIR, 'data', 'vault-meta.json');
const ORIGINALS_DIR = path.join(DIST_DIR, 'originals');

const MAGIC = Buffer.from('MES1', 'ascii');
const PBKDF2_ITERATIONS = 310_000;
const KEY_LEN = 32; // AES-256
const SALT_LEN = 16;
const IV_LEN = 12; // 96-bit GCM nonce

function encryptBuffer(key, plaintext) {
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([MAGIC, iv, ciphertext, authTag]);
}

async function listFilesRecursive(dir) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') return [];
    throw err;
  }

  const results = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await listFilesRecursive(fullPath)));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

async function main() {
  const requirePassphrase = process.argv.includes('--require');
  const passphrase = (process.env.MES_PASSPHRASE || '').trim();

  if (!passphrase) {
    if (requirePassphrase) {
      console.error(
        'Error: MES_PASSPHRASE is required to encrypt dist/ before deploying to GitHub Pages.'
      );
      console.error(
        'Set the MES_PASSPHRASE repository secret under Settings -> Secrets and variables -> Actions.'
      );
      process.exit(1);
    }
    console.log('MES_PASSPHRASE not set; skipping dist/ encryption (unencrypted build).');
    return;
  }

  if (passphrase.length < 8) {
    console.warn('Warning: MES_PASSPHRASE is shorter than 8 characters. Consider using a stronger passphrase.');
  }

  try {
    await fs.access(STORE_JSON_PATH);
  } catch {
    console.error(`Error: ${STORE_JSON_PATH} not found. Run "npm run build" first.`);
    process.exit(1);
  }

  const salt = crypto.randomBytes(SALT_LEN);
  const key = crypto.pbkdf2Sync(passphrase, salt, PBKDF2_ITERATIONS, KEY_LEN, 'sha256');

  // 1. Encrypt store.json -> store.enc.bin and remove plaintext store.json
  const storePlain = await fs.readFile(STORE_JSON_PATH);
  const storeEnc = encryptBuffer(key, storePlain);
  await fs.writeFile(STORE_ENC_PATH, storeEnc);
  await fs.unlink(STORE_JSON_PATH);

  // 2. Encrypt all files under dist/originals/ and remove plaintext originals
  const originalFiles = await listFilesRecursive(ORIGINALS_DIR);
  let encryptedOriginals = 0;

  for (const filePath of originalFiles) {
    const base = path.basename(filePath);
    if (base.startsWith('.')) {
      await fs.unlink(filePath);
      continue;
    }
    if (base.endsWith('.enc')) {
      continue;
    }
    const plain = await fs.readFile(filePath);
    const enc = encryptBuffer(key, plain);
    await fs.writeFile(`${filePath}.enc`, enc);
    await fs.unlink(filePath);
    encryptedOriginals += 1;
  }

  // 3. Write vault-meta.json so the client knows to show the LockScreen
  const meta = {
    version: 1,
    encrypted: true,
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    cipher: 'AES-256-GCM',
    salt: salt.toString('base64'),
    storeFile: 'data/store.enc.bin',
  };
  await fs.writeFile(META_PATH, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');

  // 4. Safety audit: ensure zero plaintext data files remain in dist/
  try {
    await fs.access(STORE_JSON_PATH);
    throw new Error('Plaintext dist/data/store.json still exists after encryption!');
  } catch (err) {
    if (!err || err.code !== 'ENOENT') throw err;
  }

  const remainingOriginals = await listFilesRecursive(ORIGINALS_DIR);
  const leaked = remainingOriginals.filter((p) => !p.endsWith('.enc'));
  if (leaked.length > 0) {
    throw new Error(`Unencrypted files remain in dist/originals/: ${leaked.join(', ')}`);
  }

  console.log(
    `Encrypted dist/data/store.enc.bin and ${encryptedOriginals} original file(s) with AES-256-GCM (PBKDF2-SHA256, ${PBKDF2_ITERATIONS} iterations).`
  );
}

main().catch((err) => {
  console.error('Encryption failed:', err);
  process.exit(1);
});
