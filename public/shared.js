// Data access and formatting shared by the player page (app.js) and the compare page (compare.js).
import * as core from './core.js?v=1.5.4';
import * as i18n from './i18n.js?v=1.5.4';
import { icon } from './icons.js?v=1.5.4';

const CHART_JS_CDN = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js';
let chartJsPromise = null;

// Lazy-loads Chart.js on demand so initial FCP/LCP is never render-blocked.
export function ensureChartJs() {
  if (typeof window !== 'undefined' && typeof window.Chart === 'function') {
    return Promise.resolve(window.Chart);
  }
  if (chartJsPromise) return chartJsPromise;
  chartJsPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${CHART_JS_CDN}"]`);
    if (existing) {
      if (typeof window.Chart === 'function') return resolve(window.Chart);
      existing.addEventListener('load', () => resolve(window.Chart), { once: true });
      existing.addEventListener('error', (e) => {
        chartJsPromise = null;
        reject(e);
      }, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = CHART_JS_CDN;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onload = () => resolve(window.Chart);
    script.onerror = (e) => {
      chartJsPromise = null;
      reject(e);
    };
    document.head.appendChild(script);
  });
  return chartJsPromise;
}

export { icon };
export function hydrateIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) {
    el.innerHTML = icon(el.dataset.icon);
  }
}

// Mobile headroom effect: hide sticky topbar when scrolling down, reveal when scrolling up.
let mobileHeaderWired = false;
let mobileHeaderSyncHeight = null;

export function setupMobileAutoHideHeader() {
  const header = document.querySelector('.topbar');
  if (!header) return;

  if (mobileHeaderWired) {
    mobileHeaderSyncHeight?.();
    return;
  }
  mobileHeaderWired = true;

  let lastY = window.scrollY;
  let accum = 0;
  let hidden = false;
  let raf = 0;
  let heightRaf = 0;

  const syncHeight = () => {
    if (heightRaf) return;
    heightRaf = requestAnimationFrame(() => {
      heightRaf = 0;
      document.documentElement.style.setProperty('--topbar-h', `${header.offsetHeight}px`);
    });
  };
  mobileHeaderSyncHeight = syncHeight;
  const setHidden = (next) => {
    if (next === hidden) return;
    hidden = next;
    header.classList.toggle('topbar-hidden', hidden);
    document.body.classList.toggle('header-hidden', hidden);
  };

  const onScroll = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const y = Math.max(0, window.scrollY);
      if (window.innerWidth > 640) {
        setHidden(false);
        lastY = y;
        accum = 0;
        return;
      }
      const dy = y - lastY;
      lastY = y;

      // Never hide while interacting with search/menu inside the header or near top of page.
      const menuOpen = !document.getElementById('lang-menu')?.hidden;
      const activeInside = header.contains(document.activeElement) && document.activeElement?.tagName === 'INPUT';
      if (y <= 48 || menuOpen || activeInside) {
        accum = 0;
        setHidden(false);
        return;
      }

      // Reset accumulator on direction reversal so small jitters don't flicker.
      if ((dy > 0 && accum < 0) || (dy < 0 && accum > 0)) accum = 0;
      accum += dy;

      if (accum > 14 && y > header.offsetHeight + 16) {
        setHidden(true);
        accum = 0;
      } else if (accum < -10) {
        setHidden(false);
        accum = 0;
      }
    });
  };

  syncHeight();
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener(
    'resize',
    () => {
      syncHeight();
      if (window.innerWidth > 640) setHidden(false);
    },
    { passive: true },
  );
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const pct = (v) => (v == null ? '—' : `${(v * 100).toFixed(v === 1 || v === 0 ? 0 : 1)}%`);
export const num = (v, d = 2) => (v == null ? '—' : v.toFixed(d));
export const signed = (v, d = 0) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(d)}`);
export const signCls = (v) => (v == null || v === 0 ? 'muted' : v > 0 ? 'pos' : 'neg');

// ---------- MetaTFT / k-tft-api Client ----------

export const DEFAULT_API_BASE = 'https://tft-api.k-apps.dev';
export const API_BASE_STORAGE_KEY = 'k-tft:api-base';

const REMOTE_COOLDOWN_MS = 60_000;
const REMOTE_TIMEOUT_MS = 12_000;
const REMOTE_REFRESH_TIMEOUT_MS = 20_000;
const REMOTE_PLAYERS_TIMEOUT_MS = 6_000;

let localApiUnavailable = false;
let remoteDownUntil = 0;
const responseMeta = new WeakMap();

export function getResponseMeta(obj) {
  return obj && typeof obj === 'object' ? responseMeta.get(obj) ?? null : null;
}

function tagResponseMeta(body, meta) {
  if (body && typeof body === 'object') responseMeta.set(body, meta);
  return body;
}

export function isRemoteApiDisabled() {
  return readApiBaseOverride().toLowerCase() === 'direct';
}

function getRemoteApiBase() {
  const override = readApiBaseOverride();
  if (override.toLowerCase() === 'direct') return '';
  return override || DEFAULT_API_BASE;
}

function readApiBaseOverride() {
  if (typeof window !== 'undefined' && typeof window.KTFT_API_BASE === 'string' && window.KTFT_API_BASE.trim()) {
    return window.KTFT_API_BASE.trim().replace(/\/+$/, '');
  }
  try {
    const saved = localStorage.getItem(API_BASE_STORAGE_KEY)?.trim();
    if (saved) return saved.replace(/\/+$/, '');
  } catch {
    /* storage unavailable */
  }
  return '';
}

function isKnownStaticHost() {
  const { hostname, protocol } = window.location;
  return (
    protocol === 'file:' ||
    hostname.endsWith('.github.io') ||
    hostname === 'github.io' ||
    hostname.endsWith('.pages.dev') ||
    hostname === 'pages.dev'
  );
}

function isJsonResponse(res) {
  return (res.headers.get('content-type') || '').toLowerCase().includes('application/json');
}

async function fetchWithTimeout(url, timeoutMs, init = undefined) {
  if (!timeoutMs || typeof AbortController === 'undefined') return fetch(url, init);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function parseApiResponse(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    const err = new Error(body?.error || body?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

function toDirectUrl(path) {
  const u = new URL(path, window.location.origin);
  if (u.pathname === '/api/patch') {
    return 'https://api-hc.metatft.com/tft-stat-api/patch';
  }
  if (u.pathname === '/api/lookup') {
    const set = u.searchParams.get('set');
    const lang = u.searchParams.get('lang') || i18n.getMetaTftLocale();
    return `https://data.metatft.com/lookups/${set}_latest_${lang}.json`;
  }
  if (u.pathname === '/api/comps') {
    const queue = u.searchParams.get('queue') || '1100';
    const set = u.searchParams.get('set');
    let target = `https://api-hc.metatft.com/tft-comps-api/comps_data?queue=${queue}`;
    if (/^TFTSet\d+(_\d+)?$/.test(set ?? '')) target += `&tft_set=${set}`;
    return target;
  }
  if (u.pathname === '/api/comps-stats') {
    const queue = u.searchParams.get('queue') || '1100';
    const days = u.searchParams.get('days') || '3';
    const rank = u.searchParams.get('rank');
    let target = `https://api-hc.metatft.com/tft-comps-api/comps_stats?queue=${queue}&patch=current&days=${days}&permit_filter_adjustment=true`;
    if (rank) target += `&rank=${rank}`;
    return target;
  }
  if (u.pathname === '/api/profile') {
    const region = u.searchParams.get('region');
    const name = u.searchParams.get('name');
    const tag = u.searchParams.get('tag');
    const set = u.searchParams.get('set');
    let target = `https://api.metatft.com/public/profile/lookup_by_riotid/${region}/${encodeURIComponent(name)}/${encodeURIComponent(tag)}?source=full_profile`;
    if (set) target += `&tft_set=${set}`;
    return target;
  }
  if (u.pathname === '/api/refresh') {
    const region = u.searchParams.get('region');
    const name = u.searchParams.get('name');
    const tag = u.searchParams.get('tag');
    return `https://api.metatft.com/public/profile/refresh_by_riotid/${region}/${encodeURIComponent(name)}/${encodeURIComponent(tag)}?source=full_profile`;
  }
  if (u.pathname === '/api/search') {
    const query = u.searchParams.get('q') || '';
    return `https://api.metatft.com/public/search/${encodeURIComponent(query)}`;
  }
  if (u.pathname === '/api/match') {
    const id = u.searchParams.get('id') || '';
    return `https://matches3.metatft.com/${encodeURIComponent(id)}.json`;
  }
  return path;
}

export async function api(path) {
  if (!path.startsWith('/api/')) {
    return parseApiResponse(await fetch(path));
  }

  const override = readApiBaseOverride();
  if (override.toLowerCase() === 'direct') {
    const body = await parseApiResponse(await fetch(toDirectUrl(path)));
    return tagResponseMeta(body, { source: 'direct', cache: null });
  }

  // 1. Local same-origin `/api/*` proxy (server.js) when not on known static hosting and no explicit override.
  if (!override && !localApiUnavailable && !isKnownStaticHost()) {
    try {
      const res = await fetch(path);
      // A non-JSON 404 (e.g. static dev server HTML 404) means no local /api proxy is running.
      // A JSON 404 (e.g. MetaTFT player not found via server.js) is genuine and must be preserved.
      if (res.status === 404 && !isJsonResponse(res)) {
        localApiUnavailable = true;
      } else {
        const body = await parseApiResponse(res);
        return tagResponseMeta(body, { source: 'local', cache: res.headers.get('x-cache') || null });
      }
    } catch {
      localApiUnavailable = true;
    }
  }

  // 2. Primary backend: k-tft-api (https://tft-api.k-apps.dev or explicit override).
  const remoteBase = override || DEFAULT_API_BASE;
  if (remoteBase && Date.now() >= remoteDownUntil) {
    const timeoutMs = path.startsWith('/api/refresh') ? REMOTE_REFRESH_TIMEOUT_MS : REMOTE_TIMEOUT_MS;
    try {
      const res = await fetchWithTimeout(`${remoteBase}${path}`, timeoutMs);
      if (res.status < 500) {
        // Preserve 2xx and genuine 4xx (including 404 on /api/profile so auto-refresh triggers).
        const body = await parseApiResponse(res);
        return tagResponseMeta(body, {
          source: 'remote',
          cache: res.headers.get('x-cache') || null,
          syncStatus: res.headers.get('x-sync-status') || null,
        });
      }
      if (res.status === 503 || res.status === 504 || res.status >= 520) {
        remoteDownUntil = Date.now() + REMOTE_COOLDOWN_MS;
      }
    } catch {
      remoteDownUntil = Date.now() + REMOTE_COOLDOWN_MS;
    }
  }

  // 3. Automatic seamless fallback: direct MetaTFT CORS call.
  const body = await parseApiResponse(await fetch(toDirectUrl(path)));
  return tagResponseMeta(body, { source: 'direct', cache: null });
}

export function getRemoteApiBaseUrl() {
  return getRemoteApiBase();
}

// Subscribes to real-time SSE profile sync events from k-tft-api (Rust BE).
export function subscribeProfileSync(player, { onSyncing = null, onUpdated = null, onDone = null } = {}) {
  const remoteBase = getRemoteApiBase();
  if (!remoteBase || Date.now() < remoteDownUntil || typeof EventSource === 'undefined' || !player) {
    return () => {};
  }
  const url = `${remoteBase}/api/events/profile?${profileQuery(player)}`;
  let es = null;
  let closed = false;
  let timer = null;

  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    try {
      es?.close();
    } catch {
      /* ignore */
    }
  };

  try {
    es = new EventSource(url);
  } catch {
    return () => {};
  }

  timer = setTimeout(() => {
    close();
    onDone?.({ status: 'timeout', has_changes: false });
  }, 45_000);

  es.addEventListener('status', (e) => {
    try {
      const data = JSON.parse(e.data);
      if (data?.status === 'syncing') onSyncing?.(data);
    } catch {
      /* ignore */
    }
  });

  es.addEventListener('profile_sync', (e) => {
    try {
      const data = JSON.parse(e.data);
      if (data?.status === 'syncing') {
        onSyncing?.(data);
        return;
      }
      if (data?.status === 'updated' && data.has_changes) {
        close();
        onUpdated?.(data);
        return;
      }
      close();
      onDone?.(data);
    } catch {
      close();
      onDone?.({ status: 'error', has_changes: false });
    }
  });

  es.onerror = () => {
    close();
    onDone?.({ status: 'error', has_changes: false });
  };

  return close;
}

// PWA Cross-Tab & Service Worker live profile update channel.
const SYNC_CHANNEL = 'k-tft-profile-sync';
let syncBc = null;
function getSyncChannel() {
  if (syncBc || typeof BroadcastChannel === 'undefined') return syncBc;
  try {
    syncBc = new BroadcastChannel(SYNC_CHANNEL);
  } catch {
    syncBc = null;
  }
  return syncBc;
}

export function broadcastProfileUpdate(player, set = null, revision = null) {
  if (!player?.region || !player?.name || !player?.tag) return;
  const payload = {
    type: 'PROFILE_UPDATED',
    player: { region: player.region, name: player.name, tag: player.tag },
    set,
    revision,
    at: Date.now(),
  };
  try {
    getSyncChannel()?.postMessage(payload);
  } catch {
    /* ignore */
  }
  try {
    navigator.serviceWorker?.controller?.postMessage(payload);
  } catch {
    /* ignore */
  }
}

export function onPwaProfileUpdate(handler) {
  const seen = new Set();
  const handle = (data) => {
    if (!data || data.type !== 'PROFILE_UPDATED' || !data.player) return;
    const dedup = `${data.player.region}|${data.player.name}#${data.player.tag}|${data.revision || data.at}`;
    if (seen.has(dedup)) return;
    seen.add(dedup);
    if (seen.size > 40) seen.clear();
    handler(data);
  };
  const bc = getSyncChannel();
  const onBc = (e) => handle(e.data);
  bc?.addEventListener('message', onBc);
  const onSw = (e) => handle(e.data);
  navigator.serviceWorker?.addEventListener?.('message', onSw);
  return () => {
    bc?.removeEventListener('message', onBc);
    navigator.serviceWorker?.removeEventListener?.('message', onSw);
  };
}

// Persistent player list & favorites endpoints on k-tft-api (gracefully no-ops in direct/offline mode).
export async function fetchServerPlayers({ favorites = null, query = '' } = {}) {
  const remoteBase = getRemoteApiBase();
  if (!remoteBase || Date.now() < remoteDownUntil) return null;
  const sp = new URLSearchParams();
  if (favorites === true) sp.set('favorites', 'true');
  else if (favorites === false) sp.set('favorites', 'false');
  if (query && query.trim()) sp.set('q', query.trim());
  const qs = sp.toString();
  try {
    const res = await fetchWithTimeout(`${remoteBase}/api/players${qs ? `?${qs}` : ''}`, REMOTE_PLAYERS_TIMEOUT_MS);
    if (!res.ok || !isJsonResponse(res)) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function syncServerFavorite(player, isFav) {
  const remoteBase = getRemoteApiBase();
  if (!remoteBase || Date.now() < remoteDownUntil) return null;
  if (!player?.region || !player?.name || !player?.tag) return null;
  try {
    const res = await fetchWithTimeout(`${remoteBase}/api/players/favorite`, REMOTE_PLAYERS_TIMEOUT_MS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        region: player.region,
        name: player.name,
        tag: player.tag,
        favorite: Boolean(isFav),
      }),
    });
    if (!res.ok || !isJsonResponse(res)) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function syncFavoritesFromServer(currentSet = null) {
  const data = await fetchServerPlayers({ favorites: true });
  const serverPlayers = Array.isArray(data?.players) ? data.players : [];
  if (!serverPlayers.length) return { merged: false };

  let list = [];
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    }
  } catch {
    return { merged: false };
  }

  const byKey = new Map(list.map((f, idx) => [pKey(f), idx]));
  const next = list.slice();
  let merged = false;

  for (const sp of serverPlayers) {
    if (!sp?.riot_name || !sp?.riot_tag) continue;
    const region = sp.region_slug || core.REGIONS.find((r) => r.api === sp.region)?.slug || 'vn';
    const key = pKey({ region, name: sp.riot_name, tag: sp.riot_tag });
    const existingIdx = byKey.get(key);
    if (existingIdx == null) {
      byKey.set(key, next.length);
      next.push({
        region,
        name: sp.riot_name,
        tag: sp.riot_tag,
        icon: sp.profile_icon_id ?? null,
        rank: sp.rank_text ?? null,
        rankTier: sp.tier || 'unranked',
        games: sp.games ?? null,
        set: currentSet ?? null,
      });
      merged = true;
    } else {
      const cur = next[existingIdx];
      const enriched = {
        ...cur,
        icon: cur.icon ?? sp.profile_icon_id ?? null,
        rank: cur.rank ?? sp.rank_text ?? null,
        rankTier: cur.rankTier && cur.rankTier !== 'unranked' ? cur.rankTier : sp.tier || 'unranked',
        games: cur.games ?? sp.games ?? null,
      };
      if (
        enriched.icon !== cur.icon ||
        enriched.rank !== cur.rank ||
        enriched.rankTier !== cur.rankTier ||
        enriched.games !== cur.games
      ) {
        next[existingIdx] = enriched;
        merged = true;
      }
    }
  }

  if (merged) {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
    } catch {
      return { merged: false };
    }
  }
  return { merged, list: next };
}

const lookupCache = new Map();
const compsCache = new Map();

export function getLookup(set, lang = i18n.getMetaTftLocale()) {
  const cacheKey = `${set}_${lang}`;
  if (!lookupCache.has(cacheKey)) {
    const base = set.replace(/_\d+$/, '');
    const fetchWithFallback = (l) =>
      api(`/api/lookup?set=${set}&lang=${l}`).catch((err) =>
        base !== set ? api(`/api/lookup?set=${base}&lang=${l}`) : Promise.reject(err),
      );
    const p = fetchWithFallback(lang).catch((err) => (lang !== 'en_us' ? fetchWithFallback('en_us') : Promise.reject(err)));
    p.catch(() => lookupCache.delete(cacheKey));
    lookupCache.set(cacheKey, p);
  }
  return lookupCache.get(cacheKey);
}

export function getComps(set) {
  if (!compsCache.has(set)) compsCache.set(set, api(`/api/comps?queue=1100&set=${set}`).catch(() => null));
  return compsCache.get(set);
}

const compsStatsCache = new Map();

// `rank` is MetaTFT's comma list of tiers ('' = every rank); `days` looks back from now on the current patch.
export function getCompsStats(rank, days) {
  const key = `${rank}|${days}`;
  if (!compsStatsCache.has(key)) {
    const p = api(`/api/comps-stats?queue=1100&days=${days}${rank ? `&rank=${rank}` : ''}`);
    p.catch(() => compsStatsCache.delete(key));
    compsStatsCache.set(key, p);
  }
  return compsStatsCache.get(key);
}

export function profileQuery(p) {
  const region = core.REGIONS.find((r) => r.slug === p.region)?.api ?? 'VN2';
  return `region=${region}&name=${encodeURIComponent(p.name)}&tag=${encodeURIComponent(p.tag)}`;
}

let patchInfo = null;

// The live patch, e.g. { patch: '18.5', ... }; null when MetaTFT can't be reached (the next call retries).
export function fetchPatch() {
  patchInfo ??= api('/api/patch').catch(() => {
    patchInfo = null;
    return null;
  });
  return patchInfo;
}

// The live patch's major version names the current set ("16.12" -> TFTSet16); null when MetaTFT can't tell.
export async function fetchCurrentSet() {
  const p = await fetchPatch();
  const major = String(p?.patch ?? '').split('.')[0];
  return /^\d+$/.test(major) ? `TFTSet${major}` : null;
}

export const FAVORITES_KEY = 'k-tft:favorites';
export const RECENT_SEARCHES_KEY = 'k-tft:recent-players';
export const DENSITY_KEY = 'k-tft:density';
export const UI_SCALE_KEY = 'k-tft:ui-scale';
export const TEAM_CODES_KEY = 'k-tft:team-codes';
export const NOTES_KEY = 'k-tft:notes';
export const META_SOURCE_KEY = 'k-tft:meta-source';

export const META_RANKS = {
  all: '',
  plat: 'PLATINUM,EMERALD,DIAMOND,MASTER,GRANDMASTER,CHALLENGER',
  diamond: 'DIAMOND,MASTER,GRANDMASTER,CHALLENGER',
  master: 'MASTER,GRANDMASTER,CHALLENGER',
};
export const META_DAYS = ['1', '3', '7'];

export function setupUiScaleToggle(containerId = 'ui-scale-switcher') {
  let scale = 'normal';
  try {
    const saved = localStorage.getItem(UI_SCALE_KEY);
    if (saved === 'compact' || saved === 'normal' || saved === 'large') scale = saved;
  } catch {
    /* storage unavailable */
  }

  const apply = (next) => {
    scale = next === 'compact' || next === 'large' ? next : 'normal';
    document.documentElement.dataset.uiScale = scale;
    try {
      localStorage.setItem(UI_SCALE_KEY, scale);
    } catch {
      /* storage unavailable */
    }
    updateUi();
  };

  const updateUi = () => {
    const wrap = document.getElementById(containerId);
    if (!wrap) return;
    wrap.title = i18n.t('uiScaleLabel');
    for (const btn of wrap.querySelectorAll('[data-ui-scale]')) {
      const s = btn.dataset.uiScale;
      const active = s === scale;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
      const key = s === 'compact' ? 'fontSizeCompact' : s === 'large' ? 'fontSizeLarge' : 'fontSizeNormal';
      btn.title = i18n.t(key);
    }
  };

  apply(scale);

  const wrap = document.getElementById(containerId);
  wrap?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ui-scale]');
    if (!btn) return;
    apply(btn.dataset.uiScale);
  });

  return { updateUi, getScale: () => scale, setScale: apply };
}

export function loadLocalTeamCodes() {
  try {
    const raw = localStorage.getItem(TEAM_CODES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? core.sortTeamCodes(parsed) : [];
  } catch {
    return [];
  }
}

export function saveLocalTeamCodes(list) {
  try {
    localStorage.setItem(TEAM_CODES_KEY, JSON.stringify(core.sortTeamCodes(list)));
  } catch {
    /* storage unavailable */
  }
}

export function loadLocalNotes() {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? core.sortNotes(parsed) : [];
  } catch {
    return [];
  }
}

export function saveLocalNotes(list) {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(core.sortNotes(list)));
  } catch {
    /* storage unavailable */
  }
}

async function fetchRemoteEndpoint(path, init = undefined, timeoutMs = REMOTE_TIMEOUT_MS) {
  const remoteBase = getRemoteApiBase();
  if (!remoteBase || Date.now() < remoteDownUntil) {
    throw new Error('Remote API disabled or cooling down');
  }
  const res = await fetchWithTimeout(`${remoteBase}${path}`, timeoutMs, init);
  if (res.status >= 500) {
    if (res.status === 503 || res.status === 504 || res.status >= 520) {
      remoteDownUntil = Date.now() + REMOTE_COOLDOWN_MS;
    }
    throw new Error(`HTTP ${res.status}`);
  }
  const body = await parseApiResponse(res);
  return tagResponseMeta(body, {
    source: 'remote',
    cache: res.headers.get('x-cache') || null,
  });
}

let academyDirectCache = null;
async function getDirectTftAcademyJson(forceRefresh = false, timeoutMs = 6000) {
  const TTL = 10 * 60 * 1000;
  if (!forceRefresh && academyDirectCache && Date.now() - academyDirectCache.at < TTL) {
    return academyDirectCache.data;
  }
  const res = await fetchWithTimeout('https://tftacademy.com/api/tierlist/comps', timeoutMs);
  if (!res.ok) throw new Error(`TFT Academy HTTP ${res.status}`);
  const data = await res.json();
  academyDirectCache = { at: Date.now(), data };
  return data;
}

const metaPayloadCache = new Map();
const augmentsCache = new Map();
const itemsCache = new Map();

async function loadMetaTftNormalized({ locale, rank = 'all', days = '3', refresh = false, groups = [] }) {
  const patchInfoObj = await fetchPatch().catch(() => null);
  const currentSet = await fetchCurrentSet();
  const setId = currentSet || 'TFTSet19';
  const patch = patchInfoObj?.patch ?? null;

  if (!refresh && rank === 'all' && days === '3' && !isRemoteApiDisabled()) {
    try {
      const apiPayload = await fetchRemoteEndpoint(`/api/meta?source=metatft&locale=${encodeURIComponent(locale)}`);
      if (apiPayload?.comps?.length) {
        const setData = await getLookup(apiPayload.set_id || setId, locale).catch(() => null);
        const lk = setData ? core.buildLookups(setData) : null;
        return { ...core.enrichMetaPayload(apiPayload, lk, { groups }), via_api: true };
      }
    } catch {
      /* fall through to MetaTFT cluster + stats */
    }
  }

  const rankParam = META_RANKS[rank] ?? '';
  const [setData, compsData, stats] = await Promise.all([
    getLookup(setId, locale),
    getComps(setId),
    getCompsStats(rankParam, days),
  ]);
  const lk = core.buildLookups(setData);
  const clusters = compsData ? core.buildClusters(compsData, lk) : [];
  const viaApi = getResponseMeta(stats)?.source === 'remote' || getResponseMeta(compsData)?.source === 'remote';
  return { ...core.normalizeDirectMetaTftComps(clusters, stats, lk, { setId, patch, groups }), via_api: viaApi };
}

async function loadTftAcademyNormalized({ locale, refresh = false, groups = [] }) {
  const [patchInfoObj, currentSet] = await Promise.all([
    fetchPatch().catch(() => null),
    fetchCurrentSet().catch(() => null),
  ]);
  const patch = patchInfoObj?.patch ?? null;
  const expectedSetNum = currentSet ? Number(/^TFTSet(\d+)/.exec(currentSet)?.[1]) || null : null;

  // Opportunistically fetch raw TFT Academy JSON in parallel to enrich Lv 7/8/9 flex & maxCap swaps.
  const rawAcademyPromise = getDirectTftAcademyJson(refresh, 4500).catch(() => null);

  if (!isRemoteApiDisabled()) {
    try {
      const qs = `source=tftacademy&locale=${encodeURIComponent(locale)}${refresh ? '&refresh=1' : ''}`;
      const apiPayload = await fetchRemoteEndpoint(`/api/meta?${qs}`);
      if (apiPayload?.comps?.length) {
        const targetSet = apiPayload.set_id || currentSet || 'TFTSet19';
        const [setData, rawAcademyJson] = await Promise.all([
          getLookup(targetSet, locale).catch(() => null),
          rawAcademyPromise,
        ]);
        const lk = setData ? core.buildLookups(setData) : null;
        return {
          ...core.enrichMetaPayload(apiPayload, lk, { rawAcademyJson, groups }),
          via_api: true,
        };
      }
    } catch {
      /* fall back to direct TFT Academy */
    }
  }

  const rawAcademyJson = await rawAcademyPromise;
  if (!rawAcademyJson?.guides?.length) {
    throw new Error('TFT Academy unreachable');
  }
  const activeSetNum =
    expectedSetNum && rawAcademyJson.guides.some((g) => g.set === expectedSetNum)
      ? expectedSetNum
      : Math.max(...rawAcademyJson.guides.map((g) => Number(g.set) || 0), 19);
  const targetSet = `TFTSet${activeSetNum}`;
  const setData = await getLookup(targetSet, locale).catch(() => ({}));
  const lk = core.buildLookups(setData);
  const direct = core.normalizeDirectTftAcademyComps(rawAcademyJson, lk, { expectedSetNum: activeSetNum, patch });
  if (!direct?.comps?.length) throw new Error('TFT Academy returned no comps');
  return { ...core.enrichMetaPayload(direct, lk, { groups }), via_api: false };
}

export async function getMetaComps({ source = 'tftacademy', locale = i18n.getMetaTftLocale(), rank = 'all', days = '3', refresh = false, groups = [] } = {}) {
  const key = `${source}|${locale}|${source === 'metatft' ? `${rank}|${days}` : 'cur'}`;
  if (!refresh && metaPayloadCache.has(key)) {
    const cached = metaPayloadCache.get(key);
    // Re-attach latest player groups without re-fetching network.
    return core.enrichMetaPayload({ ...cached, comps: cached.comps.map((c) => ({ ...c })) }, null, { groups });
  }

  let payload = null;
  try {
    payload =
      source === 'metatft'
        ? await loadMetaTftNormalized({ locale, rank, days, refresh, groups })
        : await loadTftAcademyNormalized({ locale, refresh, groups });
  } catch (primaryErr) {
    const other = source === 'metatft' ? 'tftacademy' : 'metatft';
    payload =
      other === 'metatft'
        ? await loadMetaTftNormalized({ locale, rank, days, refresh, groups })
        : await loadTftAcademyNormalized({ locale, refresh, groups });
    payload.requested_source = source;
    payload.fallback_used = true;
    payload.fallback_reason = primaryErr?.message || String(primaryErr);
  }
  metaPayloadCache.set(key, payload);
  return payload;
}

export async function getAugmentsData({ locale = i18n.getMetaTftLocale(), refresh = false, comps = [] } = {}) {
  const key = locale;
  if (!refresh && augmentsCache.has(key)) return augmentsCache.get(key);

  if (!isRemoteApiDisabled()) {
    try {
      const qs = `locale=${encodeURIComponent(locale)}${refresh ? '&refresh=1' : ''}`;
      const apiPayload = await fetchRemoteEndpoint(`/api/augments?${qs}`);
      if (apiPayload?.augments?.length) {
        const setId = apiPayload.set || apiPayload.set_id || (await fetchCurrentSet()) || 'TFTSet19';
        const setData = await getLookup(setId, locale).catch(() => null);
        const lk = setData ? core.buildLookups(setData) : null;
        const enriched = { ...core.enrichAugmentsPayload(apiPayload, lk), set_id: setId, via_api: true };
        augmentsCache.set(key, enriched);
        return enriched;
      }
    } catch {
      /* direct fallback */
    }
  }

  const [patchObj, currentSet, rawRes] = await Promise.all([
    fetchPatch().catch(() => null),
    fetchCurrentSet().catch(() => null),
    fetchWithTimeout('https://tftacademy.com/api/tierlist/augments', 8000),
  ]);
  if (!rawRes.ok) throw new Error(`TFT Academy Augments HTTP ${rawRes.status}`);
  const rawAugs = await rawRes.json();
  const setId = currentSet || 'TFTSet19';
  const setData = await getLookup(setId, locale).catch(() => ({}));
  const lk = core.buildLookups(setData);
  const direct = {
    ...core.normalizeDirectAugments(rawAugs, lk, comps, { setId, patch: patchObj?.patch ?? null }),
    via_api: false,
  };
  augmentsCache.set(key, direct);
  return direct;
}

export async function getItemsData({ locale = i18n.getMetaTftLocale(), refresh = false, comps = [] } = {}) {
  const key = locale;
  if (!refresh && itemsCache.has(key)) return itemsCache.get(key);

  if (!isRemoteApiDisabled()) {
    try {
      const qs = `locale=${encodeURIComponent(locale)}${refresh ? '&refresh=1' : ''}`;
      const apiPayload = await fetchRemoteEndpoint(`/api/items?${qs}`);
      if (apiPayload?.items?.length) {
        const enriched = { ...apiPayload, set_id: apiPayload.set || apiPayload.set_id || 'TFTSet19', via_api: true };
        itemsCache.set(key, enriched);
        return enriched;
      }
    } catch {
      /* direct fallback */
    }
  }

  const itemsUrl =
    'https://api-hc.metatft.com/tft-stat-api/items?queue=1100&patch=current&days=2&rank=CHALLENGER,DIAMOND,GRANDMASTER,MASTER&permit_filter_adjustment=true';
  const [patchObj, currentSet, rawRes] = await Promise.all([
    fetchPatch().catch(() => null),
    fetchCurrentSet().catch(() => null),
    fetchWithTimeout(itemsUrl, 10000),
  ]);
  if (!rawRes.ok) throw new Error(`MetaTFT Items HTTP ${rawRes.status}`);
  const rawItems = await rawRes.json();
  const setId = rawItems?.tft_set || currentSet || 'TFTSet19';
  const setData = await getLookup(setId, locale).catch(() => ({}));
  const lk = core.buildLookups(setData);
  const direct = {
    ...core.normalizeDirectItems(rawItems, lk, comps, { setId, patch: patchObj?.patch ?? null }),
    via_api: false,
  };
  itemsCache.set(key, direct);
  return direct;
}

export async function fetchTeamCodesList() {
  try {
    const data = await fetchRemoteEndpoint('/api/team-codes', undefined, REMOTE_PLAYERS_TIMEOUT_MS);
    const rawList = Array.isArray(data) ? data : data?.team_codes ?? data?.items ?? data?.data ?? [];
    const teamCodes = core.sortTeamCodes(rawList);
    saveLocalTeamCodes(teamCodes);
    return { viaApi: true, teamCodes };
  } catch {
    return { viaApi: false, teamCodes: loadLocalTeamCodes() };
  }
}

export async function upsertTeamCodeItem(payload) {
  try {
    const data = await fetchRemoteEndpoint(
      '/api/team-codes',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      REMOTE_PLAYERS_TIMEOUT_MS,
    );
    const teamCode = data?.team_code ?? data?.item ?? data?.data ?? data;
    return { viaApi: true, teamCode };
  } catch {
    const localItem = {
      id: payload.id || `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: payload.title,
      code: payload.code,
      tft_set: payload.tft_set || '',
      notes: payload.notes || '',
      is_pinned: Boolean(payload.is_pinned),
      updated_at: Math.floor(Date.now() / 1000),
    };
    return { viaApi: false, teamCode: localItem };
  }
}

export async function deleteTeamCodeItem(id) {
  try {
    await fetchRemoteEndpoint(
      `/api/team-codes/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      REMOTE_PLAYERS_TIMEOUT_MS,
    );
    return { viaApi: true };
  } catch {
    return { viaApi: false };
  }
}

export function setupDensityToggle(btnId = 'density-toggle') {
  let density = 'comfortable';
  try {
    if (localStorage.getItem(DENSITY_KEY) === 'compact') density = 'compact';
  } catch {
    /* storage unavailable */
  }

  const apply = (next) => {
    density = next === 'compact' ? 'compact' : 'comfortable';
    if (density === 'compact') {
      document.documentElement.setAttribute('data-density', 'compact');
    } else {
      document.documentElement.removeAttribute('data-density');
    }
    try {
      localStorage.setItem(DENSITY_KEY, density);
    } catch {
      /* storage unavailable */
    }
    updateUi();
  };

  const updateUi = () => {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    const isCompact = density === 'compact';
    btn.setAttribute('aria-pressed', String(isCompact));
    btn.classList.toggle('is-compact', isCompact);
    btn.title = i18n.t('densityToggleTitle');
    const lbl = btn.querySelector('.density-label');
    if (lbl) lbl.textContent = i18n.t(isCompact ? 'densityCompact' : 'densityComfortable');
  };

  apply(density);

  const btn = document.getElementById(btnId);
  btn?.addEventListener('click', () => {
    apply(density === 'compact' ? 'comfortable' : 'compact');
  });

  return { updateUi, getDensity: () => density };
}

export function setupInputClear(inputEl, clearBtn) {
  if (!inputEl || !clearBtn) return { sync: () => {} };
  const sync = () => {
    clearBtn.hidden = !inputEl.value.length;
  };
  inputEl.addEventListener('input', sync);
  inputEl.addEventListener('change', sync);
  clearBtn.addEventListener('mousedown', (e) => {
    e.preventDefault();
  });
  clearBtn.addEventListener('click', () => {
    inputEl.value = '';
    sync();
    inputEl.focus();
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
  });
  sync();
  return { sync };
}

const pKey = (p) => `${p.region}|${p.name}#${p.tag}`.toLowerCase();

// Picks the player's standing for the current (live) season rather than whichever past set is being viewed.
export function currentSeasonRanked(profile, { loadedSet = null, currentSet = null } = {}) {
  const targetSet = currentSet ?? loadedSet;
  if (!currentSet || !loadedSet || loadedSet === currentSet) {
    const r = profile?.ranked ?? null;
    const rank = r?.rating_text || null;
    return {
      known: true,
      rank,
      rankTier: rank ? core.getRankTier(rank, r?.rating_numeric) : 'unranked',
      games: r?.num_games ?? null,
      set: targetSet,
    };
  }
  const hist = profile?.rating_history?.[currentSet]?.[core.RANKED_QUEUE] ?? profile?.rating_history?.[currentSet]?.[String(core.RANKED_QUEUE)] ?? null;
  if (hist) {
    const rank = hist.rating_text || null;
    return {
      known: true,
      rank,
      rankTier: rank ? core.getRankTier(rank, hist.rating_numeric) : 'unranked',
      games: hist.num_games ?? null,
      set: currentSet,
    };
  }
  return { known: false, rank: null, rankTier: 'unranked', games: null, set: currentSet };
}

// Keeps cached favorites and recent searches in sync whenever fresh profile data arrives.
export function syncCachedPlayer(player, profile, { loadedSet = null, currentSet = null } = {}) {
  if (!player || !profile) return { favUpdated: false, recentUpdated: false };
  const key = pKey(player);
  const riotId = profile.summoner?.riot_id;
  let name = player.name;
  let tag = player.tag;
  if (riotId && riotId.includes('#')) {
    const cut = riotId.lastIndexOf('#');
    const n = riotId.slice(0, cut).trim();
    const tTag = riotId.slice(cut + 1).trim();
    if (n && tTag && n.toLowerCase() === player.name.toLowerCase() && tTag.toLowerCase() === player.tag.toLowerCase()) {
      name = n;
      tag = tTag;
    }
  }
  const icon = profile.summoner?.profile_icon_id ?? null;
  const cur = currentSeasonRanked(profile, { loadedSet, currentSet });

  let favUpdated = false;
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (raw) {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        const next = list.map((f) => {
          if (pKey(f) !== key) return f;
          favUpdated = true;
          const isStaleSeason = !cur.known && currentSet && f.set !== currentSet;
          return {
            ...f,
            name,
            tag,
            icon: icon ?? f.icon ?? null,
            rank: cur.known ? cur.rank : isStaleSeason ? null : f.rank ?? null,
            rankTier: cur.known ? cur.rankTier : isStaleSeason ? 'unranked' : f.rankTier ?? 'unranked',
            games: cur.known ? cur.games : isStaleSeason ? null : f.games ?? null,
            set: cur.known ? cur.set : f.set ?? null,
          };
        });
        if (favUpdated) localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      }
    }
  } catch {
    /* storage unavailable */
  }

  let recentUpdated = false;
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (raw) {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        const next = list.map((x) => {
          if (pKey(x) !== key) return x;
          recentUpdated = true;
          const isStaleSeason = !cur.known && currentSet && x.set !== currentSet;
          return {
            ...x,
            name,
            tag,
            icon: icon ?? x.icon ?? null,
            rating: cur.known ? cur.rank : isStaleSeason ? null : x.rating ?? null,
            games: cur.known ? cur.games : isStaleSeason ? null : x.games ?? null,
            set: cur.known ? cur.set : x.set ?? null,
          };
        });
        if (recentUpdated) localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      }
    }
  } catch {
    /* storage unavailable */
  }

  return { favUpdated, recentUpdated };
}

// ---------- page links ----------

export function playerUrl(p, set = null) {
  const url = new URL('./', location.href);
  url.searchParams.set('r', p.region);
  url.searchParams.set('id', `${p.name}#${p.tag}`);
  if (set) url.searchParams.set('s', set);
  return url.toString();
}

export function compareUrl(playersOrA, bOrOpts, maybeOpts) {
  const isArr = Array.isArray(playersOrA);
  const players = (isArr ? playersOrA : [playersOrA, bOrOpts]).filter(Boolean).slice(0, 3);
  const { set = null, queue = '1100' } = (isArr ? bOrOpts : maybeOpts) ?? {};
  const url = new URL('compare.html', location.href);
  const sp = url.searchParams;
  players.forEach((p, idx) => {
    const n = idx + 1;
    sp.set(`r${n}`, p.region);
    sp.set(`id${n}`, `${p.name}#${p.tag}`);
  });
  if (set) sp.set('s', set);
  if (queue !== '1100') sp.set('q', queue);
  return url.toString();
}

// ---------- markup shared by both pages ----------

const t = i18n.t;

export const PLAYSTYLE_ICONS = {
  highRoller: icon('highRoller'),
  champion: icon('champion'),
  stabilizer: icon('stabilizer'),
  consistent: icon('consistent'),
  fast8th: icon('fast8th'),
  balanced: icon('balanced'),
};

export function unitsHtml(units, size = '') {
  return units
    .map((u) => `<div class="unit c${u.cost}${size}" title="${esc(u.name)}"><img src="${esc(u.icon)}" alt="${esc(u.name)}" loading="lazy" decoding="async"></div>`)
    .join('');
}

export function masteryChampHtml(c) {
  return `
          <div class="mastery-item">
            <div class="mastery-champ-icon c${c.cost}">
              <img src="${esc(c.icon)}" alt="${esc(c.name)}" loading="lazy" decoding="async">
              ${c.threeStar > 0 ? `<span class="mastery-3star-badge" title="${t('mastery3Star', { n: c.threeStar })}">3⭐×${c.threeStar}</span>` : ''}
            </div>
            <div class="mastery-info">
              <div class="mastery-name">
                <span class="champ-name">${esc(c.name)}</span>
                <span class="mastery-games">${t('masteryGames', { n: c.games })}</span>
              </div>
              <div class="mastery-stats">
                <span>${t('thAvgPlace')}: <strong>${c.avgPlace.toFixed(2)}</strong></span>
                <span>${t('thTop4')}: <strong>${pct(c.top4Rate)}</strong></span>
                <span>${t('thTop1')}: <strong>${pct(c.winRate)}</strong></span>
              </div>
              ${
                c.topItems.length
                  ? `
                <div class="mastery-champ-items">
                  ${c.topItems.map((it) => `<img src="${esc(it.icon)}" title="${esc(it.name)} (${it.count}x)" class="mastery-small-item" loading="lazy" decoding="async">`).join('')}
                </div>`
                  : ''
              }
            </div>
          </div>`;
}

export function masteryItemHtml(it) {
  return `
          <div class="mastery-item">
            <div class="mastery-item-icon">
              <img src="${esc(it.icon)}" alt="${esc(it.name)}" loading="lazy" decoding="async">
            </div>
            <div class="mastery-info">
              <div class="mastery-name">
                <span class="item-name">${esc(it.name)}</span>
                <span class="mastery-games">${it.count}x</span>
              </div>
              <div class="mastery-stats">
                <span>${t('thAvgPlace')}: <strong>${it.avgPlace.toFixed(2)}</strong></span>
                <span>${t('thTop4')}: <strong>${pct(it.top4Rate)}</strong></span>
                <span>${t('thTop1')}: <strong>${pct(it.winRate)}</strong></span>
              </div>
            </div>
          </div>`;
}
