// Meta Tierlist Bento, Augments, Items & Slam, Team Codes Vault, Reference Tables & Quick Notes.
import * as core from './core.js?v=1.5.4';
import * as i18n from './i18n.js?v=1.5.4';
import {
  deleteTeamCodeItem,
  esc,
  fetchTeamCodesList,
  getAugmentsData,
  getItemsData,
  getMetaComps,
  icon,
  loadLocalNotes,
  loadLocalTeamCodes,
  META_DAYS,
  META_RANKS,
  META_SOURCE_KEY,
  pct,
  saveLocalNotes,
  saveLocalTeamCodes,
  upsertTeamCodeItem,
} from './shared.js?v=1.5.4';

const t = i18n.t;
const $ = (id) => document.getElementById(id);

const BOARD_NAMES_KEY = 'k-tft:board-names';

function readPref(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

function writePref(key, val) {
  try {
    localStorage.setItem(key, String(val));
  } catch {
    /* ignore */
  }
}

export function initMetaTools({ onJumpToProfileComp, getPlayerContext, onUrlSync } = {}) {
  const savedSource = readPref(META_SOURCE_KEY, 'tftacademy');
  const state = {
    source: savedSource === 'metatft' ? 'metatft' : 'tftacademy',
    rank: 'plat',
    days: '3',
    tierFilter: 'all',
    styleFilter: 'all',
    searchQuery: '',
    showBoardNames: readPref(BOARD_NAMES_KEY, 'false') === 'true',
    payload: null,
    selectedId: null,
    selectedLevel: null,
    loading: false,
    error: null,
    compCopiedId: null,
    compSavedId: null,
    actionTimer: null,

    augmentsPayload: null,
    augmentsLoading: false,
    augmentsError: null,
    augSearch: '',
    augRarity: 'all',
    augStage: 'All',
    augTier: 'all',

    itemsPayload: null,
    itemsLoading: false,
    itemsError: null,
    itemSearch: '',
    itemCat: 'all',
    itemTier: 'all',
    heldComponents: {},

    teamCodes: loadLocalTeamCodes(),
    teamCodesViaApi: false,
    teamCodesLoaded: false,
    tcSearch: '',
    tcFormOpen: false,
    tcEditingId: null,
    tcCopiedId: null,

    notes: loadLocalNotes(),
    activeNoteId: null,
    noteSaveTimer: null,

    tableActiveLevel: 8,
    selectedMatrixItemId: null,
  };

  function pushToast(msg) {
    const stack = $('toast-stack');
    if (!stack || !msg) return;
    const pill = document.createElement('div');
    pill.className = 'toast-pill';
    pill.innerHTML = `<span class="toast-ico">${icon('check')}</span><span>${esc(msg)}</span>`;
    stack.prepend(pill);
    const pills = Array.from(stack.querySelectorAll('.toast-pill:not(.leaving)'));
    while (pills.length > 4) pills.pop()?.remove();
    setTimeout(() => {
      pill.classList.add('leaving');
      setTimeout(() => pill.remove(), 240);
    }, 2600);
  }

  function styleLabel(comp) {
    if (!comp?.style_key || comp.style_key === 'custom') return comp?.style_raw || '';
    return t(`style_${comp.style_key}`);
  }

  function formatDifficulty(diff) {
    if (!diff) return '';
    const low = String(diff).toLowerCase();
    if (low === 'easy') return t('diffEasy');
    if (low === 'hard') return t('diffHard');
    if (low === 'medium') return t('diffMedium');
    return diff;
  }

  function getCarryUnit(comp) {
    return comp?.units?.[0] ?? comp?.early_units?.[0] ?? null;
  }

  function playerMatchGroups() {
    const ctx = getPlayerContext?.();
    if (!ctx?.set || !ctx?.groups?.length) return { set: null, groups: [] };
    return { set: ctx.set, groups: ctx.groups };
  }

  function renderMetaBanner() {
    const p = state.payload;
    const patchPill = $('meta-patch-pill');
    const srcBadge = $('meta-source-badge');
    const noticeEl = $('meta-notice');

    const isMetaTft = state.source === 'metatft';
    const mtFilters = $('meta-metatft-filters');
    if (mtFilters) mtFilters.hidden = !isMetaTft;

    for (const btn of document.querySelectorAll('#meta-source-switch .src-btn')) {
      btn.classList.toggle('active', btn.dataset.source === state.source);
    }

    if (!p) {
      if (patchPill) patchPill.hidden = true;
      if (srcBadge) srcBadge.hidden = true;
    } else {
      if (patchPill) {
        patchPill.hidden = false;
        const gamesPart =
          p.total_games && p.total_games > 0
            ? ` · ${Number(p.total_games).toLocaleString(i18n.getLang() === 'vi' ? 'vi-VN' : 'en-US')} ${t('thGames').toLowerCase()}`
            : '';
        patchPill.textContent = p.patch ? `${p.set_label} · ${p.patch}${gamesPart}` : `${p.set_label}${gamesPart}`;
      }
      if (srcBadge) {
        srcBadge.hidden = false;
        srcBadge.className = p.via_api ? 'tft-pill live' : 'tft-pill';
        srcBadge.textContent = p.via_api ? t('viaApiTag') : t('viaDirectTag');
      }
    }

    if (noticeEl) {
      if (state.error) {
        noticeEl.hidden = false;
        noticeEl.className = 'notice-bar error';
        noticeEl.textContent = state.error;
      } else if (p?.fallback_used) {
        noticeEl.hidden = false;
        noticeEl.className = 'notice-bar';
        const reqName = p.requested_source === 'metatft' ? t('sourceMetaTft') : t('sourceTftAcademy');
        const actName = p.source === 'metatft' ? t('sourceMetaTft') : t('sourceTftAcademy');
        noticeEl.textContent = t('fallbackNotice', { req: reqName, active: actName });
      } else if (p?.adjusted) {
        noticeEl.hidden = false;
        noticeEl.className = 'notice-bar';
        noticeEl.textContent = t('metaAdjusted');
      } else {
        noticeEl.hidden = true;
      }
    }
  }

  function renderUnitsHtml(units, sizeClass = '', addedSet = null, showNames = false) {
    return `
      <div class="unit-row ${sizeClass}">
        ${(units ?? [])
          .map((u) => {
            const stars = u.stars >= 3 ? `<span class="unit-stars" title="${esc(t('threeStarTitle'))}">★★★</span>` : '';
            const added = addedSet?.has(u.id)
              ? `<span class="unit-added-badge" title="${esc(t('addedAtLevelTitle'))}">+</span>`
              : '';
            const itemsHtml = u.items?.length
              ? `<div class="unit-items">${u.items
                  .slice(0, 3)
                  .map((it) => `<img src="${esc(it.icon)}" alt="${esc(it.name)}" title="${esc(it.name)}" loading="lazy">`)
                  .join('')}</div>`
              : '';
            const nameHtml = showNames ? `<span class="unit-label">${esc(u.name)}</span>` : '';
            return `
              <div class="unit-col" title="${esc(u.name)}">
                ${stars}
                <div class="unit-box c${u.cost || 1}">
                  <img src="${esc(u.icon)}" alt="${esc(u.name)}" loading="lazy">
                  ${added}
                </div>
                ${itemsHtml}
                ${nameHtml}
              </div>`;
          })
          .join('')}
      </div>`;
  }

  function renderBentoHexBoardHtml(units, showNames) {
    const byIdx = new Map();
    for (const u of units ?? []) {
      if (u.board_index != null && u.board_index >= 0 && u.board_index < 28) {
        byIdx.set(u.board_index, u);
      }
    }
    const rows = [];
    for (let r = 0; r < 4; r++) {
      const cells = [];
      for (let col = 0; col < 7; col++) {
        const idx = r * 7 + col;
        const u = byIdx.get(idx);
        if (u) {
          const itemsText = u.items?.length ? ` (${u.items.map((i) => i.name).join(', ')})` : '';
          const starMark = u.stars >= 3 ? `<span class="bento-hex-stars">★★★</span>` : '';
          const itemsHtml = u.items?.length
            ? `<div class="bento-hex-items">${u.items
                .slice(0, 3)
                .map((it) => `<img src="${esc(it.icon)}" alt="${esc(it.name)}" title="${esc(it.name)}" loading="lazy">`)
                .join('')}</div>`
            : '';
          const nameTag = showNames ? `<span class="bento-hex-name">${esc(u.name)}</span>` : '';
          cells.push(`
            <div class="bento-hex-slot" title="${esc(u.name + itemsText)}">
              ${starMark}
              <div class="bento-hex-outer filled c${u.cost || 1}">
                <div class="bento-hex-inner"><img src="${esc(u.icon)}" alt="${esc(u.name)}"></div>
              </div>
              ${nameTag}
              ${itemsHtml}
            </div>`);
        } else {
          cells.push(`
            <div class="bento-hex-slot">
              <div class="bento-hex-outer">
                <div class="bento-hex-inner"></div>
              </div>
            </div>`);
        }
      }
      rows.push(`<div class="bento-hex-row ${r % 2 === 1 ? 'offset' : ''}">${cells.join('')}</div>`);
    }
    return `<div class="bento-hex-board">${rows.join('')}</div>`;
  }

  function groupTipsByStage(tips) {
    const s2 = [];
    const s3 = [];
    const s4 = [];
    const other = [];
    for (const tp of tips ?? []) {
      const st = String(tp.stage || '').trim();
      const txt = String(tp.tip || '').trim();
      if (!txt) continue;
      if (/(?:stage\s*2|vòng\s*2|^2\b|2-\d|early)/i.test(st)) s2.push({ stage: st, tip: txt });
      else if (/(?:stage\s*3|vòng\s*3|^3\b|3-\d|mid)/i.test(st)) s3.push({ stage: st, tip: txt });
      else if (/(?:stage\s*[456]|vòng\s*[456]|^[456]\b|[456]-\d|late|final)/i.test(st)) s4.push({ stage: st, tip: txt });
      else other.push({ stage: st, tip: txt });
    }
    for (const item of other) {
      if (!s2.length) s2.push(item);
      else if (!s3.length) s3.push(item);
      else s4.push(item);
    }
    return { s2, s3, s4 };
  }

  function renderMiniUnitsList(units, emptyText) {
    if (!units?.length) return `<div class="muted-fallback">${esc(emptyText)}</div>`;
    return `<div class="mini-units-row">${units
      .slice(0, 6)
      .map(
        (u) => `
        <div class="mini-unit-badge" title="${esc(u.name)}">
          <div class="mini-unit-pic c${u.cost || 1}">
            <img src="${esc(u.icon)}" alt="${esc(u.name)}" loading="lazy">
          </div>
          <span class="mini-unit-name">${esc(u.name)}</span>
        </div>`,
      )
      .join('')}</div>`;
  }

  function buildBentoDetailHtml(comp) {
    const levels = comp.levels ?? [];
    const defaultPlan = levels.find((l) => l.is_core) ?? levels[levels.length - 1] ?? null;
    const activePlan = levels.find((l) => l.level === state.selectedLevel) ?? defaultPlan;
    if (activePlan) {
      state.selectedLevel = activePlan.level;
      state.tableActiveLevel = activePlan.level;
    }

    const activeUnits = activePlan ? activePlan.units : comp.units;
    const addedSet = activePlan?.added_ids?.length ? new Set(activePlan.added_ids) : null;
    const carry = getCarryUnit(comp);
    const subtitle = [styleLabel(comp), formatDifficulty(comp.difficulty)].filter(Boolean).join(' · ');

    const statsHtml = comp.stats
      ? `<div class="hero-stats-row">
          <span class="stat-avg">${esc(t('avgPlace'))} ${comp.stats.avg_place?.toFixed(2) ?? '—'}</span>
          <span>${esc(t('top4Rate'))} ${pct(comp.stats.top4_rate)}</span>
          <span>${esc(t('winRate'))} ${pct(comp.stats.win_rate)}</span>
          ${comp.stats.pick_rate != null ? `<span>${esc(t('metaPickRate'))} ${(comp.stats.pick_rate * 100).toFixed(1)}%</span>` : ''}
        </div>`
      : '';

    const userHtml = comp.userStats
      ? `<div class="hero-user-stats">
          <span>${esc(t('metaYouLabel'))}: ${esc(t('metaYouPlayed', { games: comp.userStats.games, avg: comp.userStats.avgPlace.toFixed(2) }))}</span>
          ${
            comp.userStats.diff != null
              ? comp.userStats.diff >= 0
                ? `<span class="pos">${esc(t('metaBetter', { diff: comp.userStats.diff.toFixed(2) }))}</span>`
                : `<span class="neg">${esc(t('metaWorse', { diff: comp.userStats.diff.toFixed(2) }))}</span>`
              : ''
          }
          ${
            comp.userStats.groupKey && onJumpToProfileComp
              ? `<button type="button" class="comp-jump-pill" id="btn-jump-profile-comp">${esc(t('metaViewMyGames'))}</button>`
              : ''
          }
        </div>`
      : '';

    const traitsHtml = comp.traits?.length
      ? `<div class="hero-traits">${comp.traits
          .map((tr) => {
            const style = tr.style || Math.min(4, Math.max(1, tr.tier || 1));
            const countHtml = tr.count > 0 ? `<span class="trait-count">${esc(tr.count)}</span>` : '';
            return `<span class="trait-chip hero-trait-pill" data-style="${esc(style)}"><img src="${esc(tr.icon)}" alt="">${countHtml}<span class="trait-name">${esc(tr.name)}</span></span>`;
          })
          .join('')}</div>`
      : '';

    const recAugs = core.recommendAugmentsForComp(comp, state.augmentsPayload?.augments, 8);
    const recAugsHtml = recAugs.length
      ? `<div class="rec-aug-grid">
          ${recAugs
            .map(
              (aug) => `
            <button type="button" class="rec-aug-tile" data-inspect-aug="${esc(aug.name)}" data-rarity="${esc(aug.rarity)}" title="${esc(`${aug.name}${aug.desc ? ' — ' + aug.desc : ''}`)}">
              <span class="rec-aug-tier" data-tier="${esc(aug.tier)}">${esc(aug.tier)}</span>
              <img src="${esc(aug.icon)}" alt="${esc(aug.name)}" loading="lazy">
              <span class="rec-aug-name">${esc(aug.name)}</span>
            </button>`,
            )
            .join('')}
        </div>`
      : `<div class="muted-fallback">${esc(t('augRecommendedEmpty'))}</div>`;

    const levelPillsHtml = levels.length
      ? `<div class="level-pills">
          ${levels
            .map(
              (l) =>
                `<button type="button" class="level-pill ${l.level === activePlan?.level ? 'active' : ''} ${
                  l.is_core ? 'core-lvl' : ''
                }" data-lvl="${l.level}">Lv${l.level}${l.is_core ? '★' : ''}</button>`,
            )
            .join('')}
        </div>`
      : '';

    const { level: activeOddsLvl, odds: activeOdds } = core.getRollOddsForLevel(activePlan?.level ?? state.selectedLevel ?? 8);
    const rollOddsStripHtml = `<div class="bento-roll-odds-strip" title="${esc(t('tablesRollOddsTitle'))}">
      <span class="odds-lvl">Lv${activeOddsLvl}</span>
      <span class="odds-sep">·</span>
      <span class="odds-c1">1★${activeOdds[0]}%</span>
      <span class="odds-sep">·</span>
      <span class="odds-c2">2★${activeOdds[1]}%</span>
      <span class="odds-sep">·</span>
      <span class="odds-c3">3★${activeOdds[2]}%</span>
      <span class="odds-sep">·</span>
      <span class="odds-c4">4★${activeOdds[3]}%</span>
      <span class="odds-sep">·</span>
      <span class="odds-c5">5★${activeOdds[4]}%</span>
    </div>`;

    const swapsHtml = activePlan?.swaps?.length
      ? `<div class="level-extra-row">
          <span class="level-extra-label">${esc(t('levelSwapLabel'))}:</span>
          ${activePlan.swaps
            .map(
              (sw) =>
                `<span class="swap-chip">${esc(sw.remove_unit)} → <img src="${esc(sw.add_unit.icon)}" alt="">${esc(sw.add_unit.name)}</span>`,
            )
            .join('')}
        </div>`
      : '';

    const priorityItems = core.getPriorityItemsForComp(comp, 5);
    const carouselHtml = priorityItems.length
      ? `<div class="carousel-priority-row">
          ${priorityItems
            .map(
              (it, idx) =>
                `${idx > 0 ? '<span class="carousel-chev">›</span>' : ''}<img class="carousel-item" src="${esc(it.icon)}" title="${esc(it.name)}" alt="${esc(it.name)}">`,
            )
            .join('')}
        </div>`
      : `<div class="muted-fallback">${esc(t('emptyCarousel'))}</div>`;

    const boardUnits = comp.has_board ? comp.units : [];
    const boardSectionHtml = comp.has_board
      ? `<div class="bento-card">
          <div class="board-card-head">
            <div class="section-label">${icon('board')}<span>${esc(t('boardTitle'))}</span></div>
            <label class="board-names-toggle">
              <input type="checkbox" id="chk-board-names" ${state.showBoardNames ? 'checked' : ''}>
              <span>${esc(t('showBoardNames'))}</span>
            </label>
          </div>
          <div class="bento-board-wrap">
            <span class="board-edge-label">${esc(t('boardFrontline'))}</span>
            ${renderBentoHexBoardHtml(boardUnits, state.showBoardNames)}
            <span class="board-edge-label">${esc(t('boardBackline'))}</span>
          </div>
        </div>`
      : `<div class="bento-card">
          <div class="section-label">${icon('board')}<span>${esc(t('boardTitle'))}</span></div>
          <div class="muted-fallback">${esc(t('boardNoData'))}</div>
        </div>`;

    const { s2, s3, s4 } = groupTipsByStage(comp.tips);
    const renderStageLines = (items) =>
      items.length ? items.map((it) => `<div class="stage-tip-line">${esc(it.tip)}</div>`).join('') : `<div class="muted-fallback">${esc(t('noStageTips'))}</div>`;

    const hasTeamCode = Boolean(comp.team_code);
    const isCopied = state.compCopiedId === comp.id;
    const isSaved = state.compSavedId === comp.id;
    const subTier = comp.tier === 'X' && comp.sub_tier ? String(comp.sub_tier).toUpperCase() : '';

    return `
      <div class="bento-hero-col">
        <article class="bento-card hero-identity-card" data-tier="${esc(comp.tier)}">
          <div class="hero-hex-wrap">
            ${subTier ? `<span class="hero-subtier-badge" data-tier="${esc(subTier)}" title="${esc(t('tierXSubTierTitle', { sub: subTier }))}">${esc(subTier)}</span>` : ''}
            <div class="hero-hex-frame" data-tier="${esc(comp.tier)}">
              <div class="hero-hex-inner">
                ${carry?.icon ? `<img src="${esc(carry.icon)}" alt="${esc(carry.name)}">` : ''}
              </div>
            </div>
            <span class="hero-tier-badge" data-tier="${esc(comp.tier)}">${esc(comp.tier)}</span>
          </div>
          <div class="hero-title">${esc(comp.title)}</div>
          ${subtitle ? `<div class="hero-subtitle">${esc(subtitle)}</div>` : ''}
          ${statsHtml}
          ${userHtml}
          ${traitsHtml}
        </article>

        <article class="bento-card">
          <div class="section-label">${icon('sparkle')}<span>${esc(t('augRecommendedTitle'))}</span></div>
          ${recAugsHtml}
        </article>

        <article class="bento-card">
          <div class="section-label">${icon('tips')}<span>${esc(t('generalTipsTitle'))}</span></div>
          <div class="general-tip-body">${esc(comp.augments_tip || t('emptyGeneralTips'))}</div>
        </article>
      </div>

      <div class="bento-detail-col">
        <div class="bento-header-bar">
          <div class="bento-header-left">
            <span class="tier-badge" data-tier="${esc(comp.tier)}">${esc(comp.tier)}</span>
            ${subTier ? `<span class="tier-badge" data-tier="${esc(subTier)}" title="${esc(t('tierXSubTierTitle', { sub: subTier }))}">${esc(subTier)}</span>` : ''}
            <span class="bento-comp-title">${esc(comp.title)}</span>
            ${levelPillsHtml}
            ${rollOddsStripHtml}
          </div>

          <div class="bento-header-actions">
            <div class="comp-action-bar">
              <button type="button" id="btn-save-my-comps" class="action-pill-icon ${isSaved ? 'done' : ''}" title="${esc(t('actionSaveMyComps'))}" ${hasTeamCode ? '' : 'disabled'}>
                ${icon(isSaved ? 'check' : 'exportBox')}
              </button>
              <button type="button" id="btn-copy-team-code" class="action-pill-pin ${isCopied ? 'done' : ''}" title="${esc(t('actionCopyTeamCode'))}" ${hasTeamCode ? '' : 'disabled'}>
                ${icon(isCopied ? 'check' : 'copy')}
                <span>${esc(isCopied ? t('teamCodesCopied') : t('actionCopyTeamCode'))}</span>
              </button>
              <button type="button" id="btn-close-detail" class="action-pill-close" title="${esc(t('actionCollapseDetail'))}">
                ${icon('close')}
              </button>
            </div>
          </div>
        </div>

        <div class="bento-card">
          ${renderUnitsHtml(activeUnits, 'lg', addedSet, true)}
          ${swapsHtml}
        </div>

        <div class="bento-info-strip">
          <div class="info-mini-card">
            <div class="section-label">${icon('level')}<span>${esc(t('earlyCompTitle'))}</span></div>
            ${renderMiniUnitsList(comp.early_units, t('emptyEarlyUnits'))}
          </div>
          <div class="info-mini-card">
            <div class="section-label">${icon('items')}<span>${esc(t('itemPriorityTitle'))}</span></div>
            ${carouselHtml}
          </div>
          <div class="info-mini-card">
            <div class="section-label">${icon('swap')}<span>${esc(t('flexUnitsTitle'))}</span></div>
            ${renderMiniUnitsList(activePlan?.flex_units, t('noFlexUnits'))}
          </div>
        </div>

        ${boardSectionHtml}

        <div class="stage-cards-grid">
          <article class="stage-card s2">
            <div class="stage-card-head"><span class="stage-pill">${esc(t('stage2Title'))}</span></div>
            <div class="stage-tips-list">${renderStageLines(s2)}</div>
          </article>
          <article class="stage-card s3">
            <div class="stage-card-head"><span class="stage-pill">${esc(t('stage3Title'))}</span></div>
            <div class="stage-tips-list">${renderStageLines(s3)}</div>
          </article>
          <article class="stage-card s4">
            <div class="stage-card-head"><span class="stage-pill">${esc(t('stage4Title'))}</span></div>
            <div class="stage-tips-list">${renderStageLines(s4)}</div>
          </article>
        </div>
      </div>
    `;
  }

  async function handleSaveCompToMyComps(comp) {
    if (!comp?.team_code) {
      pushToast(t('actionNoTeamCode'));
      return;
    }
    const existing = state.teamCodes.find((tc) => tc.code === comp.team_code || tc.title === comp.title);
    const notes = [styleLabel(comp), comp.augments_tip || ''].filter(Boolean).join(' · ');
    const res = await upsertTeamCodeItem({
      id: existing?.id ?? null,
      title: comp.title,
      code: comp.team_code,
      tft_set: state.payload?.set_id || '',
      notes,
      is_pinned: existing ? Boolean(existing.is_pinned) : true,
    });
    state.teamCodesViaApi = res.viaApi;
    const next = state.teamCodes.filter((tc) => tc.id !== res.teamCode.id);
    next.push(res.teamCode);
    state.teamCodes = core.sortTeamCodes(next);
    saveLocalTeamCodes(state.teamCodes);
    state.compSavedId = comp.id;
    pushToast(t('toastSavedMyComps', { title: comp.title }));
    renderTierlistsBoard();
    if (state.actionTimer) clearTimeout(state.actionTimer);
    state.actionTimer = setTimeout(() => {
      state.compSavedId = null;
      state.compCopiedId = null;
      renderTierlistsBoard();
    }, 2000);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }
  }

  async function handleCopyCompTeamCode(comp) {
    if (!comp?.team_code) {
      pushToast(t('actionNoTeamCode'));
      return;
    }
    const ok = await copyText(comp.team_code);
    if (!ok) {
      pushToast(t('linkCopyFailed'));
      return;
    }
    state.compCopiedId = comp.id;
    pushToast(t('toastCopiedTeamCode', { title: comp.title }));
    renderTierlistsBoard();
    if (state.actionTimer) clearTimeout(state.actionTimer);
    state.actionTimer = setTimeout(() => {
      state.compCopiedId = null;
      state.compSavedId = null;
      renderTierlistsBoard();
    }, 2000);
  }

  function wireBentoDetailEvents(panelEl, comp) {
    $('btn-save-my-comps')?.addEventListener('click', () => handleSaveCompToMyComps(comp));
    $('btn-copy-team-code')?.addEventListener('click', () => handleCopyCompTeamCode(comp));
    $('btn-close-detail')?.addEventListener('click', () => {
      state.selectedId = null;
      state.selectedLevel = null;
      renderTierlistsBoard();
    });
    $('btn-jump-profile-comp')?.addEventListener('click', () => {
      if (comp.userStats?.groupKey) onJumpToProfileComp?.(comp.userStats.groupKey);
    });
    $('chk-board-names')?.addEventListener('change', (e) => {
      state.showBoardNames = e.target.checked;
      writePref(BOARD_NAMES_KEY, state.showBoardNames);
      renderTierlistsBoard();
    });
    for (const btn of panelEl.querySelectorAll('.level-pill')) {
      btn.addEventListener('click', () => {
        state.selectedLevel = Number(btn.dataset.lvl);
        state.tableActiveLevel = state.selectedLevel;
        renderTierlistsBoard();
      });
    }
    for (const augBtn of panelEl.querySelectorAll('[data-inspect-aug]')) {
      augBtn.addEventListener('click', () => {
        state.augSearch = augBtn.dataset.inspectAug || '';
        const input = $('aug-search-input');
        const clr = $('aug-search-clear');
        if (input) input.value = state.augSearch;
        if (clr) clr.hidden = !state.augSearch;
        $('tab-augments')?.click();
        renderAugmentsGrid();
      });
    }
  }

  function tierBoardSkeletonHtml() {
    return `<div class="sk-tier-board" aria-hidden="true">${[6, 10, 8, 5]
      .map(
        (n) => `<div class="sk-tier-row"><span class="sk sk-tier-badge"></span><div class="sk-tier-box">${Array.from(
          { length: n },
          () => '<span class="sk sk-hex"></span>',
        ).join('')}</div></div>`,
      )
      .join('')}</div>`;
  }

  function catalogSkeletonHtml(count = 8) {
    return Array.from(
      { length: count },
      () => `<div class="sk-catalog-card" aria-hidden="true"><div class="sk-row"><span class="sk sk-avatar"></span><div style="flex:1;display:grid;gap:6px"><span class="sk sk-line md"></span><span class="sk sk-line sm"></span></div></div><span class="sk sk-line" style="width:92%"></span><span class="sk sk-line sm" style="width:65%"></span></div>`,
    ).join('');
  }

  function renderTierlistsBoard() {
    const boardEl = $('tierlists-board');
    if (!boardEl) return;

    if (state.loading && !state.payload) {
      boardEl.innerHTML = tierBoardSkeletonHtml();
      return;
    }

    const comps = core.filterComps(state.payload?.comps, state.searchQuery, state.tierFilter, state.styleFilter);
    const isFiltering = Boolean(state.searchQuery.trim() || state.tierFilter !== 'all' || state.styleFilter !== 'all');

    if (!comps.length) {
      boardEl.innerHTML = `<div class="empty-state">${esc(t('noMetaComps'))}</div>`;
      return;
    }

    if (state.selectedId && !comps.some((c) => c.id === state.selectedId)) {
      state.selectedId = null;
    }

    const grouped = new Map(core.TIER_ROWS.map((tr) => [tr, []]));
    for (const c of comps) {
      grouped.get(core.normalizeTierRow(c.tier)).push(c);
    }
    const xBucket = grouped.get('X');
    if (xBucket?.length > 1) {
      xBucket.sort((a, b) => {
        const sa = core.SUB_TIER_ORDER[String(a.sub_tier || '').toUpperCase()] ?? 99;
        const sb = core.SUB_TIER_ORDER[String(b.sub_tier || '').toUpperCase()] ?? 99;
        return sa - sb;
      });
    }

    const selectedComp = state.selectedId ? comps.find((c) => c.id === state.selectedId) ?? null : null;
    const selectedRowKey = selectedComp ? core.normalizeTierRow(selectedComp.tier) : null;

    const visibleTiers = core.TIER_ROWS.filter((tr) => {
      if (state.tierFilter !== 'all') return tr === core.normalizeTierRow(state.tierFilter);
      if (isFiltering) return grouped.get(tr).length > 0;
      if (tr === 'D') return grouped.get('D').length > 0;
      return true;
    });

    boardEl.innerHTML = visibleTiers
      .map((tierKey) => {
        const rowComps = grouped.get(tierKey) ?? [];
        const emptyMsg = tierKey === 'X' ? t('emptyTierX') : t('emptyTierRow', { tier: tierKey });
        const portraitsHtml = rowComps.length
          ? rowComps
              .map((c) => {
                const carry = getCarryUnit(c);
                const isSelected = c.id === state.selectedId;
                const costCls = `c${carry?.cost || 4}`;
                const leadTrait = c.traits?.[0];
                const style = styleLabel(c);
                const subTier = c.tier === 'X' && c.sub_tier ? String(c.sub_tier).toUpperCase() : '';
                const tierTag = subTier ? `${c.tier} · ${subTier}` : c.tier;
                const avgText = c.stats?.avg_place != null ? ` · ${t('avgPlace')} ${c.stats.avg_place.toFixed(2)}` : '';
                const tip = `[${tierTag}] ${c.title}${style ? ` · ${style}` : ''}${avgText}`;
                return `
                  <button type="button" class="tier-hex-btn ${isSelected ? 'active' : ''}" data-comp-id="${esc(c.id)}" title="${esc(tip)}" aria-expanded="${isSelected ? 'true' : 'false'}">
                    ${subTier ? `<span class="tier-hex-subtier" data-tier="${esc(subTier)}" title="${esc(t('tierXSubTierTitle', { sub: subTier }))}">${esc(subTier)}</span>` : ''}
                    ${c.userStats ? `<span class="tier-hex-played" title="${esc(t('metaYouPlayed', { games: c.userStats.games, avg: c.userStats.avgPlace.toFixed(2) }))}"></span>` : ''}
                    <div class="tier-hex-frame ${costCls}">
                      <div class="tier-hex-inner">
                        ${carry?.icon ? `<img src="${esc(carry.icon)}" alt="${esc(carry.name)}" decoding="async">` : ''}
                      </div>
                    </div>
                    ${leadTrait?.icon ? `<span class="tier-hex-trait" title="${esc(leadTrait.name)}"><img src="${esc(leadTrait.icon)}" alt="${esc(leadTrait.name)}" decoding="async"></span>` : ''}
                  </button>`;
              })
              .join('')
          : `<span class="tier-empty-label">${esc(emptyMsg)}</span>`;

        const ribbonHtml = tierKey === 'X' ? `<span class="tier-x-ribbon">${esc(t('tierXSituational'))}</span>` : '';
        const accordionHtml =
          selectedComp && selectedRowKey === tierKey
            ? `<div class="tier-accordion-panel" id="tier-accordion-panel">
                 <div class="bento-workspace">${buildBentoDetailHtml(selectedComp)}</div>
               </div>`
            : '';

        return `
          <div class="tier-row-group" data-tier-group="${esc(tierKey)}">
            <div class="tier-row" data-tier="${esc(tierKey)}">
              <div class="tier-row-badge" data-tier="${esc(tierKey)}">
                <span class="tier-row-letter">${esc(tierKey)}</span>
                <span class="tier-row-sub">${esc(t('tierLabelSuffix', { tier: tierKey }))}</span>
              </div>
              <div class="tier-row-box">
                ${ribbonHtml}
                ${portraitsHtml}
              </div>
            </div>
            ${accordionHtml}
          </div>`;
      })
      .join('');

    for (const btn of boardEl.querySelectorAll('.tier-hex-btn')) {
      btn.addEventListener('click', () => {
        const id = btn.dataset.compId;
        if (state.selectedId === id) {
          state.selectedId = null;
          state.selectedLevel = null;
        } else {
          state.selectedId = id;
          state.selectedLevel = null;
        }
        renderTierlistsBoard();
      });
    }

    const panelEl = $('tier-accordion-panel');
    if (panelEl && selectedComp) wireBentoDetailEvents(panelEl, selectedComp);
  }

  async function loadMeta(forceRefresh = false) {
    state.loading = true;
    state.error = null;
    $('btn-meta-refresh')?.classList.add('spinning');
    if (!state.payload) renderTierlistsBoard();

    try {
      const ctx = playerMatchGroups();
      state.payload = await getMetaComps({
        source: state.source,
        locale: i18n.getMetaTftLocale(),
        rank: state.rank,
        days: state.days,
        refresh: forceRefresh,
        groups: ctx.groups,
      });
    } catch (err) {
      state.error = err?.message || String(err);
    } finally {
      state.loading = false;
      $('btn-meta-refresh')?.classList.remove('spinning');
      renderMetaBanner();
      renderTierlistsBoard();
    }
  }

  function jumpToMetaComp(compId) {
    if (!compId) return;
    const targetComp = (state.payload?.comps ?? []).find((c) => c.id === compId);
    state.selectedId = compId;
    state.selectedLevel = null;
    if (targetComp && state.tierFilter !== 'all' && core.normalizeTierRow(targetComp.tier) !== state.tierFilter) {
      state.tierFilter = 'all';
      for (const p of document.querySelectorAll('#meta-tier-pills .tier-pill')) {
        p.classList.toggle('active', p.dataset.tier === 'all');
      }
    }
    $('tab-meta')?.click();
    if (state.payload) {
      renderTierlistsBoard();
      setTimeout(() => $('tier-accordion-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
    }
  }

  /* ---------- Augments View ---------- */
  function renderAugmentsGrid() {
    const grid = $('augment-grid');
    const countEl = $('aug-count-badge');
    if (!grid) return;
    if (state.augmentsLoading && !state.augmentsPayload) {
      grid.innerHTML = catalogSkeletonHtml(8);
      if (countEl) countEl.textContent = '';
      return;
    }
    if (state.augmentsError && !state.augmentsPayload) {
      grid.innerHTML = `<div class="empty-state">${esc(state.augmentsError)}</div>`;
      if (countEl) countEl.textContent = '';
      return;
    }

    const q = state.augSearch.trim().toLowerCase();
    const list = (state.augmentsPayload?.augments ?? [])
      .map((aug) => {
        const activeTier =
          state.augStage !== 'All' && aug.stage_tiers?.[state.augStage] ? aug.stage_tiers[state.augStage] : aug.tier;
        return { aug, activeTier };
      })
      .filter(({ aug, activeTier }) => {
        if (state.augRarity !== 'all' && aug.rarity !== state.augRarity) return false;
        if (state.augStage !== 'All') {
          const hasStage = Boolean(aug.stage_tiers?.[state.augStage]) || (aug.stages ?? []).includes(state.augStage);
          if (!hasStage) return false;
        }
        if (state.augTier !== 'all' && activeTier !== state.augTier) return false;
        if (q) {
          const hay = [
            aug.name,
            aug.en_name,
            aug.desc,
            ...(aug.best_units ?? []).map((u) => u.name),
            ...(aug.best_comps ?? []).map((c) => c.title),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          (core.TIER_ORDER[a.activeTier] ?? 5) - (core.TIER_ORDER[b.activeTier] ?? 5) ||
          String(a.aug.name).localeCompare(String(b.aug.name)),
      );

    if (countEl) countEl.textContent = t('augCountSummary', { n: list.length });
    if (!list.length) {
      grid.innerHTML = `<div class="empty-state">${esc(t('noAugments'))}</div>`;
      return;
    }

    const rarityLabel = (r) => (r === 'prismatic' ? t('rarityPrismatic') : r === 'silver' ? t('raritySilver') : t('rarityGold'));

    grid.innerHTML = list
      .map(({ aug, activeTier }) => {
        const unitsHtml = aug.best_units?.length
          ? `<div class="cat-meta-row">
              <span class="cat-meta-label">${esc(t('bestUnitsLabel'))}:</span>
              ${aug.best_units
                .slice(0, 4)
                .map((u) => `<span class="mini-holder c${u.cost || 1}"><img src="${esc(u.icon)}" alt="" loading="lazy">${esc(u.name)}</span>`)
                .join('')}
            </div>`
          : '';

        const compsHtml = aug.best_comps?.length
          ? `<div class="cat-meta-row">
              <span class="cat-meta-label">${esc(t('bestCompsLabel'))}:</span>
              ${aug.best_comps
                .slice(0, 3)
                .map(
                  (c) =>
                    `<button type="button" class="comp-jump-pill" data-jump-comp="${esc(c.id)}" title="${esc(t('clickToViewComp'))}">[${esc(c.tier)}] ${esc(c.title)}</button>`,
                )
                .join('')}
            </div>`
          : '';

        const stageBadges = Object.entries(aug.stage_tiers ?? {})
          .filter(([st]) => st !== 'All')
          .map(([st, tr]) => `${st}: ${tr}`)
          .join(' · ');

        const subParts = [rarityLabel(aug.rarity)];
        if (aug.en_name && aug.en_name !== aug.name) subParts.push(aug.en_name);
        if (stageBadges) subParts.push(stageBadges);
        else if (aug.stages?.length) subParts.push(aug.stages.join(' / '));

        return `
          <article class="catalog-card" data-tier="${esc(activeTier)}" data-rarity="${esc(aug.rarity)}">
            <div class="cat-card-head">
              <img class="cat-icon" src="${esc(aug.icon)}" alt="" loading="lazy">
              <div class="cat-title-col">
                <div class="cat-name">${esc(aug.name)}</div>
                <div class="cat-sub">${esc(subParts.join(' · '))}</div>
              </div>
              <span class="tier-badge" data-tier="${esc(activeTier)}">${esc(activeTier)}</span>
            </div>
            ${aug.desc ? `<div class="cat-desc" title="${esc(aug.desc)}">${esc(aug.desc)}</div>` : ''}
            ${unitsHtml}
            ${compsHtml}
          </article>`;
      })
      .join('');

    for (const btn of grid.querySelectorAll('[data-jump-comp]')) {
      btn.addEventListener('click', () => jumpToMetaComp(btn.dataset.jumpComp));
    }
  }

  async function loadAugments(forceRefresh = false) {
    state.augmentsLoading = true;
    state.augmentsError = null;
    $('btn-aug-refresh')?.classList.add('spinning');
    if (!state.augmentsPayload) renderAugmentsGrid();
    try {
      state.augmentsPayload = await getAugmentsData({
        locale: i18n.getMetaTftLocale(),
        refresh: forceRefresh,
        comps: state.payload?.comps ?? [],
      });
    } catch (err) {
      state.augmentsError = err?.message || String(err);
    } finally {
      state.augmentsLoading = false;
      $('btn-aug-refresh')?.classList.remove('spinning');
      renderAugmentsGrid();
      if (state.selectedId && state.payload) renderTierlistsBoard();
    }
  }

  /* ---------- Items & Item Slam View ---------- */
  function renderItemSlamBar() {
    const bar = $('item-slam-bar');
    const resultsEl = $('item-slam-results');
    if (!bar || !resultsEl) return;

    const baseComponents = core.extractBaseComponents(state.itemsPayload?.items);
    if (!baseComponents.length) {
      bar.hidden = true;
      resultsEl.hidden = true;
      return;
    }

    bar.hidden = false;
    const totalSelected = Object.values(state.heldComponents).reduce((sum, n) => sum + (n || 0), 0);

    bar.innerHTML = `
      <div class="slam-bar-head">
        <div>
          <div class="section-label">${icon('items')}<span>${esc(t('slamTitle'))}</span></div>
          <div class="slam-hint">${esc(t('slamHint'))}</div>
        </div>
        <div class="slam-head-actions">
          ${totalSelected > 0 ? `<span class="badge-patch">${esc(t('slamSelectedCount', { n: totalSelected }))}</span>` : ''}
          ${totalSelected > 0 ? `<button type="button" id="btn-slam-clear" class="chip-btn">${esc(t('slamClearBtn'))}</button>` : ''}
        </div>
      </div>
      <div class="slam-comp-list">
        ${baseComponents
          .map((c) => {
            const cnt = state.heldComponents[c.id] || 0;
            return `<div class="slam-comp-wrap">
              <button type="button" class="slam-comp-btn ${cnt > 0 ? 'selected' : ''}" data-comp-id="${esc(c.id)}" title="${esc(c.name)}">
                <img src="${esc(c.icon)}" alt="" loading="lazy">
                <span>${esc(c.name)}</span>
                ${cnt > 0 ? `<span class="slam-count-badge">${cnt}</span>` : ''}
              </button>
              ${cnt > 0 ? `<button type="button" class="slam-dec-btn" data-dec-comp="${esc(c.id)}" aria-label="-">−</button>` : ''}
            </div>`;
          })
          .join('')}
      </div>
    `;

    $('btn-slam-clear')?.addEventListener('click', () => {
      state.heldComponents = {};
      renderItemSlamBar();
    });

    for (const btn of bar.querySelectorAll('.slam-comp-btn')) {
      btn.addEventListener('click', () => {
        const id = btn.dataset.compId;
        state.heldComponents[id] = Math.min(6, (state.heldComponents[id] || 0) + 1);
        renderItemSlamBar();
      });
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const id = btn.dataset.compId;
        const cur = state.heldComponents[id] || 0;
        if (cur <= 1) delete state.heldComponents[id];
        else state.heldComponents[id] = cur - 1;
        renderItemSlamBar();
      });
    }

    for (const btn of bar.querySelectorAll('[data-dec-comp]')) {
      btn.addEventListener('click', () => {
        const id = btn.dataset.decComp;
        const cur = state.heldComponents[id] || 0;
        if (cur <= 1) delete state.heldComponents[id];
        else state.heldComponents[id] = cur - 1;
        renderItemSlamBar();
      });
    }

    if (totalSelected < 2) {
      resultsEl.hidden = true;
      resultsEl.innerHTML = '';
      return;
    }

    const { craftable, matchingComps } = core.computeItemSlamRecommendations(
      state.heldComponents,
      state.itemsPayload?.items,
      state.payload?.comps,
    );

    resultsEl.hidden = false;
    const craftableHtml = craftable.length
      ? `<div class="slam-craftable-list">
          ${craftable
            .map((it) => {
              const recipeHtml = (it.recipe ?? [])
                .map((r) => `<img src="${esc(r.icon)}" title="${esc(r.name)}" alt="">`)
                .join('<span>+</span>');
              const holdersHtml = (it.best_units ?? [])
                .slice(0, 3)
                .map((u) => `<span class="mini-holder c${u.cost || 1}"><img src="${esc(u.icon)}" alt="">${esc(u.name)}</span>`)
                .join('');
              return `
                <div class="slam-item-chip" data-tier="${esc(it.tier)}">
                  <div class="slam-item-top">
                    <span class="tier-badge" data-tier="${esc(it.tier)}">${esc(it.tier)}</span>
                    <img src="${esc(it.icon)}" alt="">
                    <span class="slam-item-name" title="${esc(it.name)}">${esc(it.name)}</span>
                    <span class="stat-avg mono">${it.avg_place != null ? it.avg_place.toFixed(2) : '—'}</span>
                  </div>
                  <div class="cat-meta-row"><span class="recipe-pair">${recipeHtml}</span></div>
                  ${holdersHtml ? `<div class="cat-meta-row">${holdersHtml}</div>` : ''}
                </div>`;
            })
            .join('')}
        </div>`
      : `<div class="slam-hint">${esc(t('slamNoCraftable'))}</div>`;

    const compsHtml = matchingComps.length
      ? `<div class="slam-comps-list">
          ${matchingComps
            .map(
              ({ comp, matchedItems, score }) => `
                <div class="slam-comp-row">
                  <div class="slam-comp-info">
                    <div class="slam-comp-title-line">
                      <span class="tier-badge" data-tier="${esc(comp.tier)}">${esc(comp.tier)}</span>
                      <span class="comp-title">${esc(comp.title)}</span>
                      <span class="badge-ver">${esc(t('slamMatchedCount', { n: score }))}</span>
                    </div>
                    <div class="slam-comp-items">
                      ${matchedItems.map((mi) => `<img src="${esc(mi.icon)}" title="${esc(mi.name)}" alt="">`).join('')}
                    </div>
                  </div>
                  <button type="button" class="comp-jump-pill" data-slam-jump="${esc(comp.id)}">${esc(t('slamViewInMeta'))}</button>
                </div>`,
            )
            .join('')}
        </div>`
      : `<div class="slam-hint">${esc(t('slamNoComps'))}</div>`;

    resultsEl.innerHTML = `
      <div class="section-label">${icon('sparkle')}<span>${esc(t('slamResultsTitle'))}</span></div>
      <div class="slam-results-grid">
        <div>
          <div class="slam-sub-title">${esc(t('slamCraftableHeading', { n: craftable.length }))}</div>
          ${craftableHtml}
        </div>
        <div>
          <div class="slam-sub-title">${esc(t('slamMatchingCompsHeading'))}</div>
          ${compsHtml}
        </div>
      </div>
    `;

    for (const btn of resultsEl.querySelectorAll('[data-slam-jump]')) {
      btn.addEventListener('click', () => jumpToMetaComp(btn.dataset.slamJump));
    }
  }

  function renderItemsGrid() {
    renderItemSlamBar();
    const grid = $('item-grid');
    const countEl = $('item-count-badge');
    if (!grid) return;

    if (state.itemsLoading && !state.itemsPayload) {
      grid.innerHTML = catalogSkeletonHtml(8);
      if (countEl) countEl.textContent = '';
      return;
    }
    if (state.itemsError && !state.itemsPayload) {
      grid.innerHTML = `<div class="empty-state">${esc(state.itemsError)}</div>`;
      if (countEl) countEl.textContent = '';
      return;
    }

    const q = state.itemSearch.trim().toLowerCase();
    const list = (state.itemsPayload?.items ?? []).filter((it) => {
      if (state.itemCat !== 'all' && it.category !== state.itemCat) return false;
      if (state.itemTier !== 'all' && it.tier !== state.itemTier) return false;
      if (q) {
        const hay = [it.name, it.en_name, ...(it.best_units ?? []).map((u) => u.name), ...(it.best_comps ?? []).map((c) => c.title)]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (countEl) countEl.textContent = t('itemCountSummary', { n: list.length });
    if (!list.length) {
      grid.innerHTML = `<div class="empty-state">${esc(t('noItems'))}</div>`;
      return;
    }

    grid.innerHTML = list
      .map((it) => {
        const recipeHtml = it.recipe?.length
          ? `<div class="cat-meta-row">
              <span class="cat-meta-label">${esc(t('recipeLabel'))}:</span>
              <span class="recipe-pair">${it.recipe
                .map((r) => `<img src="${esc(r.icon)}" title="${esc(r.name)}" alt="" loading="lazy">`)
                .join('<span>+</span>')}</span>
            </div>`
          : '';

        const holdersHtml = it.best_units?.length
          ? `<div class="cat-meta-row">
              <span class="cat-meta-label">${esc(t('bestHoldersLabel'))}:</span>
              ${it.best_units
                .slice(0, 4)
                .map((u) => `<span class="mini-holder c${u.cost || 1}"><img src="${esc(u.icon)}" alt="" loading="lazy">${esc(u.name)}</span>`)
                .join('')}
            </div>`
          : '';

        const compsHtml = it.best_comps?.length
          ? `<div class="cat-meta-row">
              <span class="cat-meta-label">${esc(t('bestCompsLabel'))}:</span>
              ${it.best_comps
                .slice(0, 3)
                .map(
                  (c) =>
                    `<button type="button" class="comp-jump-pill" data-jump-comp="${esc(c.id)}" title="${esc(t('clickToViewComp'))}">[${esc(c.tier)}] ${esc(c.title)}</button>`,
                )
                .join('')}
            </div>`
          : '';

        return `
          <article class="catalog-card" data-tier="${esc(it.tier)}">
            <div class="cat-card-head">
              <img class="cat-icon" src="${esc(it.icon)}" alt="" loading="lazy">
              <div class="cat-title-col">
                <div class="cat-name">${esc(it.name)}</div>
                <div class="cat-sub">${esc(it.en_name && it.en_name !== it.name ? it.en_name : it.category)}</div>
              </div>
              <span class="tier-badge" data-tier="${esc(it.tier)}">${esc(it.tier)}</span>
            </div>
            <div class="comp-stats-line">
              <span class="stat-avg">${esc(t('avgPlace'))}: ${it.avg_place?.toFixed(2) ?? '—'}</span>
              <span>${esc(t('top4Rate'))}: ${pct(it.top4_rate)}</span>
              <span>${esc(t('winRate'))}: ${pct(it.win_rate)}</span>
            </div>
            ${recipeHtml}
            ${holdersHtml}
            ${compsHtml}
          </article>`;
      })
      .join('');

    for (const btn of grid.querySelectorAll('[data-jump-comp]')) {
      btn.addEventListener('click', () => jumpToMetaComp(btn.dataset.jumpComp));
    }
  }

  async function loadItems(forceRefresh = false) {
    state.itemsLoading = true;
    state.itemsError = null;
    $('btn-item-refresh')?.classList.add('spinning');
    if (!state.itemsPayload) renderItemsGrid();
    try {
      state.itemsPayload = await getItemsData({
        locale: i18n.getMetaTftLocale(),
        refresh: forceRefresh,
        comps: state.payload?.comps ?? [],
      });
    } catch (err) {
      state.itemsError = err?.message || String(err);
    } finally {
      state.itemsLoading = false;
      $('btn-item-refresh')?.classList.remove('spinning');
      renderItemsGrid();
      if (!$('tables-section')?.hidden) renderTablesView();
    }
  }

  /* ---------- Team Codes Vault View ---------- */
  function openTeamCodeForm(existing = null) {
    state.tcFormOpen = true;
    state.tcEditingId = existing?.id ?? null;
    $('tc-form-wrap').hidden = false;
    $('tc-edit-id').value = existing?.id ?? '';
    $('tc-title-input').value = existing?.title ?? '';
    $('tc-code-input').value = existing?.code ?? '';
    $('tc-notes-input').value = existing?.notes ?? '';
    $('tc-pin-input').checked = Boolean(existing?.is_pinned);
    $('tc-form-error').hidden = true;
    $('tc-title-input').focus();
  }

  function closeTeamCodeForm() {
    state.tcFormOpen = false;
    state.tcEditingId = null;
    $('tc-form-wrap').hidden = true;
    $('tc-form-error').hidden = true;
  }

  async function loadTeamCodes() {
    const res = await fetchTeamCodesList();
    state.teamCodes = res.teamCodes;
    state.teamCodesViaApi = res.viaApi;
    state.teamCodesLoaded = true;
    renderTeamCodesGrid();
  }

  async function handleSaveTeamCode(e) {
    e.preventDefault();
    const title = $('tc-title-input').value.trim();
    const code = $('tc-code-input').value.trim();
    const notes = $('tc-notes-input').value.trim();
    const is_pinned = $('tc-pin-input').checked;
    const editId = $('tc-edit-id').value.trim() || null;

    if (!title || !code) {
      const errEl = $('tc-form-error');
      errEl.textContent = t('teamCodesRequiredErr');
      errEl.hidden = false;
      return;
    }

    const res = await upsertTeamCodeItem({
      id: editId,
      title,
      code,
      tft_set: state.payload?.set_id || '',
      notes,
      is_pinned,
    });
    state.teamCodesViaApi = res.viaApi;
    const next = state.teamCodes.filter((tc) => tc.id !== res.teamCode.id);
    next.push(res.teamCode);
    state.teamCodes = core.sortTeamCodes(next);
    saveLocalTeamCodes(state.teamCodes);
    closeTeamCodeForm();
    renderTeamCodesGrid();
  }

  async function handleTogglePinTeamCode(tc) {
    const res = await upsertTeamCodeItem({
      id: tc.id,
      title: tc.title,
      code: tc.code,
      tft_set: tc.tft_set || state.payload?.set_id || '',
      notes: tc.notes || '',
      is_pinned: !tc.is_pinned,
    });
    state.teamCodesViaApi = res.viaApi;
    const next = state.teamCodes.filter((item) => item.id !== res.teamCode.id);
    next.push(res.teamCode);
    state.teamCodes = core.sortTeamCodes(next);
    saveLocalTeamCodes(state.teamCodes);
    renderTeamCodesGrid();
  }

  async function handleDeleteTeamCode(id) {
    const res = await deleteTeamCodeItem(id);
    state.teamCodesViaApi = res.viaApi;
    state.teamCodes = state.teamCodes.filter((tc) => tc.id !== id);
    saveLocalTeamCodes(state.teamCodes);
    renderTeamCodesGrid();
  }

  async function handleCopyTeamCode(tc) {
    const ok = await copyText(tc.code);
    if (!ok) {
      pushToast(t('linkCopyFailed'));
      return;
    }
    state.tcCopiedId = tc.id;
    pushToast(t('toastCopiedTeamCode', { title: tc.title }));
    renderTeamCodesGrid();
    setTimeout(() => {
      if (state.tcCopiedId === tc.id) {
        state.tcCopiedId = null;
        renderTeamCodesGrid();
      }
    }, 1800);
  }

  function renderTeamCodesGrid() {
    const grid = $('team-codes-grid');
    const syncBadge = $('tc-sync-badge');
    const countBadge = $('tc-count-badge');
    if (!grid) return;

    if (syncBadge) {
      syncBadge.className = state.teamCodesViaApi ? 'tft-pill live' : 'tft-pill';
      syncBadge.textContent = state.teamCodesViaApi ? t('teamCodesSyncApi') : t('teamCodesSyncLocal');
    }

    const q = state.tcSearch.trim().toLowerCase();
    const list = core.sortTeamCodes(state.teamCodes).filter((tc) => {
      if (!q) return true;
      return `${tc.title} ${tc.notes || ''} ${tc.code}`.toLowerCase().includes(q);
    });

    if (countBadge) countBadge.textContent = t('teamCodesCountSummary', { n: list.length });
    if (!list.length) {
      grid.innerHTML = `<div class="empty-state">${esc(t('teamCodesEmpty'))}</div>`;
      return;
    }

    grid.innerHTML = list
      .map((tc) => {
        const isCopied = state.tcCopiedId === tc.id;
        return `
          <article class="tc-card ${tc.is_pinned ? 'pinned' : ''}" data-tc-id="${esc(tc.id)}">
            <div class="tc-card-head">
              <span class="tc-card-title" title="${esc(tc.title)}">${esc(tc.title)}</span>
              ${tc.is_pinned ? `<span class="pinned-pill">${esc(t('pinnedBadge'))}</span>` : ''}
            </div>
            <div class="tc-code-box mono" title="${esc(tc.code)}">${esc(tc.code)}</div>
            ${tc.notes ? `<div class="tc-notes">${esc(tc.notes)}</div>` : ''}
            <div class="tc-card-actions">
              <button type="button" class="tc-copy-btn ${isCopied ? 'copied' : ''}" data-tc-copy="${esc(tc.id)}">
                ${icon(isCopied ? 'check' : 'copy')}<span>${esc(isCopied ? t('teamCodesCopied') : t('teamCodesCopyBtn'))}</span>
              </button>
              <div class="tc-action-group">
                <button type="button" class="chip-btn ${tc.is_pinned ? 'gold' : ''}" data-tc-pin="${esc(tc.id)}" title="${esc(tc.is_pinned ? t('teamCodesUnpinBtn') : t('teamCodesPinBtn'))}">
                  ${icon(tc.is_pinned ? 'pinFilled' : 'pin')}
                </button>
                <button type="button" class="chip-btn" data-tc-edit="${esc(tc.id)}" title="${esc(t('teamCodesEditBtn'))}">
                  ${icon('edit')}
                </button>
                <button type="button" class="chip-btn danger" data-tc-del="${esc(tc.id)}" title="${esc(t('teamCodesDeleteBtn'))}">
                  ${icon('trash')}
                </button>
              </div>
            </div>
          </article>`;
      })
      .join('');

    for (const btn of grid.querySelectorAll('[data-tc-copy]')) {
      btn.addEventListener('click', () => {
        const tc = state.teamCodes.find((item) => item.id === btn.dataset.tcCopy);
        if (tc) handleCopyTeamCode(tc);
      });
    }
    for (const btn of grid.querySelectorAll('[data-tc-pin]')) {
      btn.addEventListener('click', () => {
        const tc = state.teamCodes.find((item) => item.id === btn.dataset.tcPin);
        if (tc) handleTogglePinTeamCode(tc);
      });
    }
    for (const btn of grid.querySelectorAll('[data-tc-edit]')) {
      btn.addEventListener('click', () => {
        const tc = state.teamCodes.find((item) => item.id === btn.dataset.tcEdit);
        if (tc) openTeamCodeForm(tc);
      });
    }
    for (const btn of grid.querySelectorAll('[data-tc-del]')) {
      btn.addEventListener('click', () => handleDeleteTeamCode(btn.dataset.tcDel));
    }
  }

  /* ---------- Reference Tables + 8x8 Craft Matrix View ---------- */
  function renderTablesView() {
    const grid = $('tables-bento-grid');
    const activeBadge = $('tables-active-lvl-badge');
    if (!grid) return;

    const activeLvl = Math.max(2, Math.min(10, Number(state.selectedLevel || state.tableActiveLevel) || 8));
    if (activeBadge) activeBadge.textContent = t('tablesActiveLvlBadge', { n: activeLvl });

    const rollRowsHtml = Object.entries(core.TFT_ROLL_ODDS)
      .map(([lvlStr, odds]) => {
        const lvl = Number(lvlStr);
        const isActive = lvl === activeLvl;
        return `
          <tr class="clickable-lvl-row ${isActive ? 'active-level-row' : ''}" data-table-lvl="${lvl}">
            <td>Lv ${lvl}${isActive ? ' ★' : ''}</td>
            ${odds.map((val, idx) => `<td class="num odds-val ${val === 0 ? 'zero' : `c${idx + 1}`}">${val}%</td>`).join('')}
          </tr>`;
      })
      .join('');

    const poolRowsHtml = core.TFT_POOL_SIZES.map(
      (p) => `
        <tr>
          <td><span class="cost-dot c${p.cost}">${p.cost}-cost</span></td>
          <td class="num mono">${p.pool}</td>
          <td class="num mono">3</td>
          <td class="num mono">9</td>
        </tr>`,
    ).join('');

    const xpRowsHtml = core.TFT_XP_LEVELS.map(
      (row) => `
        <tr class="${row.level === activeLvl ? 'active-level-row' : ''}">
          <td>Lv ${row.level}</td>
          <td class="num mono">${row.xp} XP</td>
          <td class="num mono">${esc(row.stage)}</td>
        </tr>`,
    ).join('');

    const streakRowsHtml = core.TFT_STREAK_GOLD.map(
      (row) => `
        <tr>
          <td>${esc(row.streak)}</td>
          <td class="num mono gold-val">${esc(row.bonus)}</td>
        </tr>`,
    ).join('');

    const interestRowsHtml = core.TFT_INTEREST_GOLD.map(
      (row) => `
        <tr>
          <td class="mono">${esc(row.bank)}</td>
          <td class="num mono teal-val">${esc(row.interest)}</td>
        </tr>`,
    ).join('');

    let craftCardBody = `<div class="muted-fallback">${esc(t('tablesCraftLoading'))}</div>`;
    if (state.itemsPayload?.items?.length) {
      const { components, cells } = core.buildItemCraftMatrix(state.itemsPayload.items);
      if (components.length) {
        const selectedItem = state.selectedMatrixItemId
          ? state.itemsPayload.items.find((x) => x.id === state.selectedMatrixItemId)
          : null;
        const previewHtml = selectedItem
          ? `<div class="matrix-preview-bar">
              <span class="tier-badge" data-tier="${esc(selectedItem.tier)}">${esc(selectedItem.tier)}</span>
              <img class="matrix-preview-ico" src="${esc(selectedItem.icon)}" alt="">
              <div class="matrix-preview-info">
                <strong>${esc(selectedItem.name)}</strong>
                <span class="mono">${esc(t('avgPlace'))} ${selectedItem.avg_place?.toFixed(2) ?? '—'} · Top 4 ${pct(selectedItem.top4_rate)} · Win ${pct(selectedItem.win_rate)}</span>
              </div>
              <div class="matrix-preview-recipe">
                ${(selectedItem.recipe ?? []).map((r) => `<img src="${esc(r.icon)}" title="${esc(r.name)}" alt="">`).join('<span>+</span>')}
              </div>
              ${
                selectedItem.best_units?.length
                  ? `<div class="matrix-preview-holders">${selectedItem.best_units
                      .slice(0, 3)
                      .map((u) => `<span class="mini-holder c${u.cost || 1}"><img src="${esc(u.icon)}" alt="">${esc(u.name)}</span>`)
                      .join('')}</div>`
                  : ''
              }
            </div>`
          : '';

        craftCardBody = `
          ${previewHtml}
          <div class="craft-matrix-scroll">
            <table class="craft-matrix">
              <thead>
                <tr>
                  <th class="matrix-corner">×</th>
                  ${components
                    .map(
                      (c) =>
                        `<th title="${esc(c.name)}"><img class="matrix-comp-ico" src="${esc(c.icon)}" alt="${esc(c.name)}"></th>`,
                    )
                    .join('')}
                </tr>
              </thead>
              <tbody>
                ${components
                  .map(
                    (rowComp, rIdx) => `
                  <tr>
                    <th title="${esc(rowComp.name)}"><img class="matrix-comp-ico" src="${esc(rowComp.icon)}" alt="${esc(rowComp.name)}"></th>
                    ${components
                      .map((colComp, cIdx) => {
                        const pairKey = [rowComp.id, colComp.id].sort().join('|');
                        const item = cells.get(pairKey);
                        if (!item) return '<td class="matrix-empty">—</td>';
                        const isSel = state.selectedMatrixItemId === item.id;
                        const isDiag = rIdx === cIdx;
                        const tip = `${item.name} (${rowComp.name} + ${colComp.name}) · [${item.tier}] ${item.avg_place?.toFixed(2) ?? ''}`;
                        return `
                          <td class="matrix-cell ${isSel ? 'selected' : ''} ${isDiag ? 'diag' : ''}" data-matrix-item="${esc(item.id)}" title="${esc(tip)}">
                            <img src="${esc(item.icon)}" alt="${esc(item.name)}" loading="lazy">
                            <span class="matrix-tier-dot" data-tier="${esc(item.tier)}">${esc(item.tier)}</span>
                          </td>`;
                      })
                      .join('')}
                  </tr>`,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>`;
      } else {
        craftCardBody = `<div class="muted-fallback">${esc(t('tablesCraftNoData'))}</div>`;
      }
    } else if (state.itemsError) {
      craftCardBody = `<div class="muted-fallback">${esc(t('tablesCraftNoData'))}</div>`;
    }

    grid.innerHTML = `
      <article class="ref-card">
        <div class="ref-card-head">
          <div class="section-label">${icon('table')}<span>${esc(t('tablesRollOddsTitle'))}</span></div>
          <span class="ref-sub">${esc(t('tablesRollOddsSub'))}</span>
        </div>
        <table class="ref-table">
          <thead>
            <tr>
              <th>${esc(t('tablesColLevel'))}</th>
              <th class="num" style="color:var(--cost-1)">1★</th>
              <th class="num" style="color:var(--cost-2)">2★</th>
              <th class="num" style="color:var(--cost-3)">3★</th>
              <th class="num" style="color:var(--cost-4)">4★</th>
              <th class="num" style="color:var(--cost-5)">5★</th>
            </tr>
          </thead>
          <tbody>${rollRowsHtml}</tbody>
        </table>
      </article>

      <article class="ref-card">
        <div class="ref-card-head">
          <div class="section-label">${icon('champions')}<span>${esc(t('tablesPoolTitle'))}</span></div>
          <span class="ref-sub">${esc(t('tablesPoolCopiesNote'))}</span>
        </div>
        <table class="ref-table">
          <thead>
            <tr>
              <th>${esc(t('tablesColCost'))}</th>
              <th class="num">${esc(t('tablesColCopies'))}</th>
              <th class="num">${esc(t('tablesCol2Star'))}</th>
              <th class="num">${esc(t('tablesCol3Star'))}</th>
            </tr>
          </thead>
          <tbody>${poolRowsHtml}</tbody>
        </table>
      </article>

      <article class="ref-card">
        <div class="ref-card-head">
          <div class="section-label">${icon('level')}<span>${esc(t('tablesXpTitle'))}</span></div>
        </div>
        <table class="ref-table">
          <thead>
            <tr>
              <th>${esc(t('tablesColLevel'))}</th>
              <th class="num">${esc(t('tablesColXp'))}</th>
              <th class="num">${esc(t('tablesColStage'))}</th>
            </tr>
          </thead>
          <tbody>${xpRowsHtml}</tbody>
        </table>
        <div class="timing-chips">
          <span class="timing-chip">Slow Roll Lv6 <strong>3-2</strong></span>
          <span class="timing-chip">Slow Roll Lv7 <strong>4-1</strong></span>
          <span class="timing-chip">Fast 8 <strong>4-2</strong></span>
          <span class="timing-chip">Fast 9 <strong>4-5 / 5-1</strong></span>
        </div>
      </article>

      <article class="ref-card">
        <div class="ref-card-head">
          <div class="section-label">${icon('trophy')}<span>${esc(t('tablesStreakTitle'))}</span></div>
        </div>
        <div class="streak-split-grid">
          <table class="ref-table">
            <thead>
              <tr>
                <th>${esc(t('tablesColStreak'))}</th>
                <th class="num">${esc(t('tablesColBonus'))}</th>
              </tr>
            </thead>
            <tbody>${streakRowsHtml}</tbody>
          </table>
          <table class="ref-table">
            <thead>
              <tr>
                <th>${esc(t('tablesColGold'))}</th>
                <th class="num">${esc(t('tablesColInterest'))}</th>
              </tr>
            </thead>
            <tbody>${interestRowsHtml}</tbody>
          </table>
        </div>
      </article>

      <article class="ref-card span-2">
        <div class="ref-card-head">
          <div class="section-label">${icon('items')}<span>${esc(t('tablesCraftMatrixTitle'))}</span></div>
          <span class="ref-sub">${esc(t('tablesCraftMatrixSub'))}</span>
        </div>
        ${craftCardBody}
      </article>
    `;

    for (const row of grid.querySelectorAll('[data-table-lvl]')) {
      row.addEventListener('click', () => {
        state.tableActiveLevel = Number(row.dataset.tableLvl);
        state.selectedLevel = state.tableActiveLevel;
        renderTablesView();
      });
    }
    for (const cell of grid.querySelectorAll('[data-matrix-item]')) {
      cell.addEventListener('click', () => {
        state.selectedMatrixItemId = cell.dataset.matrixItem;
        renderTablesView();
      });
    }
  }

  /* ---------- Quick Notes View ---------- */
  function flashNotesSaved() {
    const el = $('notes-save-indicator');
    if (!el) return;
    el.textContent = t('notesSaved');
    el.hidden = false;
    if (state.noteSaveTimer) clearTimeout(state.noteSaveTimer);
    state.noteSaveTimer = setTimeout(() => {
      el.hidden = true;
    }, 1600);
  }

  function createNewNote() {
    const note = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: '',
      body: '',
      pinned: false,
      updatedAt: Date.now(),
    };
    state.notes = core.sortNotes([note, ...state.notes]);
    state.activeNoteId = note.id;
    saveLocalNotes(state.notes);
    renderNotesView();
    $('note-title-input')?.focus();
  }

  function renderNotesView() {
    const wrap = $('notes-workspace');
    const countBadge = $('notes-count-badge');
    if (!wrap) return;

    const sorted = core.sortNotes(state.notes);
    state.notes = sorted;
    if (countBadge) countBadge.textContent = t('notesCountSummary', { n: sorted.length });

    if (!sorted.length) {
      state.activeNoteId = null;
      wrap.innerHTML = `<div class="empty-state">${esc(t('notesEmpty'))}</div>`;
      return;
    }

    if (!state.activeNoteId || !sorted.some((n) => n.id === state.activeNoteId)) {
      state.activeNoteId = sorted[0].id;
    }
    const active = sorted.find((n) => n.id === state.activeNoteId) || sorted[0];

    const listHtml = sorted
      .map((n) => {
        const isActive = n.id === active.id;
        const titleText = (n.title || '').trim() || t('notesUntitled');
        const previewText = (n.body || '').replace(/\s+/g, ' ').trim().slice(0, 64) || '…';
        return `
          <button type="button" class="note-list-item ${isActive ? 'active' : ''} ${n.pinned ? 'pinned' : ''}" data-note-id="${esc(n.id)}">
            <div class="note-item-top">
              <span class="note-item-title">${esc(titleText)}</span>
              ${n.pinned ? `<span class="note-item-pin">${icon('pinFilled')}</span>` : ''}
            </div>
            <span class="note-item-preview">${esc(previewText)}</span>
          </button>`;
      })
      .join('');

    wrap.innerHTML = `
      <div class="notes-list-pane">${listHtml}</div>
      <div class="notes-editor-pane">
        <div class="notes-editor-head">
          <input id="note-title-input" type="text" class="notes-title-input" value="${esc(active.title || '')}" placeholder="${esc(t('notesTitlePlaceholder'))}" autocomplete="off">
          <button type="button" id="btn-note-pin" class="chip-btn ${active.pinned ? 'gold' : ''}" title="${esc(active.pinned ? t('notesUnpinBtn') : t('notesPinBtn'))}">
            ${icon(active.pinned ? 'pinFilled' : 'pin')}
            <span>${esc(active.pinned ? t('notesUnpinBtn') : t('notesPinBtn'))}</span>
          </button>
          <button type="button" id="btn-note-delete" class="chip-btn danger" title="${esc(t('notesDeleteBtn'))}">
            ${icon('trash')}
          </button>
        </div>
        <textarea id="note-body-input" class="notes-body-input" placeholder="${esc(t('notesBodyPlaceholder'))}">${esc(active.body || '')}</textarea>
      </div>
    `;

    for (const item of wrap.querySelectorAll('[data-note-id]')) {
      item.addEventListener('click', () => {
        state.activeNoteId = item.dataset.noteId;
        renderNotesView();
      });
    }

    const updateActiveNote = (patch) => {
      state.notes = state.notes.map((n) => (n.id === active.id ? { ...n, ...patch, updatedAt: Date.now() } : n));
      saveLocalNotes(state.notes);
      flashNotesSaved();
      const listItem = wrap.querySelector(`[data-note-id="${CSS.escape(active.id)}"]`);
      if (listItem) {
        const updated = state.notes.find((n) => n.id === active.id);
        const tEl = listItem.querySelector('.note-item-title');
        const pEl = listItem.querySelector('.note-item-preview');
        if (tEl && updated) tEl.textContent = (updated.title || '').trim() || t('notesUntitled');
        if (pEl && updated) pEl.textContent = (updated.body || '').replace(/\s+/g, ' ').trim().slice(0, 64) || '…';
      }
    };

    $('note-title-input')?.addEventListener('input', (e) => updateActiveNote({ title: e.target.value }));
    $('note-body-input')?.addEventListener('input', (e) => updateActiveNote({ body: e.target.value }));
    $('btn-note-pin')?.addEventListener('click', () => {
      state.notes = core.sortNotes(
        state.notes.map((n) => (n.id === active.id ? { ...n, pinned: !n.pinned, updatedAt: Date.now() } : n)),
      );
      saveLocalNotes(state.notes);
      flashNotesSaved();
      renderNotesView();
    });
    $('btn-note-delete')?.addEventListener('click', () => {
      state.notes = state.notes.filter((n) => n.id !== active.id);
      state.activeNoteId = state.notes[0]?.id ?? null;
      saveLocalNotes(state.notes);
      renderNotesView();
    });
  }

  /* ---------- Event Wiring ---------- */
  function wireSearchInput(inputId, clearId, onChange) {
    const inp = $(inputId);
    const clr = $(clearId);
    if (!inp || !clr) return;
    inp.addEventListener('input', () => {
      clr.hidden = !inp.value;
      onChange(inp.value);
    });
    clr.addEventListener('click', () => {
      inp.value = '';
      clr.hidden = true;
      onChange('');
      inp.focus();
    });
  }

  for (const btn of document.querySelectorAll('#meta-source-switch .src-btn')) {
    btn.addEventListener('click', () => {
      if (state.source === btn.dataset.source) return;
      state.source = btn.dataset.source;
      state.selectedId = null;
      writePref(META_SOURCE_KEY, state.source);
      renderMetaBanner();
      loadMeta(false);
    });
  }

  for (const pill of document.querySelectorAll('#meta-tier-pills .tier-pill')) {
    pill.addEventListener('click', () => {
      state.tierFilter = pill.dataset.tier;
      for (const p of document.querySelectorAll('#meta-tier-pills .tier-pill')) p.classList.toggle('active', p === pill);
      renderTierlistsBoard();
    });
  }

  for (const pill of document.querySelectorAll('#meta-style-pills .tier-pill')) {
    pill.addEventListener('click', () => {
      state.styleFilter = pill.dataset.style;
      for (const p of document.querySelectorAll('#meta-style-pills .tier-pill')) p.classList.toggle('active', p === pill);
      renderTierlistsBoard();
    });
  }

  $('meta-rank')?.addEventListener('change', (e) => {
    state.rank = e.target.value;
    if (state.source === 'metatft') loadMeta(false);
    onUrlSync?.();
  });
  $('meta-days')?.addEventListener('change', (e) => {
    state.days = e.target.value;
    if (state.source === 'metatft') loadMeta(false);
    onUrlSync?.();
  });
  $('btn-meta-refresh')?.addEventListener('click', () => loadMeta(true));

  wireSearchInput('meta-search-input', 'meta-search-clear', (v) => {
    state.searchQuery = v;
    renderTierlistsBoard();
  });

  // Augments events
  for (const pill of document.querySelectorAll('#aug-rarity-pills .tier-pill')) {
    pill.addEventListener('click', () => {
      state.augRarity = pill.dataset.rarity;
      for (const p of document.querySelectorAll('#aug-rarity-pills .tier-pill')) p.classList.toggle('active', p === pill);
      renderAugmentsGrid();
    });
  }
  for (const pill of document.querySelectorAll('#aug-stage-pills .tier-pill')) {
    pill.addEventListener('click', () => {
      state.augStage = pill.dataset.stage;
      for (const p of document.querySelectorAll('#aug-stage-pills .tier-pill')) p.classList.toggle('active', p === pill);
      renderAugmentsGrid();
    });
  }
  for (const pill of document.querySelectorAll('#aug-tier-pills .tier-pill')) {
    pill.addEventListener('click', () => {
      state.augTier = pill.dataset.tier;
      for (const p of document.querySelectorAll('#aug-tier-pills .tier-pill')) p.classList.toggle('active', p === pill);
      renderAugmentsGrid();
    });
  }
  $('btn-aug-refresh')?.addEventListener('click', () => loadAugments(true));
  wireSearchInput('aug-search-input', 'aug-search-clear', (v) => {
    state.augSearch = v;
    renderAugmentsGrid();
  });

  // Items events
  for (const pill of document.querySelectorAll('#item-cat-pills .tier-pill')) {
    pill.addEventListener('click', () => {
      state.itemCat = pill.dataset.cat;
      for (const p of document.querySelectorAll('#item-cat-pills .tier-pill')) p.classList.toggle('active', p === pill);
      renderItemsGrid();
    });
  }
  for (const pill of document.querySelectorAll('#item-tier-pills .tier-pill')) {
    pill.addEventListener('click', () => {
      state.itemTier = pill.dataset.tier;
      for (const p of document.querySelectorAll('#item-tier-pills .tier-pill')) p.classList.toggle('active', p === pill);
      renderItemsGrid();
    });
  }
  $('btn-item-refresh')?.addEventListener('click', () => loadItems(true));
  wireSearchInput('item-search-input', 'item-search-clear', (v) => {
    state.itemSearch = v;
    renderItemsGrid();
  });

  // Team codes events
  $('btn-tc-new')?.addEventListener('click', () => {
    if (state.tcFormOpen && !state.tcEditingId) closeTeamCodeForm();
    else openTeamCodeForm(null);
  });
  $('btn-tc-cancel')?.addEventListener('click', closeTeamCodeForm);
  $('tc-form')?.addEventListener('submit', handleSaveTeamCode);
  wireSearchInput('tc-search-input', 'tc-search-clear', (v) => {
    state.tcSearch = v;
    renderTeamCodesGrid();
  });

  // Notes events
  $('btn-note-new')?.addEventListener('click', createNewNote);

  function syncUrlParams(params) {
    if (Object.hasOwn(META_RANKS, params.get('mr') ?? '')) state.rank = params.get('mr');
    if (META_DAYS.includes(params.get('md'))) state.days = params.get('md');
    if ($('meta-rank')) $('meta-rank').value = state.rank;
    if ($('meta-days')) $('meta-days').value = state.days;
  }

  return {
    getMetaState: () => ({ rank: state.rank, days: state.days }),
    applyUrlParams: syncUrlParams,
    onTabActivated(tab) {
      if (tab === 'meta') {
        renderMetaBanner();
        if (!state.payload && !state.loading) loadMeta(false);
        else renderTierlistsBoard();
        if (!state.augmentsPayload && !state.augmentsLoading) loadAugments(false);
        if (!state.teamCodesLoaded) loadTeamCodes();
      } else if (tab === 'augments') {
        if (!state.payload && !state.loading) loadMeta(false);
        if (!state.augmentsPayload && !state.augmentsLoading) loadAugments(false);
        else renderAugmentsGrid();
      } else if (tab === 'items') {
        if (!state.payload && !state.loading) loadMeta(false);
        if (!state.itemsPayload && !state.itemsLoading) loadItems(false);
        else renderItemsGrid();
      } else if (tab === 'team-codes') {
        renderTeamCodesGrid();
        if (!state.teamCodesLoaded) loadTeamCodes();
      } else if (tab === 'tables') {
        renderTablesView();
        if (!state.itemsPayload && !state.itemsLoading) loadItems(false);
      } else if (tab === 'notes') {
        renderNotesView();
      }
    },
    onLangChanged() {
      state.payload = null;
      state.augmentsPayload = null;
      state.itemsPayload = null;
      const activeSection = !($('meta-section')?.hidden)
        ? 'meta'
        : !($('augments-section')?.hidden)
          ? 'augments'
          : !($('items-section')?.hidden)
            ? 'items'
            : !($('tables-section')?.hidden)
              ? 'tables'
              : !($('notes-section')?.hidden)
                ? 'notes'
                : null;
      if (activeSection === 'meta') loadMeta(false);
      if (activeSection === 'augments') loadAugments(false);
      if (activeSection === 'items') loadItems(false);
      if (activeSection === 'tables') {
        loadItems(false);
        renderTablesView();
      }
      if (activeSection === 'notes') renderNotesView();
      if (!($('team-codes-section')?.hidden)) renderTeamCodesGrid();
    },
    refreshPlayerOverlayStats() {
      if (!state.payload) return;
      const ctx = playerMatchGroups();
      core.enrichMetaPayload(state.payload, null, { groups: ctx.groups });
      if (!$('meta-section')?.hidden) renderTierlistsBoard();
    },
    syncTranslations() {
      renderMetaBanner();
      if (!$('meta-section')?.hidden && state.payload) renderTierlistsBoard();
      if (!$('augments-section')?.hidden && state.augmentsPayload) renderAugmentsGrid();
      if (!$('items-section')?.hidden && state.itemsPayload) renderItemsGrid();
      if (!$('team-codes-section')?.hidden) renderTeamCodesGrid();
      if (!$('tables-section')?.hidden) renderTablesView();
      if (!$('notes-section')?.hidden) renderNotesView();
    },
  };
}
