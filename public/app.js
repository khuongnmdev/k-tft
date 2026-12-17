import * as core from './core.js?v=1.5.8';
import * as i18n from './i18n.js?v=1.5.8';
import {
  esc,
  pct,
  num,
  signed,
  signCls,
  api,
  getResponseMeta,
  syncFavoritesFromServer,
  syncServerFavorite,
  getLookup,
  getComps,
  profileQuery,
  fetchCurrentSet,
  currentSeasonRanked,
  syncCachedPlayer,
  compareUrl,
  icon,
  hydrateIcons,
  ensureChartJs,
  setupMobileAutoHideHeader,
  setupDensityToggle,
  setupUiScaleToggle,
  setupInputClear,
  subscribeProfileSync,
  broadcastProfileUpdate,
  onPwaProfileUpdate,
  PLAYSTYLE_ICONS,
  unitsHtml,
  masteryChampHtml,
  masteryItemHtml,
} from './shared.js?v=1.5.8';

const t = i18n.t;

// Categorical slots (dark-surface steps of the validated reference palette), fixed order.
const PALETTE = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'];
const OTHER = '#6f6e69';
const LINE = '#5c5b57';
const GRID = '#2c2c2a';
const GRID_STRONG = '#45443f';
const SURFACE = '#1a1a19';
const TEXT2 = '#c3c2b7';
const POS = '#3987e5';
const NEG = '#e66767';

const DEFAULT_PLAYER = { region: 'vn', id: 'Akite Bánh Mì#akite' };
const PAGE = 15;

const $ = (id) => document.getElementById(id);

const state = {
  player: null,
  currentSet: null,
  set: null,
  seasons: new Map(), // set -> ranked rating text, for the loaded player
  profile: null,
  profileSource: null,
  lk: null,
  clusters: [],
  all: [],
  groupMode: 'cluster',
  queue: '1100',
  patch: 'all',
  minGames: 1,
  selected: null,
  sort: { key: 'games', asc: false },
  colors: new Map(),
  matchLimit: PAGE,
  loading: false,
  pendingPatch: null, // from a shared URL, applied by the next load
  pendingTeam: null,
  activeTab: 'profile', // 'profile' | 'meta' | 'augments' | 'items' | 'team-codes' | 'tables' | 'notes'
};

const WORKSPACE_TABS = ['profile', 'meta', 'augments', 'items', 'team-codes', 'tables', 'notes'];
const TOOL_SECTIONS = {
  meta: 'meta-section',
  augments: 'augments-section',
  items: 'items-section',
  'team-codes': 'team-codes-section',
  tables: 'tables-section',
  notes: 'notes-section',
};
let metaTools = null;
let metaToolsPromise = null;
let pendingMetaUrlParams = null;
let favoritesSyncPromise = Promise.resolve();

function ensureMetaTools() {
  if (metaTools) return Promise.resolve(metaTools);
  if (metaToolsPromise) return metaToolsPromise;
  metaToolsPromise = import('./meta-tools.js?v=1.5.8')
    .then(({ initMetaTools }) => {
      metaTools = initMetaTools({
        onJumpToProfileComp(key) {
          if (!key) return;
          state.selected = key;
          switchTab('profile');
          const matches = filtered();
          renderSelectionViews(matches, core.aggregate(matches));
          syncUrl();
        },
        getPlayerContext() {
          if (!state.set || !state.all.length || effectiveMode() !== 'cluster') return { set: null, groups: [] };
          return { set: state.set, groups: core.aggregate(filtered()) };
        },
        onUrlSync: syncUrl,
      });
      if (pendingMetaUrlParams) {
        metaTools.applyUrlParams(pendingMetaUrlParams);
        pendingMetaUrlParams = null;
      }
      return metaTools;
    })
    .catch((err) => {
      metaToolsPromise = null;
      console.error('Failed to load meta-tools.js:', err);
      return null;
    });
  return metaToolsPromise;
}

const charts = {};
const matchDetailsCache = new Map();
const expandedMatchIds = new Set();

// ---------- helpers ----------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function fmtDate(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return i18n.getLang() === 'vi'
    ? `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`
    : `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fmtDuration(sec) {
  if (!sec) return '';
  return `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
}

function setStatus(msg, isError = false) {
  const el = $('status');
  el.hidden = !msg;
  el.textContent = msg ?? '';
  el.classList.toggle('error', isError);
}

const colorOf = (key) => state.colors.get(key) ?? OTHER;
const playerKey = (p) => `${p.region}|${p.name}#${p.tag}`.toLowerCase();

// MetaTFT keeps comp clusters only for recent sets; older ones fall back to trait + carry.
const effectiveMode = () => (state.groupMode === 'cluster' && !state.clusters.length ? 'traitCarry' : state.groupMode);

// ---------- SEO & i18n DOM updates ----------

function updateMetaTags() {
  const p = state.player;
  const season = core.setLabel(state.set);
  const tabTitleKey = {
    meta: 'tabMeta',
    augments: 'tabAugments',
    items: 'tabItems',
    'team-codes': 'tabTeamCodes',
    tables: 'tabTables',
    notes: 'tabNotes',
  }[state.activeTab];
  const title = tabTitleKey
    ? `${t(tabTitleKey)} · k-tft`
    : p
      ? t('playerMetaTitle', { name: p.name, tag: p.tag })
      : t('metaTitle');
  const desc = p ? t('playerMetaDesc', { name: p.name, tag: p.tag, season: season ? `(${season})` : '' }) : t('metaDesc');

  document.title = title;

  const descMeta = document.querySelector('meta[name="description"]');
  if (descMeta) descMeta.content = desc;

  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.content = title;

  const ogDesc = document.querySelector('meta[property="og:description"]');
  if (ogDesc) ogDesc.content = desc;

  const twitterTitle = document.querySelector('meta[name="twitter:title"]');
  if (twitterTitle) twitterTitle.content = title;

  const twitterDesc = document.querySelector('meta[name="twitter:description"]');
  if (twitterDesc) twitterDesc.content = desc;

  const ogLocale = document.querySelector('meta[property="og:locale"]');
  if (ogLocale) ogLocale.content = i18n.getLang() === 'vi' ? 'vi_VN' : 'en_US';
}

function applyTranslations() {
  updateMetaTags();
  document.documentElement.lang = i18n.getLang();
  $('lang-select').value = i18n.getLang();

  for (const el of document.querySelectorAll('[data-i18n]')) {
    const key = el.dataset.i18n;
    const translated = t(key);
    if (translated && translated !== key) el.textContent = translated;
  }
  for (const el of document.querySelectorAll('[data-i18n-ph]')) {
    el.placeholder = t(el.dataset.i18nPh);
  }
  for (const el of document.querySelectorAll('[data-i18n-title]')) {
    el.title = t(el.dataset.i18nTitle);
  }
  for (const el of document.querySelectorAll('[data-i18n-aria]')) {
    el.setAttribute('aria-label', t(el.dataset.i18nAria));
  }

  // Update min-games select
  const minSel = $('min-games');
  for (const opt of minSel.options) {
    opt.textContent = t('minGamesUnit', { n: opt.value });
  }

  // Update group-mode labels
  const groupSel = $('group-mode');
  for (const opt of groupSel.options) {
    if (opt.value === 'cluster') opt.textContent = t('groupCluster');
    else if (opt.value === 'traitCarry') opt.textContent = t('groupTraitCarry');
    else if (opt.value === 'carry') opt.textContent = t('groupCarry');
    else if (opt.value === 'trait') opt.textContent = t('groupTrait');
  }

  // Update queue labels
  const qRanked = $('queue').querySelector('option[value="1100"]');
  if (qRanked) qRanked.textContent = t('queueRanked');
  const qAll = $('queue').querySelector('option[value="all"]');
  if (qAll) qAll.textContent = t('queueAll');

  // Update patch 'all'
  const patchAll = $('patch').querySelector('option[value="all"]');
  if (patchAll) patchAll.textContent = t('patchAll');

  const metaDaysEl = $('meta-days');
  if (metaDaysEl) {
    for (const opt of metaDaysEl.options) {
      opt.textContent = t('metaDaysOpt', { n: opt.value });
    }
  }
  metaTools?.syncTranslations();
}

// ---------- loading ----------

// Null leaves the caller to fall back to the profile's own set.
async function detectCurrentSet() {
  state.currentSet ??= await fetchCurrentSet();
  return state.currentSet;
}

function setProfileSkeleton(show) {
  const el = $('profile-skeleton');
  if (el) el.hidden = !show;
}

async function load(player, { set = null, fresh = false, retried = false } = {}) {
  if (state.loading) return;
  state.loading = true;
  $('refresh').disabled = true;
  $('season').disabled = true;
  const samePlayer = !!state.player && playerKey(state.player) === playerKey(player);
  const showSkel = state.activeTab === 'profile' && !state.player;
  setProfileSkeleton(showSkel);
  const current = await detectCurrentSet();
  let wanted = set ?? (samePlayer ? state.set : null) ?? current;
  setStatus(showSkel ? null : t('loadingPlayer', { season: wanted ? `${core.setLabel(wanted)} ` : '', name: player.name, tag: player.tag }));
  let retryAfterRefresh = false;
  try {
    // Only pre-warm Chart.js immediately on wide viewports where charts are near the fold.
    if (state.activeTab === 'profile' && window.innerWidth > 768) ensureChartJs().catch(() => {});

    let profile;
    let setData;
    let comps;
    if (wanted) {
      // Collapse waterfall: fetch profile, lookup, and comps in parallel once target set is known.
      [profile, setData, comps] = await Promise.all([
        api(`/api/profile?${profileQuery(player)}&set=${wanted}${fresh ? '&fresh=1' : ''}`),
        getLookup(wanted, i18n.getMetaTftLocale()),
        getComps(wanted),
      ]);
    } else {
      profile = await api(`/api/profile?${profileQuery(player)}${fresh ? '&fresh=1' : ''}`);
      wanted = profile.matches?.[0]?.tft_set ?? null;
      if (!wanted) throw new Error(t('determiningSeasonError'));
      [setData, comps] = await Promise.all([getLookup(wanted, i18n.getMetaTftLocale()), getComps(wanted)]);
    }

    // Give parallel server favorites a brief window to settle before painting <main>.
    await Promise.race([favoritesSyncPromise, new Promise((r) => setTimeout(r, 500))]);

    if (!samePlayer) state.seasons = new Map();
    state.player = player;
    state.set = wanted;
    state.profile = profile;
    state.profileSource = getResponseMeta(profile)?.source ?? null;
    state.lk = core.buildLookups(setData);
    const compsSet = comps?.tft_set ?? comps?.results?.data?.tft_set;
    state.clusters = compsSet === wanted ? core.buildClusters(comps, state.lk) : [];
    state.all = core.processProfile(profile, state.lk, wanted);
    state.selected = null;
    state.matchLimit = PAGE;
    expandedMatchIds.clear();
    state.patch = state.pendingPatch ?? 'all';
    state.pendingPatch = null;

    for (const [s, byQueue] of Object.entries(profile.rating_history ?? {})) {
      state.seasons.set(s, byQueue?.[core.RANKED_QUEUE]?.rating_text ?? '');
    }
    state.seasons.set(wanted, profile.ranked?.rating_text ?? '');
    if (state.currentSet && !state.seasons.has(state.currentSet)) state.seasons.set(state.currentSet, '');
    renderSeasonOptions();

    $('group-mode').querySelector('option[value="cluster"]').disabled = state.clusters.length === 0;
    $('group-mode').value = effectiveMode();

    syncCachedPlayer(player, profile, { loadedSet: wanted, currentSet: state.currentSet });
    remember(player);
    refreshStaleFavorites(player);
    setStatus(state.all.length ? null : t('noMatchesInSeason', { season: core.setLabel(wanted) }));
    render();
    startProfileLiveSync(player, wanted, getResponseMeta(profile));
  } catch (err) {
    console.error(err);
    setProfileSkeleton(false);
    if (err.status === 404 && !retried) {
      retryAfterRefresh = true;
    } else {
      const msg =
        err.status === 404
          ? t('notFoundError', { name: player.name, tag: player.tag })
          : t('loadError', { msg: err.message });
      setStatus(msg, true);
    }
  } finally {
    state.loading = false;
    $('refresh').disabled = false;
    $('season').disabled = false;
  }
  if (retryAfterRefresh) await refreshPlayer(player, true);
}

let stopLiveSync = null;
let syncToastTimer = null;

function showSyncToast(msg, mode = 'syncing') {
  let el = document.getElementById('sync-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'sync-toast';
    el.className = 'sync-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  clearTimeout(syncToastTimer);
  if (!msg) {
    el.classList.remove('show');
    return;
  }
  el.className = `sync-toast show is-${mode}`;
  el.innerHTML = `<span class="sync-dot"></span><span>${esc(msg)}</span>`;
  if (mode === 'updated') {
    syncToastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }
}

async function applyLiveProfileUpdate(player, wantedSet, { broadcast = false, revision = null } = {}) {
  if (!state.player || playerKey(state.player) !== playerKey(player)) return;
  if (wantedSet && state.set && wantedSet !== state.set) return;
  try {
    const profile = await api(`/api/profile?${profileQuery(player)}${state.set ? `&set=${state.set}` : ''}`);
    if (!state.player || playerKey(state.player) !== playerKey(player)) return;
    state.profile = profile;
    state.profileSource = getResponseMeta(profile)?.source ?? state.profileSource;
    state.all = core.processProfile(profile, state.lk, state.set);
    for (const [s, byQueue] of Object.entries(profile.rating_history ?? {})) {
      state.seasons.set(s, byQueue?.[core.RANKED_QUEUE]?.rating_text ?? '');
    }
    state.seasons.set(state.set, profile.ranked?.rating_text ?? '');
    renderSeasonOptions();
    syncCachedPlayer(player, profile, { loadedSet: state.set, currentSet: state.currentSet });
    renderFavoritesBar();
    render();
    showSyncToast(t('liveUpdated'), 'updated');
    if (broadcast) broadcastProfileUpdate(player, state.set, revision);
  } catch {
    showSyncToast(null);
  }
}

function startProfileLiveSync(player, wantedSet, meta) {
  stopLiveSync?.();
  stopLiveSync = null;
  if (meta?.source !== 'remote') {
    showSyncToast(null);
    return;
  }
  if (meta.syncStatus === 'syncing') {
    showSyncToast(t('liveSyncing'), 'syncing');
  } else {
    showSyncToast(null);
    return;
  }
  stopLiveSync = subscribeProfileSync(player, {
    onSyncing: () => showSyncToast(t('liveSyncing'), 'syncing'),
    onUpdated: (ev) => applyLiveProfileUpdate(player, wantedSet, { broadcast: true, revision: ev?.revision }),
    onDone: () => showSyncToast(null),
  });
}

onPwaProfileUpdate(({ player, set, revision }) => {
  applyLiveProfileUpdate(player, set, { broadcast: false, revision });
});

function renderSeasonOptions() {
  const sel = $('season');
  const sets = [...state.seasons.keys()].sort((a, b) => core.setOrder(b) - core.setOrder(a));
  sel.innerHTML = sets
    .map((s) => {
      const rank = state.seasons.get(s);
      const isCur = s === state.currentSet;
      const tag = isCur ? ` (${i18n.getLang() === 'vi' ? 'mùa này' : 'current'})` : '';
      const rText = rank ? ` · ${rank}` : '';
      return `<option value="${s}">${esc(core.setLabel(s))}${tag}${esc(rText)}</option>`;
    })
    .join('');
  sel.value = state.set;
}

async function refreshPlayer(player = state.player, retried = false) {
  if (!player) return;
  const p = player;
  $('refresh').disabled = true;
  setStatus(t('requestingRefresh', { name: p.name, tag: p.tag }));
  try {
    for (const wait of [0, 4000, 8000, 12000]) {
      await sleep(wait);
      setStatus(t('requestingRefresh', { name: p.name, tag: p.tag }));
      const r = await api(`/api/refresh?${profileQuery(p)}`).catch((e) => (e.status === 404 ? { status: 'queued' } : Promise.reject(e)));
      if (r?.status !== 'queued') break;
    }
  } catch (err) {
    console.warn('refresh failed', err);
  }
  $('refresh').disabled = false;
  await load(p, { fresh: true, retried });
}

// The URL carries the whole view (player, season, filters, selected comp, language) so it can be shared.
function syncUrl() {
  if (!state.player) return;
  const url = new URL(location.href);
  const sp = url.searchParams;
  const put = (k, v, def) => (v == null || v === def ? sp.delete(k) : sp.set(k, v));
  sp.set('r', state.player.region);
  sp.set('id', `${state.player.name}#${state.player.tag}`);
  put('s', state.set, state.currentSet);
  put('g', state.groupMode, 'cluster');
  put('q', state.queue, '1100');
  put('p', state.patch, 'all');
  put('min', String(state.minGames), '1');
  const team = state.selected ? state.all.find((m) => m.compKey === state.selected)?.compLabel : null;
  // Team labels are localized, so a link with a team pins the language even when it is the default.
  put('lang', i18n.getLang(), team ? null : i18n.DEFAULT_LANG);
  put('team', team, null);
  put('tab', state.activeTab, 'profile');
  const ms = metaTools?.getMetaState();
  put('mr', ms?.rank ?? 'plat', 'plat');
  put('md', ms?.days ?? '3', '3');
  history.replaceState(null, '', url);
}

const RECENT_SEARCHES_KEY = 'k-tft:recent-players';

function getRecentSearches() {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(player) {
  if (!player?.name || !player?.tag) return;
  try {
    const list = getRecentSearches().filter(
      (x) =>
        !(
          x.region === player.region &&
          x.name.toLowerCase() === player.name.toLowerCase() &&
          x.tag.toLowerCase() === player.tag.toLowerCase()
        )
    );
    list.unshift({
      region: player.region,
      name: player.name,
      tag: player.tag,
      icon: player.icon ?? null,
      rating: player.rating ?? null,
      games: player.games ?? null,
      set: player.set ?? null,
      time: Date.now(),
    });
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    /* storage unavailable */
  }
}

function removeRecentSearch(region, name, tag) {
  try {
    const list = getRecentSearches().filter(
      (x) =>
        !(
          x.region === region &&
          x.name.toLowerCase() === name.toLowerCase() &&
          x.tag.toLowerCase() === tag.toLowerCase()
        )
    );
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable */
  }
}

function clearRecentSearches() {
  try {
    localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    /* storage unavailable */
  }
}

// ---------- Favorites (Pinned Players) ----------

const FAVORITES_KEY = 'k-tft:favorites';

function getFavorites() {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveFavorites(list) {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable */
  }
}

function isFavorite(player) {
  if (!player) return false;
  const key = playerKey(player);
  return getFavorites().some((p) => playerKey(p) === key);
}

function toggleFavorite(player) {
  if (!player) return;
  let list = getFavorites();
  const key = playerKey(player);
  if (list.some((p) => playerKey(p) === key)) {
    list = list.filter((p) => playerKey(p) !== key);
  } else {
    const cur = currentSeasonRanked(state.profile, { loadedSet: state.set, currentSet: state.currentSet });
    list.push({
      region: player.region,
      name: player.name,
      tag: player.tag,
      icon: state.profile?.summoner?.profile_icon_id ?? null,
      rank: cur.rank,
      rankTier: cur.rankTier,
      games: cur.games,
      set: cur.set,
    });
  }
  saveFavorites(list);
  renderFavoritesBar();
  const pinned = isFavorite(player);
  syncServerFavorite(player, pinned);
  const starBtn = $('btn-favorite');
  if (starBtn && state.player && playerKey(state.player) === key) {
    starBtn.classList.toggle('pinned', pinned);
    starBtn.innerHTML = icon(pinned ? 'favoriteFilled' : 'favorites');
    starBtn.title = pinned ? t('favoriteRemove') : t('favoriteAdd');
  }
}

let refreshedFavoritesSet = null;

// Silently refreshes pinned players whose cached rank is from a previous season.
function refreshStaleFavorites(skipPlayer = null) {
  const curSet = state.currentSet;
  if (!curSet || refreshedFavoritesSet === curSet) return;
  refreshedFavoritesSet = curSet;
  const skipKey = skipPlayer ? playerKey(skipPlayer) : null;
  const stale = getFavorites().filter((f) => f.set !== curSet && playerKey(f) !== skipKey);
  if (!stale.length) return;

  for (const fav of stale) {
    api(`/api/profile?${profileQuery(fav)}&set=${curSet}`)
      .then((profile) => {
        const { favUpdated } = syncCachedPlayer(fav, profile, { loadedSet: curSet, currentSet: curSet });
        if (favUpdated) renderFavoritesBar();
      })
      .catch(() => {
        /* ignore background refresh failures */
      });
  }
}

const FAVS_COLLAPSED_KEY = 'k-tft:favs-collapsed';

function isFavsCollapsedMobile() {
  try {
    const saved = localStorage.getItem(FAVS_COLLAPSED_KEY);
    if (saved === '0') return false;
    if (saved === '1') return true;
  } catch {
    /* ignore */
  }
  // Collapse by default on mobile so Player Card stays immediately visible above the fold.
  return true;
}

function renderFavoritesBar() {
  const el = $('favorites-bar');
  if (!el) return;
  const list = getFavorites();
  if (!list.length) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  const activeKey = state.player ? playerKey(state.player) : null;
  const collapsed = isFavsCollapsedMobile();
  el.hidden = false;
  el.classList.toggle('is-collapsed-mobile', collapsed);
  const previewNames = list
    .slice(0, 3)
    .map((f) => f.name)
    .join(', ');
  el.innerHTML = `
    <div class="favorites-head" role="button" tabindex="0" aria-expanded="${collapsed ? 'false' : 'true'}" data-favs-toggle="1">
      <span class="favorites-label">${icon('favoriteFilled')}<span>${t('favoriteTitle')}</span></span>
      <span class="favorites-count">${list.length}</span>
      <span class="favorites-preview">${esc(previewNames)}${list.length > 3 ? '…' : ''}</span>
      <span class="favorites-chev" aria-hidden="true">▾</span>
    </div>
    <div class="favorites-chips">
      ${list
        .map((fav) => {
          const isActive = activeKey && playerKey(fav) === activeKey;
          const tier = fav.rankTier || 'unranked';
          return `
        <div class="fav-chip tier-${tier}${isActive ? ' active' : ''}" data-region="${esc(fav.region)}" data-name="${esc(fav.name)}" data-tag="${esc(fav.tag)}" title="${esc(fav.name)}#${esc(fav.tag)}${fav.rank ? ` · ${esc(fav.rank)}` : ''}">
          <div class="fav-chip-top">
            <span class="fav-chip-name">${esc(fav.name)}<small>#${esc(fav.tag)}</small></span>
            <button type="button" class="fav-chip-del" aria-label="${t('favoriteRemove')}" title="${t('favoriteRemove')}" data-del-region="${esc(fav.region)}" data-del-name="${esc(fav.name)}" data-del-tag="${esc(fav.tag)}">✕</button>
          </div>
          <div class="fav-chip-meta">
            ${fav.rank ? `<span class="fav-chip-rank">${esc(fav.rank)}</span>` : `<span class="fav-chip-rank fav-chip-unranked">${esc((fav.region || '').toUpperCase())}</span>`}
          </div>
        </div>`;
        })
        .join('')}
    </div>`;
}

function remember(p) {
  const id = `${p.name}#${p.tag}`;
  $('player').value = id;
  $('player').dispatchEvent(new Event('change'));
  $('region').value = p.region;
  updateMetaTags();
  try {
    localStorage.setItem('k-tft:last', JSON.stringify({ region: p.region, id }));
  } catch {
    /* storage unavailable */
  }
  const cur = currentSeasonRanked(state.profile, { loadedSet: state.set, currentSet: state.currentSet });
  saveRecentSearch({
    region: p.region,
    name: p.name,
    tag: p.tag,
    icon: state.profile?.summoner?.profile_icon_id,
    rating: cur.rank,
    games: cur.games,
    set: cur.set,
  });
}

function readInput() {
  const p = core.parsePlayerInput($('player').value, $('region').value);
  if (!p) {
    setStatus(t('invalidInput'), true);
    return null;
  }
  if (!core.REGIONS.some((r) => r.slug === p.region)) {
    setStatus(t('unsupportedServer', { region: p.region }), true);
    return null;
  }
  return p;
}

// ---------- derived data ----------

function assignColors() {
  const groups = core.aggregate(state.all).sort((a, b) => b.games - a.games || a.label.localeCompare(b.label));
  state.colors = new Map();
  groups.forEach((g, i) => {
    if (i < PALETTE.length) state.colors.set(g.key, PALETTE[i]);
  });
}

function filtered() {
  return state.all.filter(
    (m) => (state.queue === 'all' || m.queue === Number(state.queue)) && (state.patch === 'all' || m.patch === state.patch),
  );
}

// ---------- render ----------

function switchTab(tab) {
  const nextTab = WORKSPACE_TABS.includes(tab) ? tab : 'profile';
  state.activeTab = nextTab;
  for (const tb of WORKSPACE_TABS) {
    $(`tab-${tb}`)?.classList.toggle('active', tb === nextTab);
  }

  const isProfile = nextTab === 'profile';
  const hasData = state.all.length > 0;
  const hasSeasonHistory = core.extractSeasonHistory(state.profile, state.set).length > 0;

  setProfileSkeleton(isProfile && state.loading && !state.player);
  $('player-card').hidden = !isProfile || !state.player;
  $('placement-section').hidden = !isProfile || !hasData;
  $('controls').hidden = !isProfile || !hasData;
  $('comps-section').hidden = !isProfile || !hasData;
  $('charts').hidden = !isProfile || !hasData;
  $('season-rank-section').hidden = !isProfile || !hasSeasonHistory;
  $('mastery-section').hidden = !isProfile || !hasData;
  $('matches-section').hidden = !isProfile || !hasData;

  for (const [tb, secId] of Object.entries(TOOL_SECTIONS)) {
    const el = $(secId);
    if (el) el.hidden = nextTab !== tb;
  }

  if (!isProfile) {
    if (metaTools) metaTools.onTabActivated(nextTab);
    else ensureMetaTools().then((mt) => mt?.onTabActivated(state.activeTab));
  }
  updateMetaTags();
  syncUrl();
}

function render() {
  applyTranslations();
  hydrateIcons();
  setupMobileAutoHideHeader();
  const mode = effectiveMode();
  core.classify(state.all, mode, state.clusters, t);
  assignColors();
  renderPatchOptions();
  renderFavoritesBar();
  const matches = filtered();
  const groups = core.aggregate(matches);
  if (state.pendingTeam) {
    state.selected = groups.find((g) => g.label === state.pendingTeam)?.key ?? null;
    state.pendingTeam = null;
  }
  if (state.selected && !groups.some((g) => g.key === state.selected)) state.selected = null;

  const season = core.setLabel(state.set);
  const tip = t('compsHint');
  $('comps-hint').textContent =
    mode === 'cluster'
      ? state.set === state.currentSet
        ? t('compsTipClusterCur', { season, tip })
        : t('compsTipClusterOld', { season, tip })
      : state.groupMode === 'cluster'
        ? t('compsTipFallback', { season, tip })
        : tip;

  setProfileSkeleton(false);
  $('player-card').hidden = false;
  renderPlayerCard(matches, groups);
  renderPlacementDistribution(matches);
  renderTable(groups);
  renderSelectionViews(matches, groups);
  renderSeasonRankChart();
  scheduleMasteryRender(matches);
  metaTools?.refreshPlayerOverlayStats();
  switchTab(state.activeTab || 'profile');
}

function applyRowSelection() {
  $('clear-sel').hidden = !state.selected;
  for (const tr of $('comps-table').tBodies[0].rows) {
    tr.classList.toggle('selected', tr.dataset.key === state.selected);
    tr.classList.toggle('dim', !!state.selected && tr.dataset.key !== state.selected);
  }
  const cards = $('comps-cards');
  if (cards) {
    for (const card of cards.querySelectorAll('.comp-card')) {
      card.classList.toggle('selected', card.dataset.key === state.selected);
      card.classList.toggle('dim', !!state.selected && card.dataset.key !== state.selected);
    }
  }
}

function renderSelectionViews(matches, groups) {
  applyRowSelection();
  renderLpChart(matches, groups);
  renderCumChart(groups);
  renderNetChart(groups);
  renderPlaceChart(matches, groups);
  renderSummary(matches, groups);
  scheduleMatchesRender(matches);
}

function select(key) {
  state.selected = state.selected === key ? null : key;
  state.matchLimit = PAGE;
  const matches = filtered();
  renderSelectionViews(matches, core.aggregate(matches));
  syncUrl();
}

function renderPatchOptions() {
  const patches = [...new Set(state.all.map((m) => m.patch).filter(Boolean))].sort((a, b) =>
    b.localeCompare(a, undefined, { numeric: true }),
  );
  const sel = $('patch');
  sel.innerHTML = `<option value="all">${t('patchAll')}</option>${patches.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join('')}`;
  sel.value = patches.includes(state.patch) ? state.patch : 'all';
  state.patch = sel.value;
}

function tile(k, v, statKey = null, rawVal = null, extraCls = '') {
  const statRank = statKey ? core.getStatServerRank(statKey, rawVal) : null;
  const tierCls = statRank ? `tier-${statRank.tier}` : '';
  const tooltip = statRank
    ? `${k}: ${v} (${statRank.top} ${t('serverStandingLabel')} · ${core.getTierName(statRank.tier, i18n.getLang())})`
    : '';

  return `
    <div class="tile ${tierCls}" ${tooltip ? `title="${esc(tooltip)}"` : ''}>
      <div class="v ${tierCls} ${extraCls}">${v}</div>
      <div class="k">${k}</div>
      ${statRank ? `<div class="tile-tag ${tierCls}"><span class="tile-tag-dot"></span>${statRank.top}</div>` : ''}
    </div>`;
}

function renderPlayerCard(matches, groups) {
  const p = state.profile;
  const s = core.summarize(matches);
  const ranked = p.ranked ?? {};
  const currentTier = core.getRankTier(ranked.rating_text, ranked.rating_numeric);
  const sr = p.server_rank;
  const topVal = sr?.rank && sr?.total ? (sr.rank / sr.total) * 100 : null;
  const serverTier = core.getServerTopTier(topVal, sr?.rank);
  const locale = i18n.getLang() === 'vi' ? 'vi-VN' : 'en-US';
  const topPctText = topVal == null ? '' : `Top ${topVal < 0.01 ? '<0.01' : topVal < 0.1 ? '<0.1' : topVal.toFixed(1)}%`;

  let serverRankHtml = '';
  if (sr?.rank) {
    const formattedRank = sr.rank.toLocaleString(locale);
    const tooltip = sr.total
      ? t('serverRankTooltip', { rank: formattedRank, total: sr.total.toLocaleString(locale), top: topPctText })
      : `${t('serverRank', { rank: formattedRank })} (${topPctText})`;

    serverRankHtml = ` · <span class="server-standing-badge tier-${serverTier}" title="${esc(tooltip)}"><span class="server-standing-dot"></span><span class="server-rank-num">${t('serverRank', { rank: formattedRank })}</span>${topPctText ? `<span class="server-standing-sep">·</span><strong class="server-top-pct">${topPctText}</strong>` : ''}</span>`;
  }

  const [name, tag] = (p.summoner?.riot_id ?? `${state.player.name}#${state.player.tag}`).split('#');
  const seasonLabel = core.setLabel(state.set);
  const rankedShown = matches.filter((m) => m.queue === core.RANKED_QUEUE);
  const withLp = rankedShown.filter((m) => m.lpDelta != null).length;
  const rankedStored = state.all.filter((m) => m.queue === core.RANKED_QUEUE).length;
  const partial = ranked.num_games > rankedStored
    ? `<div class="sub">${t('partialNotice', { stored: rankedStored, total: ranked.num_games })}</div>`
    : '';

  const peakTier = ranked.peak_rating ? core.getRankTier(ranked.peak_rating, ranked.peak_rating_numeric) : null;
  const peakRankHtml = ranked.peak_rating
    ? `<div class="sub">${t('peakRank', { rank: `<span class="tier-val tier-${peakTier}">${esc(ranked.peak_rating)}</span>` })}</div>`
    : '';

  const titles = core.computePlayerTitles(matches, groups, p, t);
  const titlesHtml = titles.length
    ? `<div class="player-titles">
        ${titles
          .map(
            (tItem) => `
          <span class="title-badge ${tItem.type}" title="${esc(tItem.desc)}">
            <span class="title-icon">${tItem.icon}</span>
            <span class="title-name">${esc(tItem.name)}</span>
          </span>`,
          )
          .join('')}
      </div>`
    : '';

  const pinned = isFavorite(state.player);
  const { streak, last10 } = core.recentFormAndStreak(matches);

  let streakHtml = '';
  if (streak && streak.count >= 2) {
    const sKey = streak.type === 'win' ? 'streakWin' : streak.type === 'top4' ? 'streakTop4' : 'streakBot4';
    streakHtml = `<span class="streak-badge streak-${streak.type}">${t(sKey, { n: streak.count })}</span>`;
  }

  let formHtml = '';
  if (last10 && last10.games >= 5) {
    const fKey = last10.trend === 'hot' ? 'formHot' : last10.trend === 'cold' ? 'formCold' : 'formSteady';
    formHtml = `<span class="form-pill trend-${last10.trend}" title="${t('formLast10')}">${t(fKey, { avg: last10.avgPlace.toFixed(1) })}</span>`;
  }

  const dbHistoryHtml =
    state.profileSource === 'remote' && state.all.length > 0
      ? `<span class="db-history-pill" title="${esc(t('dbHistoryTooltip', { n: state.all.length }))}"><span class="db-dot"></span>${esc(t('dbHistoryBadge', { n: state.all.length }))}</span>`
      : '';

  const actionsHtml = `
    <div class="player-actions">
      <button type="button" id="btn-compare-modal" class="action-btn" title="${t('compareModalTitle')}"><span class="btn-icon">${icon('compare')}</span><span>${t('compareBtn')}</span></button>
      <button type="button" id="btn-share-modal" class="action-btn action-btn-share" title="${t('shareModalTitle')}"><span class="btn-icon">${icon('share')}</span><span>${t('shareBtn')}</span></button>
    </div>`;

  $('player-card').innerHTML = `
    <div class="player-card-main">
      <div class="player-id">
        <div class="player-name-row">
          <button type="button" class="star-btn ${pinned ? 'pinned' : ''}" id="btn-favorite" title="${pinned ? t('favoriteRemove') : t('favoriteAdd')}" aria-label="Favorite">${icon(pinned ? 'favoriteFilled' : 'favorites')}</button>
          <h1>${esc(name)} <small>#${esc(tag)}</small></h1>
          ${actionsHtml}
        </div>
        <div class="player-rank-row">
          <div class="rank tier-${currentTier}">
            <span class="rank-dot"></span>
            <span class="rank-name">${esc(ranked.rating_text ?? t('unranked'))}</span>
          </div>
          ${streakHtml}
          ${formHtml}
          ${dbHistoryHtml}
        </div>
        <div class="sub">${esc(seasonLabel)} · ${t('rankedGamesCount', { n: ranked.num_games ?? 0 })}${serverRankHtml}</div>
        ${peakRankHtml}
        ${titlesHtml}
        ${partial}
        ${rankedShown.length ? `<div class="sub" title="${t('lpDataNoticeTitle')}">${t('lpDataNotice', { withLp, total: rankedShown.length })}</div>` : ''}
      </div>
      <div class="tiles">
        ${tile(t('tileGames'), s.games, 'games', s.games)}
        ${tile(t('tileAvgPlace'), num(s.avgPlace), 'avgPlace', s.avgPlace)}
        ${tile(t('tileTop4'), pct(s.top4Rate), 'top4Rate', s.top4Rate)}
        ${tile(t('tileTop1'), pct(s.winRate), 'winRate', s.winRate)}
        ${tile(t('tileNetLp'), signed(s.lpNet), 'lpNet', s.lpNet, signCls(s.lpNet))}
        ${tile(t('tileNumComps'), groups.length, 'numComps', groups.length)}
      </div>
    </div>`;

  $('btn-favorite')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFavorite(state.player);
  });
  $('btn-compare-modal')?.addEventListener('click', () => openCompareModal());
  $('btn-share-modal')?.addEventListener('click', () => openShareModal());
}

// ---------- Placement Distribution & Playstyle ----------

function renderPlacementDistribution(matches) {
  const sec = $('placement-section');
  if (!sec) return;
  if (!matches || !matches.length) {
    sec.hidden = true;
    return;
  }
  sec.hidden = state.activeTab !== 'profile';

  const dist = core.placementDistribution(matches);
  const pBadge = $('playstyle-badge');
  if (pBadge) {
    const psKey = `playstyle${dist.playstyle[0].toUpperCase()}${dist.playstyle.slice(1)}`;
    const psName = t(psKey);
    const psDesc = t(`${psKey}Desc`);
    const icon = PLAYSTYLE_ICONS[dist.playstyle] ?? PLAYSTYLE_ICONS.balanced;

    pBadge.innerHTML = `
      <div class="playstyle-pill playstyle-${dist.playstyle}" title="${esc(psDesc)}">
        <span class="ps-icon">${icon}</span>
        <div class="ps-text">
          <div class="ps-name">${esc(psName)}</div>
          <div class="ps-sub">${dist.top4}/${dist.total} Top 4 (${pct(dist.total ? dist.top4 / dist.total : 0)})</div>
        </div>
      </div>`;
  }

  const maxCount = Math.max(...dist.counts, 1);
  const barsEl = $('placement-bars');
  if (barsEl) {
    barsEl.innerHTML = dist.counts
      .map((count, i) => {
        const place = i + 1;
        const p = dist.pcts[i];
        const heightPct = Math.max(Math.round((count / maxCount) * 100), count > 0 ? 14 : 4);
        const colorClass = place === 1 ? 'place-1' : place <= 4 ? 'place-top4' : place <= 6 ? 'place-mid' : 'place-bot';
        return `
          <div class="pbar-col ${colorClass}">
            <div class="pbar-val">${count > 0 ? count : ''}</div>
            <div class="pbar-track">
              <div class="pbar-fill" style="height:${heightPct}%"></div>
            </div>
            <div class="pbar-label">#${place}</div>
            <div class="pbar-pct">${p.toFixed(0)}%</div>
          </div>`;
      })
      .join('');
  }
}

// ---------- Champion & Item Mastery ----------

function renderMastery(matches) {
  const sec = $('mastery-section');
  if (!sec) return;
  if (!matches || !matches.length) {
    sec.hidden = true;
    return;
  }
  sec.hidden = state.activeTab !== 'profile';

  const { champions, items } = core.championAndItemStats(matches, state.lk);

  const champsEl = $('mastery-champions');
  if (champsEl) {
    const topChamps = champions.slice(0, 6);
    champsEl.innerHTML = topChamps.length
      ? topChamps.map(masteryChampHtml).join('')
      : `<div class="muted">${t('noMatches')}</div>`;
  }

  const itemsEl = $('mastery-items');
  if (itemsEl) {
    const topItems = items.slice(0, 8);
    itemsEl.innerHTML = topItems.length
      ? topItems.map(masteryItemHtml).join('')
      : `<div class="muted">${t('noMatches')}</div>`;
  }
}

// ---------- Meta Tier List & Workspace Tools (see meta-tools.js) ----------

function placesHtml(ms) {
  return [...ms]
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 8)
    .map((m) => `<span class="pl ${m.placement === 1 ? 'p1' : m.placement <= 4 ? 'top4' : ''}">${m.placement}</span>`)
    .join('');
}

function renderTable(groups) {
  const { key, asc } = state.sort;
  const maxCompGames = Math.max(...groups.map((g) => g.games), 0);
  const rows = groups
    .filter((g) => g.games >= state.minGames || g.key === state.selected)
    .sort((a, b) => {
      const va = a[key];
      const vb = b[key];
      if (key === 'label') return asc ? va.localeCompare(vb) : vb.localeCompare(va);
      const x = va ?? -Infinity;
      const y = vb ?? -Infinity;
      return (asc ? x - y : y - x) || b.games - a.games;
    });

  for (const th of $('comps-table').tHead.rows[0].cells) {
    th.classList.toggle('sorted', th.dataset.sort === key);
    th.classList.toggle('asc', th.dataset.sort === key && asc);
  }

  $('comps-table').tBodies[0].innerHTML = rows.length
    ? rows
        .map((g) => {
          const isFav = g.games === maxCompGames && g.games >= 5;
          const favBadge = isFav
            ? `<span class="comp-fav-badge" title="${esc(t('compFavTitle', { n: g.games }))}">${icon('trophy')}<span>${t('compFavTag')}</span></span>`
            : '';
          return `
      <tr data-key="${esc(g.key)}">
        <td class="left">
          <div class="comp-cell">
            <div class="comp-name"><span class="dot" style="background:${colorOf(g.key)}"></span>${esc(g.label)}${favBadge}</div>
            <div class="units">${unitsHtml(g.coreUnits)}</div>
          </div>
        </td>
        <td>${g.games}</td>
        <td>${pct(g.winRate)}</td>
        <td>${pct(g.top4Rate)}</td>
        <td>${num(g.avgPlace)}</td>
        <td class="${signCls(g.lpGames ? g.lpNet : null)}">${g.lpGames ? signed(g.lpNet) : '—'}</td>
        <td class="${signCls(g.lpPerGame)}">${signed(g.lpPerGame, 1)}</td>
        <td class="left"><div class="places">${placesHtml(g.matches)}</div></td>
      </tr>`;
        })
        .join('')
    : `<tr><td colspan="8" class="left muted">${t('noCompsMatched')}</td></tr>`;

  const cardsEl = $('comps-cards');
  if (cardsEl) {
    cardsEl.innerHTML = rows.length
      ? rows
          .map((g) => {
            const isFav = g.games === maxCompGames && g.games >= 5;
            const favBadge = isFav
              ? `<span class="comp-fav-badge" title="${esc(t('compFavTitle', { n: g.games }))}">${icon('trophy')}<span>${t('compFavTag')}</span></span>`
              : '';
            return `
        <article class="comp-card" data-key="${esc(g.key)}">
          <div class="comp-card-head">
            <div class="comp-name"><span class="dot" style="background:${colorOf(g.key)}"></span><span>${esc(g.label)}</span>${favBadge}</div>
            <div class="comp-card-badges">
              <span class="comp-card-games">${t('masteryGames', { n: g.games })}</span>
              <span class="comp-card-lp ${signCls(g.lpGames ? g.lpNet : null)}">${g.lpGames ? `${signed(g.lpNet)} LP` : '—'}</span>
            </div>
          </div>
          <div class="units">${unitsHtml(g.coreUnits)}</div>
          <div class="comp-card-stats">
            <div class="comp-card-stat"><span>${t('thAvgPlace')}</span><strong>${num(g.avgPlace)}</strong></div>
            <div class="comp-card-stat"><span>${t('thTop4')}</span><strong>${pct(g.top4Rate)}</strong></div>
            <div class="comp-card-stat"><span>${t('thTop1')}</span><strong>${pct(g.winRate)}</strong></div>
            <div class="comp-card-stat"><span>${t('thLpPerGame')}</span><strong class="${signCls(g.lpPerGame)}">${signed(g.lpPerGame, 1)}</strong></div>
          </div>
          <div class="comp-card-foot"><div class="places">${placesHtml(g.matches)}</div></div>
        </article>`;
          })
          .join('')
      : `<p class="muted">${t('noCompsMatched')}</p>`;
  }
}

// ---------- charts ----------

function baseOptions(extra = {}) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#2a2a28',
        borderColor: '#3a3a37',
        borderWidth: 1,
        titleColor: '#f0efec',
        bodyColor: TEXT2,
        padding: 10,
        cornerRadius: 6,
        boxPadding: 4,
      },
    },
    ...extra,
  };
}

const pendingChartConfigs = new Map();
const visibleChartIds = new Set();
let chartFlushScheduled = false;
let chartDefaultsApplied = false;
let chartObserver = null;

function ensureChartObserver() {
  if (chartObserver || typeof IntersectionObserver === 'undefined') return chartObserver;
  chartObserver = new IntersectionObserver(
    (entries) => {
      let newlyVisible = false;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const id = entry.target.dataset.chartId;
        if (id) {
          visibleChartIds.add(id);
          chartObserver.unobserve(entry.target);
          if (pendingChartConfigs.has(id)) newlyVisible = true;
        }
      }
      if (newlyVisible) flushCharts();
    },
    { rootMargin: '240px 0px' },
  );
  return chartObserver;
}

function flushCharts() {
  if (chartFlushScheduled) return;
  const readyIds = Array.from(pendingChartConfigs.keys()).filter(
    (id) => typeof IntersectionObserver === 'undefined' || visibleChartIds.has(id),
  );
  if (!readyIds.length) return;
  chartFlushScheduled = true;
  ensureChartJs()
    .then((ChartCtor) => {
      if (!chartDefaultsApplied) {
        chartDefaultsApplied = true;
        ChartCtor.defaults.color = TEXT2;
        ChartCtor.defaults.borderColor = GRID;
        ChartCtor.defaults.font.family = getComputedStyle(document.body).fontFamily;
      }
      const entries = [];
      for (const id of readyIds) {
        if (pendingChartConfigs.has(id)) {
          entries.push([id, pendingChartConfigs.get(id)]);
          pendingChartConfigs.delete(id);
        }
      }
      chartFlushScheduled = false;
      const step = () => {
        const next = entries.shift();
        if (!next) return;
        const [id, config] = next;
        const el = $(id);
        if (el) {
          charts[id]?.destroy();
          charts[id] = new ChartCtor(el, config);
          el.closest('.chart-box')?.classList.remove('is-loading');
        }
        if (entries.length) requestAnimationFrame(step);
      };
      if (entries.length) requestAnimationFrame(step);
    })
    .catch((err) => {
      chartFlushScheduled = false;
      console.warn('Chart.js failed to load:', err);
    });
}

function draw(id, config) {
  pendingChartConfigs.set(id, config);
  const el = $(id);
  const box = el?.closest('.chart-box') || el;
  if (box && !charts[id]) box.classList.add('is-loading');
  if (!box || typeof IntersectionObserver === 'undefined' || visibleChartIds.has(id)) {
    visibleChartIds.add(id);
    flushCharts();
    return;
  }
  const rect = box.getBoundingClientRect();
  if (rect.height > 0 && rect.top <= window.innerHeight + 240) {
    visibleChartIds.add(id);
    flushCharts();
    return;
  }
  box.dataset.chartId = id;
  ensureChartObserver()?.observe(box);
}

// Lazy-render below-the-fold Mastery & Matches sections via IntersectionObserver with dimension-matched skeletons.
const lazySectionState = {
  mastery: { hydrated: false, pendingMatches: null },
  matches: { hydrated: false, pendingMatches: null },
};
let lazySectionObserver = null;

function ensureLazySectionObserver() {
  if (lazySectionObserver || typeof IntersectionObserver === 'undefined') return lazySectionObserver;
  lazySectionObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const kind = entry.target.dataset.lazySection;
        lazySectionObserver.unobserve(entry.target);
        if (kind === 'mastery' && lazySectionState.mastery.pendingMatches) {
          lazySectionState.mastery.hydrated = true;
          const ms = lazySectionState.mastery.pendingMatches;
          lazySectionState.mastery.pendingMatches = null;
          renderMastery(ms);
        } else if (kind === 'matches' && lazySectionState.matches.pendingMatches) {
          lazySectionState.matches.hydrated = true;
          const ms = lazySectionState.matches.pendingMatches;
          lazySectionState.matches.pendingMatches = null;
          renderMatches(ms);
        }
      }
    },
    { rootMargin: '320px 0px' },
  );
  return lazySectionObserver;
}

function masterySkeletonHtml() {
  return `<div class="sk-mastery-list" aria-hidden="true">${Array.from(
    { length: 4 },
    () => `<div class="sk-mastery-row"><span class="sk sk-avatar"></span><div style="flex:1;display:grid;gap:6px"><span class="sk sk-line md"></span><span class="sk sk-line sm" style="width:70%"></span></div></div>`,
  ).join('')}</div>`;
}

function matchesSkeletonHtml() {
  return `<div class="sk-match-list" aria-hidden="true">${Array.from(
    { length: 5 },
    () => `<div class="sk-match-row"><span class="sk sk-avatar"></span><div style="flex:1;display:grid;gap:6px"><span class="sk sk-line md"></span><span class="sk sk-line sm" style="width:60%"></span></div><span class="sk sk-pill" style="width:72px"></span></div>`,
  ).join('')}</div>`;
}

function scheduleMasteryRender(matches) {
  const sec = $('mastery-section');
  if (!sec || typeof IntersectionObserver === 'undefined' || lazySectionState.mastery.hydrated) {
    renderMastery(matches);
    return;
  }
  const rect = sec.getBoundingClientRect();
  if (rect.height > 0 && rect.top <= window.innerHeight + 320) {
    lazySectionState.mastery.hydrated = true;
    renderMastery(matches);
    return;
  }
  lazySectionState.mastery.pendingMatches = matches;
  if ($('mastery-champions')) $('mastery-champions').innerHTML = masterySkeletonHtml();
  if ($('mastery-items')) $('mastery-items').innerHTML = masterySkeletonHtml();
  sec.dataset.lazySection = 'mastery';
  ensureLazySectionObserver()?.observe(sec);
}

function scheduleMatchesRender(matches) {
  const sec = $('matches-section');
  if (!sec || typeof IntersectionObserver === 'undefined' || lazySectionState.matches.hydrated) {
    renderMatches(matches);
    return;
  }
  const rect = sec.getBoundingClientRect();
  if (rect.height > 0 && rect.top <= window.innerHeight + 320) {
    lazySectionState.matches.hydrated = true;
    renderMatches(matches);
    return;
  }
  lazySectionState.matches.pendingMatches = matches;
  if ($('matches')) $('matches').innerHTML = matchesSkeletonHtml();
  sec.dataset.lazySection = 'matches';
  ensureLazySectionObserver()?.observe(sec);
}

function renderSeasonRankChart() {
  const sec = $('season-rank-section');
  if (!sec) return;
  const history = core.extractSeasonHistory(state.profile, state.set);
  if (!history.length) {
    sec.hidden = true;
    charts['season-rank-chart']?.destroy();
    delete charts['season-rank-chart'];
    return;
  }
  sec.hidden = state.activeTab !== 'profile';

  const first = history[0];
  const peak = history.reduce((best, h) => {
    const val = h.peakNumeric ?? h.ratingNumeric;
    const bestVal = best.peakNumeric ?? best.ratingNumeric;
    return val > bestVal ? h : best;
  }, history[0]);
  const peakDisplay = peak.peakText || peak.ratingText;
  const peakTier = core.getRankTier(peakDisplay, peak.peakNumeric ?? peak.ratingNumeric);

  $('season-rank-summary').innerHTML = `
    <div class="sr-pill">
      <span class="sr-k">${t('seasonRankFirst')}</span>
      <span class="sr-v">${esc(first.label)} · <span class="tier-${first.tier}">${esc(first.ratingText)}</span></span>
    </div>
    <div class="sr-pill">
      <span class="sr-k">${t('seasonRankPeak')}</span>
      <span class="sr-v"><span class="tier-${peakTier}">${esc(peakDisplay)}</span> <span class="muted">(${esc(peak.label)})</span></span>
    </div>
    <div class="sr-pill">
      <span class="sr-k">${t('seasonRankCount')}</span>
      <span class="sr-v">${t('seasonRankUnit', { n: history.length })}</span>
    </div>`;

  const timeline = core.buildSeasonTimeline([history], state.currentSet ?? state.set);
  const bySet = new Map(history.map((h) => [h.set, h]));
  const values = timeline.map((s) => bySet.get(s)?.ratingNumeric ?? null);
  const ys = history.map((h) => h.ratingNumeric);
  const minVal = Math.min(...ys);
  const maxVal = Math.max(...ys);
  const yMin = Math.max(0, Math.floor((minVal - 100) / 400) * 400);
  const yMax = Math.ceil((maxVal + 100) / 400) * 400;
  const stepSize = yMax - yMin <= 1200 ? 100 : yMax - yMin <= 2000 ? 200 : 400;

  draw('season-rank-chart', {
    type: 'line',
    data: {
      labels: timeline.map(core.setLabel),
      datasets: [
        {
          data: values,
          borderColor: '#3987e5',
          backgroundColor: 'rgba(57, 135, 229, 0.08)',
          fill: true,
          borderWidth: 2.5,
          tension: 0.15,
          spanGaps: true,
          segment: {
            borderDash: (ctx) => (ctx.p0.skip || ctx.p1.skip ? [5, 5] : undefined),
            borderColor: (ctx) => (ctx.p0.skip || ctx.p1.skip ? '#5c5b57' : '#3987e5'),
          },
          pointRadius: (c) => {
            const set = timeline[c.dataIndex];
            if (!bySet.has(set)) return 0;
            return set === state.set ? 7 : 5;
          },
          pointHoverRadius: 8,
          pointBackgroundColor: (c) => bySet.get(timeline[c.dataIndex])?.color ?? OTHER,
          pointBorderColor: (c) => (timeline[c.dataIndex] === state.set ? '#f0efec' : SURFACE),
          pointBorderWidth: (c) => (timeline[c.dataIndex] === state.set ? 2.5 : 1.5),
        },
      ],
    },
    options: baseOptions({
      interaction: { mode: 'index', intersect: false },
      onClick: (_e, els) => {
        const idx = els[0]?.index;
        if (idx == null) return;
        const set = timeline[idx];
        if (set && set !== state.set && state.seasons.has(set) && state.player) {
          load(state.player, { set });
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { autoSkip: false, maxRotation: 45, minRotation: 0 },
        },
        y: {
          min: yMin,
          max: yMax,
          ticks: { stepSize, callback: (v) => core.ratingTickLabel(v) },
          grid: { color: (c) => (c.tick.value % 400 === 0 ? GRID_STRONG : GRID) },
        },
      },
      plugins: {
        ...baseOptions().plugins,
        tooltip: {
          ...baseOptions().plugins.tooltip,
          filter: (item) => item.raw != null,
          callbacks: {
            title: (items) => {
              const set = timeline[items[0].dataIndex];
              return core.setLabel(set);
            },
            label: (item) => {
              const h = bySet.get(timeline[item.dataIndex]);
              return h ? ` ${h.ratingText}` : '';
            },
            labelColor: (item) => {
              const h = bySet.get(timeline[item.dataIndex]);
              const c = h?.color ?? OTHER;
              return { backgroundColor: c, borderColor: c };
            },
            afterLabel: (item) => {
              const h = bySet.get(timeline[item.dataIndex]);
              if (!h) return [];
              const lines = [];
              if (h.peakText && h.peakText !== h.ratingText) {
                lines.push(t('seasonRankTooltipPeak', { rank: h.peakText }));
              }
              if (h.games != null) {
                lines.push(t('seasonRankTooltipGames', { n: h.games }));
              }
              return lines;
            },
          },
        },
      },
    }),
  });
}

function renderLpChart(matches, groups) {
  const ranked = matches.filter((m) => m.queue === core.RANKED_QUEUE && m.lpAfter != null);
  const sel = state.selected;
  const selLabel = sel ? groups.find((g) => g.key === sel)?.label : null;
  $('lp-title').textContent = selLabel ? t('lpTitleComp', { name: selLabel }) : t('lpTitle');
  $('lp-hint').textContent = ranked.length
    ? t('lpHint')
    : t('lpHintEmpty');

  const present = groups.filter((g) => state.colors.has(g.key)).sort((a, b) => b.games - a.games);
  const hasOther = groups.some((g) => !state.colors.has(g.key));
  $('lp-legend').innerHTML =
    present
      .map(
        (g) =>
          `<button type="button" data-key="${esc(g.key)}" class="${sel === g.key ? 'active' : sel ? 'faded' : ''}"><span class="dot" style="background:${colorOf(g.key)}"></span>${esc(g.label)} <span class="muted">${g.games}</span></button>`,
      )
      .join('') + (hasOther ? `<span class="legend-other"><span class="dot" style="background:${OTHER};display:inline-block"></span> ${t('legendOther')}</span>` : '');

  const pts = ranked.map((m) => ({ x: m.gameNo, y: m.lpAfter, m }));
  const ys = pts.map((p) => p.y);
  const yMin = ys.length ? Math.floor((Math.min(...ys) - 20) / 100) * 100 : 0;
  const yMax = ys.length ? Math.ceil((Math.max(...ys) + 20) / 100) * 100 : 400;
  const isSel = (m) => !sel || m.compKey === sel;

  draw('lp-chart', {
    type: 'line',
    data: {
      datasets: [
        {
          data: pts,
          parsing: false,
          borderColor: LINE,
          borderWidth: 2,
          tension: 0,
          spanGaps: true,
          pointRadius: (c) => (sel ? (isSel(c.raw?.m ?? {}) ? 6 : 2.5) : 4),
          pointHoverRadius: 8,
          pointBackgroundColor: (c) => {
            const m = c.raw?.m;
            if (!m) return OTHER;
            return isSel(m) ? colorOf(m.compKey) : hexA(colorOf(m.compKey), 0.25);
          },
          pointBorderColor: SURFACE,
          pointBorderWidth: 1.5,
        },
      ],
    },
    options: baseOptions({
      interaction: { mode: 'nearest', intersect: false, axis: 'x' },
      onClick: (_e, els) => {
        const m = els[0] && pts[els[0].index]?.m;
        if (m) select(m.compKey);
      },
      scales: {
        x: {
          type: 'linear',
          title: { display: true, text: t('lpAxisX'), color: '#8e8d86' },
          ticks: { precision: 0 },
          grid: { display: false },
        },
        y: {
          min: yMin,
          max: yMax,
          ticks: { stepSize: 100, callback: (v) => core.ratingTickLabel(v) },
          grid: { color: (c) => (c.tick.value % 400 === 0 ? GRID_STRONG : GRID) },
        },
      },
      plugins: {
        ...baseOptions().plugins,
        tooltip: {
          ...baseOptions().plugins.tooltip,
          callbacks: {
            title: (items) => {
              const m = items[0].raw.m;
              return t('tooltipMatch', { gameNo: m.gameNo, date: fmtDate(m.ts) });
            },
            label: (item) => {
              const m = item.raw.m;
              return ` ${m.compLabel}`;
            },
            labelColor: (item) => ({ backgroundColor: colorOf(item.raw.m.compKey), borderColor: colorOf(item.raw.m.compKey) }),
            afterLabel: (item) => {
              const m = item.raw.m;
              return [t('tooltipPlace', { place: m.placement }), `${core.ratingToText(m.lpAfter)}${m.lpDelta != null ? ` (${signed(m.lpDelta)} LP)` : ''}`];
            },
          },
        },
      },
    }),
  });
}

function renderCumChart(groups) {
  const sel = state.selected;
  const shown = groups
    .filter((g) => (state.colors.has(g.key) || g.key === sel) && g.lpGames > 0)
    .sort((a, b) => b.games - a.games);

  const datasets = shown.map((g) => {
    let cum = 0;
    const data = [{ x: 0, y: 0 }];
    let k = 0;
    for (const m of [...g.matches].sort((a, b) => a.ts - b.ts)) {
      if (m.lpDelta == null) continue;
      cum += m.lpDelta;
      data.push({ x: ++k, y: cum, m });
    }
    const on = !sel || g.key === sel;
    const color = colorOf(g.key);
    return {
      label: g.label,
      data,
      parsing: false,
      borderColor: on ? color : hexA(color, 0.2),
      backgroundColor: on ? color : hexA(color, 0.2),
      borderWidth: g.key === sel ? 3 : 2,
      pointRadius: g.key === sel ? 3 : 0,
      pointHoverRadius: 5,
      pointBorderColor: SURFACE,
      tension: 0,
      order: g.key === sel ? 0 : 1,
    };
  });

  draw('cum-chart', {
    type: 'line',
    data: { datasets },
    options: baseOptions({
      interaction: { mode: 'nearest', intersect: false },
      onClick: (_e, els) => {
        const ds = els[0] && shown[els[0].datasetIndex];
        if (ds) select(ds.key);
      },
      scales: {
        x: {
          type: 'linear',
          min: 0,
          title: { display: true, text: t('cumAxisX'), color: '#8e8d86' },
          ticks: { precision: 0 },
          grid: { display: false },
        },
        y: {
          title: { display: true, text: t('cumAxisY'), color: '#8e8d86' },
          grid: { color: (c) => (c.tick.value === 0 ? GRID_STRONG : GRID) },
        },
      },
      plugins: {
        ...baseOptions().plugins,
        legend: {
          display: true,
          position: 'bottom',
          labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, color: TEXT2 },
          onClick: (_e, item) => select(shown[item.datasetIndex].key),
        },
        tooltip: {
          ...baseOptions().plugins.tooltip,
          callbacks: {
            title: (items) => items[0].dataset.label,
            label: (item) => {
              const m = item.raw.m;
              if (!m) return t('cumStart');
              return t('cumTooltip', { x: item.raw.x, y: signed(item.raw.y), delta: signed(m.lpDelta), place: m.placement });
            },
          },
        },
      },
    }),
  });
}

function renderNetChart(groups) {
  const sel = state.selected;
  const rows = groups
    .filter((g) => g.lpGames > 0 && (g.games >= state.minGames || g.key === sel))
    .sort((a, b) => b.lpNet - a.lpNet)
    .slice(0, 16);
  $('net-chart').parentElement.style.height = `${Math.max(240, rows.length * 28 + 50)}px`;

  draw('net-chart', {
    type: 'bar',
    data: {
      labels: rows.map((g) => g.label),
      datasets: [
        {
          data: rows.map((g) => g.lpNet),
          backgroundColor: rows.map((g) => {
            const c = g.lpNet >= 0 ? POS : NEG;
            return !sel || g.key === sel ? c : hexA(c, 0.25);
          }),
          borderRadius: 4,
          borderSkipped: false,
          maxBarThickness: 18,
        },
      ],
    },
    options: baseOptions({
      indexAxis: 'y',
      onClick: (_e, els) => {
        const g = els[0] && rows[els[0].index];
        if (g) select(g.key);
      },
      scales: {
        x: { grid: { color: (c) => (c.tick.value === 0 ? GRID_STRONG : GRID) }, title: { display: true, text: t('netAxisX'), color: '#8e8d86' } },
        y: { grid: { display: false }, ticks: { autoSkip: false } },
      },
      plugins: {
        ...baseOptions().plugins,
        tooltip: {
          ...baseOptions().plugins.tooltip,
          callbacks: {
            label: (item) => {
              const g = rows[item.dataIndex];
              return t('netTooltip', { net: signed(g.lpNet), games: g.lpGames, perGame: signed(g.lpPerGame, 1) });
            },
          },
        },
      },
    }),
  });
}

function renderPlaceChart(matches, groups) {
  const g = state.selected ? groups.find((x) => x.key === state.selected) : null;
  const ms = g ? g.matches : matches;
  const counts = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const m of ms) counts[m.placement - 1]++;
  const color = g ? colorOf(g.key) : PALETTE[0];
  $('place-title').textContent = g ? t('placeTitleComp', { name: g.label }) : t('placeTitle');
  $('place-hint').textContent = t('placeHint', { n: ms.length });

  draw('place-chart', {
    type: 'bar',
    data: {
      labels: ['1', '2', '3', '4', '5', '6', '7', '8'],
      datasets: [{ data: counts, backgroundColor: color, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', maxBarThickness: 36 }],
    },
    options: baseOptions({
      scales: {
        x: { grid: { display: false }, title: { display: true, text: t('placeAxisX'), color: '#8e8d86' } },
        y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: GRID } },
      },
      plugins: {
        ...baseOptions().plugins,
        tooltip: {
          ...baseOptions().plugins.tooltip,
          displayColors: false,
          callbacks: {
            title: (items) => t('placeTooltipTitle', { place: items[0].label }),
            label: (item) => t('placeTooltipLabel', { count: item.raw, pct: pct(ms.length ? item.raw / ms.length : 0) }),
          },
        },
      },
    }),
  });
}

function renderSummary(matches, groups) {
  const g = state.selected ? groups.find((x) => x.key === state.selected) : null;
  const ms = g ? g.matches : matches;
  const s = core.summarize(ms);
  const lpGames = ms.filter((m) => m.lpDelta != null).length;
  const cluster = g && effectiveMode() === 'cluster' ? state.clusters.find((c) => c.key === g.key) : null;
  const first = ms.length ? Math.min(...ms.map((m) => m.ts)) : null;
  const last = ms.length ? Math.max(...ms.map((m) => m.ts)) : null;

  $('sum-hint').textContent = g ? g.label : t('summaryHintAll');
  $('sel-summary').innerHTML = [
    tile(t('tileGames'), s.games),
    tile(t('tileTop1'), pct(s.winRate)),
    tile(t('tileTop4'), pct(s.top4Rate)),
    tile(t('tileAvgPlace'), num(s.avgPlace)),
    tile(t('tileNetLp'), signed(s.lpNet), signCls(s.lpNet)),
    tile(t('tileLpPerGame'), lpGames ? signed(s.lpNet / lpGames, 1) : '—', signCls(lpGames ? s.lpNet : null)),
    cluster?.metaAvg ? tile(t('tileMetaAvg'), num(cluster.metaAvg)) : '',
    first ? tile(t('tileFirstPlayed'), fmtDate(first)) : '',
    last ? tile(t('tileLastPlayed'), fmtDate(last)) : '',
  ].join('');
}

// ---------- match list ----------

function boardHtml(units) {
  return [...units]
    .sort((a, b) => b.cost - a.cost || b.tier - a.tier)
    .map((u) => {
      const items = u.items
        .map((id) => {
          const it = core.itemInfo(state.lk, id);
          return `<img src="${esc(it.icon)}" alt="${esc(it.name)}" title="${esc(it.name)}" loading="lazy">`;
        })
        .join('');
      return `<div class="unit c${u.cost}" title="${esc(u.name)}">
        <div class="stars s${u.tier}">${'★'.repeat(Math.min(u.tier, 4))}</div>
        <img src="${esc(u.icon)}" alt="${esc(u.name)}" loading="lazy">
        <div class="items">${items}</div>
      </div>`;
    })
    .join('');
}

async function fetchMatchData(matchId) {
  if (matchDetailsCache.has(matchId)) return matchDetailsCache.get(matchId);
  const matchObj = state.all.find((m) => m.id === matchId);
  const candidateUrls = [];
  if (matchObj?.matchDataUrl) candidateUrls.push(matchObj.matchDataUrl);
  candidateUrls.push(`https://matches3.metatft.com/${encodeURIComponent(matchId)}.json`);

  let lastErr = null;
  // Try direct CDN URLs first (CORS allowed on matches3.metatft.com)
  for (const url of candidateUrls) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        matchDetailsCache.set(matchId, json);
        return json;
      }
    } catch (e) {
      lastErr = e;
    }
  }

  // Fallback to local / server proxy api if direct fetch fails (e.g. adblock blocking metatft.com)
  try {
    const json = await api(`/api/match?id=${encodeURIComponent(matchId)}`);
    matchDetailsCache.set(matchId, json);
    return json;
  } catch (apiErr) {
    throw lastErr || apiErr;
  }
}

function renderLobbyHtml(matchData, matchId) {
  const participants = (matchData?.info?.participants || []).slice().sort((a, b) => (a.placement ?? 99) - (b.placement ?? 99));
  if (!participants.length) {
    return `<div class="lobby-empty">${t('matchLoadError')}</div>`;
  }

  const selfName = state.player?.name?.trim().toLowerCase();
  const selfTag = state.player?.tag?.trim().toLowerCase();

  const rows = participants
    .map((p) => {
      const pName = (p.riotIdGameName || '').trim();
      const pTag = (p.riotIdTagline || '').trim();
      const isSelf =
        selfName &&
        selfTag &&
        pName.toLowerCase() === selfName &&
        pTag.toLowerCase() === selfTag;

      const pUnits = (p.units || []).map((u) => {
        const uInfo = core.unitInfo ? core.unitInfo(state.lk, u.character_id) : null;
        return {
          id: u.character_id || '',
          name: uInfo?.name || u.character_id || '',
          cost: uInfo?.cost ?? 0,
          icon: uInfo?.icon || '',
          tier: u.tier || 1,
          items: Array.isArray(u.itemNames) ? u.itemNames : [],
        };
      });

      const activeTraits = (p.traits || [])
        .filter((tr) => (tr.style ?? 0) > 0)
        .sort((a, b) => (b.style ?? 0) - (a.style ?? 0) || (b.num_units ?? 0) - (a.num_units ?? 0));

      const traitsHtml = activeTraits
        .map((tr) => {
          const trInfo = (core.traitInfo ? core.traitInfo(state.lk, tr.name) : null) || {
            name: tr.name,
            icon: `https://cdn.metatft.com/file/metatft/traits/${(tr.name || '').toLowerCase()}.png`,
          };
          return `<span class="trait-pill style-${tr.style ?? 1}" title="${esc(trInfo.name)} (${tr.num_units ?? 1})">
            <img src="${esc(trInfo.icon)}" alt="${esc(trInfo.name)}" loading="lazy">
            <span class="trait-num">${tr.num_units ?? 1}</span>
          </span>`;
        })
        .join('');

      const roundText = p.last_round ? (core.formatRound ? core.formatRound(p.last_round) : `R${p.last_round}`) : '';
      const goldText = p.gold_left != null ? t('matchGold', { gold: p.gold_left }) : '';
      const dmgText = p.total_damage_to_players ? t('matchDamage', { dmg: p.total_damage_to_players }) : '';

      const nameHtml = isSelf
        ? `<span class="player-name-text">${esc(pName)} <small>#${esc(pTag)}</small></span> <span class="self-badge">${t('matchSelfTag')}</span>`
        : `<button type="button" class="player-link" data-name="${esc(pName)}" data-tag="${esc(pTag)}" title="${esc(t('matchViewProfile', { name: pName, tag: pTag }))}">${esc(pName)} <small>#${esc(pTag)}</small></button>`;

      const place = p.placement ?? '?';
      const playerHtml = `
        <div class="lobby-player ${isSelf ? 'is-self' : ''}">
          <div class="place-badge ${place === 1 ? 'p1' : place <= 4 ? 'top4' : ''}">${place}</div>
          <div class="player-col">
            <div class="player-identity">${nameHtml}</div>
            <div class="player-stats">
              <span class="stat-lvl">${t('matchLvl', { lvl: p.level ?? '?' })}</span>
              ${roundText ? `<span class="stat-round">${t('matchRound', { round: roundText })}</span>` : ''}
              ${goldText ? `<span class="stat-gold">${goldText}</span>` : ''}
              ${dmgText ? `<span class="stat-dmg">${dmgText}</span>` : ''}
            </div>
          </div>
          <div class="lobby-board-col">
            <div class="board">${boardHtml(pUnits)}</div>
          </div>
          <div class="lobby-traits-col">
            <div class="player-traits">${traitsHtml}</div>
          </div>
        </div>`;

      if (p.placement === 4) {
        return playerHtml + `<div class="lobby-rank-split"><span class="top4-pill">${t('lobbyTop4')}</span><span class="split-line"></span><span class="bot4-pill">${t('lobbyBot4')}</span></div>`;
      }
      return playerHtml;
    })
    .join('');

  return `
    <div class="lobby-container">
      <div class="lobby-header">
        <h4>${t('matchLobbyTitle')}</h4>
      </div>
      <div class="lobby-subhead">
        <span class="lsh-rank">${t('lobbyColRank')}</span>
        <span class="lsh-player">${t('lobbyColPlayer')}</span>
        <span class="lsh-board">${t('lobbyColBoard')}</span>
        <span class="lsh-traits">${t('lobbyColTraits')}</span>
      </div>
      <div class="lobby-list">${rows}</div>
    </div>`;
}

async function toggleMatch(matchId, matchItem) {
  if (!matchId || !matchItem) return;
  const panel = matchItem.querySelector('.match-detail-panel');
  const summary = matchItem.querySelector('.match-summary');
  if (!panel || !summary) return;

  const isOpen = !panel.hidden;
  if (isOpen) {
    expandedMatchIds.delete(matchId);
    panel.hidden = true;
    matchItem.classList.remove('open');
    summary.setAttribute('aria-expanded', 'false');
    summary.setAttribute('title', t('matchClickToExpand'));
  } else {
    expandedMatchIds.add(matchId);
    panel.hidden = false;
    matchItem.classList.add('open');
    summary.setAttribute('aria-expanded', 'true');
    summary.setAttribute('title', t('matchClickToCollapse'));

    if (matchDetailsCache.has(matchId)) {
      try {
        panel.innerHTML = renderLobbyHtml(matchDetailsCache.get(matchId), matchId);
      } catch (renderErr) {
        console.error('Render lobby error:', renderErr);
        panel.innerHTML = `<div class="lobby-error"><span>${t('matchLoadError')}</span></div>`;
      }
    } else {
      panel.innerHTML = `
        <div class="lobby-loading">
          <div class="spinner"></div>
          <span>${t('matchLoadingDetails')}</span>
        </div>`;
      try {
        const data = await fetchMatchData(matchId);
        if (expandedMatchIds.has(matchId)) {
          panel.innerHTML = renderLobbyHtml(data, matchId);
        }
      } catch (err) {
        console.error('Failed to load match details:', err);
        if (expandedMatchIds.has(matchId)) {
          panel.innerHTML = `
            <div class="lobby-error">
              <span>${t('matchLoadError')}</span>
              <button type="button" class="btn-retry ghost" data-retry-match-id="${esc(matchId)}">${t('matchRetry')}</button>
            </div>`;
        }
      }
    }
  }
}

async function retryMatch(matchId, matchItem) {
  if (!matchId || !matchItem) return;
  const panel = matchItem.querySelector('.match-detail-panel');
  if (!panel) return;
  panel.innerHTML = `
    <div class="lobby-loading">
      <div class="spinner"></div>
      <span>${t('matchLoadingDetails')}</span>
    </div>`;
  try {
    const data = await fetchMatchData(matchId);
    panel.innerHTML = renderLobbyHtml(data, matchId);
  } catch (err) {
    console.error('Retry failed:', err);
    panel.innerHTML = `
      <div class="lobby-error">
        <span>${t('matchLoadError')}</span>
        <button type="button" class="btn-retry ghost" data-retry-match-id="${esc(matchId)}">${t('matchRetry')}</button>
      </div>`;
  }
}

function renderMatches(matches) {
  const sel = state.selected;
  const list = matches.filter((m) => !sel || m.compKey === sel).sort((a, b) => b.ts - a.ts);
  const label = sel ? list[0]?.compLabel : null;
  $('matches-title').textContent = sel
    ? t('matchesTitleComp', { name: label, count: list.length })
    : t('matchesTitleCount', { count: list.length });

  const rows = list.slice(0, state.matchLimit).map((m) => {
    let lp = '<div class="after muted">—</div>';
    if (m.queue === core.RANKED_QUEUE) {
      const delta = m.lpDelta != null
        ? `<div class="delta ${signCls(m.lpDelta)}">${signed(m.lpDelta)} LP</div>`
        : m.lpPending
          ? `<div class="delta muted">${t('lpPending')}</div>`
          : '';
      const afterText = core.ratingToText(m.lpAfter);
      const afterTier = core.getRankTier(afterText, m.lpAfter);
      lp = `${delta}<div class="after tier-${afterTier}">${esc(afterText)}</div>`;
    }

    const mId = m.id || '';
    const isExpanded = !!mId && expandedMatchIds.has(mId);
    let detailContent = '';
    if (isExpanded) {
      if (matchDetailsCache.has(mId)) {
        detailContent = renderLobbyHtml(matchDetailsCache.get(mId), mId);
      } else {
        detailContent = `
          <div class="lobby-loading">
            <div class="spinner"></div>
            <span>${t('matchLoadingDetails')}</span>
          </div>`;
      }
    }

    const titleAttr = mId ? (isExpanded ? t('matchClickToCollapse') : t('matchClickToExpand')) : '';
    const chevronSvg = mId
      ? `<span class="match-chevron" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </span>`
      : '';

    return `
      <div class="match-item ${isExpanded ? 'open' : ''}" data-match-id="${esc(mId)}">
        <div class="match-summary ${mId ? 'is-expandable' : ''}" role="${mId ? 'button' : 'group'}" tabindex="${mId ? '0' : '-1'}" aria-expanded="${isExpanded ? 'true' : 'false'}" title="${esc(titleAttr)}">
          <div class="place-badge ${m.placement === 1 ? 'p1' : m.placement <= 4 ? 'top4' : ''}">${m.placement}</div>
          <div class="meta">
            <span class="comp"><span class="dot" style="background:${colorOf(m.compKey)}"></span>${esc(m.compLabel)}</span>
            <span>${esc(core.queueLabel(m.queue, t))} · ${esc(m.patch)}${m.gameNo ? ` · #${m.gameNo}` : ''}</span>
            <span>${fmtDate(m.ts)} · ${fmtDuration(m.duration)} · Lv ${m.level ?? '?'}</span>
          </div>
          <div class="board">${boardHtml(m.units)}</div>
          <div class="match-right">
            <div class="lp">${lp}</div>
            ${chevronSvg}
          </div>
        </div>
        <div class="match-detail-panel" ${isExpanded ? '' : 'hidden'}>
          ${detailContent}
        </div>
      </div>`;
  });

  const more = list.length > state.matchLimit
    ? `<button type="button" class="ghost more" id="more-matches">${t('viewMoreMatches', { count: list.length - state.matchLimit })}</button>`
    : '';
  $('matches').innerHTML = rows.join('') + more || `<p class="muted">${t('noMatches')}</p>`;
}

// ---------- wiring ----------

// Player autocomplete, shared by the top search and the 1v1 compare box.
// An empty input lists recent searches; with `pinFavorites` pinned players come first.
function setupAutocomplete({ inputEl, dropdownEl, getRegion, onSelect, pinFavorites = false, exclude = () => null }) {
  if (!inputEl || !dropdownEl) return;
  const wrapEl = inputEl.closest('.search-input-wrap');

  let activeIndex = -1;
  let currentResults = [];
  let debounceTimer = null;
  const searchCache = new Map();

  function openDropdown() {
    dropdownEl.hidden = false;
  }

  function closeDropdown() {
    dropdownEl.hidden = true;
    activeIndex = -1;
    currentResults = [];
  }

  function updateActiveItem(scroll = true) {
    const items = dropdownEl.querySelectorAll('.ac-item');
    items.forEach((el, i) => {
      el.classList.toggle('active', i === activeIndex);
    });
    if (scroll && activeIndex >= 0 && items[activeIndex]) {
      items[activeIndex].scrollIntoView({ block: 'nearest' });
    }
  }

  function selectItem(item) {
    const player = { region: core.regionToSlug(item.region), name: item.name, tag: item.tag };
    inputEl.value = `${item.name}#${item.tag}`;
    inputEl.dispatchEvent(new Event('change'));
    closeDropdown();
    saveRecentSearch({ ...player, icon: item.icon, rating: item.rating, games: item.games });
    onSelect(player);
  }

  const isExcluded = (p) => {
    const ex = exclude();
    return !!ex && playerKey(ex) === playerKey(p);
  };

  // Accent-insensitive, so "banh" finds "Bánh".
  const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();

  function pinnedItems(name = '', tag = '') {
    if (!pinFavorites) return [];
    return getFavorites()
      .filter((f) => fold(f.name).includes(fold(name)) && fold(f.tag).startsWith(fold(tag)) && !isExcluded(f))
      .map((f) => ({ region: f.region, name: f.name, tag: f.tag, icon: f.icon, rating: f.rank, games: f.games, pinned: true }));
  }

  function itemHtml(item, idx, removable) {
    return `
        <div class="ac-item" data-idx="${idx}">
          <img class="ac-avatar" src="https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/profile-icons/${item.icon || 29}.jpg" onerror="this.onerror=null;this.src='favicon.svg'" alt="" loading="lazy">
          <div class="ac-info">
            <div class="ac-name-row">
              ${item.pinned ? '<span class="ac-pin">★</span>' : ''}
              <span class="ac-name">${esc(item.name)}</span>
              <span class="ac-tag">#${esc(item.tag)}</span>
            </div>
            ${item.rating ? `<div class="ac-detail-row"><span class="ac-tier" style="color:${core.getTierColor(item.rating)}">${esc(item.rating)}</span>${item.games ? `<span class="ac-games">· ${esc(t('searchGamesCount', { n: item.games }))}</span>` : ''}</div>` : ''}
          </div>
          <span class="ac-region">${esc(core.regionToLabel(item.region))}</span>
          ${removable ? `<button type="button" class="ac-remove" data-remove-idx="${idx}" title="${esc(t('clearSel'))}">&times;</button>` : ''}
        </div>`;
  }

  // Sections share one index space so arrow keys move through all of them.
  function renderSections(sections) {
    const shown = sections.filter((s) => s.items.length);
    currentResults = shown.flatMap((s) => s.items);
    activeIndex = -1;
    let idx = 0;
    dropdownEl.innerHTML = shown
      .map(
        (s) => `
      <div class="ac-header">
        <span>${esc(s.title)}</span>
        ${s.removable ? `<button type="button" class="ac-clear-recent">${esc(t('searchClearRecent'))}</button>` : ''}
      </div>
      ${s.items.map((item) => itemHtml(item, idx++, s.removable)).join('')}`,
      )
      .join('');
    openDropdown();
  }

  function renderMessage(html) {
    currentResults = [];
    activeIndex = -1;
    dropdownEl.innerHTML = `<div class="ac-message">${html}</div>`;
    openDropdown();
  }

  const spinnerHtml = () => `<div class="ac-spinner"></div><span>${esc(t('searchSearching'))}</span>`;

  function renderRecent() {
    const pinned = pinnedItems();
    const pinnedKeys = new Set(pinned.map(playerKey));
    const recent = getRecentSearches().filter((x) => !isExcluded(x) && !pinnedKeys.has(playerKey(x)));
    if (!pinned.length && !recent.length) {
      renderMessage(esc(t('searchEmptyHint')));
      return;
    }
    renderSections([
      { title: t('favoriteTitle'), items: pinned },
      { title: t('searchRecentTitle'), items: recent, removable: true },
    ]);
  }

  // `items` is null while the search request is in flight; pinned matches show right away.
  function renderSearchResults(items, name, tag) {
    const pinned = pinnedItems(name, tag);
    const pinnedKeys = new Set(pinned.map(playerKey));
    const rest = (items ?? []).filter((x) => !isExcluded(x) && !pinnedKeys.has(playerKey(x)));
    if (!pinned.length && !rest.length) {
      renderMessage(items ? esc(t('searchNoResults')) : spinnerHtml());
      return;
    }
    renderSections([
      { title: t('favoriteTitle'), items: pinned },
      { title: `${t('searchSuggestedTitle')} (${rest.length})`, items: rest },
    ]);
    if (!items) dropdownEl.insertAdjacentHTML('beforeend', `<div class="ac-message">${spinnerHtml()}</div>`);
  }

  async function triggerSearch(q) {
    const trimmed = q.trim();
    if (!trimmed) {
      renderRecent();
      return;
    }
    const urlMatch = /metatft\.com\/player\/([a-z0-9]+)\/([^/?#]+)/i.exec(trimmed);
    if (urlMatch) {
      closeDropdown();
      return;
    }

    // Handle user typing "Name#Tag" or "Name#"
    const hashIdx = trimmed.indexOf('#');
    const searchName = (hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed).trim();
    const filterTag = (hashIdx >= 0 ? trimmed.slice(hashIdx + 1) : '').trim().toLowerCase();

    if (searchName.length < 2) {
      renderRecent();
      return;
    }

    const cacheKey = searchName.toLowerCase();
    const curRegionSlug = getRegion().toLowerCase();
    const curRegionApi = core.REGIONS.find((r) => r.slug === curRegionSlug)?.api?.toLowerCase() || '';

    function processAndRender(rawList) {
      const mapped = rawList
        .map((raw) => {
          const riotId = String(raw.riot_id || raw.name || '');
          const hIdx = riotId.lastIndexOf('#');
          const name = hIdx > 0 ? riotId.slice(0, hIdx).trim() : riotId.trim();
          const tag = hIdx > 0 ? riotId.slice(hIdx + 1).trim() : '';
          const rawRegion = String(raw.region || '').toLowerCase();
          const slug = core.regionToSlug(rawRegion);
          return {
            rawRegion,
            region: slug,
            name,
            tag,
            icon: raw.profile_icon_id ?? null,
            rating: raw.rating || null,
            games: raw.rating_num_played ?? null,
          };
        })
        .filter((x) => x.name && x.tag);

      // If user typed a tag, prioritize or filter matching tag
      let filtered = mapped;
      if (filterTag) {
        const tagMatches = mapped.filter((x) => x.tag.toLowerCase().startsWith(filterTag));
        if (tagMatches.length) filtered = tagMatches;
      }

      filtered.sort((a, b) => {
        const aMatches = a.rawRegion === curRegionApi || a.region === curRegionSlug;
        const bMatches = b.rawRegion === curRegionApi || b.region === curRegionSlug;
        if (aMatches && !bMatches) return -1;
        if (!aMatches && bMatches) return 1;
        const aScore = (a.games || 0) + (a.rating ? 50 : 0);
        const bScore = (b.games || 0) + (b.rating ? 50 : 0);
        return bScore - aScore;
      });

      const top10 = filtered.slice(0, 10);
      searchCache.set(cacheKey, rawList);
      renderSearchResults(top10, cacheKey, filterTag);
    }

    if (searchCache.has(cacheKey)) {
      processAndRender(searchCache.get(cacheKey));
      return;
    }

    renderSearchResults(null, cacheKey, filterTag);

    try {
      const res = await api(`/api/search?q=${encodeURIComponent(searchName)}`);
      const rawList = Array.isArray(res) ? res : res?.data || res?.results || [];
      processAndRender(rawList);
    } catch (err) {
      console.warn('Search error:', err);
      renderSearchResults([], cacheKey, filterTag);
    }
  }

  inputEl.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    const q = inputEl.value;
    if (!q.trim()) {
      renderRecent();
    } else {
      debounceTimer = setTimeout(() => triggerSearch(q), 200);
    }
  });

  inputEl.addEventListener('focus', () => {
    const q = inputEl.value;
    if (!q.trim()) {
      renderRecent();
    } else {
      triggerSearch(q);
    }
  });

  inputEl.addEventListener('click', () => {
    if (dropdownEl.hidden) {
      const q = inputEl.value;
      if (!q.trim()) renderRecent();
      else triggerSearch(q);
    }
  });

  inputEl.addEventListener('keydown', (e) => {
    if (dropdownEl.hidden) {
      if (e.key === 'ArrowDown') {
        const q = inputEl.value;
        if (!q.trim()) renderRecent();
        else triggerSearch(q);
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!currentResults.length) return;
      activeIndex = (activeIndex + 1) % currentResults.length;
      updateActiveItem(true);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!currentResults.length) return;
      activeIndex = (activeIndex - 1 + currentResults.length) % currentResults.length;
      updateActiveItem(true);
    } else if (e.key === 'Enter') {
      if (activeIndex >= 0 && currentResults[activeIndex]) {
        e.preventDefault();
        selectItem(currentResults[activeIndex]);
      }
    } else if (e.key === 'Escape') {
      // Inside the compare dialog, Escape closes the list first, not the dialog.
      e.preventDefault();
      closeDropdown();
    }
  });

  dropdownEl.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('.ac-remove');
    if (removeBtn) {
      e.stopPropagation();
      const idx = Number(removeBtn.dataset.removeIdx);
      const item = currentResults[idx];
      if (item) {
        removeRecentSearch(item.region, item.name, item.tag);
        renderRecent();
      }
      return;
    }
    const clearBtn = e.target.closest('.ac-clear-recent');
    if (clearBtn) {
      e.stopPropagation();
      clearRecentSearches();
      renderRecent();
      return;
    }
    const itemEl = e.target.closest('.ac-item');
    if (itemEl) {
      const idx = Number(itemEl.dataset.idx);
      const item = currentResults[idx];
      if (item) selectItem(item);
    }
  });

  dropdownEl.addEventListener('mousemove', (e) => {
    const itemEl = e.target.closest('.ac-item');
    if (itemEl) {
      const idx = Number(itemEl.dataset.idx);
      if (idx !== activeIndex && !isNaN(idx)) {
        activeIndex = idx;
        updateActiveItem(false);
      }
    }
  });

  // pointerdown, not click: the click that opens the compare dialog also focuses this input.
  document.addEventListener('pointerdown', (e) => {
    if (!wrapEl?.contains(e.target)) {
      closeDropdown();
    }
  });
}

const LANG_CONFIG = {
  vi: {
    label: 'Tiếng Việt',
    short: 'VI',
    svg: `<svg class="flag-icon" viewBox="0 0 640 480" width="16" height="12"><rect width="640" height="480" fill="#da251d"/><polygon points="320,80 367,225 519,225 396,314 443,459 320,370 197,459 244,314 121,225 273,225" fill="#ff0"/></svg>`,
  },
  en: {
    label: 'English',
    short: 'EN',
    svg: `<svg class="flag-icon" viewBox="0 0 640 480" width="16" height="12"><path fill="#012169" d="M0 0h640v480H0z"/><path fill="#FFF" d="m75 0 245 184L565 0h75v48l-245 184 245 184v64h-75L320 296 75 480H0v-48l245-184L0 64V0h75z"/><path fill="#C8102E" d="m424 288 216 162v30h-40L384 318zm176-288L384 162l40 30 216-162zM0 480l216-162-40-30L0 450zm0-440 216 162 40-30L40 10H0z"/><path fill="#FFF" d="M256 0h128v480H256zM0 176h640v128H0z"/><path fill="#C8102E" d="M280 0h80v480h-80zM0 200h640v80H0z"/></svg>`,
  },
};

function setupLanguageDropdown() {
  const dropdown = $('lang-dropdown');
  const btn = $('lang-btn');
  const menu = $('lang-menu');
  const flagEl = $('current-lang-flag');
  const labelEl = $('current-lang-label');
  const selectEl = $('lang-select');
  if (!dropdown || !btn || !menu) return;

  function updateUi(lang) {
    const cfg = LANG_CONFIG[lang] || LANG_CONFIG.vi;
    if (flagEl) flagEl.innerHTML = cfg.svg;
    if (labelEl) labelEl.textContent = cfg.short;
    menu.querySelectorAll('.lang-opt').forEach((opt) => {
      const isSelected = opt.dataset.lang === lang;
      opt.classList.toggle('selected', isSelected);
    });
  }

  function toggleMenu(show) {
    const isHidden = typeof show === 'boolean' ? !show : !menu.hidden;
    menu.hidden = isHidden;
    dropdown.classList.toggle('open', !isHidden);
    btn.setAttribute('aria-expanded', String(!isHidden));
  }

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMenu();
  });

  menu.addEventListener('click', (e) => {
    const opt = e.target.closest('.lang-opt');
    if (!opt) return;
    const chosen = opt.dataset.lang;
    if (chosen && chosen !== i18n.getLang()) {
      if (selectEl) {
        selectEl.value = chosen;
        selectEl.dispatchEvent(new Event('change'));
      } else {
        i18n.setLang(chosen);
        applyTranslations();
  hydrateIcons();
  setupMobileAutoHideHeader();
      }
      updateUi(chosen);
    }
    toggleMenu(false);
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.lang-dropdown')) {
      toggleMenu(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) {
      toggleMenu(false);
    }
  });

  updateUi(i18n.getLang());
  return { updateUi };
}

// ---------- Compare Modal (2-3 players) ----------

function setupCompareModal() {
  const modal = $('compare-modal');
  const closeBtn = $('compare-close');
  const form = $('compare-form');
  const statusEl = $('compare-status');

  closeBtn?.addEventListener('click', () => modal?.close());
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) modal.close();
  });

  // Suggestions keep their own region, which a typed Name#Tag would not carry.
  let picked1 = null;
  let picked2 = null;
  setupAutocomplete({
    inputEl: $('compare-input'),
    dropdownEl: $('compare-dropdown'),
    getRegion: () => state.player?.region || 'vn',
    pinFavorites: true,
    exclude: () => state.player,
    onSelect: (p) => {
      picked1 = p;
    },
  });
  setupAutocomplete({
    inputEl: $('compare-input-2'),
    dropdownEl: $('compare-dropdown-2'),
    getRegion: () => state.player?.region || 'vn',
    pinFavorites: true,
    exclude: () => state.player,
    onSelect: (p) => {
      picked2 = p;
    },
  });

  // The full comparison lives on its own page, so the link can be shared like a player link.
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    $('compare-dropdown').hidden = true;
    $('compare-dropdown-2').hidden = true;
    const val1 = $('compare-input').value.trim();
    const val2 = $('compare-input-2').value.trim();
    const fallbackRegion = state.player?.region || 'vn';
    const opp1 = picked1 && val1 === `${picked1.name}#${picked1.tag}` ? picked1 : core.parsePlayerInput(val1, fallbackRegion);
    if (!opp1) {
      statusEl.hidden = false;
      statusEl.textContent = t('invalidInput');
      return;
    }
    const list = [state.player, opp1];
    if (val2) {
      const opp2 = picked2 && val2 === `${picked2.name}#${picked2.tag}` ? picked2 : core.parsePlayerInput(val2, fallbackRegion);
      if (!opp2) {
        statusEl.hidden = false;
        statusEl.textContent = t('invalidInput');
        return;
      }
      if (list.some((p) => playerKey(p) === playerKey(opp2))) {
        statusEl.hidden = false;
        statusEl.textContent = t('cmpDuplicatePlayer');
        return;
      }
      list.push(opp2);
    }
    location.href = compareUrl(list, { set: state.set, queue: state.queue });
  });
}

function openCompareModal() {
  const modal = $('compare-modal');
  if (!modal) return;
  $('compare-input').value = '';
  $('compare-input-2').value = '';
  $('compare-dropdown').hidden = true;
  $('compare-dropdown-2').hidden = true;
  $('compare-status').hidden = true;
  modal.showModal();
  $('compare-input').focus();
}

// ---------- Share Player Card Modal & Canvas Generator ----------

function setupShareModal() {
  const modal = $('share-modal');
  $('share-close')?.addEventListener('click', () => modal?.close());
  $('share-dismiss-btn')?.addEventListener('click', () => modal?.close());
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) modal.close();
  });

  $('share-download-btn')?.addEventListener('click', () => {
    const canvas = $('share-canvas');
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `k-tft-${state.player?.name || 'player'}-${core.setLabel(state.set)}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  });

  $('share-copy-btn')?.addEventListener('click', async () => {
    const canvas = $('share-canvas');
    const copyBtn = $('share-copy-btn');
    if (!canvas) return;
    try {
      canvas.toBlob(async (blob) => {
        if (!blob) return;
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        if (copyBtn) {
          copyBtn.textContent = t('shareCopied');
          setTimeout(() => (copyBtn.textContent = t('shareCopy')), 2000);
        }
      });
    } catch (err) {
      console.warn('Clipboard image copy error:', err);
    }
  });
}

function openShareModal() {
  const modal = $('share-modal');
  if (!modal) return;
  modal.showModal();
  generateShareCanvas();
}

function generateShareCanvas() {
  const canvas = $('share-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = 1200;
  const h = 630;
  canvas.width = w;
  canvas.height = h;

  // Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, '#10100f');
  bgGrad.addColorStop(0.5, '#181715');
  bgGrad.addColorStop(1, '#0e0e0d');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle accent circles/glow
  const radial = ctx.createRadialGradient(250, 200, 10, 250, 200, 450);
  radial.addColorStop(0, 'rgba(57, 135, 229, 0.12)');
  radial.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, w, h);

  const radial2 = ctx.createRadialGradient(950, 400, 10, 950, 400, 450);
  radial2.addColorStop(0, 'rgba(217, 89, 38, 0.08)');
  radial2.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = radial2;
  ctx.fillRect(0, 0, w, h);

  // Border frame
  ctx.strokeStyle = '#2a2a28';
  ctx.lineWidth = 4;
  ctx.strokeRect(16, 16, w - 32, h - 32);

  // Brand header
  ctx.fillStyle = '#3987e5';
  ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('k-tft', 60, 72);

  ctx.fillStyle = '#8c8a83';
  ctx.font = '16px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(`· TFT STATS & COMP TRACKER · ${core.setLabel(state.set).toUpperCase()} · v${core.APP_VERSION}`, 120, 71);

  // Player Name & Tag
  const p = state.player;
  const profile = state.profile;
  const name = p?.name ?? 'Player';
  const tag = p?.tag ?? 'NA';

  ctx.fillStyle = '#f0efec';
  ctx.font = 'bold 44px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(name, 60, 140);
  const nameWidth = ctx.measureText(name).width;

  ctx.fillStyle = '#8c8a83';
  ctx.font = 'bold 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(`#${tag}`, 65 + nameWidth, 140);

  // Rank badge
  const ranked = profile?.ranked ?? {};
  const rankText = ranked.rating_text ?? 'Unranked';
  const tier = core.getRankTier(rankText, ranked.rating_numeric);
  const tierColors = {
    challenger: '#ffaa00',
    grandmaster: '#ff4d4d',
    master: '#bd4bff',
    diamond: '#4da6ff',
    emerald: '#00cc66',
    platinum: '#00cccc',
    gold: '#e6ac00',
    silver: '#a6a6a6',
    bronze: '#cd7f32',
    iron: '#737373',
  };
  const tierColor = tierColors[tier] || '#a6a6a6';

  ctx.fillStyle = tierColor;
  ctx.font = 'bold 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const rankLabel = `◆ ${rankText}`;
  ctx.fillText(rankLabel, 60, 185);
  // Measured in the rank's own font, before the smaller one below replaces it.
  const rankWidth = ctx.measureText(rankLabel).width;

  // Server standing
  const sr = profile?.server_rank;
  if (sr?.rank) {
    const topVal = sr.total ? (sr.rank / sr.total) * 100 : null;
    const topPctText = topVal == null ? '' : `Top ${topVal < 0.1 ? '<0.1' : topVal.toFixed(1)}%`;
    ctx.fillStyle = '#c3c2b7';
    ctx.font = '18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(`· Hạng #${sr.rank.toLocaleString()} (${topPctText} server)`, 60 + rankWidth + 14, 185);
  }

  // Titles / Badges
  const matches = filtered();
  const groups = core.aggregate(matches);
  const titles = core.computePlayerTitles(matches, groups, profile, t);
  const { streak } = core.recentFormAndStreak(matches);

  let badgeX = 60;
  if (streak && streak.count >= 2) {
    const sText = streak.type === 'win' ? `👑 Chuỗi ${streak.count} Top 1` : streak.type === 'top4' ? `🔥 Chuỗi ${streak.count} Top 4` : `🧊 Chuỗi ${streak.count} Bot 4`;
    ctx.fillStyle = streak.type === 'bot4' ? '#3987e5' : '#d95926';
    ctx.font = 'bold 15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(sText, badgeX, 225);
    badgeX += ctx.measureText(sText).width + 25;
  }
  for (const tItem of titles.slice(0, 2)) {
    ctx.fillStyle = '#ffaa00';
    ctx.font = '15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const bText = `${tItem.icon} ${tItem.name}`;
    if (badgeX + ctx.measureText(bText).width > w - 60) break;
    ctx.fillText(bText, badgeX, 225);
    badgeX += ctx.measureText(bText).width + 20;
  }

  // 6 Stat Cards Grid
  const s = core.summarize(matches);
  const dist = core.placementDistribution(matches);
  const playstyleName = t(`playstyle${dist.playstyle[0].toUpperCase()}${dist.playstyle.slice(1)}`);

  const statCards = [
    { label: t('tileGames'), val: `${s.games}` },
    { label: t('tileAvgPlace'), val: `${s.avgPlace.toFixed(2)}` },
    { label: t('tileTop4'), val: `${pct(s.top4Rate)}` },
    { label: t('tileTop1'), val: `${pct(s.winRate)}` },
    { label: t('tileNetLp'), val: `${signed(s.lpNet)} LP` },
    { label: 'Lối chơi / Playstyle', val: playstyleName },
  ];

  const cardW = 340;
  const cardH = 90;
  const startX = 60;
  const startY = 265;
  const gapX = 30;
  const gapY = 20;

  statCards.forEach((card, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = startX + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);

    // Card BG
    ctx.fillStyle = '#1c1b18';
    ctx.strokeStyle = '#2c2c2a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 8);
    ctx.fill();
    ctx.stroke();

    // Card label
    ctx.fillStyle = '#8c8a83';
    ctx.font = '14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(card.label.toUpperCase(), x + 18, y + 32);

    // Card value
    ctx.fillStyle = idx === 4 ? (s.lpNet >= 0 ? '#3987e5' : '#e66767') : '#f0efec';
    ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(card.val, x + 18, y + 68);
  });

  // Top carry units summary at bottom
  const { champions } = core.championAndItemStats(matches, state.lk);
  const top4 = champions.slice(0, 4);
  if (top4.length) {
    ctx.fillStyle = '#8c8a83';
    ctx.font = '14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('TOP TƯỚNG GÁNH (MOST PLAYED CARRIES):', 60, 520);

    // Four equal columns inside the frame, name above stats, so a long row never runs off the card.
    const gap = 24;
    const colW = (w - 120 - 3 * gap) / 4;
    top4.forEach((c, i) => {
      const x = 60 + i * (colW + gap);
      ctx.fillStyle = '#f0efec';
      ctx.font = 'bold 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(fitText(ctx, c.name, colW), x, 546);
      ctx.fillStyle = '#c3c2b7';
      ctx.font = '14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const cStats = `${c.games} trận · Hạng ${c.avgPlace.toFixed(1)}${c.threeStar ? ` · 3⭐x${c.threeStar}` : ''}`;
      ctx.fillText(fitText(ctx, cStats, colW), x, 567);
    });
  }

  // Footer URL
  ctx.fillStyle = '#5c5b57';
  ctx.font = '14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('https://khuongnmdev.github.io/k-tft/', 60, 595);
  ctx.textAlign = 'right';
  ctx.fillText(new Date().toLocaleDateString(), w - 60, 595);
  ctx.textAlign = 'left';
}

// Cuts text with an ellipsis so it fits maxWidth in the context's current font.
function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

// ---------- Tabs & Favorites Setup ----------

function setupTabs() {
  for (const tb of WORKSPACE_TABS) {
    $(`tab-${tb}`)?.addEventListener('click', () => switchTab(tb));
  }
}

function goHome({ pushHistory = true } = {}) {
  stopLiveSync?.();
  stopLiveSync = null;
  showSyncToast(null);

  state.player = null;
  state.set = null;
  state.seasons = new Map();
  state.profile = null;
  state.profileSource = null;
  state.all = [];
  state.selected = null;
  state.matchLimit = PAGE;
  state.patch = 'all';
  state.pendingPatch = null;
  state.pendingTeam = null;
  expandedMatchIds.clear();

  for (const key of Object.keys(charts)) {
    charts[key]?.destroy();
    delete charts[key];
  }

  const playerInput = $('player');
  if (playerInput) {
    playerInput.value = '';
    playerInput.dispatchEvent(new Event('change'));
  }
  const ac = $('autocomplete-dropdown');
  if (ac) ac.hidden = true;
  setStatus(null);

  for (const id of [
    'player-card',
    'placement-section',
    'controls',
    'comps-section',
    'charts',
    'season-rank-section',
    'mastery-section',
    'matches-section',
  ]) {
    const section = $(id);
    if (section) section.hidden = true;
  }

  switchTab('profile');
  renderFavoritesBar();
  updateMetaTags();

  const homeUrl = new URL('./', location.href);
  if (pushHistory) history.pushState({ home: true }, '', homeUrl);
  else history.replaceState({ home: true }, '', homeUrl);

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setupFavoritesBar() {
  const bar = $('favorites-bar');
  const toggleMobileCollapse = () => {
    if (!bar || window.innerWidth > 640) return;
    const nextCollapsed = !bar.classList.contains('is-collapsed-mobile');
    bar.classList.toggle('is-collapsed-mobile', nextCollapsed);
    bar.querySelector('.favorites-head')?.setAttribute('aria-expanded', nextCollapsed ? 'false' : 'true');
    try {
      localStorage.setItem(FAVS_COLLAPSED_KEY, nextCollapsed ? '1' : '0');
    } catch {
      /* ignore */
    }
  };
  bar?.addEventListener('click', (e) => {
    if (e.target.closest('[data-favs-toggle]')) {
      toggleMobileCollapse();
      return;
    }
    const delBtn = e.target.closest('.fav-chip-del');
    if (delBtn) {
      e.stopPropagation();
      const r = delBtn.dataset.delRegion;
      const n = delBtn.dataset.delName;
      const tVal = delBtn.dataset.delTag;
      toggleFavorite({ region: r, name: n, tag: tVal });
      return;
    }

    const chip = e.target.closest('.fav-chip');
    if (chip) {
      const region = chip.dataset.region;
      const name = chip.dataset.name;
      const tag = chip.dataset.tag;
      $('region').value = region;
      $('player').value = `${name}#${tag}`;
      $('player').dispatchEvent(new Event('change'));
      load({ region, name, tag });
    }
  });
}

function init() {
  // Initialize version watermark & badges
  document.querySelectorAll('.app-version').forEach((el) => {
    el.textContent = `v${core.APP_VERSION}`;
  });

  // Setup tabs & favorites
  setupTabs();
  setupFavoritesBar();
  renderFavoritesBar();
  favoritesSyncPromise = syncFavoritesFromServer()
    .then(({ merged }) => {
      if (!merged) return;
      // Avoid unhiding #favorites-bar above an already-painted #player-card mid-load (prevents CLS).
      const favEl = $('favorites-bar');
      const cardVisible = $('player-card') && !$('player-card').hidden;
      if (!state.loading && (!cardVisible || (favEl && !favEl.hidden))) renderFavoritesBar();
      if (state.player) {
        const starBtn = $('btn-favorite');
        if (starBtn) {
          const pinned = isFavorite(state.player);
          starBtn.classList.toggle('pinned', pinned);
          starBtn.innerHTML = icon(pinned ? 'favoriteFilled' : 'favorites');
          starBtn.title = pinned ? t('favoriteRemove') : t('favoriteAdd');
        }
      }
    })
    .catch(() => {});
  setupCompareModal();
  setupShareModal();

  // Language dropdown, UI scale & density toggle
  const uiScaleUi = setupUiScaleToggle();
  const densityUi = setupDensityToggle();
  const langUi = setupLanguageDropdown();
  $('lang-select').value = i18n.getLang();
  $('lang-select').addEventListener('change', async (e) => {
    const newLang = e.target.value;
    i18n.setLang(newLang);
    langUi?.updateUi(newLang);
    applyTranslations();
    densityUi.updateUi();
    uiScaleUi.updateUi();
    hydrateIcons();
    setupMobileAutoHideHeader();

    if (state.set && state.player) {
      try {
        const setData = await getLookup(state.set, i18n.getMetaTftLocale());
        state.lk = core.buildLookups(setData);
        const comps = await getComps(state.set);
        const compsSet = comps?.tft_set ?? comps?.results?.data?.tft_set;
        state.clusters = compsSet === state.set ? core.buildClusters(comps, state.lk) : [];
        state.all = core.processProfile(state.profile, state.lk, state.set);
      } catch (err) {
        console.warn('Reloading localized lookups error:', err);
      }
    }
    metaTools?.onLangChanged();
    renderSeasonOptions();
    // render() draws the loaded player's profile; with none loaded there is nothing to redraw
    // (it used to throw on the null profile).
    if (state.profile) render();
  });

  applyTranslations();
  densityUi.updateUi();
  uiScaleUi.updateUi();
  hydrateIcons();
  setupMobileAutoHideHeader();

  $('region').innerHTML = core.REGIONS.map((r) => `<option value="${r.slug}">${r.label}</option>`).join('');
  $('group-mode').innerHTML = Object.entries(core.GROUP_MODES)
    .map(([k]) => `<option value="${k}">${esc(t(`group${k[0].toUpperCase()}${k.slice(1)}`))}</option>`)
    .join('');
  $('group-mode').value = state.groupMode;

  const playerClear = setupInputClear($('player'), $('player-clear'));
  setupInputClear($('compare-input'), $('compare-input-clear'));
  setupInputClear($('compare-input-2'), $('compare-input-2-clear'));

  document.querySelector('.topbar .brand')?.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    goHome({ pushHistory: true });
    playerClear.sync();
  });

  window.addEventListener('popstate', () => {
    const sp = new URLSearchParams(location.search);
    const id = sp.get('id');
    if (!id) {
      goHome({ pushHistory: false });
      playerClear.sync();
      return;
    }
    const region = sp.get('r') || 'vn';
    const setParam = /^TFTSet\d+(_\d+)?$/.test(sp.get('s') ?? '') ? sp.get('s') : null;
    $('region').value = region;
    $('player').value = id;
    playerClear.sync();
    const parsed = readInput();
    if (parsed) load(parsed, { set: setParam });
  });

  setupAutocomplete({
    inputEl: $('player'),
    dropdownEl: $('autocomplete-dropdown'),
    getRegion: () => $('region').value,
    onSelect: (p) => {
      $('region').value = p.region;
      load(p);
    },
  });

  $('search').addEventListener('submit', (e) => {
    e.preventDefault();
    $('autocomplete-dropdown').hidden = true;
    const p = readInput();
    if (p) load(p);
  });
  $('refresh').addEventListener('click', () => refreshPlayer());

  $('season').addEventListener('change', (e) => {
    if (state.player) load(state.player, { set: e.target.value });
  });
  $('copy-link').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const labelEl = btn.querySelector('[data-i18n="copyLink"]') || btn;
    try {
      await navigator.clipboard.writeText(location.href);
      labelEl.textContent = t('linkCopied');
    } catch {
      labelEl.textContent = t('linkCopyFailed');
    }
    setTimeout(() => (labelEl.textContent = t('copyLink')), 1500);
  });
  $('group-mode').addEventListener('change', (e) => {
    state.groupMode = e.target.value;
    state.selected = null;
    render();
  });
  $('queue').addEventListener('change', (e) => {
    state.queue = e.target.value;
    render();
  });
  $('patch').addEventListener('change', (e) => {
    state.patch = e.target.value;
    render();
  });
  $('min-games').addEventListener('change', (e) => {
    state.minGames = Number(e.target.value);
    render();
  });
  $('controls-toggle')?.addEventListener('click', () => {
    const el = $('controls');
    if (!el) return;
    const open = el.classList.toggle('controls-open');
    const btn = $('controls-toggle');
    btn?.setAttribute('aria-expanded', String(open));
    const lbl = btn?.querySelector('[data-i18n]');
    if (lbl) lbl.textContent = t(open ? 'filtersToggleHide' : 'filtersToggle');
  });
  $('clear-sel').addEventListener('click', () => select(state.selected));

  $('comps-table').tHead.addEventListener('click', (e) => {
    const key = e.target.closest('th')?.dataset.sort;
    if (!key) return;
    state.sort = state.sort.key === key ? { key, asc: !state.sort.asc } : { key, asc: key === 'avgPlace' || key === 'label' };
    renderTable(core.aggregate(filtered()));
    applyRowSelection();
  });
  $('comps-table').tBodies[0].addEventListener('click', (e) => {
    const key = e.target.closest('tr')?.dataset.key;
    if (key) select(key);
  });
  $('comps-cards')?.addEventListener('click', (e) => {
    const key = e.target.closest('.comp-card')?.dataset.key;
    if (key) select(key);
  });
  $('lp-legend').addEventListener('click', (e) => {
    const key = e.target.closest('button')?.dataset.key;
    if (key) select(key);
  });
  $('matches').addEventListener('click', (e) => {
    if (e.target.id === 'more-matches') {
      state.matchLimit += PAGE;
      renderMatches(filtered());
      return;
    }

    const playerLink = e.target.closest('.player-link');
    if (playerLink) {
      e.stopPropagation();
      const name = playerLink.dataset.name;
      const tag = playerLink.dataset.tag;
      if (name && tag) {
        $('player').value = `${name}#${tag}`;
        playerClear.sync();
        load({ region: state.player?.region || 'vn', name, tag });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    const retryBtn = e.target.closest('.btn-retry');
    if (retryBtn) {
      e.stopPropagation();
      const matchId = retryBtn.dataset.retryMatchId;
      const matchItem = retryBtn.closest('.match-item');
      if (matchId && matchItem) retryMatch(matchId, matchItem);
      return;
    }

    const summaryEl = e.target.closest('.match-summary');
    if (summaryEl) {
      const matchItem = summaryEl.closest('.match-item');
      const matchId = matchItem?.dataset.matchId;
      if (matchId) toggleMatch(matchId, matchItem);
    }
  });

  $('matches').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const summaryEl = e.target.closest('.match-summary');
      if (summaryEl && document.activeElement === summaryEl) {
        e.preventDefault();
        const matchItem = summaryEl.closest('.match-item');
        const matchId = matchItem?.dataset.matchId;
        if (matchId) toggleMatch(matchId, matchItem);
      }
    }
  });

  // Initial view: URL (shared link) > last search > default.
  const params = new URLSearchParams(location.search);
  if (params.get('g') in core.GROUP_MODES) state.groupMode = params.get('g');
  if (['1100', 'all'].includes(params.get('q'))) state.queue = params.get('q');
  if (/^\d+$/.test(params.get('min') ?? '')) state.minGames = Number(params.get('min'));
  state.pendingPatch = params.get('p');
  state.pendingTeam = params.get('team');
  if (metaTools) metaTools.applyUrlParams(params);
  else pendingMetaUrlParams = params;
  $('group-mode').value = state.groupMode;
  $('queue').value = state.queue;
  $('min-games').value = String(state.minGames);
  const startTab = params.get('tab');
  if (WORKSPACE_TABS.includes(startTab)) switchTab(startTab);
  const startSet = /^TFTSet\d+(_\d+)?$/.test(params.get('s') ?? '') ? params.get('s') : null;

  let start = params.get('id') ? { region: params.get('r') || 'vn', id: params.get('id') } : null;
  if (!start) {
    try {
      start = JSON.parse(localStorage.getItem('k-tft:last') || 'null');
    } catch {
      start = null;
    }
  }
  start ??= DEFAULT_PLAYER;
  $('region').value = start.region;
  $('player').value = start.id;
  playerClear.sync();
  const p = readInput();
  if (p) load(p, { set: startSet });
}

init();
