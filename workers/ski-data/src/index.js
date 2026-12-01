// ski-data: scheduled data refresh + JSON API for SkiDay (https://followthepowder.com; old madeformykids.com/ski).
//   Cron -> fetch upstream (Open-Meteo, CDOT COtrip, NWS, resort feeds) -> merge with last good -> KV.
//   GET  /api/latest.json | intel.json | cameras.json | status.json   (followthepowder.com/api/* via the followthepowder Worker;
//        madeformykids.com/ski/api/* via madeformykids-landing, for old links)
//   POST /api/run?sources=weather,roads   Authorization: Bearer <REFRESH_TOKEN>
import { DurableObject } from 'cloudflare:workers';
import bundledCfg from '../../../data/resorts.json';
import STATS_HTML from './stats.html';
import { SOURCES, runSources, toLatest, toIntel, toCameras, fpOf, shouldPutKV } from '../../../scripts/collect.mjs';
import { wxGroupCount } from '../../../js/core.js';
import { fetchReport } from './reports.js';
import { BATCHES, refreshCatalogBatch, serveCatalogConditions, fetchForecast, catalogIds } from './catalog.js';

const CFG_URL = 'https://raw.githubusercontent.com/Jzhang1011/followthepowder/main/data/resorts.json';
// Weather group 0 is src:weather (served in latest.json); groups 1.. are src:weather:g<N> (api/weather.json?g=N).
const WXG = Math.max(4, wxGroupCount(bundledCfg)); // key space; the live cfg decides how many groups are refreshed
const wxKey = g => g > 0 ? `weather:g${g}` : 'weather';
const KEYS = ['weather', ...Array.from({ length: WXG - 1 }, (_, i) => wxKey(i + 1)), 'roads', 'alerts', 'cameras', 'camsall', 'intel', 'cotrip', 'utah-roads', 'ca-roads', 'ne-roads', 'ny-roads', 'ma-roads', 'wy-roads', 'mt-roads', 'id-roads', 'nm-roads', 'wa-roads', 'or-roads', 'ak-roads', 'bc-roads', 'ab-roads', 'qc-roads', 'on-roads'];
/** Cron dispatch. The free plan allows 50 external subrequests per invocation, and one
 *  tick used to do ~110 (all road sources + 63 NWS alerts + cameras + weather + intel
 *  + catalog batch) — every source after the budget ran out went stale, and alerts
 *  silently degraded to a single resort. So the cron no longer collects anything
 *  itself: it fans the work out to small self-POSTs (the weather-group pattern),
 *  each its own invocation with its own 50-budget. Every bundle below stays well
 *  under 50 even with retries; the dispatcher itself makes at most ~23 POSTs.
 *  Cadence: both road halves every tick; alerts halves alternate ticks (each resort
 *  every 30 min, merged per resort so a half-run never drops the other half);
 *  weather + intel hourly; one catalog slice per tick (each resort hourly).
 *  Order inside each road half puts the retry-heaviest source last (ca-roads:
 *  8 files; nm-roads: 13-type fallback), so a pathological retry cascade can only
 *  cost that source, never the ones before it. */
const ROADS_A = ['roads', 'utah-roads', 'ne-roads', 'ny-roads', 'ma-roads', 'cameras', 'ca-roads'];
const ROADS_B = ['wy-roads', 'mt-roads', 'id-roads', 'wa-roads', 'or-roads', 'ak-roads', 'nm-roads'];
const ROADS_C = ['bc-roads', 'ab-roads', 'qc-roads', 'on-roads']; // Canada: BC 1 GET, AB 2 keyed / 3 keyless, QC 3 GETs, ON 2 keyed / 3 keyless
function plan(d) {
  const h = d.getUTCHours(), q = Math.floor(d.getUTCMinutes() / 15);
  const bundles = [
    { sources: ROADS_A }, { sources: ROADS_B }, { sources: ROADS_C },
    { sources: ['alerts'], agroup: q % 2 },
    { sources: ['catalog'], batch: q }
  ];
  if (q === 0) bundles.push({ sources: h >= 12 && h <= 23 ? ['weather', 'intel'] : ['weather'] });
  return bundles;
}
const PLAN = { cron: '*/15 * * * *',
  every15min: ['roads-A (roads, utah, ne, ny, ma, cameras, ca)', 'roads-B (wy, mt, id, wa, or, ak, nm)', 'roads-C (bc, ab, qc, on)', 'alerts (one half per tick, alternate; each resort every 30 min)', 'catalog (1 of 4 slices: Open-Meteo + resort lift/terrain/snow feeds; each resort hourly)'],
  hourly: ['weather (group 0 here; groups 1.. fanned out, one self-request each)'],
  hourly_12_23_utc: ['intel'],
  note: 'Cron dispatches bundles via self-POST (each its own invocation, own 50-subrequest budget). The 12:30 UTC full run is retired — every bundle already runs at its cadence.' };
const TTL = 60; // seconds: browsers and the edge re-check every minute; data itself changes every 15–60 min

async function loadCfg() {
  try {
    const r = await fetch(CFG_URL, { cf: { cacheTtl: 300, cacheEverything: true } });
    if (r.ok) { const c = await r.json(); if (c?.resorts?.length) return c; }
  } catch { /* fall back to the copy bundled at deploy time */ }
  return bundledCfg;
}

async function readAll(env, names = KEYS) {
  const vals = await Promise.all(names.map(k => env.SKI_DATA.get(`src:${k}`, 'json')));
  return Object.fromEntries(names.map((k, i) => [k, vals[i]]));
}

/** Optional: CDOT official data-sharing API (needs COTRIP_API_KEY). Stored raw-ish for the UI to adopt. */
async function collectCotrip(env) {
  const base = env.COTRIP_API_BASE || 'https://data.cotrip.org/api/v1';
  const out = {};
  for (const feed of ['destinations', 'incidents', 'roadConditions']) {
    const r = await fetch(`${base}/${feed}?apiKey=${encodeURIComponent(env.COTRIP_API_KEY)}`, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`cotrip ${feed}: HTTP ${r.status}`);
    out[feed] = await r.json();
  }
  return out;
}

async function refresh(env, names, { wxGroup = 0, alertGroup = null } = {}) {
  const started = Date.now();
  const cfg = await loadCfg();
  if (wxGroup > 0) { // fan-out invocation: one weather group only, stored under its own key
    const k = wxKey(wxGroup);
    const prev = await env.SKI_DATA.get(`src:${k}`, 'json');
    const { rec, failures } = await runSources(['weather'], cfg, { weather: prev }, { openMeteoKey: env.OPEN_METEO_KEY, wxGroup });
    // KV write gate (Free plan: 1,000 writes/day): weather groups change slowly, so
    // write at most every 2 h per group (12/day each) instead of every hour.
    const wfp = fpOf(rec.weather?.data);
    const wput = shouldPutKV(prev, wfp, Date.now(), 7200000, 7200000);
    if (wput) { rec.weather.fp = wfp; await env.SKI_DATA.put(`src:${k}`, JSON.stringify(rec.weather)); }
    const wshown = wput ? rec.weather : (prev || rec.weather);
    const summary = { ms: Date.now() - started, sources: { [k]: { status: wshown.status, fetchedAt: wshown.fetchedAt, error: wshown.error || null, skipped: !wput } }, failures };
    (failures.length ? console.error : console.log)('[ski-data] weather group', wxGroup, JSON.stringify(summary));
    return summary;
  }
  const want = names.filter(n => n !== 'cotrip');
  const prev = await readAll(env, [...new Set([...want, ...(want.includes('cameras') ? ['camsall'] : [])])]);
  const { rec, failures } = await runSources(want, cfg, prev, { openMeteoKey: env.OPEN_METEO_KEY, udotApiKey: env.UDOT_API_KEY, idahoApiKey: env.IDAHO_511_API_KEY, alaskaApiKey: env.ALASKA_511_API_KEY, albertaApiKey: env.ALBERTA_511_API_KEY, ontarioApiKey: env.ONTARIO_511_API_KEY, alertGroup, alertsPrev: prev.alerts?.data || null });
  if (env.COTRIP_API_KEY && (names.includes('cotrip') || names.includes('roads'))) {
    const p = await env.SKI_DATA.get('src:cotrip', 'json');
    try { rec.cotrip = { status: 'ok', ok: true, fetchedAt: new Date().toISOString(), attemptAt: new Date().toISOString(), error: null, data: await collectCotrip(env) }; }
    catch (e) { const error = String(e.message || e); failures.push(error); rec.cotrip = { ...(p || {}), status: p?.data ? 'stale' : 'failed', attemptAt: new Date().toISOString(), error }; }
  }
  // KV write gate (Free plan: 1,000 writes/day): only persist a source when its data
  // actually changed or its last write is > 2 h old; change-writes are rate-limited
  // to 1/hour per key so a flapping source cannot drain the budget.
  const nowMs = Date.now();
  const skipped = new Set();
  const puts = [];
  for (const [k, v] of Object.entries(rec)) {
    const fp = fpOf(v?.data);
    if (shouldPutKV(prev[k], fp, nowMs, 3600000, 7200000)) { v.fp = fp; puts.push(env.SKI_DATA.put(`src:${k}`, JSON.stringify(v))); }
    else skipped.add(k);
  }
  await Promise.all(puts);
  const summary = { ms: Date.now() - started, sources: Object.fromEntries(Object.entries(rec).map(([k, v]) => {
    const shown = skipped.has(k) ? (prev[k] || v) : v;
    return [k, { status: shown.status, fetchedAt: shown.fetchedAt, error: shown.error || null, skipped: skipped.has(k) }];
  })), failures };
  if (failures.length) console.error('[ski-data] refresh failures', JSON.stringify(summary));
  else console.log('[ski-data] refresh ok', JSON.stringify(summary));
  return summary;
}

/** Fan the tick's bundles out to self-POSTs (same pattern as fanWeather): each bundle
 *  runs in its own invocation with its own subrequest budget; the dispatcher only
 *  spends one POST per bundle. A bundle POST failing only skips that bundle for the
 *  tick — the next tick retries it, and KV keeps the last good copy meanwhile. */
async function dispatch(env, bundles) {
  if (!env.REFRESH_TOKEN) { console.error('[ski-data] dispatch: REFRESH_TOKEN missing, tick skipped'); return; }
  const self = env.SELF_RUN_URL || 'https://ski-data.wealthlanding001.workers.dev/api/run';
  await Promise.all(bundles.map(b => {
    const u = new URL(self);
    u.searchParams.set('sources', b.sources.join(','));
    if (b.agroup != null) u.searchParams.set('agroup', String(b.agroup));
    if (b.batch != null) u.searchParams.set('batch', String(b.batch));
    return fetch(u, { method: 'POST', headers: { Authorization: `Bearer ${env.REFRESH_TOKEN}` } })
      .then(r => r.body?.cancel())
      .catch(e => console.error('[ski-data] dispatch failed', b.sources.join(','), String(e.message || e)));
  }));
}

/** Hourly: each extra weather group in its own invocation (own CPU budget), like the catalog report fan-out. */
async function fanWeather(env) {
  if (!env.REFRESH_TOKEN) return;
  const self = env.SELF_RUN_URL || 'https://ski-data.wealthlanding001.workers.dev/api/run';
  const n = wxGroupCount(await loadCfg());
  await Promise.all(Array.from({ length: n - 1 }, (_, i) => fetch(`${self}?sources=weather&group=${i + 1}`, { method: 'POST', headers: { Authorization: `Bearer ${env.REFRESH_TOKEN}` } })
    .then(r => r.body?.cancel()).catch(e => console.error('[ski-data] weather fan-out', i + 1, String(e.message || e)))));
}

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': status === 200 ? `public, max-age=${TTL}, stale-while-revalidate=300` : 'no-store',
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
    ...extra
  }
});

async function serve(name, env, opt = {}) {
  if (name === 'latest') {
    const rec = await readAll(env, ['weather', 'roads', 'alerts', 'cameras', 'utah-roads', 'ca-roads', 'ne-roads', 'ny-roads', 'ma-roads', 'wy-roads', 'mt-roads', 'id-roads', 'nm-roads', 'wa-roads', 'or-roads', 'ak-roads', 'bc-roads', 'ab-roads', 'qc-roads', 'on-roads']);
    if (!Object.values(rec).some(Boolean)) return json({ error: 'no data yet' }, 503);
    return json(toLatest(rec, 'ski-data-worker'));
  }
  if (name === 'weather') { // one weather group: { generatedAt, group, source, weather: {resortId: {base, summit}} }
    const g = Math.min(WXG - 1, Math.max(0, parseInt(opt.g, 10) || 0));
    const r = await env.SKI_DATA.get(`src:${wxKey(g)}`, 'json');
    if (!r?.data) return json({ error: 'no data yet', group: g }, 503);
    return json({ generatedAt: r.fetchedAt, group: g, servedBy: 'ski-data-worker', source: { ok: !!r.ok, status: r.status, fetchedAt: r.fetchedAt, attemptAt: r.attemptAt, error: r.error || null }, weather: r.data });
  }
  if (name === 'intel') {
    const r = await env.SKI_DATA.get('src:intel', 'json');
    return r ? json(toIntel(r, 'ski-data-worker')) : json({ error: 'no data yet' }, 503);
  }
  if (name === 'cameras') {
    const r = await env.SKI_DATA.get('src:camsall', 'json');
    return r?.data?.length ? json(toCameras(r, bundledCfg, 'ski-data-worker')) : json({ error: 'no data yet' }, 503);
  }
  if (name === 'status') {
    const rec = await readAll(env);
    const diag = await env.SKI_DATA.get('src:diag', 'json').catch(() => null);
    const sources = Object.fromEntries(Object.entries(rec).filter(([, v]) => v).map(([k, v]) => [k, { status: v.status, fetchedAt: v.fetchedAt, attemptAt: v.attemptAt, error: v.error || null }]));
    return json({ now: new Date().toISOString(), schedule: PLAN, keys: { openMeteo: !!env.OPEN_METEO_KEY, cotrip: !!env.COTRIP_API_KEY, udot: !!env.UDOT_API_KEY, idaho: !!env.IDAHO_511_API_KEY, alaska: !!env.ALASKA_511_API_KEY, alberta: !!env.ALBERTA_511_API_KEY, ontario: !!env.ONTARIO_511_API_KEY }, sources, diag: diag || null });
  }
  return json({ error: 'not found' }, 404);
}

/* ---------- Anonymous usage counters ---------- */
// Allowlist: event -> allowed labels. Nothing outside this list is ever stored.
const RESORT_IDS = [...new Set([...bundledCfg.resorts.map(r => r.id), ...catalogIds()])];
const PRESET_IDS = (bundledCfg.trip.presets || []).map(p => p.id);
const EVENTS = {
  page_view: ['en', 'zh'],
  resort_select: RESORT_IDS,
  start_select: [...PRESET_IDS, 'custom'],
  lang_toggle: ['en', 'zh'],
  unit_toggle: ['imperial', 'metric'],
  disc_tab: ['near', 'fav', 'best', 'explore'],
  disc_view: ['list', 'map'],
  disc_search: ['used'],          // never the search text
  disc_fav: ['add', 'remove'],
  disc_compare: ['open']
};
const SITE_HOSTS = ['followthepowder.com', 'madeformykids.com', 'www.madeformykids.com']; // madeformykids: old cached pages during the move
const denverDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

export class SkiCounter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS counts (day TEXT NOT NULL, event TEXT NOT NULL, label TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, event, label))');
    // Abuse guard, memory only (never written to storage): per-client hits in the current minute,
    // keyed by a hash that is discarded when the minute ends, plus a hard daily cap.
    this.minute = 0; this.perClient = new Map(); this.day = ''; this.dayTotal = 0;
  }
  hit(clientKey, event, label) {
    const m = Math.floor(Date.now() / 60000);
    if (m !== this.minute) { this.minute = m; this.perClient.clear(); }
    const c = (this.perClient.get(clientKey) || 0) + 1; this.perClient.set(clientKey, c);
    if (c > 30) return false;
    const day = denverDay();
    if (day !== this.day) {
      this.day = day;
      this.dayTotal = this.sql.exec('SELECT COALESCE(SUM(n), 0) AS t FROM counts WHERE day = ?', day).one().t;
    }
    if (this.dayTotal >= 50000) return false;
    this.dayTotal++;
    this.sql.exec('INSERT INTO counts (day, event, label, n) VALUES (?, ?, ?, 1) ON CONFLICT (day, event, label) DO UPDATE SET n = n + 1', day, event, label);
    return true;
  }
  stats(days) {
    const since = denverDay(new Date(Date.now() - (days - 1) * 86400000));
    const rows = this.sql.exec('SELECT day, event, label, n FROM counts WHERE day >= ? ORDER BY day DESC, event, label', since).toArray();
    const byDay = {}; const totals = {};
    for (const r of rows) {
      const d = (byDay[r.day] ||= {});
      const e = (d[r.event] ||= { total: 0 }); e.total += r.n; if (r.label) e[r.label] = (e[r.label] || 0) + r.n;
      const t = (totals[r.event] ||= { total: 0 }); t.total += r.n; if (r.label) t[r.label] = (t[r.label] || 0) + r.n;
    }
    return { since, timezone: 'America/Denver', totals, days: Object.entries(byDay).map(([day, events]) => ({ day, ...events })) };
  }
}

async function handleEvent(request, env) {
  // Only the site itself (sendBeacon sends Origin); anything else is ignored silently.
  const origin = request.headers.get('Origin') || request.headers.get('Referer') || '';
  let host = ''; try { host = new URL(origin).hostname; } catch {}
  const ok = () => new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': SITE_HOSTS.includes(host) ? `https://${host}` : 'https://followthepowder.com', 'Cache-Control': 'no-store', Vary: 'Origin' } });
  if (!SITE_HOSTS.includes(host)) return ok();
  const text = await request.text();
  if (text.length > 200) return ok();
  let body; try { body = JSON.parse(text); } catch { return ok(); }
  const event = String(body?.e || ''), label = String(body?.v ?? '');
  if (!EVENTS[event] || !EVENTS[event].includes(label)) return ok();
  // Rate-limit key: a hash of IP + user agent + the current minute, used in memory only.
  const raw = `${request.headers.get('CF-Connecting-IP') || ''}|${request.headers.get('User-Agent') || ''}|${Math.floor(Date.now() / 60000)}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const key = [...new Uint8Array(digest).slice(0, 8)].map(b => b.toString(16).padStart(2, '0')).join('');
  await env.COUNTER.get(env.COUNTER.idFromName('ski')).hit(key, event, label);
  return ok();
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/ski/api/stats.html' || url.pathname === '/api/stats.html') {
      return new Response(STATS_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' } });
    }
    const m = url.pathname.match(/^\/(?:ski\/)?api\/([a-z-]+)(?:\.json)?$/);
    if (!m) return json({ error: 'not found', endpoints: ['/api/latest.json', '/api/weather.json?g=N', '/api/intel.json', '/api/cameras.json', '/api/status.json', '/api/catalog-conditions.json'] }, 404);
    const name = m[1];
    if (name === 'event') return request.method === 'POST' ? handleEvent(request, env) : json({ error: 'POST only' }, 405);
    if (name === 'stats') {
      const auth = request.headers.get('Authorization') || '';
      if (!env.REFRESH_TOKEN || auth !== `Bearer ${env.REFRESH_TOKEN}`) return json({ error: 'unauthorized' }, 401);
      const days = Math.min(90, Math.max(1, parseInt(url.searchParams.get('days') || '30', 10) || 30));
      return json(await env.COUNTER.get(env.COUNTER.idFromName('ski')).stats(days), 200, { 'Cache-Control': 'no-store' });
    }
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Authorization' } });
    if (name === 'run') {
      if (request.method !== 'POST') return json({ error: 'POST only' }, 405);
      const auth = request.headers.get('Authorization') || '';
      if (!env.REFRESH_TOKEN || auth !== `Bearer ${env.REFRESH_TOKEN}`) return json({ error: 'unauthorized' }, 401);
      try {
        const want = (url.searchParams.get('sources') || SOURCES.join(',')).split(',');
        const out = {};
        if (want.includes('catalog')) {
          const only = url.searchParams.get('batch');
          const bs = only != null && /^\d$/.test(only) && +only < BATCHES ? [+only] : [...Array(BATCHES).keys()];
          out.catalog = []; for (const b of bs) out.catalog.push(await refreshCatalogBatch(env, b));
        }
        if (want.includes('reports')) { // fan-out worker: fetch the posted resorts' reports in this invocation (own CPU budget), no KV writes
          const body = await request.json().catch(() => null);
          const list = Array.isArray(body?.resorts) ? body.resorts.slice(0, 8) : [];
          return json({ reports: await Promise.all(list.map(async r => [r.id, await fetchReport(r, null)])) }, 200, { 'Cache-Control': 'no-store' });
        }
        const grp = parseInt(url.searchParams.get('group') || '0', 10) || 0;
        if (grp > 0 && grp < WXG && want.includes('weather')) return json(await refresh(env, ['weather'], { wxGroup: grp }), 200, { 'Cache-Control': 'no-store' });
        const ag = parseInt(url.searchParams.get('agroup') || '', 10);
        const alertGroup = ag === 0 || ag === 1 ? ag : null;
        const names = want.filter(n => SOURCES.includes(n) || n === 'cotrip');
        if (names.length) Object.assign(out, await refresh(env, names, { alertGroup }));
        return json(out, 200, { 'Cache-Control': 'no-store' });
      } catch (e) {
        // No KV write here: a failed put must not consume another write from the daily budget.
        return json({ error: String(e && e.message || e) }, 500);
      }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'GET only' }, 405);
    // Edge cache (per data centre) so KV is read at most once a minute per location.
    const cache = caches.default;
    if (name === 'forecast') {
      const id = url.searchParams.get('r') || '';
      if (!catalogIds().includes(id)) return json({ error: 'unknown resort' }, 404);
      const fkey = new Request(`https://ski-data.cache/forecast/v2/${id}`);
      const hit = await cache.match(fkey);
      if (hit) return new Response(hit.body, { status: 200, headers: { ...Object.fromEntries(json({}, 200, { 'Cache-Control': 'public, max-age=600' }).headers), 'X-Ski-Cache': 'edge' } });
      try {
        const body = await fetchForecast(env, id);
        if (!body) return json({ error: 'unknown resort' }, 404);
        ctx.waitUntil(cache.put(fkey, json(body, 200, { 'Cache-Control': 'public, max-age=1800' })));
        return json(body, 200, { 'Cache-Control': 'public, max-age=600' });
      } catch (e) { return json({ error: String(e.message || e) }, 502); }
    }
    const g = name === 'weather' ? String(Math.min(WXG - 1, Math.max(0, parseInt(url.searchParams.get('g') || '0', 10) || 0))) : '';
    const key = new Request(`https://ski-data.cache/${name}${g ? `/g${g}` : ''}`);
    if (name !== 'status') {
      const hit = await cache.match(key);
      // Re-wrap: a cache-API hit carries cf-cache-status, and the zone's 4 h Browser Cache TTL would
      // then rewrite our 60 s Cache-Control. A fresh Response keeps the short TTL.
      if (hit) return new Response(hit.body, { status: 200, headers: { ...Object.fromEntries(json({}).headers), 'X-Ski-Cache': 'edge' } });
    }
    const res = name === 'catalog-conditions' ? json(await serveCatalogConditions(env)) : await serve(name, env, { g });
    if (res.status === 200 && name !== 'status') ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  },
  async scheduled(event, env, ctx) {
    const d = new Date(event.scheduledTime);
    ctx.waitUntil(dispatch(env, plan(d)));
    if (Math.floor(d.getUTCMinutes() / 15) === 0) ctx.waitUntil(fanWeather(env)); // hourly
  }
};
