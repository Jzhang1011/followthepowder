// Resort "ski intelligence" providers: lifts/trails/terrain open, hours, season status,
// base depth and resort-reported snow. Config-driven via resorts.json `intel`.
// Every provider returns the same normalized shape; missing fields are null (shown as
// "unavailable"), never guessed. Snow & depth are stored in cm.
//
// Providers:
//   mtnpowder  - Alterra/MountainPowder feed (CORS *), live in the browser too.
//   powdr      - POWDR "dor" API (api.<resort>.com/api/v1), server-side (CORS-restricted).
//   abasin     - arapahoebasin.com server-rendered header widget + operating-hours page.
//   snowbasin  - snowbasin.com server-rendered mountain report.
//   grand-targhee - grandtarghee.com server-rendered mountain report.
//   alta       - alta.com embedded liftStatus + conditions JSON (two pages).

const IN = v => { const n = parseFloat(v); return Number.isFinite(n) ? n * 2.54 : null; };
const NUM = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const ENT = { nbsp: ' ', amp: '&', quot: '"', ndash: '–', mdash: '—', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', hellip: '…', deg: '°' };
const strip = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&(#\d+|[a-z]+);/gi, (_, e) => e[0] === '#' ? String.fromCodePoint(+e.slice(1)) : (ENT[e.toLowerCase()] ?? `&${e};`)).replace(/\s+/g, ' ').trim();
const blank = v => v == null || v === '' || v === '--';
const pct = (a, b) => (a != null && b) ? Math.round(a / b * 100) : null;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Day of week (0-6) in the resort's time zone. */
export function localDow(tz, d = new Date()) {
  const w = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long' }).format(d);
  return DAYS.indexOf(w);
}

/** "9A", "3:30P", "5PM", "8:30 AM", "9:00 a.m." -> minutes after midnight */
export function parseClock(s) {
  const m = String(s || '').trim().toLowerCase().replace(/\./g, '').match(/^(\d{1,2})(?::(\d{2}))?\s*(a|p)m?$/);
  if (!m) return null;
  let h = Number(m[1]) % 12; if (m[3] === 'p') h += 12;
  return h * 60 + Number(m[2] || 0);
}
export function clockLabel(min) {
  if (min == null) return null;
  const h = Math.floor(min / 60), m = min % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
function spanOf(pairs) {
  const o = pairs.map(p => p[0]).filter(v => v != null), c = pairs.map(p => p[1]).filter(v => v != null);
  if (!o.length || !c.length) return null;
  return { open: clockLabel(Math.min(...o)), close: clockLabel(Math.max(...c)) };
}

function empty(source) {
  return { ok: false, source, asOf: null, fetchedAt: new Date().toISOString(), status: null, note: null,
    lifts: null, trails: null, terrain: null, hours: null, baseCm: null,
    snow: { h24: null, h48: null, d7: null, season: null }, surface: null };
}

/* ---------- MountainPowder (Alterra: Steamboat, Winter Park, ...) ---------- */
export function mtnpowderUrl(cfg) { return `https://mtnpowder.com/feed?resortId=${cfg.resortId}`; }

export function parseMtnpowder(d, cfg, tz) {
  const out = empty({ name: 'MountainPowder resort feed', url: cfg.page || mtnpowderUrl(cfg) });
  const sr = d.SnowReport || {};
  const mid = sr.MidMountainArea || {}, base = sr.BaseArea || {}, top = sr.SummitArea || {};
  out.ok = true;
  out.asOf = d.MountainAreas?.[0]?.LastUpdate || d.LastUpdate || null;
  out.snowAsOf = sr.LastUpdate || null;
  out.status = /open/i.test(d.OperatingStatus) ? 'open' : /closed/i.test(d.OperatingStatus) ? 'closed' : null;
  out.note = blank(sr.Alert) ? null : strip(sr.Alert).slice(0, 220);
  out.lifts = NUM(sr.TotalLifts) ? { open: NUM(sr.TotalOpenLifts) ?? 0, total: NUM(sr.TotalLifts) } : null;
  out.trails = NUM(sr.TotalTrails) ? { open: NUM(sr.TotalOpenTrails) ?? 0, total: NUM(sr.TotalTrails) } : null;
  const ta = NUM(sr.TotalTerrainAcres), oa = blank(sr.OpenTerrainAcres) ? (out.status === 'closed' ? 0 : null) : NUM(sr.OpenTerrainAcres);
  out.terrain = ta ? { openAcres: oa, totalAcres: ta, pct: pct(oa, ta) } : null;
  // Hours: span of today's hours across lifts.
  const dow = DAYS[localDow(tz)];
  const lifts = (d.MountainAreas || []).flatMap(a => a.Lifts || []);
  const openLifts = lifts.filter(l => /open/i.test(l.StatusEnglish || l.Status));
  const src = openLifts.length ? openLifts : lifts;
  const span = spanOf(src.map(l => [parseClock(l.Hours?.[dow]?.Open), parseClock(l.Hours?.[dow]?.Close)]));
  out.hours = span ? { ...span, scheduled: !openLifts.length } : null;
  // Resort-reported snow: prefer mid-mountain (the official snow stake), fall back to base/summit.
  const pickIn = k => [mid, base, top].map(a => blank(a[k]) ? null : IN(a[k])).find(v => v != null) ?? null;
  const live = out.status === 'open' || !blank(sr.SnowBaseRangeIn);
  out.baseCm = blank(sr.SnowBaseRangeIn) ? (live ? pickIn('BaseIn') : null) : IN(String(sr.SnowBaseRangeIn).split('-').pop());
  out.snow = live ? { h24: pickIn('Last24HoursIn'), h48: pickIn('Last48HoursIn'), d7: pickIn('Last7DaysIn'), season: blank(sr.SeasonTotalIn) ? null : IN(sr.SeasonTotalIn) }
    : { h24: null, h48: null, d7: null, season: null };
  out.surface = blank(sr.BaseConditions) ? null : strip(sr.BaseConditions);
  return out;
}

/* ---------- POWDR dor API (Copper, ...) — Node only ---------- */
export async function fetchPowdr(cfg, tz, getJson) {
  const out = empty({ name: 'Copper Mountain snow report API', url: cfg.page });
  const hdr = { Origin: cfg.origin, Referer: cfg.origin + '/' };
  const [reports, lifts, trails] = await Promise.all([
    getJson(`${cfg.api}/dor/drupal/snow-reports?sort=date&direction=desc`, hdr),
    getJson(`${cfg.api}/dor/drupal/lifts`, hdr),
    getJson(`${cfg.api}/dor/drupal/trails`, hdr)
  ]);
  const r = Array.isArray(reports) ? reports[0] : null;
  const winter = x => x.season === 'winter' || x.season === 'all';
  const L = (lifts || []).filter(winter);
  const T = (trails || []).filter(x => winter(x) && x.include && x.type === 'alpine_trail');
  const openL = L.filter(x => x.status === 'open');
  const openT = T.filter(x => x.status === 'open');
  out.ok = true;
  const upd = Math.max(...L.map(x => x.updated || 0), ...T.map(x => x.updated || 0));
  out.asOf = upd ? new Date(upd * 1000).toISOString() : null;
  out.snowAsOf = r?.updated ? new Date(r.updated * 1000).toISOString() : null;
  out.status = openL.length ? 'open' : 'closed';
  out.lifts = L.length ? { open: openL.length, total: L.length } : null;
  out.trails = T.length ? { open: openT.length, total: T.length } : null;
  const area = xs => xs.reduce((a, x) => a + (Number(x.properties?.area) || 0), 0);
  const ta = area(T);
  out.terrain = ta ? { openAcres: Math.round(area(openT)), totalAcres: Math.round(ta), pct: pct(area(openT), ta) } : null;
  const parseRange = s => { const [a, b] = String(s || '').split('-'); return [parseClock(a), parseClock(b)]; };
  const span = spanOf((openL.length ? openL : L).map(x => parseRange(x.hours)));
  out.hours = span ? { ...span, scheduled: !openL.length } : null;
  if (r) {
    const k = r.unit_of_measurement === 'cm' ? (v => NUM(v)) : IN;
    out.baseCm = k(r.base_depth);
    out.snow = { h24: k(r.computed?.['24_hour']), h48: k(r.computed?.['48_hour']), d7: k(r.computed?.['7_day']), season: k(r.computed?.total) };
  }
  return out;
}

/* ---------- Arapahoe Basin (server-rendered HTML) — Node only ---------- */
export async function fetchAbasin(cfg, tz, getText) {
  const out = empty({ name: 'arapahoebasin.com snow report', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  const runs = m(/(\d+)\s*\/\s*(\d+)\s*Open Runs/i), lifts = m(/(\d+)\s*\/\s*(\d+)\s*Open Lifts/i);
  const s24 = m(/(\d+(?:\.\d+)?)"\s*Past 24HRS/i), s48 = m(/(\d+(?:\.\d+)?)"\s*Past 48HRS/i), base = m(/(\d+(?:\.\d+)?)"\s*Base\b/i);
  if (!runs && !lifts && !s24) throw new Error('A-Basin report markup not found');
  out.ok = true;
  out.asOf = null; // page carries no timestamp; UI shows the fetch time
  out.lifts = lifts ? { open: +lifts[0], total: +lifts[1] } : null;
  out.trails = runs ? { open: +runs[0], total: +runs[1] } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  out.baseCm = base ? IN(base[0]) : null;
  out.snow = { h24: s24 ? IN(s24[0]) : null, h48: s48 ? IN(s48[0]) : null, d7: null, season: null };
  if (cfg.hoursPage) {
    try {
      const hh = strip(await getText(cfg.hoursPage));
      const winter = hh.slice(hh.search(/WINTER/i));
      const wk = winter.match(/Mon\s*-\s*Fri\s*:\s*([\d:]+\s*[ap]\.?m\.?)\s*-\s*([\d:]+\s*[ap]\.?m\.?)/i);
      const we = winter.match(/Sat\s*-\s*Sun[^:]*:\s*([\d:]+\s*[ap]\.?m\.?)\s*-\s*([\d:]+\s*[ap]\.?m\.?)/i);
      const dow = localDow(tz);
      const pick = (dow === 0 || dow === 6) ? we : wk;
      if (pick) out.hours = { open: clockLabel(parseClock(pick[1])), close: clockLabel(parseClock(pick[2])), scheduled: out.status !== 'open' };
    } catch { /* hours stay null */ }
  }
  return out;
}

/* ---------- Snowbasin (server-rendered HTML) — Node only ---------- */
const MON3 = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
/** A local date-time in the resort tz -> ISO (offset via Intl, so DST is handled). */
function tzDateIso(tz, y, mo, d, hh, mm) {
  const guess = Date.UTC(y, mo, d, hh, mm);
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(guess));
  const get = t => Number(parts.find(p => p.type === t).value);
  const asUTC = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
  return new Date(guess - (asUTC - guess)).toISOString();
}
/** "Dec 02 5:37 AM" in the resort tz -> ISO (year = this year in that tz). */
function tzIso(tz, mon, day, hh, mm) {
  const year = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric' }).format(new Date()));
  return tzDateIso(tz, year, mon, day, hh, mm);
}
/** Extract the JSON object after `"key":` in raw HTML (string-aware brace match). */
function extractJsonObject(html, key) {
  const i = html.indexOf(`"${key}":`);
  if (i < 0) return null;
  let j = html.indexOf('{', i);
  if (j < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let k = j; k < html.length; k++) {
    const c = html[k];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (!depth) return JSON.parse(html.slice(j, k + 1)); }
  }
  return null;
}

export async function fetchSnowbasin(cfg, tz, getText) {
  const out = empty({ name: 'snowbasin.com mountain report', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  const lifts = m(/Lifts Open\s+(\d+)\s*\/\s*(\d+)/i), trails = m(/Trails Open\s+(\d+)\s*\/\s*(\d+)/i);
  const s24 = m(/(\d+(?:\.\d+)?)[”"]\s*24 hours/i), d7 = m(/(\d+(?:\.\d+)?)[”"]\s*7 days/i);
  const base = m(/(\d+(?:\.\d+)?)[”"]\s*Base\b/i), season = m(/(\d+(?:\.\d+)?)[”"]\s*Season\b/i);
  const upd = m(/Last Updated:\s*([A-Za-z]{3})\s+(\d{1,2})\s+(\d{1,2}):(\d{2})\s*([AP])M\s*MT/i);
  if (!lifts && !trails && !s24) throw new Error('Snowbasin report markup not found');
  out.ok = true;
  out.asOf = upd ? tzIso(tz, MON3[upd[0]], +upd[1], (+upd[2] % 12) + (upd[4] === 'P' ? 12 : 0), +upd[3]) : null;
  out.lifts = lifts ? { open: +lifts[0], total: +lifts[1] } : null;
  out.trails = trails ? { open: +trails[0], total: +trails[1] } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  // Snowbasin publishes no acres, so the terrain % is the trails % (site rule: trails-based).
  out.terrain = trails ? { pct: pct(+trails[0], +trails[1]) } : null;
  out.baseCm = base ? IN(base[0]) : null;
  out.snow = { h24: s24 ? IN(s24[0]) : null, h48: null, d7: d7 ? IN(d7[0]) : null, season: season ? IN(season[0]) : null };
  // Hours: span of the per-lift hours listed on the page (same rule as the other providers).
  const span = spanOf([...text.matchAll(/(\d{1,2}:\d{2}\s*[AP]M)\s*[–-]\s*(\d{1,2}:\d{2}\s*[AP]M)/g)].map(x => [parseClock(x[1]), parseClock(x[2])]));
  if (span) out.hours = { ...span, scheduled: out.status !== 'open' };
  return out;
}

/* ---------- Grand Targhee (server-rendered HTML) — Node only ---------- */
export async function fetchGrandTarghee(cfg, tz, getText) {
  const out = empty({ name: 'grandtarghee.com mountain report', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  const lifts = m(/(\d+)\s*of\s*(\d+)\s*Lifts/i), trails = m(/(\d+)\s*of\s*(\d+)\s*Runs/i);
  const s24 = m(/24\s*HR\s+(\d+(?:\.\d+)?)[”"]/i), s48 = m(/48\s*HR\s+(\d+(?:\.\d+)?)[”"]/i);
  const base = m(/Base Depth\s+(\d+(?:\.\d+)?)[”"]/i), season = m(/Season\s+(\d+(?:\.\d+)?)[”"]/i);
  const snap = m(/Current snapshot:\s*(\d{1,2}):(\d{2})\s*([ap])m\s*MST/i);
  if (!lifts && !trails && !s24) throw new Error('Grand Targhee report markup not found');
  out.ok = true;
  // Snapshot time is today in the resort tz.
  if (snap) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'numeric', day: 'numeric' }).formatToParts(new Date());
    const mo = Number(parts.find(p => p.type === 'month').value) - 1, day = Number(parts.find(p => p.type === 'day').value);
    out.asOf = tzIso(tz, mo, day, (+snap[0] % 12) + (snap[2].toLowerCase() === 'p' ? 12 : 0), +snap[1]);
  }
  out.lifts = lifts ? { open: +lifts[0], total: +lifts[1] } : null;
  out.trails = trails ? { open: +trails[0], total: +trails[1] } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = trails ? { pct: pct(+trails[0], +trails[1]) } : null;
  out.baseCm = base ? IN(base[0]) : null;
  out.snow = { h24: s24 ? IN(s24[0]) : null, h48: s48 ? IN(s48[0]) : null, d7: null, season: season ? IN(season[0]) : null };
  const span = spanOf([...text.matchAll(/(\d{1,2}:\d{2}\s*[ap]m)\s*-\s*(\d{1,2}:\d{2}\s*[ap]m)/gi)].map(x => [parseClock(x[1]), parseClock(x[2])]));
  if (span) out.hours = { ...span, scheduled: out.status !== 'open' };
  return out;
}

/* ---------- Alta (embedded liftStatus + conditions JSON) — Node only ---------- */
export async function fetchAlta(cfg, tz, getText) {
  const out = empty({ name: 'alta.com lift & terrain status', url: cfg.page });
  const h = await getText(cfg.page);
  const ls = extractJsonObject(h, 'liftStatus');
  if (!ls || !Array.isArray(ls.lifts)) throw new Error('Alta lift status markup not found');
  const lifts = ls.lifts;
  const runs = {};
  for (const L of lifts) for (const r of (L.runs || [])) runs[r.id] = r;
  const openL = lifts.filter(L => L.open);
  const runList = Object.values(runs), openR = runList.filter(r => r.open);
  out.ok = true;
  out.lifts = lifts.length ? { open: openL.length, total: lifts.length } : null;
  out.trails = runList.length ? { open: openR.length, total: runList.length } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = out.trails ? { pct: pct(out.trails.open, out.trails.total) } : null;
  const span = spanOf((openL.length ? openL : lifts).map(L => [parseClock(L.opening_at_formatted), parseClock(L.closing_at_formatted)]));
  if (span) out.hours = { ...span, scheduled: out.status !== 'open' };
  // Snow + base come from the embedded conditions JSON on the weather page.
  try {
    const w = await getText(cfg.weatherPage);
    const c = extractJsonObject(w, 'conditions');
    if (c) {
      const dt = String(c.dated_at || '').match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/);
      if (dt) out.asOf = tzDateIso(tz, +dt[1], +dt[2] - 1, +dt[3], +dt[4], +dt[5]);
      out.baseCm = c.base_depth != null ? IN(c.base_depth) : null;
      out.snow = { h24: c.last24 != null ? IN(c.last24) : null, h48: null, d7: null, season: c.year_to_date != null ? IN(c.year_to_date) : null };
    }
  } catch { /* snow stays null */ }
  return out;
}

/** Node-side: fetch every resort's intel. */
export async function fetchAllIntel(cfg, { getJson, getText }) {
  const res = {};
  for (const r of cfg.resorts) {
    const c = r.intel; if (!c) continue;
    const tz = r.tz || cfg.trip.timezone; // lift hours use the resort's day of week, not the site default
    try {
      if (c.provider === 'mtnpowder') res[r.id] = parseMtnpowder(await getJson(mtnpowderUrl(c)), c, tz);
      else if (c.provider === 'powdr') res[r.id] = await fetchPowdr(c, tz, getJson);
      else if (c.provider === 'abasin') res[r.id] = await fetchAbasin(c, tz, getText);
      else if (c.provider === 'snowbasin') res[r.id] = await fetchSnowbasin(c, tz, getText);
      else if (c.provider === 'grand-targhee') res[r.id] = await fetchGrandTarghee(c, tz, getText);
      else if (c.provider === 'alta') res[r.id] = await fetchAlta(c, tz, getText);
      res[r.id].fetchedAt = new Date().toISOString();
    } catch (e) {
      res[r.id] = { ...empty({ name: c.provider, url: c.page }), error: String(e.message || e) };
    }
  }
  return res;
}
