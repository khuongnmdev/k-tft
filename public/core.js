// Pure data logic (no DOM) — shared by the browser app and the Node self-check.

export const APP_VERSION = '1.5.7';

export const RANKED_QUEUE = 1100;

export const QUEUE_NAMES = {
  1090: 'Thường',
  1100: 'Xếp hạng',
  1130: 'Siêu tốc',
  1160: 'Double Up',
  1170: "Fortune's Favor",
  1180: 'Soul Brawl',
  1210: "Choncc's Treasure",
  6000: 'Galaxies',
  6100: 'Revival',
  6110: 'Festival of Beasts',
  6120: "Pengu's Party",
};

export function queueLabel(queueId, t = null) {
  if (t) {
    if (queueId === 1090) return t('queueNormal');
    if (queueId === 1100) return t('queueRanked');
    if (queueId === 1130) return t('queueHyperRoll');
    if (queueId === 1160) return t('queueDoubleUp');
  }
  return QUEUE_NAMES[queueId] ?? `Queue ${queueId}`;
}

// "TFTSet17" -> "Set 17", "TFTSet9_2" -> "Set 9.5"
export function setLabel(set) {
  const m = /^TFTSet(\d+)(?:_(\d+))?$/.exec(set ?? '');
  if (!m) return set ?? '';
  return m[2] === '2' || m[2] === '5' ? `Set ${m[1]}.5` : `Set ${m[1]}${m[2] ? `_${m[2]}` : ''}`;
}

export function setOrder(set) {
  const m = /^TFTSet(\d+)(?:_(\d+))?$/.exec(set ?? '');
  if (!m) return -1;
  const sub = m[2] ? (m[2] === '2' || m[2] === '5' ? 0.5 : Number(m[2]) / 10) : 0;
  return Number(m[1]) + sub;
}

const CDN = 'https://cdn.metatft.com/file/metatft';
const sized = (url, px) => `https://cdn.metatft.com/cdn-cgi/image/width=${px},height=${px},format=auto/${url}`;

// ---------- Rank <-> numeric (MetaTFT: tier*400 + division*100 + LP, Master+ from 2800) ----------

const TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND'];
const TIER_SHORT = { IRON: 'I', BRONZE: 'B', SILVER: 'S', GOLD: 'G', PLATINUM: 'P', EMERALD: 'E', DIAMOND: 'D', MASTER: 'M' };
const DIVS = ['IV', 'III', 'II', 'I'];

export function ratingToText(v, short = false) {
  if (v == null) return '—';
  if (v >= 2800) return short ? `M+ ${v - 2800}` : `Master+ ${v - 2800} LP`;
  const tier = TIERS[Math.floor(v / 400)] ?? 'IRON';
  const div = DIVS[Math.floor((v % 400) / 100)];
  const lp = v % 100;
  return short ? `${TIER_SHORT[tier]}${div} ${lp}` : `${tier[0]}${tier.slice(1).toLowerCase()} ${div} ${lp} LP`;
}

export function ratingTickLabel(v) {
  if (v >= 2800) return v === 2800 ? 'Master' : `M+${v - 2800}`;
  if (v % 100 !== 0) return '';
  const tier = TIERS[Math.floor(v / 400)] ?? 'IRON';
  return `${TIER_SHORT[tier]} ${DIVS[Math.floor((v % 400) / 100)]}`;
}

export function parseRatingText(text) {
  if (!text) return null;
  const s = String(text).trim().toUpperCase();
  if (!s || s === 'UNRANKED') return null;
  const lpMatch = /(\d+)\s*LP/.exec(s) || /\s(\d+)$/.exec(s);
  const lp = lpMatch ? Number(lpMatch[1]) : 0;
  if (s.includes('CHALLENGER') || s.includes('GRANDMASTER') || s.includes('MASTER')) {
    return 2800 + lp;
  }
  const tierIdx = TIERS.findIndex((t) => s.includes(t));
  if (tierIdx < 0) return null;
  let divIdx = 0;
  if (/\bI\b/.test(s)) divIdx = 3;
  if (/\bII\b/.test(s)) divIdx = 2;
  if (/\bIII\b/.test(s)) divIdx = 1;
  if (/\bIV\b/.test(s)) divIdx = 0;
  return tierIdx * 400 + divIdx * 100 + Math.min(lp, 99);
}

// Extracts ranked standing across every TFT set recorded on the profile (from Set 1 onwards).
export function extractSeasonHistory(profile, currentSet = null) {
  const bySet = new Map();
  const upsert = (rawSet, entry) => {
    if (!/^TFTSet\d+(_\d+)?$/.test(rawSet ?? '') || !entry) return;
    const set = rawSet.replace(/_5$/, '_2');
    const ratingText = entry.rating_text ?? entry.rating ?? '';
    const ratingNumeric =
      typeof entry.rating_numeric === 'number' && entry.rating_numeric > 0
        ? entry.rating_numeric
        : parseRatingText(ratingText);
    if (ratingNumeric == null) return;
    const peakText = entry.peak_rating ?? null;
    const peakNumeric =
      typeof entry.peak_rating_numeric === 'number' && entry.peak_rating_numeric > 0
        ? entry.peak_rating_numeric
        : parseRatingText(peakText);
    const tier = getRankTier(ratingText, ratingNumeric);
    bySet.set(set, {
      set,
      label: setLabel(set),
      ratingText: ratingText || ratingToText(ratingNumeric),
      ratingNumeric,
      peakText,
      peakNumeric,
      games: entry.num_games ?? entry.games ?? null,
      tier,
      color: TIER_COLORS[tier] ?? TIER_COLORS.unranked,
    });
  };

  for (const [s, byQueue] of Object.entries(profile?.rating_history ?? {})) {
    const entry = byQueue?.[RANKED_QUEUE] ?? byQueue?.[String(RANKED_QUEUE)];
    upsert(s, entry);
  }
  const activeSet = currentSet ?? profile?.matches?.[0]?.tft_set ?? null;
  if (activeSet && profile?.ranked) {
    upsert(activeSet, profile.ranked);
  }

  return [...bySet.values()].sort((a, b) => setOrder(a.set) - setOrder(b.set));
}

// Canonical chronological TFT set list spanning from the earliest set in `histories` to the latest.
export function buildSeasonTimeline(histories, currentSet = null) {
  const allSets = new Set();
  for (const list of histories) {
    for (const h of list ?? []) allSets.add(h.set);
  }
  if (!allSets.size) return [];

  const orders = [...allSets].map(setOrder).filter((n) => n > 0);
  if (currentSet && setOrder(currentSet) > 0) orders.push(setOrder(currentSet));
  const minOrd = Math.min(...orders);
  const maxOrd = Math.max(...orders);
  const maxMajor = Math.ceil(maxOrd);

  const canonical = [];
  for (let n = 1; n <= maxMajor; n++) {
    canonical.push(`TFTSet${n}`);
    // Mid-set .5 expansions existed from Set 3.5 through Set 9.5.
    if (n >= 3 && n <= 9) canonical.push(`TFTSet${n}_2`);
  }
  for (const s of allSets) {
    if (!canonical.includes(s)) canonical.push(s);
  }

  return canonical
    .filter((s) => {
      const ord = setOrder(s);
      return ord >= minOrd && ord <= maxOrd;
    })
    .sort((a, b) => setOrder(a) - setOrder(b));
}

// ---------- Static lookups (units / traits / items) ----------

export function cleanTftDesc(raw, curveValues = null, curveTable = null) {
  if (!raw) return '';
  const vals = { ...(curveTable || {}), ...(curveValues || {}) };
  const withNums = String(raw).replace(/<TFTCurveTable\b([^>]*?)\/?>/gi, (_, attrs) => {
    const rowMatch = /\brow=["']([^"']+)["']/i.exec(attrs);
    if (!rowMatch) return '';
    const entry = vals[rowMatch[1]];
    const val = Array.isArray(entry?.[0]) ? entry[0][1] : entry?.[0];
    if (val == null || Number.isNaN(Number(val))) return '';
    if (/\bformat=["']percent["']/i.test(attrs)) {
      return `${Number((Number(val) * 100).toFixed(1))}%`;
    }
    return String(Number(Number(val).toFixed(2)));
  });
  return withNums.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

export function buildLookups(setData) {
  const units = new Map();
  for (const u of setData?.units ?? []) {
    const rawCode = typeof u.code === 'string' ? u.code.trim() : '';
    const code = /^[0-9a-fA-F]{1,3}$/.test(rawCode) ? rawCode.toLowerCase().padStart(3, '0') : null;
    const info = {
      apiName: u.apiName,
      name: (u.name ?? u.apiName).trim(),
      cost: u.cost ?? 0,
      icon: sized(`${CDN}/champions/${u.apiName.toLowerCase()}.png`, 64),
      traitApiNames: Array.isArray(u.traitApiNames) ? u.traitApiNames : [],
      code,
    };
    for (const a of u.assetNames ?? []) units.set(a, info);
    units.set(u.apiName, info);
  }
  for (const [asset, api] of Object.entries(setData?.unitAssetNames ?? {})) {
    if (!units.has(asset) && units.has(api)) units.set(asset, units.get(api));
  }
  const traits = new Map();
  for (const t of setData?.traits ?? []) {
    const info = {
      apiName: t.apiName,
      name: (t.name ?? t.apiName).trim(),
      type: t.type,
      isUnique: t.type === 'unique',
      effects: t.effects ?? [],
      icon: `${CDN}/traits/${t.apiName.toLowerCase()}.png`,
    };
    traits.set(t.apiName, info);
    // Older matches name traits "Set10_X" while the lookup uses "TFT10_X" (and the reverse).
    const m = /^(TFT|Set)(\d+)_(.+)$/.exec(t.apiName);
    if (m) {
      const alias = `${m[1] === 'TFT' ? 'Set' : 'TFT'}${m[2]}_${m[3]}`;
      if (!traits.has(alias)) traits.set(alias, info);
    }
  }
  const items = new Map();
  for (const it of setData?.items ?? []) {
    const mergedTags = [...new Set([...(it.tags ?? []), ...(it.itemTags ?? [])])];
    items.set(it.apiName, {
      id: it.apiName,
      name: (it.name ?? it.apiName).trim(),
      enName: (it.en_name ?? it.name ?? it.apiName).trim(),
      icon: sized(`${CDN}/items/${it.apiName.toLowerCase()}.png`, 40),
      composition: Array.isArray(it.composition) ? it.composition : [],
      tags: mergedTags,
    });
  }
  const augments = new Map();
  for (const a of setData?.augments ?? []) {
    augments.set(a.apiName, {
      id: a.apiName,
      name: (a.name ?? prettyId(a.apiName)).trim(),
      enName: (a.en_name ?? a.name ?? prettyId(a.apiName)).trim(),
      desc: cleanTftDesc(a.desc ?? '', a.curveValues, a.curveTable),
      icon: sized(`${CDN}/augments/${a.apiName.toLowerCase()}.png`, 48),
      rounds: Array.isArray(a.rounds) ? a.rounds : [],
      associatedTraits: Array.isArray(a.associatedTraits) ? a.associatedTraits : [],
      rarity: a.rarity ?? null,
      manualTags: Array.isArray(a.manual_tags) ? a.manual_tags : [],
    });
  }
  const unitsLower = new Map([...units].map(([k, v]) => [k.toLowerCase(), v]));
  const traitsLower = new Map([...traits].map(([k, v]) => [k.toLowerCase(), v]));
  const itemsLower = new Map([...items].map(([k, v]) => [k.toLowerCase(), v]));
  const augmentsLower = new Map([...augments].map(([k, v]) => [k.toLowerCase(), v]));
  return { units, unitsLower, traits, traitsLower, items, itemsLower, augments, augmentsLower };
}

// Readable fallback for ids the lookup doesn't know: "TFT9_TwistedFate" -> "Twisted Fate".
export function prettyId(id) {
  if (!id) return '';
  const s = String(id)
    .replace(/^(DA_|TFT\d*[a-z]?_|Set\d+[a-z]?_)/i, '')
    .replace(/(^|_)18(_|$)|_?(AD|AP)$/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

export function unitInfo(lk, id) {
  if (!id) return { apiName: '', name: '', cost: 0, icon: '', traitApiNames: [], code: null };
  return lk?.units?.get(id) ?? lk?.unitsLower?.get(String(id).toLowerCase()) ?? {
    apiName: id,
    name: prettyId(id),
    cost: 0,
    icon: sized(`${CDN}/champions/${String(id).toLowerCase()}.png`, 64),
    traitApiNames: [],
    code: null,
  };
}

export function itemInfo(lk, id) {
  if (!id) return { id: '', name: '', enName: '', icon: '', composition: [], tags: [] };
  return lk?.items?.get(id) ?? lk?.itemsLower?.get(String(id).toLowerCase()) ?? {
    id,
    name: prettyId(id) || String(id).replace(/^DA_/, ''),
    enName: prettyId(id) || String(id).replace(/^DA_/, ''),
    icon: sized(`${CDN}/items/${String(id).toLowerCase()}.png`, 40),
    composition: [],
    tags: [],
  };
}

export function traitInfo(lk, base) {
  if (!base) return { name: '', icon: '' };
  const t = lk?.traits?.get(base) ?? lk?.traitsLower?.get(String(base).toLowerCase());
  const rawIcon = t?.icon ?? `${CDN}/traits/${String(base).toLowerCase()}.png`;
  return {
    name: t?.name ?? prettyId(base),
    icon: rawIcon.includes('/cdn-cgi/image/') ? rawIcon : sized(rawIcon, 32),
  };
}

export function formatRound(r) {
  if (r == null || isNaN(r)) return '';
  const n = Number(r);
  if (n <= 3) return `1-${n}`;
  const stage = Math.floor((n - 4) / 7) + 2;
  const round = ((n - 4) % 7) + 1;
  return `${stage}-${round}`;
}

function traitName(lk, base) {
  return lk.traits.get(base)?.name ?? prettyId(base);
}

// "DA_18_Hunter_2" -> { base: "DA_18_Hunter", tier: 2 }  (tier = index of the active breakpoint, 1-based)
function parseTrait(s) {
  const m = /^(.*)_(\d+)$/.exec(s);
  return m ? { base: m[1], tier: Number(m[2]) } : { base: s, tier: 1 };
}

const isComponent = (item) => /Component/i.test(item);

// ---------- MetaTFT comp clusters ----------

export function buildClusters(compsData, lk) {
  const details = compsData?.results?.data?.cluster_details;
  if (!details) return [];
  const games = compsData.results.games ?? {};
  return Object.values(details).map((c) => {
    const units = new Set(c.units_string.split(',').map((s) => s.trim()).filter(Boolean));
    const traits = new Map(
      c.traits_string.split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
        const t = parseTrait(s);
        return [t.base, t.tier];
      }),
    );
    // name_string is the curated title MetaTFT shows; the `name` array is auto-generated and often differs.
    const nameIds = c.name_string
      ? c.name_string.split(',').map((s) => s.trim()).filter(Boolean)
      : (c.name ?? []).map((n) => n.name);
    const nameParts = nameIds.map((id) => ({
      type: lk.traits.has(id) ? 'trait' : lk.augments.has(id) ? 'augment' : 'unit',
      id,
    }));
    const label = nameParts
      .map((n) =>
        n.type === 'trait' ? traitName(lk, n.id) : n.type === 'augment' ? lk.augments.get(n.id).name : unitInfo(lk, n.id).name,
      )
      .join(' ');
    return {
      key: `c${c.Cluster}`,
      id: c.Cluster,
      label: label || c.name_string,
      units,
      traits,
      nameParts,
      metaCount: games[c.Cluster]?.[0]?.count ?? c.overall?.count ?? 0,
      metaAvg: games[c.Cluster]?.[0]?.avg ?? c.overall?.avg ?? null,
      stars: new Set(c.stars ?? []),
      builds: (c.builds ?? []).map((b) => ({ unit: b.unit, items: b.buildName ?? [] })),
      levelling: c.levelling ?? null,
    };
  });
}

// Similarity of one board to one cluster, 0..1.
function clusterScore(board, c) {
  let hit = 0;
  for (const u of c.units) if (board.unitIds.has(u)) hit++;
  const unitScore = c.units.size ? hit / c.units.size : 0;

  let tSum = 0;
  for (const [base, tier] of c.traits) tSum += Math.min((board.traitTiers.get(base) ?? 0) / tier, 1);
  const traitScore = c.traits.size ? tSum / c.traits.size : 0;

  // Augment name parts can't be checked: match summaries don't carry augments.
  let nSum = 0;
  let nCount = 0;
  for (const n of c.nameParts) {
    if (n.type === 'unit') nSum += board.unitIds.has(n.id) ? 1 : 0;
    else if (n.type === 'trait') nSum += Math.min((board.traitTiers.get(n.id) ?? 0) / (c.traits.get(n.id) ?? 1), 1);
    else continue;
    nCount++;
  }
  const nameScore = nCount ? nSum / nCount : unitScore;

  return 0.4 * unitScore + 0.25 * traitScore + 0.35 * nameScore;
}

export const CLUSTER_MIN_SCORE = 0.55;

// ---------- Board helpers ----------

function pickCarry(units) {
  let best = null;
  let bestKey = -1;
  for (const u of units) {
    const nItems = u.items.filter((i) => !isComponent(i)).length;
    const key = nItems * 100 + u.tier * 10 + u.cost;
    if (key > bestKey) {
      bestKey = key;
      best = u;
    }
  }
  return best;
}

function pickMainTrait(traits) {
  let best = null;
  let bestKey = -1;
  for (const t of traits) {
    // Older lookups have no `type`; a single 1-unit breakpoint means a unique trait.
    if (t.type === 'unique' || (t.breakpoints === 1 && t.minUnits <= 1)) continue;
    const key = t.style * 100 + t.minUnits;
    if (key > bestKey) {
      bestKey = key;
      best = t;
    }
  }
  return best;
}

// ---------- Profile -> per-match records with LP deltas ----------

export function processProfile(profile, lk, setName) {
  const raw = (profile.matches ?? []).filter((m) => {
    const s = m.summary;
    if (!s || !Array.isArray(s.units) || s.units.length === 0) return false;
    return !setName || !m.tft_set || m.tft_set === setName;
  });

  const matches = raw.map((m) => {
    const s = m.summary;
    const units = s.units.map((u) => {
      const info = unitInfo(lk, u.character_id);
      return {
        id: u.character_id,
        name: info.name,
        cost: info.cost,
        icon: info.icon,
        tier: u.tier ?? 1,
        items: u.itemNames ?? [],
      };
    });
    const traits = (s.traits ?? []).map((str) => {
      const { base, tier } = parseTrait(str);
      const t = lk.traits.get(base);
      const eff = t?.effects?.[tier - 1];
      return {
        base,
        tier,
        name: traitName(lk, base),
        type: t?.type ?? 'unknown',
        style: eff?.style ?? 1,
        minUnits: eff?.minUnits ?? 0,
        breakpoints: t?.effects?.length ?? 0,
        icon: t?.icon,
      };
    });
    return {
      id: m.riot_match_id,
      matchDataUrl: m.match_data_url || (m.riot_match_id ? `https://matches3.metatft.com/${m.riot_match_id}.json` : null),
      ts: m.match_timestamp,
      queue: m.queue_id,
      patch: m.patch ?? '',
      placement: m.placement,
      level: s.level,
      lastRound: s.last_round,
      duration: m.game_duration,
      lobbyAvg: m.avg_rating_numeric ?? null,
      summaryRating: s.player_rating_numeric ?? null,
      units,
      traits,
      unitIds: new Set(units.map((u) => u.id)),
      traitTiers: new Map(traits.map((t) => [t.base, t.tier])),
      carry: pickCarry(units),
      mainTrait: pickMainTrait(traits),
      gameNo: null,
      lpBefore: null,
      lpAfter: null,
      lpDelta: null,
      lpPending: false,
    };
  });
  matches.sort((a, b) => a.ts - b.ts);

  assignLp(matches, profile, setName);
  return matches;
}

// Rating snapshots carry num_games (= ranked games played). Match game #n to snapshot n,
// so delta(n) = snap(n) - snap(n-1). The match summary's rating is the snapshot *before*
// that game, which lets us verify the alignment.
// When MetaTFT's list is missing games the counts drift, so instead each match is anchored on the
// snapshot equal to its "before" rating, and the next snapshot (num_games + 1) counts as its result
// only if it was created after that game started and no other match claimed it.
function assignLp(matches, profile, setName) {
  const ranked = matches.filter((m) => m.queue === RANKED_QUEUE);
  if (!ranked.length) return;

  const snaps = [];
  for (const r of profile.ranked_rating_changes ?? []) {
    if (r.queue_id !== RANKED_QUEUE) continue;
    if (setName && r.tft_set_name && r.tft_set_name !== setName) continue;
    snaps.push({ n: r.num_games, v: r.rating_numeric, t: parseUtc(r.created_timestamp) });
  }
  const byCount = new Map(snaps.map((s) => [s.n, s]));
  const currentGames = profile.ranked?.num_games ?? null;

  const seasonTotal = profile.ranked_season_stats?.[RANKED_QUEUE]?.total ?? 0;
  const total = Math.max(seasonTotal, ranked.length);
  const countNo = (i) => total - (ranked.length - 1 - i);

  let checked = 0;
  let agree = 0;
  ranked.forEach((m, i) => {
    const prev = byCount.get(countNo(i) - 1);
    if (prev && m.summaryRating != null) {
      checked++;
      if (prev.v === m.summaryRating) agree++;
    }
  });
  const complete = currentGames == null || ranked.length >= currentGames;
  const aligned = complete && (checked === 0 || agree / checked >= 0.9);

  if (aligned) {
    ranked.forEach((m, i) => {
      m.gameNo = countNo(i);
      m.lpBefore = byCount.get(m.gameNo - 1)?.v ?? null;
      m.lpAfter = byCount.get(m.gameNo)?.v ?? null;
      if (m.lpBefore != null && m.lpAfter != null) m.lpDelta = m.lpAfter - m.lpBefore;
      if (m.lpAfter == null && i === ranked.length - 1 && currentGames != null && m.gameNo > currentGames) m.lpPending = true;
    });
    return;
  }

  const SKEW = 5 * 60 * 1000; // snapshot clocks run a few minutes off match timestamps
  // The "before" snapshot must predate the game's end by a margin, otherwise an unchanged rating
  // (e.g. demotion protection) would make this game's own result look like its starting point.
  const BEFORE_MARGIN = 12 * 60 * 1000;
  const claimed = new Set();
  let lastNo = 0;
  ranked.forEach((m, i) => {
    const start = m.ts - (m.duration ?? 0) * 1000;
    let anchor = null;
    if (m.summaryRating != null) {
      for (const s of snaps) {
        if (s.v === m.summaryRating && s.t <= m.ts - BEFORE_MARGIN && (!anchor || s.t > anchor.t)) anchor = s;
      }
    }
    m.gameNo = anchor && anchor.n + 1 > lastNo ? anchor.n + 1 : lastNo + 1;
    lastNo = m.gameNo;
    if (!anchor) return;
    m.lpBefore = anchor.v;
    const next = byCount.get(anchor.n + 1);
    if (next && next.t > start - SKEW && !claimed.has(next.n)) {
      claimed.add(next.n);
      m.lpAfter = next.v;
      m.lpDelta = next.v - anchor.v;
    } else if (!next && i === ranked.length - 1 && anchor.n === currentGames) {
      m.lpPending = true;
    }
  });
}

function parseUtc(s) {
  if (!s) return NaN;
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
}

// ---------- Grouping ----------

export const GROUP_MODES = {
  cluster: 'Đội hình MetaTFT',
  traitCarry: 'Tộc/Hệ chính + Carry',
  carry: 'Carry chính',
  trait: 'Tộc/Hệ chính',
};

export function classify(matches, mode, clusters, t = null) {
  const offMetaText = t ? t('offMeta') : '(ngoài meta)';
  const noTraitText = t ? t('noTrait') : 'Không tộc';
  for (const m of matches) {
    const carry = m.carry ? m.carry.name : '?';
    const trait = m.mainTrait ? m.mainTrait.name : noTraitText;
    let key;
    let label;
    let score = null;
    if (mode === 'cluster' && clusters.length) {
      let best = null;
      let bestScore = -1;
      for (const c of clusters) {
        const sc = clusterScore(m, c);
        if (sc > bestScore) {
          bestScore = sc;
          best = c;
        }
      }
      score = bestScore;
      if (best && bestScore >= CLUSTER_MIN_SCORE) {
        key = best.key;
        label = best.label;
      } else {
        key = `x:${trait}|${carry}`;
        label = `${trait} ${carry} ${offMetaText}`;
      }
    } else if (mode === 'carry') {
      key = `u:${carry}`;
      label = carry;
    } else if (mode === 'trait') {
      key = `t:${trait}`;
      label = trait;
    } else {
      key = `tc:${trait}|${carry}`;
      label = `${trait} ${carry}`;
    }
    m.compKey = key;
    m.compLabel = label;
    m.compScore = score;
  }
}

// ---------- Aggregation ----------

export function aggregate(matches) {
  const groups = new Map();
  for (const m of matches) {
    let g = groups.get(m.compKey);
    if (!g) {
      g = {
        key: m.compKey,
        label: m.compLabel,
        games: 0,
        placements: [0, 0, 0, 0, 0, 0, 0, 0],
        placeSum: 0,
        top4: 0,
        wins: 0,
        lpNet: 0,
        lpGames: 0,
        rankedGames: 0,
        first: Infinity,
        last: 0,
        unitFreq: new Map(),
        matches: [],
      };
      groups.set(m.compKey, g);
    }
    g.games++;
    g.placements[m.placement - 1]++;
    g.placeSum += m.placement;
    if (m.placement <= 4) g.top4++;
    if (m.placement === 1) g.wins++;
    if (m.queue === RANKED_QUEUE) g.rankedGames++;
    if (m.lpDelta != null) {
      g.lpNet += m.lpDelta;
      g.lpGames++;
    }
    g.first = Math.min(g.first, m.ts);
    g.last = Math.max(g.last, m.ts);
    for (const u of m.units) {
      const f = g.unitFreq.get(u.id) ?? { unit: u, n: 0, items: 0 };
      f.n++;
      f.items += u.items.filter((i) => !isComponent(i)).length;
      g.unitFreq.set(u.id, f);
    }
    g.matches.push(m);
  }
  for (const g of groups.values()) {
    g.avgPlace = g.placeSum / g.games;
    g.top4Rate = g.top4 / g.games;
    g.winRate = g.wins / g.games;
    g.lpPerGame = g.lpGames ? g.lpNet / g.lpGames : null;
    g.coreUnits = [...g.unitFreq.values()]
      .filter((f) => f.n / g.games >= 0.5)
      .sort((a, b) => b.items / b.n - a.items / a.n || b.unit.cost - a.unit.cost)
      .slice(0, 9)
      .map((f) => f.unit);
  }
  return [...groups.values()];
}

export function summarize(matches) {
  const n = matches.length;
  if (!n) return { games: 0, avgPlace: null, top4Rate: null, winRate: null, lpNet: 0 };
  let place = 0;
  let top4 = 0;
  let wins = 0;
  let lpNet = 0;
  for (const m of matches) {
    place += m.placement;
    if (m.placement <= 4) top4++;
    if (m.placement === 1) wins++;
    if (m.lpDelta != null) lpNet += m.lpDelta;
  }
  return { games: n, avgPlace: place / n, top4Rate: top4 / n, winRate: wins / n, lpNet };
}

// ---------- Player Titles (Danh hiệu kỳ thủ) ----------

export function extractCompBaseName(label) {
  if (!label) return '';
  const words = label.trim().split(/\s+/);
  return words.length >= 2 ? words.slice(0, -1).join(' ') : label;
}

export function computePlayerTitles(matches, groups, profile, t = null) {
  const tr = t ?? ((k, vars = {}) => {
    let s = k;
    for (const [key, val] of Object.entries(vars)) s = s.replaceAll(`{${key}}`, val);
    return s;
  });

  const titles = [];
  const totalGames = matches.length;
  if (!totalGames) return titles;

  const s = summarize(matches);

  // 1. Comp Mastery Title (based on most played comp)
  const sortedComps = [...groups].sort((a, b) => b.games - a.games);
  const topComp = sortedComps[0];
  if (topComp && topComp.games >= 5) {
    const baseName = extractCompBaseName(topComp.label);
    if (topComp.games >= 20) {
      titles.push({
        type: 'title-comp',
        icon: '👑',
        name: tr('titleKingOf', { name: baseName }),
        desc: tr('titleDescKingOf', { games: topComp.games, comp: topComp.label }),
        priority: 100,
      });
    } else if (topComp.games >= 12) {
      titles.push({
        type: 'title-comp',
        icon: '⚔️',
        name: tr('titleLordOf', { name: baseName }),
        desc: tr('titleDescLordOf', { games: topComp.games, comp: topComp.label }),
        priority: 90,
      });
    } else {
      titles.push({
        type: 'title-comp',
        icon: '🌟',
        name: tr('titleMasterOf', { name: baseName }),
        desc: tr('titleDescMasterOf', { games: topComp.games, comp: topComp.label }),
        priority: 80,
      });
    }
  }

  // 2. Playstyle / Specialization (One-trick or Flex)
  if (topComp && totalGames >= 15 && (topComp.games / totalGames) >= 0.35) {
    titles.push({
      type: 'title-flex',
      icon: '🎯',
      name: tr('titleOneTrick'),
      desc: tr('titleDescOneTrick', { pct: Math.round((topComp.games / totalGames) * 100), comp: topComp.label }),
      priority: 85,
    });
  } else if (groups.length >= 10 && totalGames >= 25) {
    titles.push({
      type: 'title-flex',
      icon: '🃏',
      name: tr('titleFlexMaster'),
      desc: tr('titleDescFlexMaster', { n: groups.length }),
      priority: 75,
    });
  }

  // 3. Match Volume (Grinder) Title
  if (totalGames >= 300) {
    titles.push({
      type: 'title-grind',
      icon: '⚡',
      name: tr('titleTftMachine'),
      desc: tr('titleDescTftMachine', { n: totalGames }),
      priority: 70,
    });
  } else if (totalGames >= 150) {
    titles.push({
      type: 'title-grind',
      icon: '⚔️',
      name: tr('titleGrindLord'),
      desc: tr('titleDescGrindLord', { n: totalGames }),
      priority: 65,
    });
  } else if (totalGames >= 70) {
    titles.push({
      type: 'title-grind',
      icon: '🛡️',
      name: tr('titleVeteran'),
      desc: tr('titleDescVeteran', { n: totalGames }),
      priority: 60,
    });
  } else if (totalGames >= 25) {
    titles.push({
      type: 'title-grind',
      icon: '🎖️',
      name: tr('titleRegular'),
      desc: tr('titleDescRegular', { n: totalGames }),
      priority: 50,
    });
  } else {
    titles.push({
      type: 'title-grind',
      icon: '🌱',
      name: tr('titleNewcomer'),
      desc: tr('titleDescNewcomer', { n: totalGames }),
      priority: 40,
    });
  }

  // 4. Net LP Achievement Title
  if (s.lpNet >= 800) {
    titles.push({
      type: 'title-lp',
      icon: '💰',
      name: tr('titleLpTycoon'),
      desc: tr('titleDescLpTycoon', { lp: s.lpNet }),
      priority: 72,
    });
  } else if (s.lpNet >= 400) {
    titles.push({
      type: 'title-lp',
      icon: '✨',
      name: tr('titleLpClimber'),
      desc: tr('titleDescLpClimber', { lp: s.lpNet }),
      priority: 55,
    });
  }

  // 5. High Performance / Placement Title
  if (totalGames >= 10 && s.winRate >= 0.18) {
    titles.push({
      type: 'title-top4',
      icon: '🥇',
      name: tr('titleWinHunter'),
      desc: tr('titleDescWinHunter', { rate: Math.round(s.winRate * 100) }),
      priority: 68,
    });
  } else if (totalGames >= 15 && s.top4Rate >= 0.65) {
    titles.push({
      type: 'title-top4',
      icon: '🛡️',
      name: tr('titleTop4Maestro'),
      desc: tr('titleDescTop4Maestro', { rate: Math.round(s.top4Rate * 100) }),
      priority: 66,
    });
  } else if (totalGames >= 15 && s.top4Rate >= 0.52) {
    titles.push({
      type: 'title-top4',
      icon: '📈',
      name: tr('titleTop4Specialist'),
      desc: tr('titleDescTop4Specialist', { rate: Math.round(s.top4Rate * 100) }),
      priority: 52,
    });
  }

  // 6. Server Standing Title
  const sr = profile?.server_rank;
  if (sr?.rank && sr?.total) {
    const topVal = (sr.rank / sr.total) * 100;
    if (topVal <= 0.1 || sr.rank <= 100) {
      titles.push({
        type: 'title-server',
        icon: '🌟',
        name: tr('titleServerElite'),
        desc: tr('titleDescServerElite', { top: topVal < 0.01 ? '<0.01' : topVal.toFixed(1) }),
        priority: 95,
      });
    } else if (topVal <= 1.0 || sr.rank <= 500) {
      titles.push({
        type: 'title-server',
        icon: '🔥',
        name: tr('titleServerGrandmaster'),
        desc: tr('titleDescServerGrandmaster', { top: topVal.toFixed(1) }),
        priority: 85,
      });
    }
  }

  // Sort by priority descending and take top 4
  return titles.sort((a, b) => b.priority - a.priority).slice(0, 4);
}

// ---------- Input parsing ----------

export const REGIONS = [
  { slug: 'vn', api: 'VN2', label: 'VN' },
  { slug: 'na', api: 'NA1', label: 'NA' },
  { slug: 'euw', api: 'EUW1', label: 'EUW' },
  { slug: 'eune', api: 'EUN1', label: 'EUNE' },
  { slug: 'kr', api: 'KR', label: 'KR' },
  { slug: 'jp', api: 'JP1', label: 'JP' },
  { slug: 'br', api: 'BR1', label: 'BR' },
  { slug: 'lan', api: 'LA1', label: 'LAN' },
  { slug: 'las', api: 'LA2', label: 'LAS' },
  { slug: 'oce', api: 'OC1', label: 'OCE' },
  { slug: 'tr', api: 'TR1', label: 'TR' },
  { slug: 'ru', api: 'RU', label: 'RU' },
  { slug: 'tw', api: 'TW2', label: 'TW' },
  { slug: 'sg', api: 'SG2', label: 'SG' },
  { slug: 'th', api: 'TH2', label: 'TH' },
  { slug: 'ph', api: 'PH2', label: 'PH' },
  { slug: 'me', api: 'ME1', label: 'ME' },
  { slug: 'pbe', api: 'PBE1', label: 'PBE' },
];

export function regionToSlug(apiOrSlug) {
  if (!apiOrSlug) return 'vn';
  const s = String(apiOrSlug).toLowerCase();
  const found = REGIONS.find((r) => r.slug === s || r.api.toLowerCase() === s);
  return found ? found.slug : s;
}

export function regionToLabel(apiOrSlug) {
  if (!apiOrSlug) return 'VN';
  const s = String(apiOrSlug).toLowerCase();
  const found = REGIONS.find((r) => r.slug === s || r.api.toLowerCase() === s);
  return found ? found.label : s.toUpperCase();
}

export function getRankTier(ratingText, ratingNumeric = null) {
  if (ratingText) {
    const s = String(ratingText).toUpperCase();
    if (s.includes('CHALLENGER') || s.includes('THÁCH ĐẤU')) return 'challenger';
    if (s.includes('GRANDMASTER') || s.includes('ĐẠI CAO THỦ')) return 'grandmaster';
    if (s.includes('MASTER') || s.includes('CAO THỦ')) return 'master';
    if (s.includes('DIAMOND') || s.includes('KIM CƯƠNG')) return 'diamond';
    if (s.includes('EMERALD') || s.includes('LỤC BẢO')) return 'emerald';
    if (s.includes('PLATINUM') || s.includes('BẠCH KIM')) return 'platinum';
    if (s.includes('GOLD') || s.includes('VÀNG')) return 'gold';
    if (s.includes('SILVER') || s.includes('BẠC')) return 'silver';
    if (s.includes('BRONZE') || s.includes('ĐỒNG')) return 'bronze';
    if (s.includes('IRON') || s.includes('SẮT')) return 'iron';
  }
  if (typeof ratingNumeric === 'number' && ratingNumeric > 0) {
    if (ratingNumeric >= 3300) return 'challenger';
    if (ratingNumeric >= 3000) return 'grandmaster';
    if (ratingNumeric >= 2800) return 'master';
    const idx = Math.floor(ratingNumeric / 400);
    return TIERS[idx]?.toLowerCase() ?? 'iron';
  }
  return 'unranked';
}

export const TIER_COLORS = {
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

export function getTierColor(ratingText, ratingNumeric = null) {
  const tier = getRankTier(ratingText, ratingNumeric);
  return TIER_COLORS[tier] ?? 'var(--text-secondary)';
}

export function getServerTopTier(topVal, rank = null) {
  if (rank != null && rank > 0) {
    if (rank <= 100) return 'challenger';
    if (rank <= 500) return 'grandmaster';
  }
  if (topVal == null || isNaN(topVal)) return null;
  if (topVal <= 0.05) return 'challenger';
  if (topVal <= 0.2) return 'grandmaster';
  if (topVal <= 1.5) return 'master';
  if (topVal <= 6.0) return 'diamond';
  if (topVal <= 15.0) return 'emerald';
  if (topVal <= 32.0) return 'platinum';
  if (topVal <= 60.0) return 'gold';
  if (topVal <= 85.0) return 'silver';
  return 'bronze';
}

export function getServerTopColor(topVal, rank = null) {
  const tier = getServerTopTier(topVal, rank);
  return tier ? (TIER_COLORS[tier] ?? 'var(--text-secondary)') : 'var(--text-secondary)';
}

export const TIER_NAMES = {
  vi: {
    challenger: 'Thách Đấu',
    grandmaster: 'Đại Cao Thủ',
    master: 'Cao Thủ',
    diamond: 'Kim Cương',
    emerald: 'Lục Bảo',
    platinum: 'Bạch Kim',
    gold: 'Vàng',
    silver: 'Bạc',
    bronze: 'Đồng',
    iron: 'Sắt',
    unranked: 'Chưa có rank',
  },
  en: {
    challenger: 'Challenger',
    grandmaster: 'Grandmaster',
    master: 'Master',
    diamond: 'Diamond',
    emerald: 'Emerald',
    platinum: 'Platinum',
    gold: 'Gold',
    silver: 'Silver',
    bronze: 'Bronze',
    iron: 'Iron',
    unranked: 'Unranked',
  },
};

export function getTierName(tier, lang = 'vi') {
  const dict = TIER_NAMES[lang] || TIER_NAMES.vi;
  return dict[tier] || tier;
}

export function getStatServerRank(statKey, val) {
  if (val == null || (typeof val === 'number' && isNaN(val))) return null;

  switch (statKey) {
    case 'avgPlace': {
      const p = Number(val);
      if (p <= 3.80) return { tier: 'challenger', top: '<0.5%', pct: 0.5 };
      if (p <= 4.00) return { tier: 'grandmaster', top: 'Top 2%', pct: 2 };
      if (p <= 4.15) return { tier: 'diamond', top: 'Top 6%', pct: 6 };
      if (p <= 4.28) return { tier: 'platinum', top: 'Top 16%', pct: 16 };
      if (p <= 4.40) return { tier: 'platinum', top: 'Top 30%', pct: 30 };
      if (p <= 4.52) return { tier: 'gold', top: 'Top 50%', pct: 50 };
      if (p <= 4.65) return { tier: 'silver', top: 'Top 70%', pct: 70 };
      return { tier: 'bronze', top: 'Top 85%', pct: 85 };
    }
    case 'top4Rate': {
      const r = Number(val);
      if (r >= 0.65) return { tier: 'challenger', top: '<0.5%', pct: 0.5 };
      if (r >= 0.60) return { tier: 'grandmaster', top: 'Top 3%', pct: 3 };
      if (r >= 0.56) return { tier: 'diamond', top: 'Top 8%', pct: 8 };
      if (r >= 0.53) return { tier: 'platinum', top: 'Top 18%', pct: 18 };
      if (r >= 0.50) return { tier: 'gold', top: 'Top 35%', pct: 35 };
      if (r >= 0.46) return { tier: 'silver', top: 'Top 60%', pct: 60 };
      return { tier: 'bronze', top: 'Top 80%', pct: 80 };
    }
    case 'winRate': {
      const r = Number(val);
      if (r >= 0.20) return { tier: 'challenger', top: 'Top 1%', pct: 1 };
      if (r >= 0.16) return { tier: 'grandmaster', top: 'Top 5%', pct: 5 };
      if (r >= 0.13) return { tier: 'diamond', top: 'Top 15%', pct: 15 };
      if (r >= 0.11) return { tier: 'platinum', top: 'Top 30%', pct: 30 };
      if (r >= 0.09) return { tier: 'gold', top: 'Top 48%', pct: 48 };
      if (r >= 0.065) return { tier: 'silver', top: 'Top 70%', pct: 70 };
      return { tier: 'bronze', top: 'Top 85%', pct: 85 };
    }
    case 'games': {
      const g = Number(val);
      if (g >= 250) return { tier: 'challenger', top: 'Top 0.5%', pct: 0.5 };
      if (g >= 160) return { tier: 'grandmaster', top: 'Top 3%', pct: 3 };
      if (g >= 90) return { tier: 'diamond', top: 'Top 12%', pct: 12 };
      if (g >= 50) return { tier: 'platinum', top: 'Top 28%', pct: 28 };
      if (g >= 25) return { tier: 'gold', top: 'Top 50%', pct: 50 };
      if (g >= 10) return { tier: 'silver', top: 'Top 75%', pct: 75 };
      return { tier: 'bronze', top: 'Top 90%', pct: 90 };
    }
    case 'lpNet': {
      const lp = Number(val);
      if (lp >= 1000) return { tier: 'challenger', top: 'Top 1%', pct: 1 };
      if (lp >= 500) return { tier: 'emerald', top: 'Top 8%', pct: 8 };
      if (lp >= 200) return { tier: 'platinum', top: 'Top 20%', pct: 20 };
      if (lp > 0) return { tier: 'gold', top: 'Top 40%', pct: 40 };
      if (lp === 0) return { tier: 'silver', top: 'Top 50%', pct: 50 };
      return { tier: 'grandmaster', top: 'Âm LP', pct: 75 };
    }
    case 'numComps': {
      const c = Number(val);
      if (c >= 14) return { tier: 'diamond', top: 'Top 8%', pct: 8 };
      if (c >= 10) return { tier: 'platinum', top: 'Top 20%', pct: 20 };
      if (c >= 6) return { tier: 'gold', top: 'Top 45%', pct: 45 };
      return { tier: 'silver', top: 'Top 75%', pct: 75 };
    }
    default:
      return null;
  }
}

// Accepts "Name#Tag" or a MetaTFT player URL (…/player/vn/Name-Tag).
export function parsePlayerInput(text, regionSlug) {
  const s = text.trim();
  const url = /metatft\.com\/player\/([a-z0-9]+)\/([^/?#]+)/i.exec(s);
  if (url) {
    const slug = url[1].toLowerCase();
    const full = decodeURIComponent(url[2]);
    const cut = full.lastIndexOf('-');
    if (cut <= 0) return null;
    return { region: slug, name: full.slice(0, cut), tag: full.slice(cut + 1) };
  }
  const hash = s.lastIndexOf('#');
  if (hash <= 0 || hash === s.length - 1) return null;
  return { region: regionSlug, name: s.slice(0, hash).trim(), tag: s.slice(hash + 1).trim() };
}

// ---------- Placement Distribution & Playstyle ----------

export function placementDistribution(matches) {
  const counts = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const m of matches) {
    if (m.placement >= 1 && m.placement <= 8) {
      counts[m.placement - 1]++;
    }
  }
  const total = matches.length;
  const pcts = counts.map((c) => (total > 0 ? (c / total) * 100 : 0));
  const top4 = counts[0] + counts[1] + counts[2] + counts[3];
  const bot4 = total - top4;

  let playstyle = 'balanced';
  if (total >= 10) {
    const c1 = counts[0];
    const c8 = counts[7];
    if ((c1 + c8) / total >= 0.30) playstyle = 'highRoller';
    else if ((counts[1] + counts[2] + counts[3]) / total >= 0.46) playstyle = 'stabilizer';
    else if (c1 / total >= 0.18) playstyle = 'champion';
    else if (c8 / total >= 0.18) playstyle = 'fast8th';
    else if (top4 / total >= 0.58) playstyle = 'consistent';
  }

  return { counts, pcts, total, top4, bot4, playstyle };
}

// ---------- Recent Form & Active Streaks ----------

export function recentFormAndStreak(matches) {
  if (!matches || !matches.length) {
    return { streak: null, last10: null };
  }
  const sorted = [...matches].sort((a, b) => b.ts - a.ts);

  let streak = null;
  const first = sorted[0];
  if (first) {
    let type = first.placement === 1 ? 'win' : first.placement <= 4 ? 'top4' : 'bot4';
    let count = 0;
    for (const m of sorted) {
      if (type === 'win' && m.placement === 1) count++;
      else if (type === 'top4' && m.placement <= 4) count++;
      else if (type === 'bot4' && m.placement > 4) count++;
      else break;
    }
    streak = { type, count };
  }

  const last10Matches = sorted.slice(0, 10);
  const s = summarize(last10Matches);
  const trend = s.avgPlace <= 3.8 ? 'hot' : s.avgPlace >= 5.0 ? 'cold' : 'steady';

  return { streak, last10: { ...s, trend, matches: last10Matches } };
}

// ---------- Champion & Item Mastery Stats ----------

export function championAndItemStats(matches, lk) {
  const champMap = new Map();
  const itemMap = new Map();

  for (const m of matches) {
    for (const u of m.units) {
      if (!u.id) continue;
      let c = champMap.get(u.id);
      if (!c) {
        const info = unitInfo(lk, u.id);
        c = {
          id: u.id,
          name: info.name,
          cost: info.cost,
          icon: info.icon,
          games: 0,
          placeSum: 0,
          top4: 0,
          wins: 0,
          threeStar: 0,
          items: new Map(),
        };
        champMap.set(u.id, c);
      }
      c.games++;
      c.placeSum += m.placement;
      if (m.placement <= 4) c.top4++;
      if (m.placement === 1) c.wins++;
      if (u.tier === 3) c.threeStar++;

      for (const it of u.items) {
        if (!it || isComponent(it)) continue;
        c.items.set(it, (c.items.get(it) ?? 0) + 1);

        let itObj = itemMap.get(it);
        if (!itObj) {
          const itInfo = lk?.items?.get(it) ?? { name: prettyId(it), icon: sized(`${CDN}/items/${it.toLowerCase()}.png`, 40) };
          itObj = {
            id: it,
            name: itInfo.name,
            icon: itInfo.icon,
            count: 0,
            placeSum: 0,
            top4: 0,
            wins: 0,
          };
          itemMap.set(it, itObj);
        }
        itObj.count++;
        itObj.placeSum += m.placement;
        if (m.placement <= 4) itObj.top4++;
        if (m.placement === 1) itObj.wins++;
      }
    }
  }

  const champions = [...champMap.values()]
    .map((c) => {
      const topItems = [...c.items.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([itName, count]) => {
          const itInfo = lk?.items?.get(itName) ?? { name: prettyId(itName), icon: sized(`${CDN}/items/${itName.toLowerCase()}.png`, 40) };
          return { name: itInfo.name, icon: itInfo.icon, count };
        });

      return {
        ...c,
        avgPlace: c.placeSum / c.games,
        top4Rate: c.top4 / c.games,
        winRate: c.wins / c.games,
        topItems,
      };
    })
    .sort((a, b) => b.games - a.games || a.avgPlace - b.avgPlace);

  const items = [...itemMap.values()]
    .map((it) => ({
      ...it,
      avgPlace: it.placeSum / it.count,
      top4Rate: it.top4 / it.count,
      winRate: it.wins / it.count,
    }))
    .sort((a, b) => b.count - a.count);

  return { champions, items };
}

// ---------- Meta Tier List Processing ----------

// Comp tiers by average placement, cut where MetaTFT's tier list roughly splits them.
export const META_TIERS = [
  { tier: 'S', max: 4.3 },
  { tier: 'A', max: 4.45 },
  { tier: 'B', max: 4.65 },
  { tier: 'C', max: 4.9 },
  { tier: 'D', max: Infinity },
];

// Comp tiers are cut relative to the current patch: of the comps sorted by average placement,
// the best 8% are S, then up to 25% A, 55% B, 85% C, the rest D. Fixed cuts drift with every
// patch (early 19.2 put 22 of 68 comps in S). Same quotas as k-tft-api and k-tft-overlay.
export const META_TIER_QUOTAS = [
  { tier: 'S', share: 0.08 },
  { tier: 'A', share: 0.25 },
  { tier: 'B', share: 0.55 },
  { tier: 'C', share: 0.85 },
];
// Below this many comps the quotas are too coarse; META_TIERS (fixed cuts) apply instead.
const META_MIN_COMPS_FOR_RELATIVE_TIERS = 10;

/** Tier for each average placement in `avgPlaces`, in the same order. */
export function relativeMetaTiers(avgPlaces) {
  const sorted = [...avgPlaces].sort((a, b) => a - b);
  const n = sorted.length;
  const cuts = n < META_MIN_COMPS_FOR_RELATIVE_TIERS
    ? META_TIERS
    : META_TIER_QUOTAS.map(({ tier, share }) => ({
      tier,
      max: sorted[Math.min(n, Math.max(1, Math.round(n * share))) - 1],
    })).concat({ tier: 'D', max: Infinity });
  return avgPlaces.map((avg) => cuts.find((x) => avg <= x.max).tier);
}

// Comps with fewer boards than this swing too much to rank.
const META_MIN_GAMES = 200;

// `stats` is comps_stats: one row per cluster with places = [#1..#8 counts, total], plus a
// cluster '' row whose places[0] counts every board in the sample.
export function processMetaTierList(clusters, stats, groups) {
  let totalBoards = 0;
  const statsById = new Map();
  for (const r of stats?.results ?? []) {
    if (r.cluster === '') totalBoards = r.places?.[0] ?? 0;
    else statsById.set(String(r.cluster), r);
  }
  const userMap = new Map((groups ?? []).map((g) => [g.key, g]));

  const list = [];
  for (const c of clusters ?? []) {
    const r = statsById.get(String(c.id));
    if (!r || r.count < META_MIN_GAMES) continue;
    const p = r.places;
    const avgPlace = p.slice(0, 8).reduce((sum, n, i) => sum + n * (i + 1), 0) / r.count;
    const userComp = userMap.get(c.key);
    list.push({
      key: c.key,
      label: c.label,
      tier: null, // set below, relative to the whole list
      games: r.count,
      avgPlace,
      top4Rate: (p[0] + p[1] + p[2] + p[3]) / r.count,
      winRate: p[0] / r.count,
      pickRate: totalBoards ? r.count / totalBoards : null,
      units: [...c.units],
      stars: c.stars,
      builds: c.builds,
      levelling: c.levelling,
      userStats: userComp ? { games: userComp.games, avgPlace: userComp.avgPlace, diff: avgPlace - userComp.avgPlace } : null,
    });
  }
  const tiers = relativeMetaTiers(list.map((x) => x.avgPlace));
  list.forEach((x, i) => { x.tier = tiers[i]; });
  return list.sort((a, b) => a.avgPlace - b.avgPlace);
}

// ---------- TFT Reference Data, X-Tier, Levels, Traits & Meta Tools ----------

/** Standard TFT shop roll odds by player level: [1-cost, 2-cost, 3-cost, 4-cost, 5-cost] (%). */
export const TFT_ROLL_ODDS = {
  2: [100, 0, 0, 0, 0],
  3: [75, 25, 0, 0, 0],
  4: [55, 30, 15, 0, 0],
  5: [45, 33, 20, 2, 0],
  6: [30, 40, 25, 5, 0],
  7: [19, 30, 40, 10, 1],
  8: [18, 25, 32, 22, 3],
  9: [15, 20, 25, 30, 10],
  10: [5, 10, 20, 40, 25],
};

export function getRollOddsForLevel(level) {
  const clamped = Math.max(2, Math.min(10, Number(level) || 8));
  return { level: clamped, odds: TFT_ROLL_ODDS[clamped] || TFT_ROLL_ODDS[8] };
}

export const TFT_POOL_SIZES = [
  { cost: 1, pool: 30 },
  { cost: 2, pool: 25 },
  { cost: 3, pool: 18 },
  { cost: 4, pool: 10 },
  { cost: 5, pool: 9 },
];

export const TFT_XP_LEVELS = [
  { level: 3, xp: 2, stage: '2-1' },
  { level: 4, xp: 6, stage: '2-1 / 2-2' },
  { level: 5, xp: 10, stage: '2-5' },
  { level: 6, xp: 20, stage: '3-2' },
  { level: 7, xp: 36, stage: '3-5 / 4-1' },
  { level: 8, xp: 48, stage: '4-2' },
  { level: 9, xp: 76, stage: '4-5 / 5-1' },
  { level: 10, xp: 84, stage: '5-5 / 6-1' },
];

export const TFT_STREAK_GOLD = [
  { streak: '2 – 3', bonus: '+1g' },
  { streak: '4', bonus: '+2g' },
  { streak: '5+', bonus: '+3g' },
];

export const TFT_INTEREST_GOLD = [
  { bank: '10g', interest: '+1g' },
  { bank: '20g', interest: '+2g' },
  { bank: '30g', interest: '+3g' },
  { bank: '40g', interest: '+4g' },
  { bank: '50g+', interest: '+5g' },
];

export const TIER_ROWS = ['S', 'A', 'B', 'C', 'D', 'X'];
export const TIER_ORDER = { S: 0, A: 1, B: 2, C: 3, D: 4, X: 5 };
export const SUB_TIER_ORDER = { S: 0, A: 1, B: 2, C: 3, D: 4 };

const STICKER_SUB_TIER = { 8: 'S', 9: 'A', 10: 'B', 11: 'C', 12: 'D' };

/** Maps TFT Academy's `sticker` enum (`8..12`) on X-tier comps to `S/A/B/C/D`. */
export function stickerSubTier(sticker) {
  if (sticker == null) return null;
  return STICKER_SUB_TIER[Number(sticker)] ?? null;
}

export function normalizeTierRow(tier) {
  const up = String(tier || 'B').trim().toUpperCase();
  if (up === 'X') return 'X';
  if (up === 'S+' || up === 'S') return 'S';
  if (up === 'A' || up === 'B' || up === 'C' || up === 'D') return up;
  return 'D';
}

export function normalizeStyleKey(raw) {
  const lower = String(raw || '').trim().toLowerCase();
  if (lower.includes('fast 9')) return 'fast_9';
  if (lower.includes('fast 8')) return 'fast_8';
  if (lower.includes('1-cost') || lower === 'lvl 5' || lower === 'level 5') return 'reroll_5';
  if (lower.includes('2-cost') || lower === 'lvl 6' || lower === 'level 6') return 'reroll_6';
  if (lower.includes('3-cost') || lower === 'lvl 7' || lower === 'level 7') return 'reroll_7';
  if (lower === 'lvl 8' || lower === 'level 8') return 'reroll_8';
  if (lower === 'standard') return 'standard';
  return 'custom';
}

export function parseFlexLevel(pred) {
  const m = /^tft_flex_lv(\d+)$/i.exec(String(pred || '').trim());
  if (!m) return null;
  const lv = Number(m[1]);
  return lv >= 4 && lv <= 10 ? lv : null;
}

/** Normalizes Riot/MetaTFT trait style codes into 1=Bronze, 2=Silver, 3=Gold, 4=Prismatic. */
export function normalizeTraitStyle(rawStyle, tierFallback = 1) {
  const s = Number(rawStyle) || 0;
  if (s === 1) return 1;
  if (s === 2) return 2;
  if (s === 3 || s === 6) return 3;
  if (s === 4 || s === 5) return 4;
  const tf = Number(tierFallback) || 1;
  if (tf <= 1) return 1;
  if (tf === 2) return 2;
  if (tf === 3) return 3;
  return 4;
}

function lookupTraitMeta(lk, id) {
  if (!lk || !id) return null;
  const key = String(id);
  const direct = lk.traits?.get(key) ?? lk.traitsLower?.get(key.toLowerCase());
  if (direct) return direct;
  const m = /^(TFT|Set)(\d+)_(.+)$/i.exec(key);
  if (m) {
    const alias = `${m[1].toLowerCase() === 'tft' ? 'Set' : 'TFT'}${m[2]}_${m[3]}`;
    return lk.traits?.get(alias) ?? lk.traitsLower?.get(alias.toLowerCase()) ?? null;
  }
  return null;
}

function swapTraitAlias(id) {
  if (String(id).startsWith('TFT')) return `Set${String(id).slice(3)}`;
  if (String(id).startsWith('Set')) return `TFT${String(id).slice(3)}`;
  return null;
}

/** Generates Riot TFT Team Planner code: `"02"` + 10x 3-char hex unit codes (padded `"000"`) + `setId`. */
export function buildRiotTeamCode(unitIds, lk, setId) {
  if (!lk || !setId || !Array.isArray(unitIds) || !unitIds.length) return null;
  const seen = new Set();
  const codes = [];
  for (const uid of unitIds) {
    if (codes.length >= 10) break;
    const meta = unitInfo(lk, uid);
    if (meta?.code && !seen.has(meta.code)) {
      seen.add(meta.code);
      codes.push(meta.code);
    }
  }
  if (!codes.length) return null;
  while (codes.length < 10) codes.push('000');
  return `02${codes.join('')}${String(setId).trim()}`;
}

export function computeActiveTraits(unitIds, lk) {
  if (!lk || !Array.isArray(unitIds)) return [];
  const seenUnits = new Set();
  const counts = new Map();
  for (const uid of unitIds) {
    const meta = unitInfo(lk, uid);
    if (!meta?.apiName || seenUnits.has(meta.apiName.toLowerCase())) continue;
    seenUnits.add(meta.apiName.toLowerCase());
    for (const trId of meta.traitApiNames ?? []) {
      counts.set(trId, (counts.get(trId) || 0) + 1);
    }
  }
  const active = [];
  for (const [traitId, count] of counts) {
    const meta = lookupTraitMeta(lk, traitId);
    if (!meta || meta.isUnique) continue;
    let bestTier = 0;
    let bestStyle = 0;
    (meta.effects ?? []).forEach((eff, idx) => {
      if (count >= (eff.minUnits ?? 0)) {
        bestTier = idx + 1;
        bestStyle = eff.style ?? 0;
      }
    });
    if (bestTier > 0) {
      const style = normalizeTraitStyle(bestStyle, bestTier);
      active.push({
        id: meta.apiName,
        name: meta.name,
        tier: bestTier,
        count,
        style,
        icon: sized(meta.icon, 32),
      });
    }
  }
  return active.sort((a, b) => b.style - a.style || b.count - a.count || a.name.localeCompare(b.name));
}

export function enrichCompTraits(comp, lk) {
  if (!comp || !Array.isArray(comp.traits) || !lk) return;
  const seenUnits = new Set();
  const unitTraitCounts = new Map();
  for (const u of comp.units ?? []) {
    const meta = unitInfo(lk, u.id);
    const uKey = (meta.apiName || u.id || '').toLowerCase();
    if (!uKey || seenUnits.has(uKey)) continue;
    seenUnits.add(uKey);
    for (const trId of meta.traitApiNames ?? []) {
      const low = trId.toLowerCase();
      unitTraitCounts.set(low, (unitTraitCounts.get(low) || 0) + 1);
      const alias = swapTraitAlias(trId);
      if (alias) unitTraitCounts.set(alias.toLowerCase(), (unitTraitCounts.get(alias.toLowerCase()) || 0) + 1);
    }
  }

  for (const tr of comp.traits) {
    const meta = lookupTraitMeta(lk, tr.id);
    const counted =
      unitTraitCounts.get(String(tr.id || '').toLowerCase()) ??
      (meta ? unitTraitCounts.get(meta.apiName.toLowerCase()) : undefined) ??
      0;

    let finalCount = counted > 0 ? counted : tr.count || 0;
    let finalStyle = 0;
    let finalTier = tr.tier || 1;

    if (meta && Array.isArray(meta.effects) && meta.effects.length > 0) {
      if (finalCount > 0) {
        let bestIdx = 0;
        let bestRawStyle = 0;
        meta.effects.forEach((eff, idx) => {
          if (finalCount >= (eff.minUnits ?? 0)) {
            bestIdx = idx + 1;
            bestRawStyle = eff.style ?? 0;
          }
        });
        if (bestIdx > 0) {
          finalTier = bestIdx;
          finalStyle = normalizeTraitStyle(bestRawStyle, bestIdx);
        }
      } else if (finalTier > 0) {
        const idx = Math.min(finalTier, meta.effects.length) - 1;
        const eff = meta.effects[idx];
        finalCount = eff.minUnits ?? 0;
        finalStyle = normalizeTraitStyle(eff.style ?? 0, finalTier);
      }
    }
    if (finalStyle === 0) finalStyle = normalizeTraitStyle(tr.style, finalTier);
    tr.tier = finalTier;
    tr.count = finalCount;
    tr.style = finalStyle;
    if (meta?.name && (!tr.name || tr.name === tr.id)) tr.name = meta.name;
    if (meta?.icon && !tr.icon) tr.icon = sized(meta.icon, 32);
  }

  comp.traits.sort((a, b) => b.style - a.style || b.count - a.count || String(a.name).localeCompare(String(b.name)));
}

export function sortCompUnits(units) {
  return [...(units ?? [])].sort((a, b) => {
    const aCarry = (a.items?.length ?? 0) > 0 ? 1 : 0;
    const bCarry = (b.items?.length ?? 0) > 0 ? 1 : 0;
    return (
      bCarry - aCarry ||
      Number(b.stars === 3) - Number(a.stars === 3) ||
      (b.items?.length ?? 0) - (a.items?.length ?? 0) ||
      (a.cost || 1) - (b.cost || 1) ||
      String(a.name || '').localeCompare(String(b.name || ''))
    );
  });
}

function coreLevelFor(styleKey, finalCount) {
  switch (styleKey) {
    case 'reroll_5':
      return Math.min(8, Math.max(5, Math.min(8, finalCount)));
    case 'reroll_6':
      return Math.min(8, Math.max(6, Math.min(8, finalCount)));
    case 'reroll_7':
      return Math.min(8, Math.max(7, Math.min(8, finalCount)));
    case 'fast_9':
      return Math.min(9, Math.max(8, finalCount));
    default:
      return Math.max(6, Math.min(8, finalCount));
  }
}

function sortByEarlyPriority(units) {
  return [...(units ?? [])].sort(
    (a, b) =>
      (a.cost || 1) - (b.cost || 1) ||
      Number(b.stars === 3) - Number(a.stars === 3) ||
      (b.items?.length ?? 0) - (a.items?.length ?? 0) ||
      String(a.name || '').localeCompare(String(b.name || '')),
  );
}

function buildStageUnits(targetLen, base, pool, maxCost) {
  const picked = [];
  const seen = new Set();
  for (const u of base ?? []) {
    if (picked.length >= targetLen) break;
    if (u?.id && !seen.has(u.id)) {
      seen.add(u.id);
      picked.push(u);
    }
  }
  for (const u of pool ?? []) {
    if (picked.length >= targetLen) break;
    if (u?.id && (u.cost || 1) <= maxCost && !seen.has(u.id)) {
      seen.add(u.id);
      picked.push(u);
    }
  }
  for (const u of pool ?? []) {
    if (picked.length >= targetLen) break;
    if (u?.id && !seen.has(u.id)) {
      seen.add(u.id);
      picked.push(u);
    }
  }
  return sortCompUnits(picked);
}

/** Builds a Lv 4 -> Lv 9 (and Lv 10 if flex data exists) level-by-level board progression. */
export function buildLevelPlans({ styleKey = 'custom', earlyUnits = [], finalUnits = [], flexByLevel = {}, swaps = [] }) {
  if (!finalUnits?.length) return [];
  const finalByCost = sortByEarlyPriority(finalUnits);
  const coreLvl = coreLevelFor(styleKey, finalUnits.length);
  const hasEarly = earlyUnits.length > 0;
  const plans = [];

  const lv4Units = buildStageUnits(4, hasEarly ? earlyUnits : [], finalByCost, 3);
  let prevIds = new Set(lv4Units.map((u) => u.id));
  plans.push({ level: 4, is_core: false, is_estimated: !hasEarly, units: lv4Units, added_ids: [], flex_units: [], swaps: [] });

  const lv5Units = buildStageUnits(5, lv4Units, finalByCost, 3);
  plans.push({
    level: 5,
    is_core: coreLvl === 5,
    is_estimated: true,
    units: lv5Units,
    added_ids: lv5Units.filter((u) => !prevIds.has(u.id)).map((u) => u.id),
    flex_units: [],
    swaps: [],
  });
  prevIds = new Set(lv5Units.map((u) => u.id));

  const lv6Seed = finalByCost.filter((u) => (u.cost || 1) <= 3);
  const lv6Mid = buildStageUnits(6, lv6Seed, lv4Units, 4);
  const lv6Units = buildStageUnits(6, lv6Mid, finalByCost, 4);
  plans.push({
    level: 6,
    is_core: coreLvl === 6,
    is_estimated: coreLvl !== 6,
    units: lv6Units,
    added_ids: lv6Units.filter((u) => !prevIds.has(u.id)).map((u) => u.id),
    flex_units: [],
    swaps: [],
  });
  prevIds = new Set(lv6Units.map((u) => u.id));

  const lv7Flex = flexByLevel[7] ?? [];
  const lv7Units =
    finalUnits.length <= 7
      ? sortCompUnits(finalUnits)
      : buildStageUnits(7, finalByCost.filter((u) => (u.cost || 1) <= 4), finalByCost, 5);
  plans.push({
    level: 7,
    is_core: coreLvl === 7,
    is_estimated: finalUnits.length > 7,
    units: lv7Units,
    added_ids: lv7Units.filter((u) => !prevIds.has(u.id)).map((u) => u.id),
    flex_units: lv7Flex,
    swaps: [],
  });
  prevIds = new Set(lv7Units.map((u) => u.id));

  const lv8Flex = flexByLevel[8] ?? [];
  const lv8Units =
    finalUnits.length < 8 ? buildStageUnits(8, finalUnits, lv8Flex, 5) : buildStageUnits(8, finalUnits, finalByCost, 5);
  plans.push({
    level: 8,
    is_core: coreLvl === 8 || ![5, 6, 7, 9].includes(coreLvl),
    is_estimated: false,
    units: lv8Units,
    added_ids: lv8Units.filter((u) => !prevIds.has(u.id)).map((u) => u.id),
    flex_units: lv8Flex,
    swaps: [],
  });
  prevIds = new Set(lv8Units.map((u) => u.id));

  const lv9Flex = flexByLevel[9] ?? [];
  const lv9Units = [...finalUnits];
  if (lv9Units.length < 9 && lv9Flex.length > 0 && !lv9Units.some((u) => u.id === lv9Flex[0].id)) {
    lv9Units.push(lv9Flex[0]);
  }
  const sortedLv9 = sortCompUnits(lv9Units);
  if (lv9Flex.length > 0 || finalUnits.length >= 9 || swaps.length > 0) {
    plans.push({
      level: 9,
      is_core: coreLvl === 9,
      is_estimated: false,
      units: sortedLv9,
      added_ids: sortedLv9.filter((u) => !prevIds.has(u.id)).map((u) => u.id),
      flex_units: lv9Flex,
      swaps: [...swaps],
    });
  }

  const lv10Flex = flexByLevel[10] ?? [];
  if (lv10Flex.length > 0) {
    const base10 = plans[plans.length - 1]?.units ?? [];
    const prev10 = new Set(base10.map((u) => u.id));
    const lv10Units = [...base10];
    if (!prev10.has(lv10Flex[0].id)) lv10Units.push(lv10Flex[0]);
    const sorted10 = sortCompUnits(lv10Units);
    plans.push({
      level: 10,
      is_core: false,
      is_estimated: false,
      units: sorted10,
      added_ids: sorted10.filter((u) => !prev10.has(u.id)).map((u) => u.id),
      flex_units: lv10Flex,
      swaps: [],
    });
  }

  return plans;
}

function mapAcademyUnit(rawUnit, lk) {
  const meta = unitInfo(lk, rawUnit.apiName);
  const items = (rawUnit.items ?? [])
    .filter((id) => id && String(id).trim() && !isComponent(id))
    .slice(0, 3)
    .map((id) => {
      const it = itemInfo(lk, id);
      return { id, name: it.name, icon: it.icon };
    });
  return {
    id: meta.apiName || rawUnit.apiName,
    name: meta.name,
    cost: Math.max(1, meta.cost || 1),
    icon: meta.icon,
    stars: Math.max(1, Math.min(3, Number(rawUnit.stars) || 2)),
    board_index: rawUnit.boardIndex != null && rawUnit.boardIndex < 28 ? Number(rawUnit.boardIndex) : null,
    items,
  };
}

function extractAcademyFlexAndSwaps(guide, lk) {
  const flexByLevel = {};
  for (const lu of guide?.levelUpUnits ?? []) {
    const entry = mapAcademyUnit(lu, lk);
    for (const pred of lu.predecessors ?? []) {
      const lv = parseFlexLevel(pred);
      if (lv) {
        flexByLevel[lv] ??= [];
        flexByLevel[lv].push(entry);
      }
    }
  }
  const swaps = [];
  for (const mc of guide?.maxCap ?? []) {
    const pred = mc.predecessors?.[0];
    if (!pred || parseFlexLevel(pred) != null) continue;
    swaps.push({
      remove_unit: unitInfo(lk, pred).name,
      add_unit: mapAcademyUnit(mc, lk),
    });
  }
  return { flexByLevel, swaps };
}

/** Normalizes raw TFT Academy `/api/tierlist/comps` JSON for direct fallback rendering. */
export function normalizeDirectTftAcademyComps(rawAcademyJson, lk, { expectedSetNum = null, patch = null } = {}) {
  const guides = rawAcademyJson?.guides ?? [];
  if (!guides.length) return null;

  const activeSet =
    expectedSetNum && guides.some((g) => g.set === expectedSetNum)
      ? expectedSetNum
      : Math.max(...guides.map((g) => Number(g.set) || 0), 19);
  const setId = `TFTSet${activeSet}`;

  let updatedAt = null;
  const filtered = guides
    .filter((g) => g.set === activeSet && Array.isArray(g.finalComp) && g.finalComp.length > 0)
    .sort((a, b) => {
      const ta = String(a.tier || 'B').trim().toUpperCase();
      const tb = String(b.tier || 'B').trim().toUpperCase();
      const diff = (TIER_ORDER[ta] ?? 6) - (TIER_ORDER[tb] ?? 6);
      if (diff !== 0) return diff;
      if (ta === 'X' && tb === 'X') {
        const sa = SUB_TIER_ORDER[stickerSubTier(a.sticker)] ?? 99;
        const sb = SUB_TIER_ORDER[stickerSubTier(b.sticker)] ?? 99;
        if (sa !== sb) return sa - sb;
      }
      return (a.displayIndex ?? 0) - (b.displayIndex ?? 0) || String(a.title || '').localeCompare(String(b.title || ''));
    });

  const comps = filtered.map((g) => {
    if (g.updated && (!updatedAt || g.updated > updatedAt)) updatedAt = g.updated;
    const unitIds = g.finalComp.map((u) => u.apiName);
    const units = sortCompUnits(g.finalComp.map((u) => mapAcademyUnit(u, lk)));
    const early_units = sortCompUnits((g.earlyComp ?? []).map((u) => mapAcademyUnit(u, lk)));
    const traits = computeActiveTraits(unitIds, lk);
    const tier = String(g.tier || 'B').trim().toUpperCase() || 'B';
    const sub_tier = tier === 'X' ? stickerSubTier(g.sticker) : null;
    const style_key = normalizeStyleKey(g.style);
    const { flexByLevel, swaps } = extractAcademyFlexAndSwaps(g, lk);
    const levels = buildLevelPlans({ styleKey: style_key, earlyUnits: early_units, finalUnits: units, flexByLevel, swaps });
    const carousel = (g.carousel ?? []).slice(0, 4).map((c) => {
      const it = itemInfo(lk, c.apiName);
      return { id: c.apiName, name: it.name, icon: it.icon };
    });
    const tips = (g.tips ?? [])
      .filter((tp) => tp?.tip && String(tp.tip).trim())
      .map((tp) => ({ stage: tp.stage || '', tip: tp.tip }));

    return {
      id: g.compSlug || g.id,
      title: g.title || g.compSlug || g.id,
      tier,
      sub_tier,
      style_key,
      style_raw: g.style || '',
      difficulty: g.difficulty && String(g.difficulty).trim() ? g.difficulty : null,
      traits,
      units,
      early_units,
      levels,
      tips,
      augments_tip: g.augmentsTip && String(g.augmentsTip).trim() ? g.augmentsTip : null,
      carousel,
      has_board: units.some((u) => u.board_index != null),
      stats: null,
      source: 'tftacademy',
      team_code: buildRiotTeamCode(unitIds, lk, setId),
    };
  });

  return {
    source: 'tftacademy',
    requested_source: 'tftacademy',
    fallback_used: false,
    fallback_reason: null,
    from_cache: false,
    stale: false,
    patch,
    set_id: setId,
    set_label: setLabel(setId),
    updated_at: updatedAt,
    total_games: null,
    comps,
  };
}

/** Merges `levelUpUnits` & `maxCap` extras from raw TFT Academy guides onto API-normalized comps. */
export function mergeAcademyLevelExtras(comps, rawAcademyJson, lk) {
  if (!Array.isArray(comps) || !rawAcademyJson?.guides?.length || !lk) return;
  const bySlug = new Map();
  for (const g of rawAcademyJson.guides) {
    if (g.compSlug) bySlug.set(g.compSlug, g);
    if (g.id) bySlug.set(g.id, g);
  }
  for (const comp of comps) {
    const guide = bySlug.get(comp.id);
    if (!guide) continue;
    const { flexByLevel, swaps } = extractAcademyFlexAndSwaps(guide, lk);
    if (Object.keys(flexByLevel).length > 0 || swaps.length > 0) {
      comp.levels = buildLevelPlans({
        styleKey: comp.style_key,
        earlyUnits: comp.early_units,
        finalUnits: comp.units,
        flexByLevel,
        swaps,
      });
    }
  }
}

/** Enriches any `MetaPayload` (from k-tft-api or direct) with trait styles/counts, Riot team codes, and Lv 4-9 plans. */
export function enrichMetaPayload(payload, lk, { rawAcademyJson = null, groups = [] } = {}) {
  if (!payload || !Array.isArray(payload.comps)) return payload;
  if (rawAcademyJson) mergeAcademyLevelExtras(payload.comps, rawAcademyJson, lk);

  const userByKey = new Map((groups ?? []).map((g) => [g.key, g]));
  const userByLabel = new Map((groups ?? []).map((g) => [String(g.label || '').toLowerCase(), g]));

  for (const comp of payload.comps) {
    if (comp.tier === 'X' && comp.sub_tier) {
      comp.sub_tier = String(comp.sub_tier).toUpperCase();
    } else if (comp.tier !== 'X') {
      comp.sub_tier = null;
    }
    if (!comp.team_code && lk) {
      comp.team_code = buildRiotTeamCode(
        (comp.units ?? []).map((u) => u.id),
        lk,
        payload.set_id,
      );
    }
    if (lk) enrichCompTraits(comp, lk);
    if (!Array.isArray(comp.levels) || !comp.levels.length) {
      comp.levels = buildLevelPlans({
        styleKey: comp.style_key,
        earlyUnits: comp.early_units,
        finalUnits: comp.units,
        flexByLevel: {},
        swaps: [],
      });
    }
    const uc =
      userByKey.get(comp.id) ||
      userByLabel.get(String(comp.title || '').toLowerCase()) ||
      null;
    comp.userStats = uc && comp.stats?.avg_place != null
      ? { games: uc.games, avgPlace: uc.avgPlace, diff: comp.stats.avg_place - uc.avgPlace, groupKey: uc.key }
      : uc
        ? { games: uc.games, avgPlace: uc.avgPlace, diff: null, groupKey: uc.key }
        : null;
  }

  return payload;
}

/** Converts MetaTFT clusters + comps_stats into unified `MetaPayload` (with `userStats` linkage). */
export function normalizeDirectMetaTftComps(clusters, stats, lk, { setId, patch = null, groups = [] } = {}) {
  const list = processMetaTierList(clusters, stats, groups);
  const clusterByKey = new Map((clusters ?? []).map((c) => [c.key, c]));
  const totalBoards = stats?.results?.find((r) => r.cluster === '')?.places?.[0] ?? 0;

  const comps = list.map((item) => {
    const cluster = clusterByKey.get(item.key);
    const buildsByUnit = new Map((item.builds ?? []).map((b) => [b.unit, b.items ?? []]));
    const units = sortCompUnits(
      (item.units ?? []).map((uid) => {
        const meta = unitInfo(lk, uid);
        const items = (buildsByUnit.get(uid) ?? [])
          .filter((id) => id && !isComponent(id))
          .slice(0, 3)
          .map((id) => {
            const it = itemInfo(lk, id);
            return { id, name: it.name, icon: it.icon };
          });
        return {
          id: meta.apiName || uid,
          name: meta.name,
          cost: Math.max(1, meta.cost || 1),
          icon: meta.icon,
          stars: item.stars?.has(uid) ? 3 : 2,
          board_index: null,
          items,
        };
      }),
    );

    const rawTraits = [];
    for (const [base, tier] of cluster?.traits ?? []) {
      const trMeta = lookupTraitMeta(lk, base);
      rawTraits.push({
        id: trMeta?.apiName || base,
        name: trMeta?.name || prettyId(base),
        tier,
        count: 0,
        style: 0,
        icon: sized(trMeta?.icon ?? `${CDN}/traits/${String(base).toLowerCase()}.png`, 32),
      });
    }

    const style_raw = item.levelling || '';
    const style_key = normalizeStyleKey(style_raw);
    const comp = {
      id: item.key,
      title: item.label,
      tier: item.tier,
      sub_tier: null,
      style_key,
      style_raw,
      difficulty: null,
      traits: rawTraits,
      units,
      early_units: [],
      levels: buildLevelPlans({ styleKey: style_key, earlyUnits: [], finalUnits: units }),
      tips: [],
      augments_tip: null,
      carousel: [],
      has_board: false,
      stats: {
        avg_place: item.avgPlace,
        top4_rate: item.top4Rate,
        win_rate: item.winRate,
        pick_rate: item.pickRate,
        games: item.games,
      },
      source: 'metatft',
      team_code: buildRiotTeamCode(item.units, lk, setId),
      userStats: item.userStats ? { ...item.userStats, groupKey: item.key } : null,
    };
    enrichCompTraits(comp, lk);
    return comp;
  });

  return {
    source: 'metatft',
    requested_source: 'metatft',
    fallback_used: false,
    fallback_reason: null,
    from_cache: false,
    stale: false,
    patch,
    set_id: setId,
    set_label: setLabel(setId),
    updated_at: stats?.updated ? String(stats.updated) : null,
    total_games: totalBoards ? Math.round(totalBoards / 8) : null,
    adjusted: Boolean(stats?.filter_adjustment?.override_applied),
    comps,
  };
}

export function enrichAugmentsPayload(payload, lk) {
  if (!payload || !Array.isArray(payload.augments)) return payload;
  for (const aug of payload.augments) {
    const meta = lk?.augments?.get(aug.id) ?? lk?.augmentsLower?.get(String(aug.id || '').toLowerCase());
    if (meta) {
      if (!aug.desc && meta.desc) aug.desc = meta.desc;
      if (!aug.en_name && meta.enName) aug.en_name = meta.enName;
      if ((!aug.stages || !aug.stages.length)) {
        const stKeys = Object.keys(aug.stage_tiers ?? {}).filter((k) => k !== 'All');
        aug.stages = stKeys.length ? stKeys.sort() : meta.rounds ?? [];
      }
      if ((!aug.associated_traits || !aug.associated_traits.length) && meta.associatedTraits?.length) {
        aug.associated_traits = meta.associatedTraits;
      }
    } else if (!aug.stages) {
      const stKeys = Object.keys(aug.stage_tiers ?? {}).filter((k) => k !== 'All');
      aug.stages = stKeys.sort();
    }
  }
  return payload;
}

export function normalizeDirectAugments(rawAcademyAugs, lk, comps = [], { setId = 'TFTSet19', patch = null } = {}) {
  const lists = rawAcademyAugs?.augments_tierlists ?? [];
  const setMatch = /^TFTSet(\d+)/.exec(setId || '');
  const wantSet = setMatch ? Number(setMatch[1]) : null;
  const activeSet =
    wantSet && lists.some((t) => t.set === wantSet)
      ? wantSet
      : Math.max(...lists.map((t) => Number(t.set) || 0), 19);

  const rarityMap = { 1: 'silver', 2: 'gold', 3: 'prismatic' };
  const accMap = new Map();
  let updatedAt = null;

  for (const tl of lists) {
    if (tl.set && tl.set !== activeSet) continue;
    if (!updatedAt && tl.updated) updatedAt = tl.updated;
    const rarity = rarityMap[tl.augmenttier] || 'gold';
    const stage = ['2-1', '3-2', '4-2'].includes(String(tl.stage || '').trim()) ? String(tl.stage).trim() : 'All';
    for (const [tierKey, rawVal] of Object.entries(tl.tier ?? {})) {
      const tierNorm = tierKey.trim().toUpperCase();
      if (!['S', 'A', 'B', 'C', 'D'].includes(tierNorm)) continue;
      const ids = Array.isArray(rawVal) ? rawVal : typeof rawVal === 'string' ? rawVal.split(/\s+/) : [];
      for (const id of ids.map((s) => String(s).trim()).filter(Boolean)) {
        let entry = accMap.get(id);
        if (!entry) {
          entry = { id, rarity, overallTier: null, stageTiers: {} };
          accMap.set(id, entry);
        }
        if (stage === 'All') entry.overallTier = tierNorm;
        else entry.stageTiers[stage] = tierNorm;
      }
    }
  }

  const augments = [];
  for (const [id, acc] of accMap) {
    const meta = lk?.augments?.get(id) ?? lk?.augmentsLower?.get(id.toLowerCase());
    const name = meta?.name || prettyId(id);
    const en_name = meta?.enName || name;
    const icon = meta?.icon || sized(`${CDN}/augments/${id.toLowerCase()}.png`, 48);
    const desc = meta?.desc || '';
    const associated_traits = meta?.associatedTraits ?? [];
    const bestStageTier = Object.values(acc.stageTiers).sort((a, b) => (TIER_ORDER[a] ?? 9) - (TIER_ORDER[b] ?? 9))[0];
    const tier = acc.overallTier || bestStageTier || 'B';
    const stages = Object.keys(acc.stageTiers).length ? Object.keys(acc.stageTiers).sort() : meta?.rounds ?? [];

    const traitSet = new Set(associated_traits.map((t) => String(t).toLowerCase()));
    const best_comps = [];
    const best_units = [];
    const seenUnits = new Set();
    if (traitSet.size > 0 && comps.length) {
      const matched = comps.filter((c) => (c.traits ?? []).some((tr) => traitSet.has(String(tr.id || '').toLowerCase())));
      matched.sort((a, b) => (TIER_ORDER[a.tier] ?? 9) - (TIER_ORDER[b.tier] ?? 9));
      for (const c of matched.slice(0, 4)) {
        best_comps.push({ id: c.id, title: c.title, tier: c.tier });
        for (const u of (c.units ?? []).slice(0, 3)) {
          if (best_units.length < 4 && !seenUnits.has(u.id)) {
            seenUnits.add(u.id);
            best_units.push({ id: u.id, name: u.name, cost: u.cost, icon: u.icon });
          }
        }
      }
    }

    augments.push({
      id,
      name,
      en_name,
      icon,
      rarity: acc.rarity,
      tier,
      stage_tiers: acc.stageTiers,
      stages,
      desc,
      associated_traits,
      tags: meta?.manualTags ?? [],
      best_comps,
      best_units,
    });
  }

  augments.sort((a, b) => (TIER_ORDER[a.tier] ?? 9) - (TIER_ORDER[b.tier] ?? 9) || a.name.localeCompare(b.name));
  return {
    source: 'tftacademy',
    patch,
    set: `TFTSet${activeSet}`,
    locale: 'vi_vn',
    stale: false,
    updated_at: updatedAt,
    augments,
  };
}

function classifyItemCategory(id, tags = [], hasRecipe = false) {
  const low = String(id || '').toLowerCase();
  const hasTag = (needle) => tags.some((tg) => String(tg).toLowerCase().includes(needle));
  if (hasTag('emblem') || low.includes('emblem')) return 'emblem';
  if (hasTag('radiant') || low.includes('radiant')) return 'radiant';
  if (hasTag('artifact') || low.includes('artifact') || hasTag('ornn')) return 'artifact';
  if (hasTag('support') || low.includes('support')) return 'support';
  if (hasTag('craftable') || hasRecipe) return 'craftable';
  return 'other';
}

export function normalizeDirectItems(rawItemsStats, lk, comps = [], { setId = 'TFTSet19', patch = null } = {}) {
  const byItem = new Map();
  for (const comp of comps ?? []) {
    for (const u of comp.units ?? []) {
      for (const it of u.items ?? []) {
        const k = String(it.id || '').toLowerCase();
        if (!k) continue;
        if (!byItem.has(k)) byItem.set(k, []);
        byItem.get(k).push({ comp, unit: u });
      }
    }
  }

  const items = [];
  for (const row of rawItemsStats?.results ?? []) {
    const id = row.itemName;
    if (!id || isComponent(id)) continue;
    const p = row.places ?? [];
    if (p.length < 8) continue;
    const games = p.slice(0, 8).reduce((s, n) => s + (n || 0), 0);
    if (!games) continue;
    const avg_place = p.slice(0, 8).reduce((s, n, i) => s + (n || 0) * (i + 1), 0) / games;
    const top4_rate = (p[0] + p[1] + p[2] + p[3]) / games;
    const win_rate = p[0] / games;
    const meta = itemInfo(lk, id);
    const recipe = (meta.composition ?? [])
      .filter(Boolean)
      .map((cid) => {
        const cm = itemInfo(lk, cid);
        return { id: cid, name: cm.name, icon: cm.icon };
      });
    const category = classifyItemCategory(id, meta.tags, recipe.length === 2);
    const tier = META_TIERS.find((x) => avg_place <= x.max)?.tier ?? 'D';

    const hits = byItem.get(id.toLowerCase()) ?? [];
    const compMap = new Map();
    const unitAgg = new Map();
    for (const { comp, unit } of hits) {
      if (!compMap.has(comp.id)) compMap.set(comp.id, { id: comp.id, title: comp.title, tier: comp.tier });
      const prev = unitAgg.get(unit.id);
      if (prev) prev.count++;
      else unitAgg.set(unit.id, { id: unit.id, name: unit.name, cost: unit.cost, icon: unit.icon, count: 1 });
    }
    const best_comps = [...compMap.values()].sort((a, b) => (TIER_ORDER[a.tier] ?? 9) - (TIER_ORDER[b.tier] ?? 9)).slice(0, 4);
    const best_units = [...unitAgg.values()].sort((a, b) => b.count - a.count || b.cost - a.cost).slice(0, 6);

    items.push({
      id,
      name: meta.name,
      en_name: meta.enName || meta.name,
      icon: meta.icon,
      category,
      tier,
      games,
      avg_place,
      top4_rate,
      win_rate,
      recipe,
      best_units,
      best_comps,
    });
  }

  items.sort((a, b) => (TIER_ORDER[a.tier] ?? 9) - (TIER_ORDER[b.tier] ?? 9) || a.avg_place - b.avg_place);
  return {
    source: 'metatft',
    patch: rawItemsStats?.resolved_patch || patch,
    set: rawItemsStats?.tft_set || setId,
    locale: 'vi_vn',
    stale: false,
    items,
  };
}

export function filterComps(comps, searchQuery, tierFilter = 'all', styleFilter = 'all') {
  const q = String(searchQuery || '').trim().toLowerCase();
  return (comps ?? []).filter((c) => {
    if (styleFilter === 'fast' && !(c.style_key === 'fast_8' || c.style_key === 'fast_9')) return false;
    if (styleFilter === 'reroll' && !String(c.style_key || '').startsWith('reroll_')) return false;

    if (q) {
      const hay = [c.title, c.tier, c.style_raw, ...(c.units ?? []).map((u) => u.name), ...(c.traits ?? []).map((tr) => tr.name)]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
      if (tierFilter !== 'all' && tierFilter !== 'top') return c.tier === tierFilter;
      return true;
    }

    if (tierFilter === 'top') return c.tier === 'S' || c.tier === 'A' || c.tier === 'B';
    if (tierFilter === 'all') return true;
    return c.tier === tierFilter;
  });
}

const BASE_COMPONENT_ORDER = [
  'bfsword',
  'recurvebow',
  'needlesslylargerod',
  'tearofthegoddess',
  'chainvest',
  'negatroncloak',
  'giantsbelt',
  'sparringgloves',
];

function normComponentKey(idOrName) {
  return String(idOrName || '')
    .toLowerCase()
    .replace(/^(tft|da)_item_/, '')
    .replace(/^da_/, '')
    .replace(/[^a-z]/g, '');
}

/** Dynamically extracts the 8 standard base components from `items` craftable recipes. */
export function extractBaseComponents(items) {
  const byId = new Map();
  const freq = new Map();
  for (const it of items ?? []) {
    if (it.category !== 'craftable' || !Array.isArray(it.recipe) || it.recipe.length !== 2) continue;
    for (const comp of it.recipe) {
      if (!comp?.id) continue;
      if (!byId.has(comp.id)) byId.set(comp.id, comp);
      freq.set(comp.id, (freq.get(comp.id) || 0) + 1);
    }
  }
  let list = [...byId.values()].filter((c) => (freq.get(c.id) || 0) >= 5);
  if (list.length > 8) {
    list.sort((a, b) => (freq.get(b.id) || 0) - (freq.get(a.id) || 0));
    list = list.slice(0, 8);
  }
  const orderIdx = (c) => {
    const k = normComponentKey(c.id);
    const idx = BASE_COMPONENT_ORDER.findIndex((o) => k.includes(o));
    return idx >= 0 ? idx : 99;
  };
  list.sort((a, b) => orderIdx(a) - orderIdx(b) || String(a.name).localeCompare(String(b.name)));
  return list;
}

/** Builds an 8x8 lookup matrix for the Craftable Item Recipe Table. */
export function buildItemCraftMatrix(items) {
  const components = extractBaseComponents(items);
  const compSet = new Set(components.map((c) => c.id));
  const cells = new Map();
  for (const it of items ?? []) {
    if (it.category !== 'craftable' || !Array.isArray(it.recipe) || it.recipe.length !== 2) continue;
    const [a, b] = it.recipe;
    if (!a?.id || !b?.id || !compSet.has(a.id) || !compSet.has(b.id)) continue;
    const pairKey = [a.id, b.id].sort().join('|');
    if (!cells.has(pairKey)) cells.set(pairKey, it);
  }
  return { components, cells };
}

/** Computes craftable items from `heldCounts` and ranks top 5 S/A/B meta comps by matched BIS items. */
export function computeItemSlamRecommendations(heldCounts, items, comps) {
  const craftable = [];
  for (const it of items ?? []) {
    if (it.category !== 'craftable' || !Array.isArray(it.recipe) || it.recipe.length !== 2) continue;
    const [r1, r2] = it.recipe;
    if (!r1?.id || !r2?.id) continue;
    const canCraft =
      r1.id === r2.id
        ? (heldCounts[r1.id] || 0) >= 2
        : (heldCounts[r1.id] || 0) >= 1 && (heldCounts[r2.id] || 0) >= 1;
    if (canCraft) craftable.push(it);
  }
  craftable.sort(
    (a, b) =>
      (TIER_ORDER[a.tier] ?? 5) - (TIER_ORDER[b.tier] ?? 5) ||
      (a.avg_place ?? 9) - (b.avg_place ?? 9) ||
      String(a.name).localeCompare(String(b.name)),
  );

  const craftableById = new Map();
  const craftableByName = new Map();
  for (const it of craftable) {
    craftableById.set(String(it.id).toLowerCase(), it);
    if (it.name) craftableByName.set(String(it.name).toLowerCase(), it);
    if (it.en_name) craftableByName.set(String(it.en_name).toLowerCase(), it);
  }

  const matchingComps = [];
  for (const comp of comps ?? []) {
    if (!(comp.tier === 'S' || comp.tier === 'A' || comp.tier === 'B')) continue;
    const matchedMap = new Map();
    for (const u of comp.units ?? []) {
      for (const ui of u.items ?? []) {
        const hit =
          craftableById.get(String(ui.id || '').toLowerCase()) ||
          craftableByName.get(String(ui.name || '').toLowerCase());
        if (hit && !matchedMap.has(hit.id)) matchedMap.set(hit.id, hit);
      }
    }
    if (matchedMap.size > 0) {
      matchingComps.push({ comp, matchedItems: [...matchedMap.values()], score: matchedMap.size });
    }
  }
  matchingComps.sort(
    (a, b) =>
      b.score - a.score ||
      (TIER_ORDER[a.comp.tier] ?? 5) - (TIER_ORDER[b.comp.tier] ?? 5) ||
      (a.comp.stats?.avg_place ?? 9) - (b.comp.stats?.avg_place ?? 9),
  );
  return { craftable, matchingComps: matchingComps.slice(0, 5) };
}

export function recommendAugmentsForComp(comp, augments, limit = 8) {
  if (!comp || !augments?.length) return [];
  const compTraitSet = new Set(
    (comp.traits ?? []).flatMap((tr) => {
      const id = String(tr.id || '').toLowerCase();
      const short = id.split('_').pop() || id;
      return [id, short];
    }),
  );

  const scored = [];
  for (const aug of augments) {
    const tRank = TIER_ORDER[aug.tier] ?? 5;
    if (tRank > 1) continue;
    const directComp = (aug.best_comps ?? []).some((bc) => bc.id === comp.id);
    const traitHit = (aug.associated_traits ?? []).some((tr) => {
      const low = String(tr).toLowerCase();
      const short = low.split('_').pop() || low;
      return compTraitSet.has(low) || compTraitSet.has(short);
    });
    if (directComp || traitHit) {
      scored.push({ aug, score: (directComp ? 0 : 10) + tRank });
    }
  }
  scored.sort((a, b) => a.score - b.score || String(a.aug.name).localeCompare(String(b.aug.name)));
  if (scored.length >= limit) return scored.slice(0, limit).map((s) => s.aug);

  const pickedIds = new Set(scored.map((s) => s.aug.id));
  const generics = augments.filter(
    (a) => a.tier === 'S' && !pickedIds.has(a.id) && (!a.associated_traits || a.associated_traits.length === 0),
  );
  return [...scored.map((s) => s.aug), ...generics].slice(0, limit);
}

export function getPriorityItemsForComp(comp, limit = 5) {
  if (!comp) return [];
  if (Array.isArray(comp.carousel) && comp.carousel.length > 0) return comp.carousel.slice(0, limit);
  const scored = new Map();
  (comp.units ?? []).forEach((u, unitIdx) => {
    const items = u?.items ?? [];
    if (!items.length) return;
    const isCarry = unitIdx === 0 || u.stars >= 3 || items.length >= 3;
    const baseWeight = (isCarry ? 10 : 4) + (u.cost || 1) - unitIdx * 0.35;
    items.forEach((it, itemIdx) => {
      if (!it?.icon) return;
      const key = String(it.id || it.name || it.icon).toLowerCase();
      const prev = scored.get(key);
      const pts = baseWeight + (3 - Math.min(itemIdx, 2));
      if (prev) prev.score += pts * 0.65;
      else scored.set(key, { item: it, score: pts });
    });
  });
  return [...scored.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((e) => e.item);
}

export function sortTeamCodes(list) {
  return [...(list ?? [])].sort((a, b) => {
    const pinDiff = Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned));
    if (pinDiff !== 0) return pinDiff;
    return String(b.updated_at || '').localeCompare(String(a.updated_at || '')) || String(a.title || '').localeCompare(String(b.title || ''));
  });
}

export function sortNotes(list) {
  return [...(list ?? [])].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return Number(b.updatedAt || 0) - Number(a.updatedAt || 0);
  });
}
