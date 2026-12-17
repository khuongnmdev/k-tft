// Compare page: 2 or 3 players' season stats side by side, from ?r1=&id1=&r2=&id2=[&r3=&id3=]&s=&q=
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
  getLookup,
  getComps,
  profileQuery,
  fetchPatch,
  fetchCurrentSet,
  syncCachedPlayer,
  FAVORITES_KEY,
  RECENT_SEARCHES_KEY,
  playerUrl,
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
const $ = (id) => document.getElementById(id);

// First three slots of the player page's palette: high-contrast blue, orange, emerald.
const SIDE = ['#4e9af1', '#f1704e', '#38c996'];
const GRID = '#2c2c2a';
const GRID_STRONG = '#45443f';
const SURFACE = '#1a1a19';
const TEXT2 = '#c3c2b7';
const playerKey = (p) => `${p.region}|${p.name}#${p.tag}`.toLowerCase();

const SECTIONS = ['cmp-sticky-strip', 'cmp-head', 'cmp-head-toggle-wrap', 'cmp-stats-section', 'cmp-charts', 'cmp-common-section', 'cmp-top-section', 'cmp-mastery-section'];

const state = {
  players: [], // [left, right] as { region, name, tag }
  set: null,
  currentSet: null,
  patch: null,
  queue: '1100',
  lk: null,
  mode: 'cluster',
  sides: [], // per player: { player, profile, all }
  lastSides: [],
  lastRows: [],
  headExpanded: false,
  topTab: '0',
  masteryTab: '0',
};

const chartAnimDuration = () => (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 200);

const charts = {};

function setStatus(msg, isError = false) {
  const el = $('status');
  el.hidden = !msg;
  el.textContent = msg ?? '';
  el.classList.toggle('error', isError);
}

function showSections(show) {
  for (const id of SECTIONS) $(id).hidden = !show;
  const shareBtn = $('cmp-share-btn');
  if (shareBtn) shareBtn.disabled = !show;
}

function applyTranslations() {
  document.documentElement.lang = i18n.getLang();
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const key = el.dataset.i18n;
    const translated = t(key);
    if (translated && translated !== key) el.textContent = translated;
  }
  for (const el of document.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh);
  for (const el of document.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of document.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
}

const riotId = (d) => {
  const [name, tag] = (d.profile.summoner?.riot_id ?? `${d.player.name}#${d.player.tag}`).split('#');
  return { name, tag };
};

// ---------- URL ----------

function readUrl() {
  const sp = new URLSearchParams(location.search);
  state.players = [1, 2, 3].map((i) => core.parsePlayerInput(sp.get(`id${i}`) ?? '', sp.get(`r${i}`) || 'vn')).filter(Boolean);
  const s = sp.get('s');
  state.set = /^TFTSet\d+(_\d+)?$/.test(s ?? '') ? s : null;
  if (['1100', 'all'].includes(sp.get('q'))) state.queue = sp.get('q');
}

function syncUrl() {
  const url = new URL(compareUrl(state.players, { set: state.set, queue: state.queue }));
  const lang = new URLSearchParams(location.search).get('lang');
  if (lang) url.searchParams.set('lang', lang);
  history.replaceState(null, '', url);
}

// ---------- loading ----------

// An error whose message is already written for the reader, shown without the "error loading" prefix.
const userError = (msg) => Object.assign(new Error(msg), { userFacing: true });

async function load() {
  const names = state.players.map((p) => `${p.name}#${p.tag}`).join(' vs ');
  const skel = $('cmp-skeleton');
  if (skel && !state.sides.length) skel.hidden = false;
  if (!state.patch) {
    const pInfo = await fetchPatch();
    state.patch = pInfo?.patch ?? null;
  }
  state.currentSet ??= await fetchCurrentSet();
  const wanted = state.set ?? state.currentSet;
  setStatus(skel && !skel.hidden ? null : t('cmpLoading', { season: wanted ? `${core.setLabel(wanted)} ` : '', names }));
  $('season').disabled = true;

  try {
    if (window.innerWidth > 768) ensureChartJs().catch(() => {});
    const profilePromises = state.players.map((p) =>
      api(`/api/profile?${profileQuery(p)}${wanted ? `&set=${wanted}` : ''}`),
    );
    const lookupPromise = wanted ? getLookup(wanted) : null;
    const compsPromise = wanted ? getComps(wanted) : null;

    const results = await Promise.allSettled(profilePromises);
    const failed = results.findIndex((r) => r.status === 'rejected');
    if (failed >= 0) {
      const err = results[failed].reason;
      const p = state.players[failed];
      throw err.status === 404 ? userError(t('cmpNotFound', { name: p.name, tag: p.tag })) : err;
    }
    const profiles = results.map((r) => r.value);
    const set = wanted ?? profiles[0].matches?.[0]?.tft_set ?? null;
    if (!set) throw userError(t('determiningSeasonError'));

    const [setData, comps] =
      wanted && lookupPromise && compsPromise
        ? await Promise.all([lookupPromise, compsPromise])
        : await Promise.all([getLookup(set), getComps(set)]);
    state.lk = core.buildLookups(setData);
    const compsSet = comps?.tft_set ?? comps?.results?.data?.tft_set;
    const clusters = compsSet === set ? core.buildClusters(comps, state.lk) : [];
    // MetaTFT keeps comp clusters only for recent sets; older ones fall back to trait + carry.
    state.mode = clusters.length ? 'cluster' : 'traitCarry';
    state.set = set;
    state.clusters = clusters;
    state.sides = profiles.map((profile, i) => {
      syncCachedPlayer(state.players[i], profile, { loadedSet: set, currentSet: state.currentSet });
      const all = core.processProfile(profile, state.lk, set);
      core.classify(all, state.mode, clusters, t);
      return { player: state.players[i], profile, all, profileSource: getResponseMeta(profile)?.source ?? null };
    });

    renderSeasonOptions();
    if ($('cmp-skeleton')) $('cmp-skeleton').hidden = true;
    setStatus(null);
    render();
    startCompareLiveSync(profiles);
  } catch (err) {
    console.error(err);
    if ($('cmp-skeleton')) $('cmp-skeleton').hidden = true;
    showSections(false);
    setStatus(err.userFacing ? err.message : t('loadError', { msg: err.message }), true);
  }
  $('season').disabled = false;
}

let stopCompareSyncs = [];
let cmpToastTimer = null;

function showCmpSyncToast(msg, mode = 'syncing') {
  let el = document.getElementById('sync-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'sync-toast';
    el.className = 'sync-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  clearTimeout(cmpToastTimer);
  if (!msg) {
    el.classList.remove('show');
    return;
  }
  el.className = `sync-toast show is-${mode}`;
  el.innerHTML = `<span class="sync-dot"></span><span>${esc(msg)}</span>`;
  if (mode === 'updated') {
    cmpToastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }
}

async function applyCompareSideUpdate(player, { broadcast = false, revision = null } = {}) {
  const idx = state.players.findIndex((p) => playerKey(p) === playerKey(player));
  if (idx < 0 || !state.sides[idx] || !state.lk) return;
  try {
    const profile = await api(`/api/profile?${profileQuery(player)}${state.set ? `&set=${state.set}` : ''}`);
    const curIdx = state.players.findIndex((p) => playerKey(p) === playerKey(player));
    if (curIdx < 0) return;
    syncCachedPlayer(player, profile, { loadedSet: state.set, currentSet: state.currentSet });
    const all = core.processProfile(profile, state.lk, state.set);
    core.classify(all, state.mode, state.clusters ?? [], t);
    state.sides[curIdx] = { player: state.players[curIdx], profile, all, profileSource: getResponseMeta(profile)?.source ?? null };
    renderSeasonOptions();
    render();
    showCmpSyncToast(t('liveUpdated'), 'updated');
    if (broadcast) broadcastProfileUpdate(player, state.set, revision);
  } catch {
    showCmpSyncToast(null);
  }
}

function startCompareLiveSync(profiles) {
  for (const stop of stopCompareSyncs) stop();
  stopCompareSyncs = [];
  let activeCount = 0;
  profiles.forEach((profile, i) => {
    const meta = getResponseMeta(profile);
    if (meta?.source !== 'remote' || meta.syncStatus !== 'syncing') return;
    const p = state.players[i];
    if (!p) return;
    activeCount++;
    showCmpSyncToast(t('liveSyncing'), 'syncing');
    const doneOne = () => {
      activeCount = Math.max(0, activeCount - 1);
      if (activeCount === 0) showCmpSyncToast(null);
    };
    const stop = subscribeProfileSync(p, {
      onSyncing: () => showCmpSyncToast(t('liveSyncing'), 'syncing'),
      onUpdated: (ev) => {
        activeCount = Math.max(0, activeCount - 1);
        applyCompareSideUpdate(p, { broadcast: true, revision: ev?.revision });
      },
      onDone: doneOne,
    });
    stopCompareSyncs.push(stop);
  });
}

onPwaProfileUpdate(({ player, revision }) => {
  applyCompareSideUpdate(player, { broadcast: false, revision });
});

function renderSeasonOptions() {
  const sets = new Set([state.set, state.currentSet].filter(Boolean));
  for (const d of state.sides) for (const s of Object.keys(d.profile.rating_history ?? {})) sets.add(s);
  const cur = i18n.getLang() === 'vi' ? 'mùa này' : 'current';
  $('season').innerHTML = [...sets]
    .filter((s) => /^TFTSet\d+(_\d+)?$/.test(s))
    .sort((x, y) => core.setOrder(y) - core.setOrder(x))
    .map((s) => `<option value="${s}">${esc(core.setLabel(s))}${s === state.currentSet ? ` (${cur})` : ''}</option>`)
    .join('');
  $('season').value = state.set;
}

// ---------- derived data ----------

function sideData(d) {
  const matches = d.all.filter((m) => state.queue === 'all' || m.queue === Number(state.queue));
  const avg = (f) => {
    const vals = matches.map(f).filter((v) => v != null);
    return vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null;
  };
  const sr = d.profile.server_rank;
  const groups = core.aggregate(matches).sort((x, y) => y.games - x.games);
  return {
    ...d,
    ...riotId(d),
    matches,
    groups,
    s: core.summarize(matches),
    dist: core.placementDistribution(matches),
    ...core.recentFormAndStreak(matches),
    ranked: d.profile.ranked ?? {},
    lpGames: matches.filter((m) => m.lpDelta != null).length,
    serverRank: sr?.rank ?? null,
    topPct: sr?.rank && sr?.total ? (sr.rank / sr.total) * 100 : null,
    avgLevel: avg((m) => m.level),
    avgRound: avg((m) => m.lastRound),
    mastery: core.championAndItemStats(matches, state.lk),
  };
}

const topText = (v) => `Top ${v < 0.01 ? '<0.01' : v < 0.1 ? '<0.1' : v.toFixed(1)}%`;

// `better` says which direction wins the row; rows without it are shown but not scored.
const STATS = [
  { key: 'compareRank', get: (d) => d.ranked.rating_numeric, fmt: (v, d) => esc(d.ranked.rating_text ?? t('unranked')), better: 'high' },
  { key: 'cmpPeak', get: (d) => d.ranked.peak_rating_numeric, fmt: (v, d) => esc(d.ranked.peak_rating ?? '—'), better: 'high' },
  {
    key: 'cmpServerRank',
    get: (d) => d.topPct,
    fmt: (v, d) => (d.serverRank ? `#${d.serverRank.toLocaleString(i18n.getLang() === 'vi' ? 'vi-VN' : 'en-US')} · ${topText(v)}` : '—'),
    better: 'low',
  },
  { key: 'cmpSeasonGames', get: (d) => d.ranked.num_games, fmt: (v) => v ?? '—' },
  { key: 'tileGames', get: (d) => d.s.games, fmt: (v) => v },
  { key: 'compareAvgPlace', get: (d) => d.s.avgPlace, fmt: (v) => num(v), better: 'low' },
  { key: 'compareTop4Rate', get: (d) => d.s.top4Rate, fmt: (v) => pct(v), better: 'high' },
  { key: 'compareWinRate', get: (d) => d.s.winRate, fmt: (v) => pct(v), better: 'high' },
  { key: 'cmpEighthRate', get: (d) => (d.dist.total ? d.dist.counts[7] / d.dist.total : null), fmt: (v) => pct(v), better: 'low' },
  { key: 'compareNetLp', get: (d) => (d.lpGames ? d.s.lpNet : null), fmt: (v) => signed(v), better: 'high' },
  { key: 'tileLpPerGame', get: (d) => (d.lpGames ? d.s.lpNet / d.lpGames : null), fmt: (v) => signed(v, 1), better: 'high' },
  { key: 'cmpLast10', get: (d) => d.last10?.avgPlace ?? null, fmt: (v) => num(v), better: 'low' },
  { key: 'cmpAvgLevel', get: (d) => d.avgLevel, fmt: (v) => num(v), better: 'high' },
  { key: 'cmpAvgRound', get: (d) => d.avgRound, fmt: (v) => (v == null ? '—' : core.formatRound(Math.round(v))), better: 'high' },
  { key: 'tileNumComps', get: (d) => d.groups.length, fmt: (v) => v },
];

function statRows(sides) {
  return STATS.map((st) => {
    const vals = sides.map(st.get);
    const valid = vals.map((v, i) => ({ v, i })).filter((x) => x.v != null);
    let winners = [];
    if (st.better && valid.length >= 2) {
      const bestVal = st.better === 'high' ? Math.max(...valid.map((x) => x.v)) : Math.min(...valid.map((x) => x.v));
      if (!valid.every((x) => x.v === bestVal)) {
        winners = valid.filter((x) => x.v === bestVal).map((x) => x.i);
      }
    }
    return { ...st, vals, winners, text: sides.map((d, i) => st.fmt(vals[i], d)) };
  });
}

// ---------- render ----------

function render() {
  const sides = state.sides.map(sideData);
  const rows = statRows(sides);
  state.lastSides = sides;
  state.lastRows = rows;
  const addBtn = $('add-player');
  if (addBtn) addBtn.hidden = state.players.length >= 3;
  renderHead(sides, rows);
  renderStats(sides, rows);
  renderSeasonRankChart(sides);
  renderLpChart(sides);
  renderPlaceChart(sides);
  renderCommon(sides);
  renderTop(sides);
  renderMastery(sides);
  showSections(true);
  updateMeta(sides);
  syncUrl();
}

function updateMeta(sides) {
  const names = sides.map((d) => `${d.name}#${d.tag}`).join(' vs ');
  document.title = t('cmpPageTitle', { names });
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('cmpPageDesc', { names, season: core.setLabel(state.set) }));
}

function playerCardHtml(d, i, wins, scored, removable) {
  const tier = core.getRankTier(d.ranked.rating_text, d.ranked.rating_numeric);
  const icon = d.profile.summoner?.profile_icon_id ?? 29;
  const queueLabel = state.queue === 'all' ? t('queueAll') : t('queueRanked');
  const link = playerUrl(d.player, state.set === state.currentSet ? null : state.set);

  let streakHtml = '';
  if (d.streak && d.streak.count >= 2) {
    const sKey = d.streak.type === 'win' ? 'streakWin' : d.streak.type === 'top4' ? 'streakTop4' : 'streakBot4';
    streakHtml = `<span class="streak-badge streak-${d.streak.type}">${t(sKey, { n: d.streak.count })}</span>`;
  }
  let formHtml = '';
  if (d.last10 && d.last10.games >= 5) {
    const fKey = d.last10.trend === 'hot' ? 'formHot' : d.last10.trend === 'cold' ? 'formCold' : 'formSteady';
    formHtml = `<span class="form-pill trend-${d.last10.trend}" title="${t('formLast10')}">${t(fKey, { avg: d.last10.avgPlace.toFixed(1) })}</span>`;
  }
  const dbHistoryHtml =
    d.profileSource === 'remote' && d.all.length > 0
      ? `<span class="db-history-pill" title="${esc(t('dbHistoryTooltip', { n: d.all.length }))}"><span class="db-dot"></span>${esc(t('dbHistoryBadge', { n: d.all.length }))}</span>`
      : '';

  const psKey = `playstyle${d.dist.playstyle[0].toUpperCase()}${d.dist.playstyle.slice(1)}`;
  const playstyleHtml = d.dist.total
    ? `<div class="playstyle-pill playstyle-${d.dist.playstyle}" title="${esc(t(`${psKey}Desc`))}">
        <span class="ps-icon">${PLAYSTYLE_ICONS[d.dist.playstyle] ?? PLAYSTYLE_ICONS.balanced}</span>
        <div class="ps-text">
          <div class="ps-name">${esc(t(psKey))}</div>
          <div class="ps-sub">${t('cmpPlaystyle')}</div>
        </div>
      </div>`
    : '';

  const titles = core.computePlayerTitles(d.matches, d.groups, d.profile, t);
  const titlesHtml = `<div class="player-titles">${titles
    .map(
      (x) =>
        `<span class="title-badge ${x.type}" title="${esc(x.desc)}"><span class="title-icon">${x.icon}</span><span class="title-name">${esc(x.name)}</span></span>`,
    )
    .join('')}</div>`;

  const removeBtn = removable
    ? `<button type="button" class="cmp-remove-btn" data-remove-idx="${i}" title="${esc(t('cmpRemovePlayer'))}" aria-label="${esc(t('cmpRemovePlayer'))}">✕</button>`
    : '';

  return `
    <article class="card cmp-player" style="--side:${SIDE[i]}">
      ${removeBtn}
      <div class="cmp-player-top">
        <img class="cmp-avatar" src="https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/profile-icons/${icon}.jpg" onerror="this.onerror=null;this.src='favicon.svg'" alt="">
        <div class="player-id">
          <h1><a href="${esc(link)}">${esc(d.name)} <small>#${esc(d.tag)}</small></a></h1>
          <div class="player-rank-row">
            <div class="rank tier-${tier}"><span class="rank-dot"></span><span class="rank-name">${esc(d.ranked.rating_text ?? t('unranked'))}</span></div>
            ${streakHtml}
            ${formHtml}
            ${dbHistoryHtml}
          </div>
          <div class="sub">${esc(core.regionToLabel(d.player.region))} · ${t('cmpGamesShown', { n: d.s.games, queue: queueLabel })}</div>
          <div class="cmp-mobile-score">${wins}/${scored}</div>
        </div>
      </div>
      <div class="cmp-player-meta">
        ${playstyleHtml}
        <span class="cmp-score-line">${t('cmpScore', { n: wins, total: scored })}</span>
      </div>
      ${titlesHtml}
    </article>`;
}

function renderHead(sides, rows) {
  const scored = rows.filter((r) => r.winners.length > 0).length;
  const wins = sides.map((_, i) => rows.filter((r) => r.winners.includes(i)).length);
  const headEl = $('cmp-head');
  const isThree = sides.length >= 3;
  headEl.classList.toggle('cmp-head-3', isThree);
  headEl.classList.toggle('expanded', state.headExpanded);
  if (isThree) {
    headEl.innerHTML = sides.map((d, i) => playerCardHtml(d, i, wins[i], scored, true)).join('');
  } else {
    headEl.innerHTML = `
      ${playerCardHtml(sides[0], 0, wins[0], scored, false)}
      <div class="cmp-vs">
        <span class="cmp-vs-label">${t('compareVs')}</span>
        <span class="cmp-vs-score"><span style="color:${SIDE[0]}">${wins[0]}</span> – <span style="color:${SIDE[1]}">${wins[1]}</span></span>
      </div>
      ${playerCardHtml(sides[1], 1, wins[1], scored, false)}`;
  }

  const stripEl = $('cmp-sticky-strip');
  if (stripEl) {
    stripEl.className = `cmp-sticky-strip cmp-sticky-${sides.length}`;
    stripEl.innerHTML = sides
      .map(
        (d, i) => `
        <div class="cmp-sticky-item" style="--side:${SIDE[i]}">
          <span class="dot" style="background:${SIDE[i]}"></span>
          <span class="cmp-sticky-name">${esc(d.name)}</span>
          <span class="cmp-sticky-score">${wins[i]}/${scored}</span>
        </div>`,
      )
      .join('');
  }

  const toggleBtn = $('cmp-head-toggle');
  if (toggleBtn) {
    toggleBtn.textContent = t(state.headExpanded ? 'cmpHideDetails' : 'cmpShowDetails');
    toggleBtn.setAttribute('aria-expanded', String(state.headExpanded));
  }
}

const STAT_ICONS = {
  cmpRank: 'rank',
  cmpPeak: 'trophy',
  cmpServerRank: 'serverRank',
  cmpSeasonGames: 'games',
  cmpWinrate: 'winrate',
  cmpTop4: 'top4',
  cmpAvgPlace: 'avgPlace',
  cmpLpNet: 'lp',
  cmpLpPerGame: 'lpClimb',
  cmpEighth: 'eighthRate',
  cmpAvgLevel: 'level',
  cmpAvgRound: 'round',
};

function renderStats(sides, rows) {
  const cls = (r, i) => (!r.winners.length ? '' : r.winners.includes(i) ? 'better' : 'worse');
  const statLabel = (r) => `<span class="stat-icon">${icon(STAT_ICONS[r.key] ?? 'stats')}</span><span>${esc(t(r.key))}</span>`;
  if (sides.length >= 3) {
    const header = `
      <div class="cmp-row cmp-row-3 cmp-row-head">
        <div class="cmp-label">${esc(t('cmpStatCol'))}</div>
        ${sides.map((d, i) => `<div class="cmp-val-head"><span class="dot" style="background:${SIDE[i]};display:inline-block"></span> ${esc(d.name)}</div>`).join('')}
      </div>`;
    $('cmp-stats').innerHTML =
      header +
      rows
        .map(
          (r) => `
        <div class="cmp-row cmp-row-3">
          <div class="cmp-label">${statLabel(r)}</div>
          ${sides.map((_, i) => `<div class="cmp-val ${cls(r, i)}">${r.text[i]}</div>`).join('')}
        </div>`,
        )
        .join('');
    return;
  }
  $('cmp-stats').innerHTML = rows
    .map(
      (r) => `
      <div class="cmp-row">
        <div class="cmp-val ${cls(r, 0)}">${r.text[0]}</div>
        <div class="cmp-label">${statLabel(r)}</div>
        <div class="cmp-val ${cls(r, 1)}">${r.text[1]}</div>
      </div>`,
    )
    .join('');
}

// ---------- charts ----------

function legendHtml(sides) {
  return sides
    .map((d, i) => `<span class="cmp-legend-item"><span class="dot" style="background:${SIDE[i]}"></span>${esc(d.name)}<span class="muted">#${esc(d.tag)}</span></span>`)
    .join('');
}

const tooltipStyle = {
  backgroundColor: '#2a2a28',
  borderColor: '#3a3a37',
  borderWidth: 1,
  titleColor: '#f0efec',
  bodyColor: TEXT2,
  padding: 10,
  cornerRadius: 6,
  boxPadding: 4,
};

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
          if (config.options && config.options.animation === undefined) config.options.animation = false;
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

function renderSeasonRankChart(sides) {
  const card = $('cmp-season-rank-card');
  const histories = sides.map((d) => core.extractSeasonHistory(d.profile, state.set));
  const timeline = core.buildSeasonTimeline(histories, state.currentSet ?? state.set);
  if (!timeline.length) {
    if (card) card.hidden = true;
    charts['season-rank-chart']?.destroy();
    delete charts['season-rank-chart'];
    return;
  }
  if (card) card.hidden = false;
  $('season-rank-legend').innerHTML = legendHtml(sides);

  const maps = histories.map((list) => new Map(list.map((h) => [h.set, h])));
  const allYs = histories.flat().map((h) => h.ratingNumeric);
  const yMin = allYs.length ? Math.max(0, Math.floor((Math.min(...allYs) - 100) / 400) * 400) : 0;
  const yMax = allYs.length ? Math.ceil((Math.max(...allYs) + 100) / 400) * 400 : 2800;
  const stepSize = yMax - yMin <= 1200 ? 100 : yMax - yMin <= 2000 ? 200 : 400;

  draw('season-rank-chart', {
    type: 'line',
    data: {
      labels: timeline.map(core.setLabel),
      datasets: sides.map((d, i) => ({
        label: d.name,
        data: timeline.map((s) => maps[i].get(s)?.ratingNumeric ?? null),
        borderColor: SIDE[i],
        backgroundColor: SIDE[i],
        borderWidth: 2.5,
        tension: 0.15,
        spanGaps: true,
        segment: {
          borderDash: (ctx) => (ctx.p0.skip || ctx.p1.skip ? [5, 5] : undefined),
        },
        pointRadius: (c) => (maps[i].has(timeline[c.dataIndex]) ? 4.5 : 0),
        pointHoverRadius: 7,
        pointBorderColor: SURFACE,
        pointBorderWidth: 1.5,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: chartAnimDuration() },
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          grid: { display: false },
          ticks: { autoSkip: window.innerWidth <= 640, maxRotation: 45, minRotation: 0 },
        },
        y: {
          min: yMin,
          max: yMax,
          ticks: { stepSize, callback: (v) => core.ratingTickLabel(v) },
          grid: { color: (c) => (c.tick.value % 400 === 0 ? GRID_STRONG : GRID) },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...tooltipStyle,
          filter: (item) => item.raw != null,
          callbacks: {
            title: (items) => core.setLabel(timeline[items[0].dataIndex]),
            label: (item) => {
              const h = maps[item.datasetIndex].get(timeline[item.dataIndex]);
              if (!h) return '';
              const extra = h.games != null ? ` (${t('seasonRankTooltipGames', { n: h.games })})` : '';
              return ` ${item.dataset.label}: ${h.ratingText}${extra}`;
            },
          },
        },
      },
    },
  });
}

function renderLpChart(sides) {
  $('lp-legend').innerHTML = legendHtml(sides);
  const series = sides.map((d) =>
    d.matches.filter((m) => m.queue === core.RANKED_QUEUE && m.lpAfter != null).map((m) => ({ x: m.gameNo, y: m.lpAfter, m })),
  );
  const ys = series.flat().map((p) => p.y);
  const yMin = ys.length ? Math.floor((Math.min(...ys) - 20) / 100) * 100 : 0;
  const yMax = ys.length ? Math.ceil((Math.max(...ys) + 20) / 100) * 100 : 400;

  draw('lp-chart', {
    type: 'line',
    data: {
      datasets: series.map((pts, i) => ({
        label: sides[i].name,
        data: pts,
        parsing: false,
        borderColor: SIDE[i],
        backgroundColor: SIDE[i],
        borderWidth: 2,
        tension: 0,
        pointRadius: 2.5,
        pointHoverRadius: 6,
        pointBorderColor: SURFACE,
        pointBorderWidth: 1,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: chartAnimDuration() },
      interaction: { mode: 'nearest', intersect: false },
      scales: {
        x: { type: 'linear', title: { display: true, text: t('lpAxisX'), color: '#8e8d86' }, ticks: { precision: 0 }, grid: { display: false } },
        y: {
          min: yMin,
          max: yMax,
          ticks: { stepSize: 100, callback: (v) => core.ratingTickLabel(v) },
          grid: { color: (c) => (c.tick.value % 400 === 0 ? GRID_STRONG : GRID) },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...tooltipStyle,
          callbacks: {
            title: (items) => `${items[0].dataset.label} · ${t('tooltipMatch', { gameNo: items[0].raw.m.gameNo, date: new Date(items[0].raw.m.ts).toLocaleDateString() })}`,
            label: (item) => ` ${item.raw.m.compLabel}`,
            afterLabel: (item) => {
              const m = item.raw.m;
              return [t('tooltipPlace', { place: m.placement }), `${core.ratingToText(m.lpAfter)}${m.lpDelta != null ? ` (${signed(m.lpDelta)} LP)` : ''}`];
            },
          },
        },
      },
    },
  });
}

function renderPlaceChart(sides) {
  $('place-legend').innerHTML = legendHtml(sides);
  draw('place-chart', {
    type: 'bar',
    data: {
      labels: [1, 2, 3, 4, 5, 6, 7, 8].map((p) => `#${p}`),
      datasets: sides.map((d, i) => ({
        label: d.name,
        data: d.dist.pcts,
        counts: d.dist.counts,
        backgroundColor: SIDE[i],
        borderRadius: 4,
        maxBarThickness: 36,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: chartAnimDuration() },
      scales: {
        x: { title: { display: true, text: t('placeAxisX'), color: '#8e8d86' }, grid: { display: false } },
        y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...tooltipStyle,
          callbacks: {
            title: (items) => t('placeTooltipTitle', { place: items[0].dataIndex + 1 }),
            label: (item) =>
              ` ${item.dataset.label}: ${t('placeTooltipLabel', { count: item.dataset.counts[item.dataIndex], pct: `${item.raw.toFixed(1)}%` }).trim()}`,
          },
        },
      },
    },
  });
}

// ---------- comps & mastery ----------

function colHead(d, i) {
  return `<div class="cmp-col-head"><span class="dot" style="background:${SIDE[i]}"></span>${esc(d.name)} <span class="muted">#${esc(d.tag)}</span></div>`;
}

function renderCommon(sides) {
  const byKey = sides.map((d) => new Map(d.groups.map((g) => [g.key, g])));
  const allKeys = new Set();
  for (const m of byKey) for (const k of m.keys()) allKeys.add(k);

  const common = [...allKeys]
    .map((k) => {
      const entries = byKey.map((m) => m.get(k) ?? null);
      const played = entries.filter(Boolean);
      if (played.length < 2) return null;
      const totalGames = played.reduce((sum, g) => sum + g.games, 0);
      return { entries, playedCount: played.length, totalGames, sample: played[0] };
    })
    .filter(Boolean)
    .sort((a, b) => b.playedCount - a.playedCount || b.totalGames - a.totalGames)
    .slice(0, 12);

  const mode = `${t('groupByLabel')}: ${t(state.mode === 'cluster' ? 'groupCluster' : 'groupTraitCarry')}`;
  $('cmp-common-hint').textContent = t('cmpCommonHint', { mode });
  if (!common.length) {
    $('cmp-common').innerHTML = `<p class="muted">${t('cmpNoCommon')}</p>`;
    return;
  }

  const bestOf = (vals, lowWins) => {
    const valid = vals.filter((v) => v != null);
    if (valid.length < 2) return null;
    const best = lowWins ? Math.min(...valid) : Math.max(...valid);
    return valid.every((v) => v === best) ? null : best;
  };

  const cells = (g, bestAvg, bestTop4) => {
    if (!g) {
      return `<td class="cmp-side-start muted">—</td><td class="muted">—</td><td class="muted">—</td><td class="muted">—</td>`;
    }
    return `
        <td class="cmp-side-start">${g.games}</td>
        <td class="${bestAvg != null && g.avgPlace === bestAvg ? 'cmp-win' : ''}">${num(g.avgPlace)}</td>
        <td class="${bestTop4 != null && g.top4Rate === bestTop4 ? 'cmp-win' : ''}">${pct(g.top4Rate)}</td>
        <td class="${signCls(g.lpGames ? g.lpNet : null)}">${g.lpGames ? signed(g.lpNet) : '—'}</td>`;
  };
  const sub = `<th>${t('thGames')}</th><th>${t('thAvgPlace')}</th><th>${t('thTop4')}</th><th>${t('thLpNet')}</th>`;

  const cardCols = (entries, bestAvg, bestTop4) =>
    entries
      .map((g, i) => {
        if (!g) {
          return `<div class="cmp-common-pcol is-empty" style="--side:${SIDE[i]}"><div class="cmp-common-pname"><span class="dot" style="background:${SIDE[i]}"></span>${esc(sides[i].name)}</div><div class="cmp-common-dash">—</div></div>`;
        }
        return `
          <div class="cmp-common-pcol" style="--side:${SIDE[i]}">
            <div class="cmp-common-pname"><span class="dot" style="background:${SIDE[i]}"></span>${esc(sides[i].name)}</div>
            <div class="cmp-common-pstat ${bestAvg != null && g.avgPlace === bestAvg ? 'cmp-win' : ''}"><span>${t('thAvgPlace')}</span><strong>${num(g.avgPlace)}</strong></div>
            <div class="cmp-common-pstat ${bestTop4 != null && g.top4Rate === bestTop4 ? 'cmp-win' : ''}"><span>${t('thTop4')}</span><strong>${pct(g.top4Rate)}</strong></div>
            <div class="cmp-common-pfoot"><span>${g.games} ${t('thGames').toLowerCase()}</span><span class="${signCls(g.lpGames ? g.lpNet : null)}">${g.lpGames ? `${signed(g.lpNet)} LP` : '—'}</span></div>
          </div>`;
      })
      .join('');

  $('cmp-common').innerHTML = `
    <table class="cmp-table cmp-desktop-only">
      <thead>
        <tr>
          <th class="left" rowspan="2">${t('thComp')}</th>
          ${sides.map((d, i) => `<th colspan="4" class="cmp-side-start"><span class="dot" style="background:${SIDE[i]};display:inline-block"></span> ${esc(d.name)}</th>`).join('')}
        </tr>
        <tr>${sides.map(() => sub).join('')}</tr>
      </thead>
      <tbody>
        ${common
          .map(({ entries, sample }) => {
            const bestAvg = bestOf(entries.map((g) => g?.avgPlace ?? null), true);
            const bestTop4 = bestOf(entries.map((g) => g?.top4Rate ?? null), false);
            return `
        <tr>
          <td class="left"><div class="comp-cell"><div class="comp-name">${esc(sample.label)}</div><div class="units">${unitsHtml(sample.coreUnits)}</div></div></td>
          ${entries.map((g) => cells(g, bestAvg, bestTop4)).join('')}
        </tr>`;
          })
          .join('')}
      </tbody>
    </table>
    <div class="cmp-common-cards cmp-mobile-only">
      ${common
        .map(({ entries, sample }) => {
          const bestAvg = bestOf(entries.map((g) => g?.avgPlace ?? null), true);
          const bestTop4 = bestOf(entries.map((g) => g?.top4Rate ?? null), false);
          return `
        <div class="cmp-common-card">
          <div class="cmp-common-card-head">
            <div class="comp-name">${esc(sample.label)}</div>
            <div class="units">${unitsHtml(sample.coreUnits)}</div>
          </div>
          <div class="cmp-common-grid cmp-common-grid-${sides.length}">
            ${cardCols(entries, bestAvg, bestTop4)}
          </div>
        </div>`;
        })
        .join('')}
    </div>`;
}

function renderSegTabs(containerId, sides, activeVal) {
  const el = $(containerId);
  if (!el) return;
  const active = activeVal !== 'all' && Number(activeVal) >= sides.length ? '0' : activeVal;
  el.innerHTML =
    sides
      .map(
        (d, i) =>
          `<button type="button" class="cmp-seg-tab${active === String(i) ? ' active' : ''}" data-tab="${i}" role="tab" aria-selected="${active === String(i)}"><span class="dot" style="background:${SIDE[i]}"></span><span>${esc(d.name)}</span></button>`,
      )
      .join('') +
    `<button type="button" class="cmp-seg-tab${active === 'all' ? ' active' : ''}" data-tab="all" role="tab" aria-selected="${active === 'all'}">${esc(t('cmpTabAll'))}</button>`;
}

function applySegTab(gridId, tabVal) {
  const grid = $(gridId);
  if (!grid) return;
  grid.querySelectorAll(':scope > .cmp-col').forEach((col, i) => {
    col.classList.toggle('is-tab-hidden', tabVal !== 'all' && String(i) !== tabVal);
  });
}

function renderTop(sides) {
  const el = $('cmp-top');
  el.classList.toggle('cmp-columns-3', sides.length >= 3);
  if (state.topTab !== 'all' && Number(state.topTab) >= sides.length) state.topTab = '0';
  renderSegTabs('cmp-top-tabs', sides, state.topTab);
  el.innerHTML = sides
    .map(
      (d, i) => `
      <div class="cmp-col">
        ${colHead(d, i)}
        ${
          d.groups.length
            ? d.groups
                .slice(0, 6)
                .map(
                  (g) => `
          <div class="cmp-comp">
            <div class="comp-name">${esc(g.label)}</div>
            <div class="units">${unitsHtml(g.coreUnits)}</div>
            <div class="cmp-comp-stats">
              <span>${t('masteryGames', { n: g.games })}</span>
              <span>${t('thAvgPlace')} <strong>${num(g.avgPlace)}</strong></span>
              <span>${t('thTop4')} <strong>${pct(g.top4Rate)}</strong></span>
              <span class="${signCls(g.lpGames ? g.lpNet : null)}">${g.lpGames ? `${signed(g.lpNet)} LP` : '—'}</span>
            </div>
          </div>`,
                )
                .join('')
            : `<p class="muted">${t('noMatches')}</p>`
        }
      </div>`,
    )
    .join('');
  applySegTab('cmp-top', state.topTab);
}

function renderMastery(sides) {
  const el = $('cmp-mastery');
  el.classList.toggle('cmp-columns-3', sides.length >= 3);
  if (state.masteryTab !== 'all' && Number(state.masteryTab) >= sides.length) state.masteryTab = '0';
  renderSegTabs('cmp-mastery-tabs', sides, state.masteryTab);
  el.innerHTML = sides
    .map(
      (d, i) => `
      <div class="cmp-col">
        ${colHead(d, i)}
        <div class="mastery-col">
          <h3><span class="sec-icon" data-icon="champions">${icon('champions')}</span><span>${t('masteryChamps')}</span></h3>
          <div class="mastery-list">${d.mastery.champions.slice(0, 5).map(masteryChampHtml).join('') || `<div class="muted">${t('noMatches')}</div>`}</div>
        </div>
        <div class="mastery-col">
          <h3><span class="sec-icon" data-icon="items">${icon('items')}</span><span>${t('masteryItems')}</span></h3>
          <div class="mastery-list">${d.mastery.items.slice(0, 5).map(masteryItemHtml).join('') || `<div class="muted">${t('noMatches')}</div>`}</div>
        </div>
      </div>`,
    )
    .join('');
  applySegTab('cmp-mastery', state.masteryTab);
}

// ---------- Compare Share Card (PNG 1200x630) ----------

const SHARE_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const TIER_COLORS = {
  challenger: '#f5b041',
  grandmaster: '#e74c3c',
  master: '#c084fc',
  diamond: '#38bdf8',
  emerald: '#10b981',
  platinum: '#2dd4bf',
  gold: '#facc15',
  silver: '#94a3b8',
  bronze: '#d97706',
  iron: '#78716c',
  unranked: '#8e8d86',
};

function fitText(ctx, text, maxWidth) {
  const str = String(text ?? '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  let s = str;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

function generateCompareShareCanvas(sides, rows) {
  const canvas = $('cmp-share-canvas');
  if (!canvas || !sides.length) return;
  const ctx = canvas.getContext('2d');
  const w = 1200;
  const h = 630;
  canvas.width = w;
  canvas.height = h;

  // Base dark background (#121211 design system)
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, '#121211');
  bgGrad.addColorStop(0.5, '#171715');
  bgGrad.addColorStop(1, '#10100f');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle player-colored ambient radial glows
  const glowCoords =
    sides.length >= 3
      ? [
          [220, 170, 'rgba(78, 154, 241, 0.12)'],
          [600, 260, 'rgba(241, 112, 78, 0.10)'],
          [980, 170, 'rgba(56, 201, 150, 0.11)'],
        ]
      : [
          [280, 180, 'rgba(78, 154, 241, 0.13)'],
          [920, 220, 'rgba(241, 112, 78, 0.11)'],
        ];
  for (const [gx, gy, color] of glowCoords) {
    const rad = ctx.createRadialGradient(gx, gy, 10, gx, gy, 420);
    rad.addColorStop(0, color);
    rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }

  // Outer frame
  ctx.strokeStyle = '#2e2e2b';
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 16, w - 32, h - 32);

  // Brand header
  ctx.fillStyle = '#4e9af1';
  ctx.font = `800 26px ${SHARE_FONT}`;
  ctx.fillText('k-tft', 52, 66);

  const setTxt = state.set ? core.setLabel(state.set).toUpperCase() : '';
  const patchTxt = state.patch && state.set === state.currentSet ? ` · PATCH ${state.patch}` : '';
  const metaHeader = `· COMPARE${setTxt ? ` · ${setTxt}` : ''}${patchTxt} · v${core.APP_VERSION}`;
  ctx.fillStyle = '#8e8d86';
  ctx.font = `600 15px ${SHARE_FONT}`;
  ctx.fillText(metaHeader, 122, 65);

  // Queue + Date on right
  const queueLabel = state.queue === 'all' ? t('queueAll') : t('queueRanked');
  ctx.fillStyle = '#c3c2b7';
  ctx.font = `600 14px ${SHARE_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${queueLabel.toUpperCase()}  ·  ${new Date().toLocaleDateString()}`, w - 52, 65);
  ctx.textAlign = 'left';

  // Compute scored wins and per-metric winners
  const scored = rows.filter((r) => r.winners.length > 0).length;
  const wins = sides.map((_, i) => rows.filter((r) => r.winners.includes(i)).length);
  const rowByKey = new Map(rows.map((r) => [r.key, r]));

  const isWinner = (key, idx) => rowByKey.get(key)?.winners?.includes(idx) ?? false;

  // Player columns layout
  const n = sides.length;
  const padX = 52;
  const gap = n >= 3 ? 22 : 32;
  const colW = (w - padX * 2 - gap * (n - 1)) / n;
  const colY = 96;
  const colH = 472;

  sides.forEach((d, i) => {
    const x = padX + i * (colW + gap);
    const accent = SIDE[i];

    // Column surface (#1a1a19)
    ctx.fillStyle = '#1a1a19';
    ctx.strokeStyle = '#2e2e2b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, colY, colW, colH, 12);
    ctx.fill();
    ctx.stroke();

    // Top accent bar in player's color
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, colY, colW, colH, 12);
    ctx.clip();
    ctx.fillStyle = accent;
    ctx.fillRect(x, colY, colW, 5);
    ctx.restore();

    const innerX = x + 22;
    const innerW = colW - 44;

    // Color dot + Riot ID Name
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(innerX + 6, colY + 34, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f0efec';
    ctx.font = `800 ${n >= 3 ? 22 : 26}px ${SHARE_FONT}`;
    ctx.fillText(fitText(ctx, d.name, innerW - 22), innerX + 20, colY + 42);

    // #Tag + Region + Score badge
    const regionLabel = core.regionToLabel(d.player.region);
    ctx.fillStyle = '#8e8d86';
    ctx.font = `600 14px ${SHARE_FONT}`;
    ctx.fillText(fitText(ctx, `#${d.tag}  ·  ${regionLabel}`, innerW - 88), innerX, colY + 67);

    // Lead score pill on right
    const scoreText = `${wins[i]}/${scored}`;
    ctx.font = `800 13px ${SHARE_FONT}`;
    const pillW = Math.max(54, ctx.measureText(scoreText).width + 20);
    const pillX = x + colW - 22 - pillW;
    const pillY = colY + 51;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, 24, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.textAlign = 'center';
    ctx.fillText(scoreText, pillX + pillW / 2, pillY + 16.5);
    ctx.textAlign = 'left';

    // Rank / LP row
    const rankText = d.ranked.rating_text ?? t('unranked');
    const tier = core.getRankTier(rankText, d.ranked.rating_numeric);
    const tierColor = TIER_COLORS[tier] || '#8e8d86';
    const rankWins = isWinner('compareRank', i);
    ctx.fillStyle = tierColor;
    ctx.font = `700 ${n >= 3 ? 17 : 19}px ${SHARE_FONT}`;
    ctx.fillText(fitText(ctx, `◆ ${rankText}${rankWins ? ' ★' : ''}`, innerW), innerX, colY + 104);

    // Divider
    ctx.strokeStyle = '#2c2c2a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(innerX, colY + 122);
    ctx.lineTo(x + colW - 22, colY + 122);
    ctx.stroke();

    // Key stats rows
    const favComp = d.groups[0]?.label ?? '—';
    const statItems = [
      { label: t('compareAvgPlace'), val: num(d.s.avgPlace), win: isWinner('compareAvgPlace', i) },
      { label: t('compareTop4Rate'), val: pct(d.s.top4Rate), win: isWinner('compareTop4Rate', i) },
      { label: t('compareWinRate'), val: pct(d.s.winRate), win: isWinner('compareWinRate', i) },
      { label: t('compareNetLp'), val: d.lpGames ? `${signed(d.s.lpNet)} LP` : '—', win: isWinner('compareNetLp', i), lp: d.lpGames ? d.s.lpNet : null },
      { label: t('tileGames'), val: `${d.s.games}`, win: false },
      { label: t('compareFavoriteComp'), val: favComp, win: false, isText: true },
    ];

    let rowY = colY + 142;
    const rowH = 50;
    for (const item of statItems) {
      // Subtle highlight box for winning stat
      ctx.fillStyle = item.win ? 'rgba(25, 158, 112, 0.16)' : '#232321';
      ctx.beginPath();
      ctx.roundRect(innerX, rowY, innerW, 42, 8);
      ctx.fill();

      if (item.win) {
        ctx.strokeStyle = 'rgba(37, 201, 145, 0.4)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Label
      ctx.fillStyle = item.win ? '#a7f0d3' : '#8e8d86';
      ctx.font = `600 13px ${SHARE_FONT}`;
      ctx.fillText(fitText(ctx, item.label, innerW * 0.52), innerX + 12, rowY + 25.5);

      // Value
      let valColor = '#f0efec';
      if (item.win) {
        valColor = '#25c991';
      } else if (item.lp != null) {
        valColor = item.lp > 0 ? '#4cc94c' : item.lp < 0 ? '#ef7070' : '#c3c2b7';
      }
      ctx.fillStyle = valColor;
      ctx.font = `${item.isText ? '700 14px' : '800 17px'} ${SHARE_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(fitText(ctx, item.val, innerW * 0.48), innerX + innerW - 12, rowY + 26.5);
      ctx.textAlign = 'left';

      rowY += rowH;
    }
  });

  // Footer
  ctx.fillStyle = '#5c5b57';
  ctx.font = `500 13px ${SHARE_FONT}`;
  ctx.fillText('https://khuongnmdev.github.io/k-tft/', 52, 598);
  ctx.textAlign = 'right';
  ctx.fillText(`k-tft v${core.APP_VERSION}`, w - 52, 598);
  ctx.textAlign = 'left';
}

function setupCompareShareModal() {
  const modal = $('cmp-share-modal');
  const openBtn = $('cmp-share-btn');
  const copyBtn = $('cmp-share-copy-btn');

  openBtn?.addEventListener('click', () => {
    if (!modal || !state.lastSides.length) return;
    modal.showModal();
    generateCompareShareCanvas(state.lastSides, state.lastRows);
  });

  $('cmp-share-close')?.addEventListener('click', () => modal?.close());
  $('cmp-share-dismiss-btn')?.addEventListener('click', () => modal?.close());
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) modal.close();
  });

  $('cmp-share-download-btn')?.addEventListener('click', () => {
    const canvas = $('cmp-share-canvas');
    if (!canvas) return;
    const slug = state.players.map((p) => p.name.replace(/\s+/g, '')).join('-vs-');
    const setPart = state.set ? `-${core.setLabel(state.set).replace(/\s+/g, '')}` : '';
    const link = document.createElement('a');
    link.download = `k-tft-compare-${slug || 'players'}${setPart}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  });

  copyBtn?.addEventListener('click', async () => {
    const canvas = $('cmp-share-canvas');
    if (!canvas) return;
    const labelEl = copyBtn.querySelector('[data-i18n="shareCopy"]') || copyBtn;
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
      labelEl.textContent = t('shareCopyUnsupported');
      setTimeout(() => {
        labelEl.textContent = t('shareCopy');
      }, 2400);
      return;
    }
    try {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('toBlob failed');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      labelEl.textContent = t('shareCopied');
    } catch {
      labelEl.textContent = t('shareCopyUnsupported');
    }
    setTimeout(() => {
      labelEl.textContent = t('shareCopy');
    }, 2200);
  });
}

// ---------- wiring ----------

function readStorageList(key) {
  try {
    const raw = localStorage.getItem(key);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function setupLangDropdown(onLangChange) {
  const btn = $('lang-btn');
  const menu = $('lang-menu');
  const flagEl = $('current-lang-flag');
  const labelEl = $('current-lang-label');
  if (!btn || !menu) return;

  const updateUi = (lang) => {
    const opt = menu.querySelector(`.lang-opt[data-lang="${lang}"]`);
    if (opt) {
      menu.querySelectorAll('.lang-opt').forEach((o) => o.classList.toggle('selected', o === opt));
      const svg = opt.querySelector('svg');
      if (svg && flagEl) flagEl.innerHTML = svg.outerHTML;
      if (labelEl) labelEl.textContent = lang === 'en' ? 'EN' : 'VI';
    }
  };
  updateUi(i18n.getLang());

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  });
  menu.addEventListener('click', (e) => {
    const opt = e.target.closest('.lang-opt');
    if (!opt) return;
    const lang = opt.dataset.lang;
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (lang && lang !== i18n.getLang()) {
      i18n.setLang(lang);
      updateUi(lang);
      applyTranslations();
      onLangChange?.();
      if (state.sides.length) render();
    }
  });
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !e.target.closest('#lang-dropdown')) {
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
  });
}

function init() {
  document.querySelectorAll('.app-version').forEach((el) => {
    el.textContent = `v${core.APP_VERSION}`;
  });
  applyTranslations();
  hydrateIcons();
  setupMobileAutoHideHeader();
  const uiScaleUi = setupUiScaleToggle();
  const densityUi = setupDensityToggle();
  setupLangDropdown(() => {
    densityUi.updateUi();
    uiScaleUi.updateUi();
  });
  setupCompareShareModal();
  readUrl();
  $('queue').value = state.queue;

  $('queue').addEventListener('change', (e) => {
    state.queue = e.target.value;
    if (state.sides.length) render();
  });
  $('season').addEventListener('change', (e) => {
    state.set = e.target.value;
    load();
  });
  $('swap').addEventListener('click', () => {
    if (state.players.length >= 2) {
      state.players.push(state.players.shift());
      if (state.sides.length === state.players.length) {
        state.sides.push(state.sides.shift());
        render();
      }
    }
  });

  // Add 3rd player modal (with Favorites quick-pick, live Autocomplete & safe 404 handling)
  const addModal = $('add-player-modal');
  const addRegion = $('add-player-region');
  const addInput = $('add-player-input');
  const addDropdown = $('add-player-dropdown');
  const addFavs = $('add-player-favs');
  const addStatus = $('add-player-status');
  const addSubmit = $('add-player-submit');
  const addClear = setupInputClear(addInput, $('add-player-clear'));
  let addDebounce = null;
  let addBusy = false;

  if (addRegion) {
    addRegion.innerHTML = core.REGIONS.map((r) => `<option value="${r.slug}">${r.label}</option>`).join('');
    addRegion.value = state.players[0]?.region || 'vn';
  }

  const renderAddFavs = () => {
    if (!addFavs) return;
    const taken = new Set(state.players.map(playerKey));
    const favs = readStorageList(FAVORITES_KEY).filter((f) => f?.name && f?.tag && !taken.has(playerKey(f)));
    if (!favs.length) {
      addFavs.hidden = true;
      return;
    }
    addFavs.hidden = false;
    addFavs.innerHTML = `
      <div class="cmp-fav-picks-label">${esc(t('cmpQuickFavs'))}</div>
      <div class="cmp-fav-picks-list">
        ${favs
          .slice(0, 8)
          .map(
            (f) =>
              `<button type="button" class="cmp-fav-chip" data-region="${esc(f.region)}" data-name="${esc(f.name)}" data-tag="${esc(f.tag)}">+ ${esc(f.name)}<span class="muted">#${esc(f.tag)}</span></button>`,
          )
          .join('')}
      </div>`;
  };

  const renderAddSuggestions = (items, titleText) => {
    if (!addDropdown) return;
    if (!items.length) {
      addDropdown.hidden = true;
      return;
    }
    addDropdown.innerHTML = `
      <div class="ac-header">${esc(titleText)}</div>
      ${items
        .map(
          (x) => `
        <button type="button" class="ac-item" data-region="${esc(x.region)}" data-name="${esc(x.name)}" data-tag="${esc(x.tag)}">
          <div class="ac-main"><span class="ac-name">${esc(x.name)}</span><span class="ac-tag">#${esc(x.tag)}</span></div>
          <div class="ac-meta">${x.rank ? `<span class="ac-rank">${esc(x.rank)}</span>` : ''}<span class="ac-region">${esc(core.regionToLabel(x.region))}</span></div>
        </button>`,
        )
        .join('')}`;
    addDropdown.hidden = false;
  };

  const showLocalSuggestions = () => {
    const taken = new Set(state.players.map(playerKey));
    const seen = new Set();
    const list = [];
    for (const f of readStorageList(FAVORITES_KEY)) {
      if (!f?.name || !f?.tag) continue;
      const k = playerKey(f);
      if (taken.has(k) || seen.has(k)) continue;
      seen.add(k);
      list.push({ region: f.region, name: f.name, tag: f.tag, rank: f.rank || '' });
    }
    for (const r of readStorageList(RECENT_SEARCHES_KEY)) {
      if (!r?.name || !r?.tag) continue;
      const k = playerKey(r);
      if (taken.has(k) || seen.has(k)) continue;
      seen.add(k);
      list.push({ region: r.region, name: r.name, tag: r.tag, rank: r.rating || '' });
    }
    renderAddSuggestions(list.slice(0, 8), t('searchRecentTitle'));
  };

  const searchAddPlayers = async (raw) => {
    const q = raw.trim();
    if (!q) {
      showLocalSuggestions();
      return;
    }
    const [namePart, tagPart] = q.split('#');
    if (!namePart.trim()) return;
    try {
      const res = await api(`/api/search?q=${encodeURIComponent(namePart.trim())}`);
      const rawList = Array.isArray(res) ? res : res?.data || res?.results || [];
      const taken = new Set(state.players.map(playerKey));
      const tagLower = (tagPart || '').trim().toLowerCase();
      const items = rawList
        .map((x) => {
          const riot = x.riot_id || x.summoner_name || '';
          const cut = riot.lastIndexOf('#');
          const name = cut > 0 ? riot.slice(0, cut).trim() : (x.gameName || riot).trim();
          const tag = cut > 0 ? riot.slice(cut + 1).trim() : (x.tagLine || '').trim();
          const region = core.regionToSlug(x.region || x.summoner_region || addRegion?.value || 'vn');
          return { region, name, tag, rank: x.rating_text || x.rank || '' };
        })
        .filter((x) => x.name && x.tag && !taken.has(playerKey(x)) && (!tagLower || x.tag.toLowerCase().includes(tagLower)))
        .slice(0, 8);
      renderAddSuggestions(items, t('searchSuggestedTitle'));
    } catch {
      if (addDropdown) addDropdown.hidden = true;
    }
  };

  const tryAddPlayer = async (p) => {
    if (addBusy) return;
    if (!p) {
      addStatus.hidden = false;
      addStatus.textContent = t('invalidInput');
      return;
    }
    if (state.players.some((x) => playerKey(x) === playerKey(p))) {
      addStatus.hidden = false;
      addStatus.textContent = t('cmpDuplicatePlayer');
      return;
    }
    addBusy = true;
    if (addSubmit) addSubmit.disabled = true;
    addStatus.hidden = false;
    addStatus.textContent = t('cmpAddingPlayer');
    try {
      const profile = await api(profileQuery(p, state.set));
      if (!profile || profile.error) {
        addStatus.textContent = t('cmpNotFound', p);
        return;
      }
      syncCachedPlayer(p, profile, { loadedSet: state.set, currentSet: state.currentSet });
      state.players.push(p);
      state.sides.push({ player: p, profile, all: core.processProfile(profile, state.lk, state.set) });
      addModal.close();
      renderSeasonOptions();
      render();
    } catch {
      addStatus.textContent = t('cmpNotFound', p);
    } finally {
      addBusy = false;
      if (addSubmit) addSubmit.disabled = false;
    }
  };

  $('add-player')?.addEventListener('click', () => {
    if (state.players.length >= 3 || !addModal) return;
    addInput.value = '';
    addClear.sync();
    addStatus.hidden = true;
    if (addDropdown) addDropdown.hidden = true;
    if (addRegion) addRegion.value = state.players[0]?.region || 'vn';
    renderAddFavs();
    addModal.showModal();
    addInput.focus();
  });
  $('add-player-close')?.addEventListener('click', () => addModal?.close());
  addModal?.addEventListener('click', (e) => {
    if (e.target === addModal) addModal.close();
  });
  addFavs?.addEventListener('click', (e) => {
    const chip = e.target.closest('.cmp-fav-chip');
    if (!chip) return;
    tryAddPlayer({ region: chip.dataset.region, name: chip.dataset.name, tag: chip.dataset.tag });
  });
  addDropdown?.addEventListener('click', (e) => {
    const item = e.target.closest('.ac-item');
    if (!item) return;
    addDropdown.hidden = true;
    if (addRegion) addRegion.value = item.dataset.region;
    addInput.value = `${item.dataset.name}#${item.dataset.tag}`;
    addClear.sync();
    tryAddPlayer({ region: item.dataset.region, name: item.dataset.name, tag: item.dataset.tag });
  });
  addInput?.addEventListener('focus', () => {
    if (!addInput.value.trim()) showLocalSuggestions();
  });
  addInput?.addEventListener('input', () => {
    clearTimeout(addDebounce);
    addStatus.hidden = true;
    const q = addInput.value;
    if (!q.trim()) {
      showLocalSuggestions();
    } else {
      addDebounce = setTimeout(() => searchAddPlayers(q), 220);
    }
  });
  $('add-player-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (addDropdown) addDropdown.hidden = true;
    const p = core.parsePlayerInput(addInput.value, addRegion?.value || state.players[0]?.region || 'vn');
    tryAddPlayer(p);
  });

  // Expand/collapse player details on mobile compact overview
  $('cmp-head-toggle')?.addEventListener('click', () => {
    state.headExpanded = !state.headExpanded;
    $('cmp-head')?.classList.toggle('expanded', state.headExpanded);
    const btn = $('cmp-head-toggle');
    if (btn) {
      btn.textContent = t(state.headExpanded ? 'cmpHideDetails' : 'cmpShowDetails');
      btn.setAttribute('aria-expanded', String(state.headExpanded));
    }
  });

  // Segmented player tabs on mobile for Top Comps & Mastery
  $('cmp-top-tabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.cmp-seg-tab');
    if (!btn) return;
    state.topTab = btn.dataset.tab;
    renderSegTabs('cmp-top-tabs', state.sides.map((x) => ({ name: x.player.name })), state.topTab);
    applySegTab('cmp-top', state.topTab);
  });
  $('cmp-mastery-tabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.cmp-seg-tab');
    if (!btn) return;
    state.masteryTab = btn.dataset.tab;
    renderSegTabs('cmp-mastery-tabs', state.sides.map((x) => ({ name: x.player.name })), state.masteryTab);
    applySegTab('cmp-mastery', state.masteryTab);
  });

  // Remove a player when comparing 3
  $('cmp-head').addEventListener('click', (e) => {
    const btn = e.target.closest('.cmp-remove-btn');
    if (!btn || state.players.length <= 2) return;
    const idx = Number(btn.dataset.removeIdx);
    if (isNaN(idx) || idx < 0 || idx >= state.players.length) return;
    state.players.splice(idx, 1);
    state.sides.splice(idx, 1);
    render();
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
    setTimeout(() => {
      labelEl.textContent = t('copyLink');
    }, 1500);
  });

  syncFavoritesFromServer();
  if (state.players.length < 2) {
    setStatus(t('cmpMissingPlayers'), true);
    return;
  }
  load();
}

init();
