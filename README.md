# Mes — Event Security Command (Static GitHub Pages Edition)

A $0, zero-server personal assistant dashboard running 100% on **GitHub Pages** and **GitHub Actions**.

## How It Works

1. **Drop notes or files into `inbox/`**: From your phone or desktop browser, upload `.md`, `.txt`, PDFs, or images into `inbox/` on GitHub.
2. **Automated Batch Processing (`.github/workflows/cron-publish.yml`)**:
   - Runs automatically whenever you commit to `inbox/`, every 6 hours on schedule (`0 */6 * * *`), or whenever you click **Run workflow**.
   - Runs `scripts/process-inbox.mjs` with `gemini-4-hydrogen` (`GEMINI_API_KEY` secret) to summarize drops and extract tasks, meetings, notes, links, entities, and entity relationships into `public/data/store.json`.
   - Moves processed original files from `inbox/` to `vault/originals/`, commits updates back to `main`, copies `vault/originals/` to `public/originals/`, builds `dist/`, and publishes to GitHub Pages.
3. **Read-Only Dashboard**: Browse Today, Tasks, Schedule (with Google Calendar & `.ics` exports), Entities & Search (`MiniSearch`), and Notes & Vault (with inline previews/downloads of original files).

## Required GitHub Repository Settings

1. **Add Gemini API Key Secret**:
   - Open **Settings → Secrets and variables → Actions → New repository secret**.
   - Name: `GEMINI_API_KEY`
   - Value: your Gemini API key (free tier supported).
2. **Add Vault Passphrase Secret (AES-256-GCM Lock Screen)**:
   - Open **Settings → Secrets and variables → Actions → New repository secret**.
   - Name: `MES_PASSPHRASE`
   - Value: a strong passphrase used at build time to encrypt `dist/data/store.json` and all files in `dist/originals/` with PBKDF2-SHA256 + AES-256-GCM. The workflow fails closed if `MES_PASSPHRASE` is missing so plaintext is never published to GitHub Pages.
3. **Enable GitHub Pages via Actions**:
   - Open **Settings → Pages → Build and deployment**.
   - Set **Source** to **GitHub Actions**.
4. **Confirm Workflow Write Permissions**:
   - Open **Settings → Actions → General → Workflow permissions**.
   - Select **Read and write permissions** so the workflow can commit `public/data/store.json` and `vault/originals/` back to `main`.
5. **Link the "Drop to Inbox" Button (optional)**:
   - When hosted on `https://<username>.github.io/<repo>/`, Mes auto-detects your GitHub upload link (`https://github.com/<username>/<repo>/upload/main/inbox`). You can also customize your repository URL under **Settings** in the app.
