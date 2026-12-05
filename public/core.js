// Pure data logic (no DOM) — shared by the browser app and the Node self-check.

export const APP_VERSION = '1.3.12';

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

export function buildLookups(setData) {
  const units = new Map();
  for (const u of setData.units ?? []) {
    const info = {
      apiName: u.apiName,
      name: (u.name ?? u.apiName).trim(),
      cost: u.cost ?? 0,
      icon: sized(`${CDN}/champions/${u.apiName.toLowerCase()}.png`, 64),
    };
    for (const a of u.assetNames ?? []) units.set(a, info);
    units.set(u.apiName, info);
  }
  for (const [asset, api] of Object.entries(setData.unitAssetNames ?? {})) {
    if (!units.has(asset) && units.has(api)) units.set(asset, units.get(api));
  }
  const traits = new Map();
  for (const t of setData.traits ?? []) {
    const info = {
      apiName: t.apiName,
      name: (t.name ?? t.apiName).trim(),
      type: t.type,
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
  for (const it of setData.items ?? []) {
    items.set(it.apiName, { name: it.name, icon: sized(`${CDN}/items/${it.apiName.toLowerCase()}.png`, 40) });
  }
  const augments = new Map();
  for (const a of setData.augments ?? []) augments.set(a.apiName, { name: a.name });
  const unitsLower = new Map([...units].map(([k, v]) => [k.toLowerCase(), v]));
  return { units, unitsLower, traits, items, augments };
}

// Readable fallback for ids the lookup doesn't know: "TFT9_TwistedFate" -> "Twisted Fate".
function prettyId(id) {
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
  if (!id) return { apiName: '', name: '', cost: 0, icon: '' };
  return lk?.units?.get(id) ?? lk?.unitsLower?.get(String(id).toLowerCase()) ?? {
    apiName: id,
    name: prettyId(id),
    cost: 0,
    icon: sized(`${CDN}/champions/${String(id).toLowerCase()}.png`, 64),
  };
}

export function itemInfo(lk, id) {
  if (!id) return { name: '', icon: '' };
  return lk?.items?.get(id) ?? { name: String(id).replace(/^DA_/, ''), icon: sized(`${CDN}/items/${String(id).toLowerCase()}.png`, 40) };
}

export function traitInfo(lk, base) {
  if (!base) return { name: '', icon: '' };
  const t = lk?.traits?.get(base);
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
      tier: META_TIERS.find((x) => avgPlace <= x.max).tier,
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
  return list.sort((a, b) => a.avgPlace - b.avgPlace);
}
