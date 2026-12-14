# Mes — Event Security Executive Assistant

A \$0, zero-server personal executive assistant hosted on **GitHub Pages** that stays 100% private by storing your Knowledge Base and kept files inside your own **Google Drive** while syncing live with **Google Calendar** and **Google Tasks**.

## How It Works

1. **Text Mes or Drop Files Right Inside the App**: Send field notes, schedule changes, reminders, PDFs, or images directly in **Desk & Mes** — never leave the app.
2. **Instant Gemini Cleansing & Q&A**: Mes cleans messy notes into structured **Knowledge Base** briefs, links **People & Organizations**, archives kept files privately in your Google Drive (`Mes Assistant/Mes Kept Files/`), and answers questions from your Knowledge Base.
3. **Two-Way Google Calendar Sync**: Pulls Today's Schedule and the next 14 days directly from Google Calendar, and proposes 1-tap confirmation cards whenever a meeting is mentioned in your notes.
4. **Google Tasks Reminders**: Reframed as personal **Reminders** with check-off, snooze, and native phone alerts via Google Tasks.

## One-Time Free Setup (No Billing Required)

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project (no billing account needed) and enable:
   - **Google Calendar API**
   - **Google Tasks API**
   - **Google Drive API**
2. Under **APIs & Services → OAuth consent screen**, choose **External**, set your email as a **Test user** (keeps it private to you without Google verification!).
3. Under **Credentials → Create Credentials → OAuth client ID → Web application**, add Authorized JavaScript Origins:
   - `https://gt9186.github.io`
   - `http://localhost:3000` (optional for local dev)
4. Open Mes → **Settings**, paste your **Google OAuth Client ID** and your free **Gemini API Key** (from Google AI Studio), and click **Connect Google Account**.
