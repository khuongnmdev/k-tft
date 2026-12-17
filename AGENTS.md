---
description: Project architecture, conventions, versioning, and deployment rules for k-tft
---

# k-tft — Project Rules & Memory

## 1. Project Overview
- **Live URL**: https://khuongnmdev.github.io/k-tft/
- **Purpose**: TFT player stats, comp winrate/LP climbing charts, all-season rank history, live-patch Meta Tier List (S–D), mastery/playstyle titles, share card, and 2–3 player comparison using MetaTFT APIs.
- **Stack**: Zero-dependency Vanilla ES Modules (`public/*.js`), static HTML/CSS, Chart.js (CDN), optional Node >= 18 proxy server (`server.js`). No build step and no `npm install` required.

## 2. File Architecture
- `server.js`: Optional local Node proxy on `PORT` (default `3000`) serving `./public` and proxying `/api/*` (`patch`, `lookup`, `comps`, `comps-stats`, `profile`, `refresh`, `search`, `match`) with short in-memory TTL caches.
- `public/core.js`: Pure domain logic (rank parsing/tiers, `extractSeasonHistory`, `buildSeasonTimeline`, comp clustering/classification, mastery/titles, meta tier list processing, `APP_VERSION`).
- `public/shared.js`: Dual-mode API client (direct MetaTFT CORS calls on `*.github.io` / `*.pages.dev` / `file://`; `/api/*` with automatic direct fallback elsewhere), URL builders (`playerUrl`, `compareUrl`), and `localStorage` sync (`syncCachedPlayer`, `currentSeasonRanked`).
- `public/i18n.js`: Bilingual translations (`TRANSLATIONS.vi` and `TRANSLATIONS.en`).
- `public/index.html` & `public/app.js`: Main player profile, comp stats, charts, all-season rank history, match lobby breakdown, meta tier list, share card, and 2–3 player compare modal.
- `public/compare.html` & `public/compare.js`: Dedicated 2–3 player comparison page (`r1/id1`, `r2/id2`, optional `r3/id3`).
- `public/sw.js` & `public/pwa.js`: Installable PWA service worker and auto-reload on new deploy.
- `.github/workflows/deploy.yml`: Auto-deploys `./public` to GitHub Pages on push to `main`.

## 3. Mandatory Versioning Rule (Before Every Deploy)
**ALWAYS bump the version before committing & pushing a release/deploy to `main`:**
- **Weekly minor cadence (Monday–Sunday)**:
  - All changes/deploys within the **same week** (Monday–Sunday) increment only the patch number (`X.Y.Z` → `X.Y.(Z+1)`).
  - Reference baseline: week of **2026-11-30 (Mon) – 2026-12-06 (Sun)** = **`1.3.x`**; starting **Monday 2026-12-07** = **`1.4.x`** (first deploy of a new week starts at `.0`, e.g., `1.4.0`, then `1.4.1`, `1.4.2`, …; each subsequent Monday increments minor `Y` by 1 when deploying in a new week).
- Update **all 7 files in sync**:
  1. `package.json` → `"version": "<X.Y.Z>"`
  2. `public/core.js` → `export const APP_VERSION = '<X.Y.Z>';`
  3. `public/index.html` → `style.css?v=<X.Y.Z>`, `app.js?v=<X.Y.Z>`, `.app-version-badge`, `.foot-meta`, `#version-watermark`
  4. `public/compare.html` → `style.css?v=<X.Y.Z>`, `compare.js?v=<X.Y.Z>`, `.app-version-badge`
  5. `public/app.js` → `?v=<X.Y.Z>` on `./core.js`, `./i18n.js`, `./shared.js` imports
  6. `public/compare.js` → `?v=<X.Y.Z>` on `./core.js`, `./i18n.js`, `./shared.js` imports
  7. `public/shared.js` → `?v=<X.Y.Z>` on `./core.js`, `./i18n.js` imports
- Verify with `git grep` that no stale version string remains before committing.

## 4. PWA & Static Hosting Rules
- Keep `const BUILD = '__BUILD__';` untouched in `public/sw.js` — `deploy.yml` stamps `${GITHUB_SHA::12}` at deploy time and asserts `__BUILD__` is replaced.
- When adding any new app-shell asset in `public/`, add it to `SHELL` in `public/sw.js`.
- Every feature must work on **both** `npm start` (`server.js`) and static hosting (GitHub Pages with no `/api` backend).

## 5. Coding & i18n Conventions
- Keep `TRANSLATIONS.vi` and `TRANSLATIONS.en` in `public/i18n.js` strictly in parity (same keys in both languages).
- Keep Favorites (`k-tft:favorites`) and Recent Searches (`k-tft:recent-players`) synced with live-season rank via `syncCachedPlayer` in `public/shared.js`.
- Never leave `console.log` debug statements; run `node --check` on modified JS files and verify DOM ID references before committing.

## 6. Local Dev & Deploy Checklist
- Run local server: `npm start` (`http://localhost:3000`).
- Test static hosting locally: `python -m http.server 3001 --directory public`.
- Default 3-player compare test fixture (use when testing compare UI locally or on Pages):
  - `compare.html?r1=vn&id1=Akite+B%C3%A1nh+M%C3%AC%23akite&r2=vn&id2=Tejaz%239101&r3=vn&id3=Subin2020%234974&s=TFTSet19`
- **Mandatory CI-Parity & Deploy Gate (before reporting any feature done, committing, or pushing to `main`)**:
  - Always run these exact checks matching `.github/workflows/deploy.yml` locally first so GitHub Pages deploy never fails:
    1. `node --check` on all modified JS files in `public/` (and `server.js` if touched).
    2. Verify `public/sw.js` still contains `const BUILD = '__BUILD__';` (deploy workflow stamps `__BUILD__` and fails if missing or duplicated).
    3. `npm run check:i18n` (vi/en key parity, matching `{placeholders}`, no unknown keys used by the UI; also runs in `deploy.yml`) and 0 `console.log` debug statements in `public/`.
    4. Bump version across all 7 files (Section 3) and confirm with `git grep` that no stale version string remains.
    5. `npm run test:smoke` (Playwright, pinned `@playwright/test`, runs on the installed Edge: home, meta tier list, augments/items, language switch, fixture profile and 3-player compare, both on `server.js` and on a static server like Pages; any page or console error fails). First time: `npm ci --ignore-scripts` (no browser download needed).
    6. Verify UI in browser with 0 console errors before pushing to `origin/main`, then confirm GitHub Actions `Deploy to GitHub Pages` succeeds.
  - Do NOT report a feature complete, commit, or push if any check fails.

## 7. Mandatory Post-Task Cleanup Rule
- Before reporting any task or deploy done:
  1. Remove any temporary test scripts, scratch outputs, or untracked junk files in the workspace.
  2. Confirm `git status --short` is clean.

## 8. Owner Preferences (Machine-Wide)
- When asking the owner for a decision or approval, use `ask_question` with two options: `OK (duyệt)` and `Reject (không đồng ý)` (no Modify option; the UI provides Other).
- Dev domain convention: `<name>.k-apps.dev` (no `dev` or `k` prefix).
