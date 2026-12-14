// Tiny zero-dependency server: serves ./public and proxies the MetaTFT API with a short cache.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = fileURLToPath(new URL('./public/', import.meta.url));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const cache = new Map();

async function fetchJson(url, ttlMs) {
  const hit = cache.get(url);
  if (ttlMs > 0 && hit && Date.now() - hit.at < ttlMs) return hit.result;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'k-tft/1.0 (personal stats tool)',
      Referer: 'https://www.metatft.com/',
    },
  });
  const body = await res.text();
  const result = { status: res.status, body };
  if (res.ok && ttlMs > 0) cache.set(url, { at: Date.now(), result });
  return result;
}

const enc = encodeURIComponent;
const MIN = 60 * 1000;
const SET_RE = /^TFTSet\d+(_\d+)?$/;

const routes = {
  '/api/patch': () => ({ url: 'https://api-hc.metatft.com/tft-stat-api/patch', ttl: 30 * MIN }),

  '/api/lookup': (q) => {
    const set = q.get('set') ?? '';
    const lang = q.get('lang') ?? 'en_us';
    if (!SET_RE.test(set)) return { error: 'set không hợp lệ' };
    if (!/^[a-z]{2}_[a-z]{2}$/.test(lang)) return { error: 'lang không hợp lệ' };
    return { url: `https://data.metatft.com/lookups/${set}_latest_${lang}.json`, ttl: 6 * 60 * MIN };
  },

  '/api/comps': (q) => {
    const queue = q.get('queue') ?? '1100';
    const set = q.get('set') ?? '';
    if (!/^\d+$/.test(queue)) return { error: 'queue không hợp lệ' };
    let url = `https://api-hc.metatft.com/tft-comps-api/comps_data?queue=${queue}`;
    if (SET_RE.test(set)) url += `&tft_set=${set}`;
    return { url, ttl: 30 * MIN };
  },

  // Placement counts per comp on the current patch, for the meta tier list.
  '/api/comps-stats': (q) => {
    const queue = q.get('queue') ?? '1100';
    const days = q.get('days') ?? '3';
    const rank = q.get('rank') ?? '';
    if (!/^\d+$/.test(queue) || !/^\d+$/.test(days)) return { error: 'queue / days không hợp lệ' };
    if (!/^[A-Z,]*$/.test(rank)) return { error: 'rank không hợp lệ' };
    let url = `https://api-hc.metatft.com/tft-comps-api/comps_stats?queue=${queue}&patch=current&days=${days}&permit_filter_adjustment=true`;
    if (rank) url += `&rank=${rank}`;
    return { url, ttl: 10 * MIN };
  },

  '/api/profile': (q) => {
    const region = q.get('region') ?? '';
    const name = q.get('name') ?? '';
    const tag = q.get('tag') ?? '';
    const set = q.get('set') ?? '';
    if (!/^[a-zA-Z0-9]+$/.test(region) || !name || !tag) return { error: 'Thiếu region / tên / tag' };
    let url = `https://api.metatft.com/public/profile/lookup_by_riotid/${region}/${enc(name)}/${enc(tag)}?source=full_profile`;
    if (SET_RE.test(set)) url += `&tft_set=${set}`;
    return { url, ttl: q.get('fresh') ? 0 : 2 * MIN };
  },

  '/api/refresh': (q) => {
    const region = q.get('region') ?? '';
    const name = q.get('name') ?? '';
    const tag = q.get('tag') ?? '';
    if (!/^[a-zA-Z0-9]+$/.test(region) || !name || !tag) return { error: 'Thiếu region / tên / tag' };
    return {
      url: `https://api.metatft.com/public/profile/refresh_by_riotid/${region}/${enc(name)}/${enc(tag)}?source=full_profile`,
      ttl: 0,
    };
  },

  '/api/search': (q) => {
    const query = q.get('q') ?? '';
    if (!query.trim()) return { error: 'Thiếu query' };
    return {
      url: `https://api.metatft.com/public/search/${enc(query.trim())}`,
      ttl: 5 * MIN,
    };
  },

  '/api/match': (q) => {
    const id = q.get('id') ?? '';
    if (!id || !/^[A-Za-z0-9_]+$/.test(id)) return { error: 'Match id không hợp lệ' };
    return {
      url: `https://matches3.metatft.com/${id}.json`,
      ttl: 60 * MIN,
    };
  },
};

const COMPRESSIBLE_RE = /text\/|javascript|json|svg\+xml|xml|manifest/i;

function send(req, res, status, body, type = 'application/json; charset=utf-8', cacheControl = 'no-store') {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const acceptEnc = String(req?.headers?.['accept-encoding'] ?? '');
  const headers = { 'Content-Type': type, 'Cache-Control': cacheControl };
  if (buf.length >= 1024 && COMPRESSIBLE_RE.test(type) && acceptEnc.includes('gzip')) {
    const gz = gzipSync(buf, { level: 6 });
    headers['Content-Encoding'] = 'gzip';
    headers['Vary'] = 'Accept-Encoding';
    res.writeHead(status, headers);
    res.end(gz);
    return;
  }
  res.writeHead(status, headers);
  res.end(buf);
}

function staticCacheControl(file, search) {
  const ext = extname(file).toLowerCase();
  const base = file.split(/[\\/]/).pop();
  if (base === 'sw.js' || ext === '.html' || ext === '.xml' || ext === '.txt') return 'no-cache';
  if ((ext === '.js' || ext === '.css') && search.includes('v=')) return 'public, max-age=31536000, immutable';
  if (ext === '.svg' || ext === '.png' || ext === '.ico' || ext === '.webmanifest') return 'public, max-age=86400';
  return 'public, max-age=3600';
}

async function serveStatic(req, pathname, search, res) {
  const cleanPath = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
  const rel = normalize(decodeURIComponent(cleanPath)).replace(/^([/\\])+/, '');
  let file = join(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR)) return send(req, res, 403, 'Forbidden', 'text/plain');
  try {
    const data = await readFile(file);
    send(req, res, 200, data, MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', staticCacheControl(file, search));
  } catch {
    try {
      const idxFile = join(file, 'index.html');
      if (!idxFile.startsWith(PUBLIC_DIR)) return send(req, res, 403, 'Forbidden', 'text/plain');
      const data = await readFile(idxFile);
      send(req, res, 200, data, MIME['.html'], 'no-cache');
    } catch {
      send(req, res, 404, 'Not found', 'text/plain');
    }
  }
}

const server = createServer(async (req, res) => {
  const u = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
  const route = routes[u.pathname];
  if (!route) return serveStatic(req, u.pathname, u.search, res);

  const spec = route(u.searchParams);
  if (spec.error) return send(req, res, 400, JSON.stringify({ error: spec.error }));
  try {
    const { status, body } = await fetchJson(spec.url, spec.ttl);
    send(req, res, status, body);
  } catch (err) {
    console.error(`[proxy] ${spec.url}:`, err.message);
    send(req, res, 502, JSON.stringify({ error: `Không gọi được MetaTFT: ${err.message}` }));
  }
});

server.listen(PORT, () => {
  console.log(`k-tft đang chạy: http://localhost:${PORT}`);
});
