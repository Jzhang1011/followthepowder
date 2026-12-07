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
//   telluride / loveland / monarch / wolf-creek - CO resort report pages.
//   sierra-at-tahoe / sugar-bowl / mt-rose / powder-mountain - CA/NV/UT report pages.
//   mt-baker / timberline / whitefish / bridger-bowl - PNW/MT report pages.
//   banff-sunshine / lake-louise / norquay / revelstoke / panorama / sun-peaks - Canada report pages.
//   killington / jay-peak - Northeast report pages.
//   (alyeska + whiteface are bot-blocked and have no provider.)

const IN = v => { const n = parseFloat(v); return Number.isFinite(n) ? n * 2.54 : null; };
const NUM = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const ENT = { nbsp: ' ', amp: '&', quot: '"', ndash: '–', mdash: '—', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', hellip: '…', deg: '°' };
const strip = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/gi, (_, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? `&${e};`)).replace(/\s+/g, ' ').trim();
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

/* ---------- Telluride (server-rendered HTML) — Node only ---------- */
export async function fetchTelluride(cfg, tz, getText) {
  const out = empty({ name: 'tellurideskiresort.com snow report', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  const lifts = m(/Lifts Status\s+(\d+)\s*\/\s*(\d+)\s*lifts open/i);
  const trails = m(/Trail Status\s+(\d+)\s*\/\s*(\d+)\s*trails open/i);
  // NOTE: the page's "Snow overnight" and "Last 24 hours" can disagree
  // (Dec 2: overnight 3", last 24h 0"). h24 uses the labeled "Last 24 hours".
  const snow = m(/Snow overnight\s+(\d+(?:\.\d+)?)[”"]\s*Last 24 hours\s+(\d+(?:\.\d+)?)[”"]\s*Last 48 hours\s+(\d+(?:\.\d+)?)[”"]\s*Last 7 days\s+(\d+(?:\.\d+)?)[”"]/i);
  const base = m(/Snow depth\s+(\d+(?:\.\d+)?)[”"]/i);
  const season = m(/Season total\s+(\d+(?:\.\d+)?)[”"]/i);
  const upd = m(/Last Updated:\s*([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s+at\s+(\d{1,2}):(\d{2})\s*([ap])m/i);
  if (!lifts && !trails && !snow) throw new Error('Telluride report markup not found');
  out.ok = true;
  if (upd) out.asOf = tzDateIso(tz, +upd[2], MON3[upd[0].slice(0, 3)], +upd[1], (+upd[3] % 12) + (upd[5].toLowerCase() === 'p' ? 12 : 0), +upd[4]);
  out.lifts = lifts ? { open: +lifts[0], total: +lifts[1] } : null;
  out.trails = trails ? { open: +trails[0], total: +trails[1] } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = trails ? { pct: pct(+trails[0], +trails[1]) } : null;
  out.baseCm = base ? IN(base[0]) : null;
  out.snow = {
    h24: snow ? IN(snow[1]) : null,
    h48: snow ? IN(snow[2]) : null,
    d7: snow ? IN(snow[3]) : null,
    season: season ? IN(season[0]) : null
  };
  return out;
}

/* ---------- Loveland (TablePress trail/lift page) — Node only ---------- */
export async function fetchLoveland(cfg, tz, getText) {
  const out = empty({ name: 'skiloveland.com trail & lift report', url: cfg.page });
  const h = await getText(cfg.page);
  // Lifts: one <h2 class="tablepress-table-name"> per lift, "{name} - OPEN|CLOSED".
  // Spacing around the dash varies ("Lift 7 -OPEN" has no space before it).
  // Verified live Dec 2: 10 headings, 4 open.
  const liftHeads = [...h.matchAll(/<h2[^>]*>([^<]*?)\s*-\s*(OPEN|CLOSED)<\/h2>/gi)];
  const openL = liftHeads.filter(x => x[2].toUpperCase() === 'OPEN').length;
  // Trails: one TablePress table per lift; columns are
  // DIFFICULTY | STATUS | NAME | GROOMING | LOCATION. STATUS is an
  // icon_open.png / icon_closed.png image; NAME is the 3rd <td>. A trail served
  // by several lifts appears in several tables, so dedupe by trail name
  // (open anywhere counts as open). Verified live Dec 2: 94 unique, 6 open.
  const trailsByName = new Map();
  for (const row of h.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const body = row[1];
    const isOpen = body.includes('icon_open.png');
    if (!isOpen && !body.includes('icon_closed.png')) continue;
    const cells = [...body.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)];
    if (cells.length < 3) continue;
    const name = strip(cells[2][1]).toLowerCase();
    if (!name) continue;
    if (!trailsByName.has(name)) trailsByName.set(name, isOpen);
    else if (isOpen) trailsByName.set(name, true);
  }
  const trailNames = [...trailsByName.keys()];
  const openT = trailNames.filter(n => trailsByName.get(n)).length;
  // Snow table (single data row): "Time 24hr 48hr 72hr Total / 6:00 0" 0" 0" 19"".
  // The 72hr column is not stored (no d7 on this page).
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  const snow = m(/(\d{1,2}:\d{2})\s+(\d+(?:\.\d+)?)[”"]\s+(\d+(?:\.\d+)?)[”"]\s+(\d+(?:\.\d+)?)[”"]\s+(\d+(?:\.\d+)?)[”"]/);
  if (!liftHeads.length && !trailNames.length && !snow) throw new Error('Loveland report markup not found');
  out.ok = true;
  out.asOf = null; // page carries no timestamp; UI shows the fetch time
  out.lifts = liftHeads.length ? { open: openL, total: liftHeads.length } : null;
  out.trails = trailNames.length ? { open: openT, total: trailNames.length } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = out.trails ? { pct: pct(out.trails.open, out.trails.total) } : null;
  out.baseCm = null; // Loveland publishes no base depth
  out.snow = {
    h24: snow ? IN(snow[1]) : null,
    h48: snow ? IN(snow[2]) : null,
    d7: null,
    season: snow ? IN(snow[4]) : null
  };
  return out;
}

/* ---------- Monarch (server-rendered HTML) — Node only ---------- */
export async function fetchMonarch(cfg, tz, getText) {
  const out = empty({ name: 'skimonarch.com conditions', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  // Values precede their labels, in order: Overnight, 24h, 48h, 7d, Base, Season total.
  const snow = m(/Snow Report\s+(\d+(?:\.\d+)?)[”"]\s+(\d+(?:\.\d+)?)[”"]\s+(\d+(?:\.\d+)?)[”"]\s+(\d+(?:\.\d+)?)[”"]\s+(\d+(?:\.\d+)?)[”"]\s+(\d+(?:\.\d+)?)[”"]\s*Overnight\s+24 hours\s+48 hours\s+7 days\s+Base\s+Season total/i);
  const lifts = m(/Lifts Open:\s*(\d+)\s*of\s*(\d+)/i);
  const trails = m(/Trails Open:\s*(\d+)\s*of\s*(\d+)/i);
  const upd = m(/Last Updated:\s*([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s*-\s*(\d{1,2}):(\d{2})\s*([AP])M/i);
  if (!lifts && !trails && !snow) throw new Error('Monarch report markup not found');
  out.ok = true;
  if (upd) out.asOf = tzDateIso(tz, +upd[2], MON3[upd[0].slice(0, 3)], +upd[1], (+upd[3] % 12) + (upd[5] === 'P' ? 12 : 0), +upd[4]);
  out.lifts = lifts ? { open: +lifts[0], total: +lifts[1] } : null;
  out.trails = trails ? { open: +trails[0], total: +trails[1] } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = trails ? { pct: pct(+trails[0], +trails[1]) } : null;
  out.baseCm = snow ? IN(snow[4]) : null;
  out.snow = {
    h24: snow ? IN(snow[1]) : null,
    h48: snow ? IN(snow[2]) : null,
    d7: snow ? IN(snow[3]) : null,
    season: snow ? IN(snow[5]) : null
  };
  return out;
}

/* ---------- Wolf Creek (server-rendered HTML) — Node only ---------- */
export async function fetchWolfCreek(cfg, tz, getText) {
  const out = empty({ name: 'wolfcreekski.com snow report', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  // Values precede their labels, in order: Storm Total, 24h, 48h, 72h, Season.
  // NOTE: Wolf Creek wraps each number in a <span> with the inch mark outside
  // it, so strip() leaves a space between number and " (e.g. `1 " STORM TOTAL`).
  // The \s* before each [”"] is required here; the other providers' pages do
  // not split the number from its inch mark.
  const snow = m(/(\d+(?:\.\d+)?)\s*[”"]\s*STORM TOTAL\s+(\d+(?:\.\d+)?)\s*[”"]\s*24 HOURS\s+(\d+(?:\.\d+)?)\s*[”"]\s*48 HOURS\s+(\d+(?:\.\d+)?)\s*[”"]\s*72 HOURS\s+(\d+(?:\.\d+)?)\s*[”"]\s*SEASON/i);
  const terrain = m(/Terrain report\s+(\d+)\s*%\s*Open\s+(\d+)\s*lifts open/i);
  const base = m(/(\d+(?:\.\d+)?)\s*[”"]\s*summit depth/i);
  // "Snow Conditions Updated: Dec 02, 2026 - 06:12" — no AM/PM marker on the page.
  // Read as a 24h clock (06:12 = 6:12 AM); an unmarked 12h PM time would read wrong.
  const upd = m(/Snow Conditions Updated:\s*([A-Za-z]{3})\s+(\d{1,2}),\s*(\d{4})\s*-\s*(\d{1,2}):(\d{2})(?:\s*([AP])M)?/i);
  const hrs = m(/All lifts are operating from\s+(\d{1,2}:\d{2}\s*[ap]\.?m\.?)\s*to\s+(\d{1,2}:\d{2}\s*[ap]\.?m\.?)/i);
  if (!terrain && !snow) throw new Error('Wolf Creek report markup not found');
  out.ok = true;
  if (upd) {
    const hh = upd[5] ? (+upd[3] % 12) + (upd[5] === 'P' ? 12 : 0) : +upd[3];
    out.asOf = tzDateIso(tz, +upd[2], MON3[upd[0].slice(0, 3)], +upd[1], hh, +upd[4]);
  }
  // Total lift count is NOT published (only "10 lifts open"); per the site rule
  // it stays null rather than guessed. WARNING: js/app.js:818 renders
  // `${i.lifts.open}/${i.lifts.total}` unconditionally when lifts is non-null,
  // so a null total shows as "10/null" on the dashboard — add a null-total guard
  // there (frac() elsewhere already guards on total) before wiring this up.
  out.lifts = terrain ? { open: +terrain[1], total: null } : null;
  out.trails = null; // trail count is not published
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  // Terrain % is the published "Percentage Open" number, used directly.
  out.terrain = terrain ? { pct: +terrain[0] } : null;
  out.baseCm = base ? IN(base[0]) : null; // summit depth is the headline base
  out.snow = {
    h24: snow ? IN(snow[1]) : null,
    h48: snow ? IN(snow[2]) : null,
    d7: null, // page gives 72hr, not 7-day
    season: snow ? IN(snow[4]) : null
  };
  if (hrs) {
    const span = spanOf([[parseClock(hrs[0]), parseClock(hrs[1])]]);
    if (span) out.hours = { ...span, scheduled: out.status !== 'open' };
  }
  return out;
}

/* ---------- Sierra-at-Tahoe (server-rendered HTML) — Node only ----------
   Snow pairs are Summit / Base; the FIRST number of each pair is the summit
   value (site convention). The inch mark is &#8243; (U+2033), decoded by
   strip(). Page carries no timestamp and no operating hours. */
export async function fetchSierra(cfg, tz, getText) {
  const out = empty({ name: 'sierraattahoe.com weather & snow report', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  const lifts = m(/Lifts Open\s+(\d+)\s*\/\s*(\d+)/i), trails = m(/Runs Open\s+(\d+)\s*\/\s*(\d+)/i);
  const s24 = m(/24\s*Hour\s+(\d+(?:\.\d+)?)[″”"]/i), s48 = m(/48\s*Hour\s+(\d+(?:\.\d+)?)[″”"]/i);
  const d7 = m(/7[-\s]?Day\s+(\d+(?:\.\d+)?)[″”"]/i);
  const base = m(/Depth\s+(\d+(?:\.\d+)?)[″”"]/i), season = m(/YTD\s+(\d+(?:\.\d+)?)[″”"]/i);
  if (!lifts && !trails && !s24) throw new Error('Sierra-at-Tahoe report markup not found');
  out.ok = true;
  out.asOf = null; // page carries no timestamp; UI shows the fetch time
  out.lifts = lifts ? { open: +lifts[0], total: +lifts[1] } : null;
  out.trails = trails ? { open: +trails[0], total: +trails[1] } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  // Trails-based terrain % (site rule).
  out.terrain = trails ? { pct: pct(+trails[0], +trails[1]) } : null;
  out.baseCm = base ? IN(base[0]) : null;
  out.snow = { h24: s24 ? IN(s24[0]) : null, h48: s48 ? IN(s48[0]) : null, d7: d7 ? IN(d7[0]) : null, season: season ? IN(season[0]) : null };
  return out;
}

/* ---------- Sugar Bowl (server-rendered HTML, data-update-id spans) — Node only ----------
   Values live in stable data-update-id spans in the RAW HTML (not stripped
   text); summit values are used. 7-day snow is not published in the spans. */
// Numeric value inside the span with this data-update-id.
const sbNum = (html, id) => {
  const m = html.match(new RegExp(`data-update-id="${id}"[^>]*>\\s*([\\d.]+)`, 'i'));
  return m ? +m[1] : null;
};
// Text content of the span with this data-update-id.
const sbText = (html, id) => {
  const m = html.match(new RegExp(`data-update-id="${id}"[^>]*>([^<]*)`, 'i'));
  return m ? m[1].trim() : null;
};
// "open / total" pair: the value span, immediately followed by a span
// holding "/ N" (e.g. <span data-update-id="...openlifts">7</span><span>/11</span>).
// Falls back to the value alone (total null) if the total span is absent.
const sbPair = (html, id) => {
  const m = html.match(new RegExp(`data-update-id="${id}"[^>]*>\\s*([\\d.]+)\\s*<\\/span>\\s*<span[^>]*>\\s*/\\s*(\\d+)`, 'i'));
  if (m) return { open: +m[1], total: +m[2] };
  const v = sbNum(html, id);
  return v != null ? { open: v, total: null } : null;
};

export async function fetchSugarBowl(cfg, tz, getText) {
  const out = empty({ name: 'sugarbowl.com conditions', url: cfg.page });
  const h = await getText(cfg.page);
  const lifts = sbPair(h, 'conditions_number_openlifts');
  const trails = sbPair(h, 'conditions_number_openruns');
  const s24 = sbNum(h, 'conditions_snow_24hr_summit');
  const base = sbNum(h, 'conditions_snowdepth_summit');
  const season = sbNum(h, 'conditions_snow_ytd_summit');
  if (!lifts && !trails && s24 == null) throw new Error('Sugar Bowl report markup not found');
  out.ok = true;
  const lu = sbText(h, 'conditions_last_update'); // "12/02/2026 09:21 AM"
  const lm = lu && lu.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})\s*([AP])M/i);
  out.asOf = lm ? tzDateIso(tz, +lm[3], +lm[1] - 1, +lm[2], (+lm[4] % 12) + (lm[6].toUpperCase() === 'P' ? 12 : 0), +lm[5]) : null;
  out.lifts = lifts ? { open: lifts.open, total: lifts.total } : null;
  out.trails = trails ? { open: trails.open, total: trails.total } : null;
  const st = sbText(h, 'resort_status_text'); // "Open"
  out.status = st ? (/open/i.test(st) ? 'open' : /closed/i.test(st) ? 'closed' : null) : null;
  if (!out.status && out.lifts) out.status = out.lifts.open > 0 ? 'open' : 'closed';
  out.terrain = trails ? { pct: pct(trails.open, trails.total) } : null;
  out.baseCm = base != null ? IN(base) : null;
  out.snow = { h24: s24 != null ? IN(s24) : null, h48: null, d7: null, season: season != null ? IN(season) : null };
  const hrs = sbText(h, 'operations_hours'); // "9:00am - 4:00pm"
  const hm = hrs && hrs.match(/(\d{1,2}:\d{2}\s*[ap]m)\s*[-–]\s*(\d{1,2}:\d{2}\s*[ap]m)/i);
  if (hm) out.hours = { open: clockLabel(parseClock(hm[1])), close: clockLabel(parseClock(hm[2])), scheduled: out.status !== 'open' };
  return out;
}

/* ---------- Mt. Rose (server-rendered HTML) — Node only ----------
   Snow/base are RANGES in stat cards ("1-2\" New Snow"); the HIGH end is
   used (site convention, same as the mtnpowder provider). Lifts have no
   summary count: the lift list marks each lift with an open.svg /
   closed.svg icon, so the counts come from those icons. No reliable trail
   count is published. "Storm Total" is NOT a 48h value; h48 stays null. */
export async function fetchMtRose(cfg, tz, getText) {
  const out = empty({ name: 'skirose.com snow report', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  // Range helper: "1-2\"" -> 2, "3\"" -> 3 (high end, site convention).
  const high = re => { const x = m(re); return x ? +(x[1] != null ? x[1] : x[0]) : null; };
  const s24 = high(/(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*[″”"]\s*New Snow/i);
  const base = high(/(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*[″”"]\s*Base Depth/i);
  const season = high(/(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*[″”"]\s*Season Total/i);
  const upd = m(/([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*([ap])m/i); // "December 2, 2026 9:42 am"
  // Lifts: count the status icons in the lift list only. Each lift is an
  // <img class="lift-status-icon"> whose data-src is open.svg / closed.svg
  // and whose alt is the lift name. (Counting open.svg / closed.svg across
  // the whole page overcounts — the grooming report reuses the icons.)
  // Dedupe by lift name in case a lift appears twice.
  const liftByName = new Map();
  for (const tag of h.matchAll(/<img[^>]*lift-status-icon[^>]*>/gi)) {
    const alt = tag[0].match(/alt="([^"]+)"/i);
    const name = alt ? alt[1].trim().toLowerCase() : null;
    if (!name || liftByName.has(name)) continue;
    liftByName.set(name, /open\.svg/i.test(tag[0]));
  }
  const liftVals = [...liftByName.values()];
  const lifts = liftVals.length ? { open: liftVals.filter(Boolean).length, total: liftVals.length } : null;
  if (!lifts && s24 == null) throw new Error('Mt. Rose report markup not found');
  out.ok = true;
  out.asOf = upd ? tzDateIso(tz, +upd[2], MON3[upd[0].slice(0, 3)], +upd[1], (+upd[3] % 12) + (upd[5].toLowerCase() === 'p' ? 12 : 0), +upd[4]) : null;
  out.lifts = lifts;
  out.trails = null; // no reliable trail count published
  out.status = lifts ? (lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = null; // no trails, no acres
  out.baseCm = base != null ? IN(base) : null;
  out.snow = { h24: s24 != null ? IN(s24) : null, h48: null, d7: null, season: season != null ? IN(season) : null };
  return out;
}

/* ---------- Powder Mountain (server-rendered HTML) — Node only ----------
   Snowfall stats are <dt>/<dd> pairs; lift/trail counts come from the
   aria-labels ("Lift Status: 0 of 6 open"). Report date + "Updated" time
   are carried as asOf. */
export async function fetchPowderMountain(cfg, tz, getText) {
  const out = empty({ name: 'powdermountain.com conditions', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  // Range helper: "0\"" -> 0, "1-2\"" -> 2 (high end, site convention).
  const high = re => { const x = m(re); return x ? +(x[1] != null ? x[1] : x[0]) : null; };
  const s24 = high(/24h\s*Snowfall\s+(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*[″”"]/i);
  const d7 = high(/7(?:-?\s*day|d)?\s*Snowfall\s+(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*[″”"]/i);
  const base = high(/Base Depth\s+(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*[″”"]/i);
  const season = high(/Season Total\s+(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*[″”"]/i);
  // Lifts/trails: prefer the aria-labels on the raw HTML; fall back to the
  // visible "0 / 6" counts in the stripped text.
  const aria = label => {
    const x = h.match(new RegExp('aria-label="' + label + ':\\s*(\\d+)\\s*of\\s*(\\d+)\\s*open"', 'i'));
    return x ? { open: +x[1], total: +x[2] } : null;
  };
  const lifts = aria('Lift Status') || (() => { const x = m(/Lift Status\s*:?\s*(\d+)\s*\/\s*(\d+)/i); return x ? { open: +x[0], total: +x[1] } : null; })();
  const trails = aria('Trail Status') || (() => { const x = m(/Trail Status\s*:?\s*(\d+)\s*\/\s*(\d+)/i); return x ? { open: +x[0], total: +x[1] } : null; })();
  if (!lifts && !trails && s24 == null) throw new Error('Powder Mountain report markup not found');
  out.ok = true;
  // asOf: "Mon, Nov 30" + "Updated 03:52 PM MST".
  const dt = m(/(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s*([A-Za-z]{3})\s+(\d{1,2})/i);
  const tm = m(/Updated\s+(\d{1,2}):(\d{2})\s*([AP])M(?:\s*MST)?/i);
  const hh = tm ? (+tm[0] % 12) + (tm[2].toUpperCase() === 'P' ? 12 : 0) : null;
  if (dt && tm) {
    out.asOf = tzIso(tz, MON3[dt[0]], +dt[1], hh, +tm[1]);
  } else if (tm) {
    // Time only: today in the resort tz (same pattern as Grand Targhee).
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'numeric', day: 'numeric' }).formatToParts(new Date());
    const mo = Number(parts.find(p => p.type === 'month').value) - 1, day = Number(parts.find(p => p.type === 'day').value);
    out.asOf = tzIso(tz, mo, day, hh, +tm[1]);
  }
  out.lifts = lifts;
  out.trails = trails;
  out.status = lifts ? (lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = trails ? { pct: pct(trails.open, trails.total) } : null;
  out.baseCm = base != null ? IN(base) : null;
  out.snow = { h24: s24 != null ? IN(s24) : null, h48: null, d7: d7 != null ? IN(d7) : null, season: season != null ? IN(season) : null };
  return out;
}

/* ---------- Mt. Baker (server-rendered HTML spans) — Node only ---------- */
export async function fetchMtBaker(cfg, tz, getText) {
  const out = empty({ name: 'mtbaker.us snow report', url: cfg.page });
  const h = await getText(cfg.page);
  // Values live in plain spans with semantic classes; strip() would drop the
  // class names, so read them from the RAW HTML before stripping.
  // (The metric twins, conditions-stat_metric_*, carry cm; we use the
  // imperial spans + IN(), matching the other providers.)
  const cls = name => { const x = h.match(new RegExp(name + '[^>]*>([^<]*)<', 'i')); return x ? x[1].trim() : null; };
  const s24 = NUM(cls('conditions-stat_snow_24')), s48 = NUM(cls('conditions-stat_snow_48'));
  const base = NUM(cls('conditions-stat_base_pan')); // Pan Dome = summit base; Heather Meadows (base_hm) is lower
  const slopes = cls('conditions-conditions_slopes');
  const date = cls('conditions-reportdate');
  if (s24 == null && !slopes) throw new Error('Mt. Baker report markup not found');
  out.ok = true;
  const dm = date ? date.match(/([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/) : null;
  out.asOf = dm ? tzDateIso(tz, +dm[3], MON3[dm[1].slice(0, 3)], +dm[2], 0, 0) : null;
  out.status = slopes ? (/closed/i.test(slopes) ? 'closed' : /open/i.test(slopes) ? 'open' : null) : null;
  // No lift list and no trail count on this page.
  out.lifts = null; out.trails = null; out.terrain = null;
  out.baseCm = base != null ? IN(base) : null;
  // snow_12 ("Since 5am" equivalent) has no field in the normalized shape.
  out.snow = { h24: s24 != null ? IN(s24) : null, h48: s48 != null ? IN(s48) : null, d7: null, season: null };
  return out;
}

/* ---------- Timberline Lodge (server-rendered HTML) — Node only ---------- */
export async function fetchTimberline(cfg, tz, getText) {
  const out = empty({ name: 'timberlinelodge.com conditions', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  // Snow block renders as: Snow 0” Since 5am 0” 24 Hours 1” 72 Hours
  // 7” Base Depth at 6,000' 27” Season Total. Values come BEFORE their
  // labels (each item is a value div followed by a label div), so the base
  // regex anchors on the digits preceding "Base Depth", not after it.
  // The 72-hour figure has no field in the normalized shape (h48/d7 are
  // different windows), so it is dropped rather than mislabelled.
  const s24 = m(/(\d+(?:\.\d+)?)\s*[”"″′]\s*24 Hours/i);
  const base = m(/(\d+(?:\.\d+)?)\s*[”"″′]\s*Base Depth at [\d,]+['’]/i);
  const season = m(/(\d+(?:\.\d+)?)\s*[”"″′]\s*Season Total/i);
  const upd = m(/Updated\s+([A-Za-z]+)\s+(\d{1,2}),\s*(\d{1,2}):(\d{2})\s*([ap])m/i);
  // Lifts table renders as rows: Name <status word> <Type> <Open|Closed>
  // (e.g. "Bruno's Waiting for Snow Double Chair Closed"). Slice to the
  // lifts table so the Shuttle & Parking Lots table ("Main Lot Open") below
  // it cannot leak into the count. Each row contributes exactly one match:
  // the Type token followed by its status. If an open lift ever shows clock
  // times instead of "Open" in the last column, the time-range branch still
  // counts the row (as open).
  const tStart = text.search(/Lifts\s+Status\s+Type\s+Operating Hours/i);
  const tEnd = text.search(/Shuttle & Parking Lots/i);
  const liftTable = tStart >= 0 ? text.slice(tStart, tEnd >= 0 ? tEnd : undefined) : text;
  const rows = [...liftTable.matchAll(/(?:Double Chair|Triple Chair|Quad Express|Quad Chair|Conveyor|Snowcat|Magic Carpet|Gondola|Tram|T-Bar|Surface Lift|Rope Tow|Poma|Chairlift)\s+(Open|Closed|\d{1,2}(?::\d{2})?\s*[ap]m\s*[–-]\s*\d{1,2}(?::\d{2})?\s*[ap]m)/gi)];
  if (!rows.length && !s24) throw new Error('Timberline report markup not found');
  out.ok = true;
  out.asOf = upd ? tzIso(tz, MON3[upd[0].slice(0, 3)], +upd[1], (+upd[2] % 12) + (upd[4].toLowerCase() === 'p' ? 12 : 0), +upd[3]) : null;
  const openL = rows.filter(r => !/^Closed$/i.test(r[1])).length;
  out.lifts = rows.length ? { open: openL, total: rows.length } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  // No trails/runs section on this page.
  out.trails = null; out.terrain = null;
  // The table's Operating Hours column carries the Open/Closed status, not
  // clock times, so no hours can be extracted from it.
  out.hours = null;
  out.baseCm = base ? IN(base[0]) : null;
  out.snow = { h24: s24 ? IN(s24[0]) : null, h48: null, d7: null, season: season ? IN(season[0]) : null };
  return out;
}

/* ---------- Whitefish Mountain (server-rendered HTML) — Node only ---------- */
export async function fetchWhitefish(cfg, tz, getText) {
  const out = empty({ name: 'skiwhitefish.com snow report', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  const mIn = (t, re) => { const x = t.match(re); return x ? x.slice(1) : null; };
  // Stats block: "The Stats Summit 6,817 feet Overnight Fresh 1" Past 24
  // Hours 1" Past 7 Days 8" Settled Base 27" Season to Date 41" Base Area
  // 4,464 feet Past 24 Hours 1" Past 7 Days 5"". Take the SUMMIT values —
  // the Base Area block repeats 24h/7d with lower numbers.
  const statsAt = text.search(/The Stats/i);
  const stats = statsAt >= 0 ? text.slice(statsAt) : text;
  const baseAt = stats.search(/Base Area/i);
  const summitTxt = baseAt >= 0 ? stats.slice(0, baseAt) : stats;
  const s24 = mIn(summitTxt, /Past 24 Hours\s+(\d+(?:\.\d+)?)[”"″′]/i);
  const d7 = mIn(summitTxt, /Past 7 Days\s+(\d+(?:\.\d+)?)[”"″′]/i);
  const base = mIn(summitTxt, /Settled Base\s+(\d+(?:\.\d+)?)[”"″′]/i);
  const season = mIn(summitTxt, /Season to Date\s+(\d+(?:\.\d+)?)[”"″′]/i);
  // Summary cards sit above the stats: "Open N" is lifts open.
  const head = statsAt >= 0 ? text.slice(0, statsAt) : '';
  const cardOpen = mIn(head, /\bOpen\s+(\d+)\b/i);
  // Lift sections (Category 3 "Open/Closed/Groomed"): each is a
  // <div class="wmr-lift-section"> with a status bar (an <img> whose alt is
  // Open/Closed/Groomed, src is_open/is_closed.svg) and a run container
  // whose every wmr-run-row carries one such status <img>. strip() drops
  // img alts, so lifts/runs are counted from the RAW HTML, not the text.
  // 14 sections on 2026-12-02 (Chairs 1-9 + 11, Bigfoot T-Bar 2, two
  // carpets, Terrain Parks) — counted dynamically, never hard-coded.
  // A "Groomed" run is open (groomed = open + groomed).
  const sections = h.split('<div class="wmr-lift-section">').slice(1);
  let openSections = 0, openRuns = 0, totalRuns = 0;
  for (const sec of sections) {
    const [secHead, ...runParts] = sec.split('wmr-run-container');
    const runHtml = runParts.join('wmr-run-container');
    const liftAlt = (secHead.match(/alt="(Open|Closed|Groomed)"/i) || [])[1];
    if (liftAlt && /^Open$/i.test(liftAlt)) openSections++;
    const runAlts = [...runHtml.matchAll(/alt="(Open|Closed|Groomed)"/gi)].map(x => x[1].toLowerCase());
    totalRuns += runAlts.length;
    openRuns += runAlts.filter(a => a === 'open' || a === 'groomed').length;
  }
  if (!sections.length && !s24) throw new Error('Whitefish report markup not found');
  out.ok = true;
  // asOf is the snow-report post date ("Tuesday, Dec. 1, 2026:") — the page
  // carries no finer timestamp for the stats themselves.
  const dt = m(/([A-Za-z]+),\s*([A-Za-z]{3})\.?\s+(\d{1,2}),\s*(\d{4})/);
  out.asOf = dt ? tzDateIso(tz, +dt[3], MON3[dt[1]], +dt[2], 0, 0) : null;
  const liftsOpen = cardOpen ? +cardOpen[0] : openSections;
  out.lifts = sections.length ? { open: liftsOpen, total: sections.length } : null;
  out.trails = totalRuns ? { open: openRuns, total: totalRuns } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = out.trails ? { pct: pct(out.trails.open, out.trails.total) } : null;
  // Hours: one "Hours (9:30am - 4pm)" span per lift section; span them all.
  const span = spanOf([...h.matchAll(/Hours\s*\((\d{1,2}(?::\d{2})?\s*[ap]m)\s*-\s*(\d{1,2}(?::\d{2})?\s*[ap]m)\)/gi)].map(x => [parseClock(x[1]), parseClock(x[2])]));
  if (span) out.hours = { ...span, scheduled: out.status !== 'open' };
  out.baseCm = base ? IN(base[0]) : null;
  out.snow = { h24: s24 ? IN(s24[0]) : null, h48: null, d7: d7 ? IN(d7[0]) : null, season: season ? IN(season[0]) : null };
  return out;
}

/* ---------- Bridger Bowl (homepage conditions widget) — Node only ----------
   The /weather snow-report page is EMPTY until the season starts (Dec 11),
   so this provider reads the live conditions widget on the HOMEPAGE instead.
   Once the season starts and the /weather report populates, re-point this
   provider at https://bridgerbowl.com/weather (same shape, richer data:
   trails + base) and retire the homepage read. */
export async function fetchBridgerBowl(cfg, tz, getText) {
  const out = empty({ name: 'bridgerbowl.com conditions widget', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  // Widget renders as: Current Temp 37° Base Area New Snow 0″ Last 24 hours
  // · Apron Lifts Open 0 Ski Area Closed Operations Status Ski Area Closed
  const s24 = m(/New Snow\s+(\d+(?:\.\d+)?)\s*[”"″′]\s*Last 24 hours/i);
  const liftsOpen = m(/Lifts Open\s+(\d+)/i);
  const area = m(/Ski Area (Closed|Open)/i);
  if (!s24 && !liftsOpen) throw new Error('Bridger Bowl report markup not found');
  out.ok = true;
  out.asOf = null; // homepage widget carries no timestamp; UI shows the fetch time
  out.status = area ? area[0].toLowerCase() : null;
  // Total lifts is not published on the homepage — only the open count is.
  // (Dashboard tile may need a null-total guard for "0/–" rather than "0/null".)
  out.lifts = liftsOpen ? { open: +liftsOpen[0], total: null } : null;
  // Trails and base depth are not on the homepage.
  out.trails = null; out.terrain = null; out.baseCm = null;
  out.snow = { h24: s24 ? IN(s24[0]) : null, h48: null, d7: null, season: null };
  return out;
}

/* ---------- Banff Sunshine (server-rendered HTML, two pages) — Node only ---------- */
export async function fetchSunshine(cfg, tz, getText) {
  const out = empty({ name: 'skibanff.com mountain report', url: cfg.page });
  const [snowHtml, liftsHtml] = await Promise.all([getText(cfg.page), getText(cfg.liftsPage)]);
  const text = strip(snowHtml.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const liftText = strip(liftsHtml.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  const lm = re => { const x = liftText.match(re); return x ? x.slice(1) : null; };
  // Snow: Upper Mountain section only — Mid Mountain repeats the same labels
  // with lower values (base 52 cm, cumulative 94 cm). Use Upper (summit) values.
  const upStart = text.indexOf('Upper Mountain Snow Report');
  const upEnd = upStart >= 0 ? text.indexOf('Mid Mountain Snow Report', upStart) : -1;
  const up = upStart >= 0 ? text.slice(upStart, upEnd > upStart ? upEnd : undefined) : text;
  const um = re => { const x = up.match(re); return x ? x.slice(1) : null; };
  const s24 = um(/24hr\s+(\d+(?:\.\d+)?)\s*cm/i), d7 = um(/7 Day\s+(\d+(?:\.\d+)?)\s*cm/i);
  const base = um(/Base\s+(\d+(?:\.\d+)?)\s*cm/i), season = um(/Cumulative\s+(\d+(?:\.\d+)?)\s*cm/i);
  // Month group captures 3 letters only — MON3 is keyed by "Jan".."Dec".
  const upd = m(/Current Conditions Updated:\s*[A-Za-z]+,\s*([A-Za-z]{3})[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?,\s*(\d{4})\s+(\d{1,2}):(\d{2})\s*([AP])M/i);
  const lifts = lm(/(\d+)\s*of\s*(\d+)\s*lifts\s*Open/i), trails = lm(/(\d+)\s*of\s*(\d+)\s*trails\s*Open/i);
  if (!lifts && !trails && !s24) throw new Error('Banff Sunshine report markup not found');
  out.ok = true;
  out.asOf = upd ? tzDateIso(tz, +upd[2], MON3[upd[0]], +upd[1], (+upd[3] % 12) + (upd[5] === 'P' ? 12 : 0), +upd[4]) : null;
  out.lifts = lifts ? { open: +lifts[0], total: +lifts[1] } : null;
  out.trails = trails ? { open: +trails[0], total: +trails[1] } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = out.trails ? { pct: pct(out.trails.open, out.trails.total) } : null;
  out.baseCm = base ? NUM(base[0]) : null;
  out.snow = { h24: s24 ? NUM(s24[0]) : null, h48: null, d7: d7 ? NUM(d7[0]) : null, season: season ? NUM(season[0]) : null };
  // Hours: span of the per-lift hours in the "Lift Status" section. Note the
  // sightseeing Gondola runs 8:00am-5:30pm while the ski lifts run 9:30am-4:30pm,
  // so the span is wider than the ski day (same span rule as the other providers).
  const lsStart = liftText.indexOf('Lift Status');
  const lsEnd = lsStart >= 0 ? liftText.indexOf('Trail Status', lsStart) : -1;
  const ls = lsStart >= 0 ? liftText.slice(lsStart, lsEnd > lsStart ? lsEnd : undefined) : liftText;
  const span = spanOf([...ls.matchAll(/(\d{1,2}:\d{2}\s*[ap]m)\s*-\s*(\d{1,2}:\d{2}\s*[ap]m)/gi)].map(x => [parseClock(x[1]), parseClock(x[2])]));
  if (span) out.hours = { ...span, scheduled: out.status !== 'open' };
  return out;
}

/* ---------- Lake Louise (server-rendered HTML) — Node only ---------- */
export async function fetchLakeLouise(cfg, tz, getText) {
  const out = empty({ name: 'skilouise.com snow conditions', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  // Snow: Upper Mountain section only; values are number-before-label with the
  // inch figure between ("2 cm 0.79 in Last 24 Hours"). Use Upper values.
  const upStart = text.indexOf('Upper Mountain Snowfall');
  const upEnd = upStart >= 0 ? text.indexOf('Mid Mountain Snowfall', upStart) : -1;
  const up = upStart >= 0 ? text.slice(upStart, upEnd > upStart ? upEnd : undefined) : text;
  const um = re => { const x = up.match(re); return x ? x.slice(1) : null; };
  const s24 = um(/(\d+(?:\.\d+)?)\s*cm\s+[\d.]+\s*in\s+Last 24 Hours/i);
  const s48 = um(/(\d+(?:\.\d+)?)\s*cm\s+[\d.]+\s*in\s+Last 48 Hours/i);
  const d7 = um(/(\d+(?:\.\d+)?)\s*cm\s+[\d.]+\s*in\s+Last 7 Days/i);
  const base = um(/(\d+(?:\.\d+)?)\s*cm\s+[\d.]+\s*in\s+Base/i);
  const season = um(/(\d+(?:\.\d+)?)\s*cm\s+[\d.]+\s*in\s+This Season/i);
  const upd = m(/Updated:\s*[A-Za-z]+,\s*([A-Za-z]{3})[a-z]*\s+(\d{1,2}),\s*(\d{4})\s+at\s+(\d{1,2}):(\d{2})\s*([AP])M/i);
  // Count line only ("7 Lifts Open 11 Runs Open 10 Groomed") — the page
  // publishes open counts only, no lift/run totals. See header note: the
  // homepage card at js/app.js:818 would render "7/null" for a null total.
  const counts = m(/(\d+)\s*Lifts Open\s+(\d+)\s*Runs Open/i);
  if (!counts && !s24) throw new Error('Lake Louise report markup not found');
  out.ok = true;
  out.asOf = upd ? tzDateIso(tz, +upd[2], MON3[upd[0]], +upd[1], (+upd[3] % 12) + (upd[5] === 'P' ? 12 : 0), +upd[4]) : null;
  out.lifts = counts ? { open: +counts[0], total: null } : null;
  out.trails = counts ? { open: +counts[1], total: null } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = null; // no totals, so no trails % can be computed
  out.baseCm = base ? NUM(base[0]) : null;
  out.snow = { h24: s24 ? NUM(s24[0]) : null, h48: s48 ? NUM(s48[0]) : null, d7: d7 ? NUM(d7[0]) : null, season: season ? NUM(season[0]) : null };
  const hrs = m(/Winter lift hours are\s+(\d{1,2}:\d{2}\s*[ap]m)\s+to\s+(\d{1,2}:\d{2}\s*[ap]m)/i);
  if (hrs) out.hours = { open: clockLabel(parseClock(hrs[0])), close: clockLabel(parseClock(hrs[1])), scheduled: out.status !== 'open' };
  return out;
}

/* ---------- Mt. Norquay (server-rendered HTML) — Node only ---------- */
export async function fetchNorquay(cfg, tz, getText) {
  const out = empty({ name: 'banffnorquay.com conditions', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  const s24 = m(/Last 24 Hours\s+(\d+(?:\.\d+)?)\s*cm/i);
  const d7 = m(/Last 7 Days\s+(\d+(?:\.\d+)?)\s*cm/i); // blank on the page -> null
  const base = m(/Snow Base - Upper Mountain\s+(\d+(?:\.\d+)?)\s*cm/i);
  const season = m(/Upper Mountain\s+(\d+(?:\.\d+)?)\s*cm\s+Year to Date/i);
  const runs = m(/Runs Open:\s*(\d+)\s*of\s*(\d+)/i);
  // No lift count line: count the lift headers in the "Lift and Run Status"
  // section. Run rows carry no status word in the stripped text (their
  // open/closed state is an icon), so only lift headers match this pattern.
  // Lift names all end in Chair / Carpet / Gondola / T-Bar / Lift.
  const secStart = text.indexOf('Lift and Run Status');
  const sec = secStart >= 0 ? text.slice(secStart) : text;
  const liftRows = [...sec.matchAll(/([A-Za-z][A-Za-z'’&.,\/\-() ]*?(?:Chair|Carpet|Gondola|T-Bar|Lift))\s+(Open|Closed|On Hold|Delayed)\b/g)];
  const lifts = liftRows.length ? { open: liftRows.filter(x => x[2] === 'Open').length, total: liftRows.length } : null;
  if (!lifts && !runs && !s24) throw new Error('Mt. Norquay report markup not found');
  out.ok = true;
  out.asOf = null; // page carries no timestamp
  out.lifts = lifts;
  out.trails = runs ? { open: +runs[0], total: +runs[1] } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = out.trails ? { pct: pct(out.trails.open, out.trails.total) } : null;
  out.baseCm = base ? NUM(base[0]) : null;
  out.snow = { h24: s24 ? NUM(s24[0]) : null, h48: null, d7: d7 ? NUM(d7[0]) : null, season: season ? NUM(season[0]) : null };
  const hrs = m(/Lifts run\s+(\d{1,2}:\d{2}\s*[ap]\.?m\.?)\s*[–-]\s*(\d{1,2}:\d{2}\s*[ap]\.?m\.?)/i);
  if (hrs) out.hours = { open: clockLabel(parseClock(hrs[0])), close: clockLabel(parseClock(hrs[1])), scheduled: out.status !== 'open' };
  return out;
}

/* ---------- Revelstoke (server-rendered HTML, two pages) — Node only ---------- */
export async function fetchRevelstoke(cfg, tz, getText) {
  const out = empty({ name: 'revelstokemountainresort.com snow report', url: cfg.page });
  const [snowHtml, liftsHtml] = await Promise.all([getText(cfg.page), getText(cfg.liftsPage)]);
  const text = strip(snowHtml.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const liftText = strip(liftsHtml.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  const s24 = m(/24 hours\s+(\d+(?:\.\d+)?)\s*cm/i), s48 = m(/48 hours\s+(\d+(?:\.\d+)?)\s*cm/i);
  const d7 = m(/7 days\s+(\d+(?:\.\d+)?)\s*cm/i);
  const base = m(/Base Depth\s+(\d+(?:\.\d+)?)\s*cm/i), season = m(/Season Total\s+(\d+(?:\.\d+)?)\s*cm/i);
  // Lifts page: each lift is a section headed "<Name> <Status>" followed by
  // "Rating Name Status" and its run rows (Rating Name Status triples, e.g.
  // "Black Pitch Black Closed" — the rating word can also occur inside a run
  // name, so runs are split on the status words instead of the rating words).
  // The header regex uses a tempered name token (starting on a word boundary)
  // so it cannot swallow run rows. One lift — "Revelation Lodge to Village
  // Base", a transit lift — has NO status word in its header at all, so a
  // part whose tail is a bare lift name still counts toward the total.
  const sections = liftText.split(/Rating Name Status/);
  const hdrRe = /(?<![A-Za-z0-9])((?:(?!\b(?:Open|Closed|On Hold|Delayed|Green|Blue|Black)\b)[A-Za-z0-9'’&.,\/\-() ])+?)\s+(Open|Closed|On Hold|Delayed)\s*$/;
  let liftsOpen = 0, liftsTotal = 0, runsOpen = 0, runsTotal = 0;
  const countRuns = body => {
    const bits = body.split(/\b(Open|Closed|On Hold|Delayed)\b/);
    for (let j = 1; j < bits.length; j += 2) {
      if (/^(?:Double Black|Black|Blue|Green)\s+\S/.test(bits[j - 1].trim())) { runsTotal++; if (bits[j] === 'Open') runsOpen++; }
    }
  };
  for (let i = 0; i < sections.length; i++) {
    const part = sections[i];
    const hm = i < sections.length - 1 ? part.match(hdrRe) : null;
    if (hm) { liftsTotal++; if (hm[2] === 'Open') liftsOpen++; }
    else if (i < sections.length - 1) {
      // Bare lift header: text after the last status word in the part is the
      // lift name with no status (counts toward the total, not toward open).
      const tail = part.replace(/.*\b(?:Open|Closed|On Hold|Delayed)\b\s*/s, '').trim();
      if (/^[A-Z][A-Za-z0-9'’&.,\/\-() ]{2,60}$/.test(tail) && !/^(?:Double Black|Black|Blue|Green)\b/.test(tail)) liftsTotal++;
    }
    // parts[0] is preamble + the first lift header (no run rows yet).
    if (i > 0) countRuns(hm ? part.slice(0, hm.index) : part);
  }
  const lifts = liftsTotal ? { open: liftsOpen, total: liftsTotal } : null;
  const trails = runsTotal ? { open: runsOpen, total: runsTotal } : null;
  if (!lifts && !trails && !s24) throw new Error('Revelstoke report markup not found');
  out.ok = true;
  out.asOf = null; // neither page carries a timestamp
  out.lifts = lifts;
  out.trails = trails;
  out.status = lifts ? (lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = trails ? { pct: pct(trails.open, trails.total) } : null;
  out.baseCm = base ? NUM(base[0]) : null;
  out.snow = { h24: s24 ? NUM(s24[0]) : null, h48: s48 ? NUM(s48[0]) : null, d7: d7 ? NUM(d7[0]) : null, season: season ? NUM(season[0]) : null };
  return out;
}

/* ---------- Panorama (server-rendered HTML) — Node only ---------- */
export async function fetchPanorama(cfg, tz, getText) {
  const out = empty({ name: 'panoramaresort.com daily snow report', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  // Snow stats are number-above-label pairs: the number precedes its label in
  // the stripped text ("5 cm Overnight", "5 cm 24 Hours", "20 cm 7 Days").
  const s24 = m(/(\d+(?:\.\d+)?)\s*cm\s+24 Hours/i), s48 = m(/(\d+(?:\.\d+)?)\s*cm\s+48 Hours/i);
  const d7 = m(/(\d+(?:\.\d+)?)\s*cm\s+7 Days/i), season = m(/(\d+(?:\.\d+)?)\s*cm\s+Season/i);
  const base = m(/(\d+(?:\.\d+)?)\s*cm\s+Summit/i); // "35 cm Summit" (Village is 3 cm)
  const upd = m(/Last published\s+(\d{1,2}):(\d{2})\s*([AP])M\s+(\d{1,2})\s+([A-Za-z]{3})[a-z]*,?\s*(\d{4})/i);
  const trails = m(/(\d+)\s*\/\s*(\d+)\s*Trails Open/i), lifts = m(/(\d+)\s*\/\s*(\d+)\s*Lifts Open/i);
  if (!lifts && !trails && !s24) throw new Error('Panorama report markup not found');
  out.ok = true;
  out.asOf = upd ? tzDateIso(tz, +upd[5], MON3[upd[4]], +upd[3], (+upd[0] % 12) + (upd[2] === 'P' ? 12 : 0), +upd[1]) : null;
  out.lifts = lifts ? { open: +lifts[0], total: +lifts[1] } : null;
  out.trails = trails ? { open: +trails[0], total: +trails[1] } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = out.trails ? { pct: pct(out.trails.open, out.trails.total) } : null;
  out.baseCm = base ? NUM(base[0]) : null;
  out.snow = { h24: s24 ? NUM(s24[0]) : null, h48: s48 ? NUM(s48[0]) : null, d7: d7 ? NUM(d7[0]) : null, season: season ? NUM(season[0]) : null };
  // No lift hours on the report page (only a link to the Hours of Operation page).
  return out;
}

/* ---------- Sun Peaks (server-rendered HTML) — Node only ---------- */
export async function fetchSunPeaks(cfg, tz, getText) {
  const out = empty({ name: 'sunpeaksresort.com snow report', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  // Snow: headline "New Snow" block only — a second elevation set follows with
  // different values (48 Hr 11 cm, 7 Days 24 cm, Mid Mountain 44 cm, Alpine
  // 51 cm). First match in the slice is the headline value.
  const ns = text.indexOf('New Snow');
  const snowText = ns >= 0 ? text.slice(ns) : text;
  const sm = re => { const x = snowText.match(re); return x ? x.slice(1) : null; };
  const s24 = sm(/(\d+(?:\.\d+)?)\s*cm\s+24 Hr/i), s48 = sm(/(\d+(?:\.\d+)?)\s*cm\s+48 Hr/i);
  const d7 = sm(/(\d+(?:\.\d+)?)\s*cm\s+7 Days/i), base = sm(/(\d+(?:\.\d+)?)\s*cm\s+Snow Base/i);
  const upd = m(/Snow Conditions Updated\s+([A-Za-z]{3})[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\s+at\s+(\d{1,2}):(\d{2})\s*([ap])m/i);
  const lifts = m(/lifts Open\s+(\d+)\s*\/\s*(\d+)/i), trails = m(/Trails Open\s+(\d+)\s*\/\s*(\d+)/i);
  if (!lifts && !trails && !s24) throw new Error('Sun Peaks report markup not found');
  out.ok = true;
  out.asOf = upd ? tzIso(tz, MON3[upd[0]], +upd[1], (+upd[2] % 12) + (upd[4].toLowerCase() === 'p' ? 12 : 0), +upd[3]) : null;
  out.lifts = lifts ? { open: +lifts[0], total: +lifts[1] } : null;
  out.trails = trails ? { open: +trails[0], total: +trails[1] } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  out.terrain = out.trails ? { pct: pct(out.trails.open, out.trails.total) } : null;
  out.baseCm = base ? NUM(base[0]) : null;
  out.snow = { h24: s24 ? NUM(s24[0]) : null, h48: s48 ? NUM(s48[0]) : null, d7: d7 ? NUM(d7[0]) : null, season: null }; // no season total published
  // No lift hours on the snow-report page.
  return out;
}

/* ---------- Killington (server-rendered HTML) — Node only ---------- */
/** True when an ISO timestamp falls on today's date in the resort's time zone. */
function sameLocalDay(iso, tz) {
  if (!iso) return false;
  const fmt = d => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return fmt(new Date(iso)) === fmt(new Date());
}

/* OnTheSnow republishes Killington's own resort report once a day. Server-rendered HTML,
   no bot wall as of Dec 2026. Trustworthy fields: lifts/runs open, percent open, base depth,
   and the last 5 daily snowfall bars (last bar = today, so 24h; last two summed = 48h).
   No 7-day or season total on the page, so those stay null (never guessed). */
const OTS_KILLINGTON_URL = 'https://www.onthesnow.com/vermont/killington-resort/skireport';
export async function fetchKillingtonOnTheSnow(cfg, tz, getText) {
  const out = empty({ name: 'OnTheSnow resort report', url: OTS_KILLINGTON_URL });
  const h = await getText(OTS_KILLINGTON_URL);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  const lifts = m(/Lifts Open\s+(\d+)\s*\/\s*(\d+)/i), trails = m(/Runs Open\s+(\d+)\s*\/\s*(\d+)/i);
  const pctOpen = m(/Percent open\s+(\d+)/i);
  // Snow depth section reads "Base 1,165' 12" Summit 4,241' 22"" — base depth is the first inch figure.
  const snowAt = text.indexOf('Snow depth');
  const base = snowAt >= 0 ? text.slice(snowAt, snowAt + 200).match(/Base\s+[\d,]+'\s+(\d+(?:\.\d+)?)\s*"/i) : null;
  const upd = m(/Last Updated:\s*([A-Za-z]+)\s+(\d{1,2})/i);
  // Recent Snowfall daily bars, oldest -> newest, ending with Today: value" Label pairs.
  // Bound the section before "Forecasted Snow" so the 5-day forecast figures can't leak in.
  const fallAt = text.indexOf('Recent Snowfall');
  const fallEnd = fallAt >= 0 ? text.indexOf('Forecasted Snow', fallAt) : -1;
  const fallText = fallAt >= 0 ? text.slice(fallAt, fallEnd >= 0 ? fallEnd : fallAt + 200) : '';
  const daily = [...fallText.matchAll(/(\d+(?:\.\d+)?)\s*"\s*(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Today)/gi)];
  if (!lifts && !trails && !base) throw new Error('OnTheSnow Killington report markup not found');
  out.ok = true;
  // Report is dated by day only; noon local is the marker (the dashboard shows the date).
  if (upd) out.asOf = tzIso(tz, MON3[upd[0].slice(0, 3)], +upd[1], 12, 0);
  out.lifts = lifts ? { open: +lifts[0], total: +lifts[1] } : null;
  out.trails = trails ? { open: +trails[0], total: +trails[1] } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  // Killington publishes no acres, so the terrain % is the trails % (site rule: trails-based);
  // prefer OnTheSnow's own percent when present.
  out.terrain = pctOpen ? { pct: +pctOpen[0] } : (trails ? { pct: pct(+trails[0], +trails[1]) } : null);
  out.baseCm = base ? IN(base[1]) : null;
  const vals = daily.map(d => +d[1]);
  const h24 = vals.length ? vals[vals.length - 1] : null;
  const h48 = vals.length > 1 ? vals[vals.length - 1] + vals[vals.length - 2] : h24;
  out.snow = { h24: h24 != null ? IN(h24) : null, h48: h48 != null ? IN(h48) : null, d7: null, season: null };
  // No lift hours are published on the page, so hours stays null.
  out.note = 'Updated daily';
  return out;
}

export async function fetchKillington(cfg, tz, getText, prev) {
  // Primary: killington.com. killington.com has 403'd us since Dec 3; on any failure fall
  // back to OnTheSnow — but the report is a daily snapshot, so only fetch the fallback once
  // a day: reuse today's OnTheSnow entry when we already have it.
  try {
    const out = empty({ name: 'killington.com mountain report', url: cfg.page });
    const h = await getText(cfg.page);
    const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
    const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
    const lifts = m(/Open Lifts\s+(\d+)\s*\/\s*(\d+)/i), trails = m(/Open Trails\s+(\d+)\s*\/\s*(\d+)/i);
    const s24 = m(/24 Hour\s+(\d+(?:\.\d+)?)\s*[”"]/i), s48 = m(/48 Hour\s+(\d+(?:\.\d+)?)\s*[”"]/i);
    const d7 = m(/7 Day\s+(\d+(?:\.\d+)?)\s*[”"]/i), season = m(/Season\s+(\d+(?:\.\d+)?)\s*[”"]/i);
    const upd = m(/Snow Report Updated\s+([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*([AP])M/i)
      || m(/Daily Report\s+([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*([AP])M/i);
    if (!lifts && !trails && !s24) throw new Error('Killington report markup not found');
    out.ok = true;
    // The snow figures lag the lifts/trails (snow header dated Nov 29, the daily
    // narrative is Dec 2); asOf is the snow header's Updated timestamp, per the brief.
    if (upd) out.asOf = tzDateIso(tz, +upd[2], MON3[upd[0].slice(0, 3)], +upd[1], (+upd[3] % 12) + (upd[5] === 'P' ? 12 : 0), +upd[4]);
    out.lifts = lifts ? { open: +lifts[0], total: +lifts[1] } : null;
    out.trails = trails ? { open: +trails[0], total: +trails[1] } : null;
    out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
    // Killington publishes no acres, so the terrain % is the trails % (site rule: trails-based).
    out.terrain = trails ? { pct: pct(+trails[0], +trails[1]) } : null;
    out.baseCm = null; // no base depth anywhere on the page
    out.snow = { h24: s24 ? IN(s24[0]) : null, h48: s48 ? IN(s48[0]) : null, d7: d7 ? IN(d7[0]) : null, season: season ? IN(season[0]) : null };
    // No lift hours are published on the page, so hours stays null.
    out.note = 'Updated daily';
    return out;
  } catch (e) {
    if (prev?.ok && prev?.source?.name === 'OnTheSnow resort report' && sameLocalDay(prev.fetchedAt, tz)) return prev;
    return fetchKillingtonOnTheSnow(cfg, tz, getText);
  }
}

/* ---------- Jay Peak (embedded digital report) — Node only ---------- */
export async function fetchJayPeak(cfg, tz, getText) {
  const out = empty({ name: 'digital.jaypeakresort.com snow report', url: cfg.page });
  const h = await getText(cfg.page);
  const text = strip(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' '));
  const m = re => { const x = text.match(re); return x ? x.slice(1) : null; };
  const lifts = m(/Open Lifts\s+(\d+)\s*\/\s*(\d+)/i), trails = m(/Open Trails\s+(\d+)\s*\/\s*(\d+)/i);
  const s24 = m(/Last 24 Hours\s+(\d+(?:\.\d+)?)\s*[”"]/i), s48 = m(/Last 48 Hours\s+(\d+(?:\.\d+)?)\s*[”"]/i);
  const d7 = m(/Last 7 Days\s+(\d+(?:\.\d+)?)\s*[”"]/i), season = m(/Season Total\s+(\d+(?:\.\d+)?)\s*[”"]/i);
  const base = m(/Base Depth\s+(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*[”"]/i);
  const surface = m(/Primary Surface\s+(.+?)\s+Secondary Surface/i);
  const upd = m(/(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+([A-Za-z]+)\s+(\d{1,2})\s+at\s+(\d{1,2}):(\d{2})\s*([AP])M/i);
  if (!lifts && !trails && !s24) throw new Error('Jay Peak report markup not found');
  out.ok = true;
  if (upd) out.asOf = tzIso(tz, MON3[upd[0].slice(0, 3)], +upd[1], (+upd[2] % 12) + (upd[4] === 'P' ? 12 : 0), +upd[3]);
  out.lifts = lifts ? { open: +lifts[0], total: +lifts[1] } : null;
  out.trails = trails ? { open: +trails[0], total: +trails[1] } : null;
  out.status = out.lifts ? (out.lifts.open > 0 ? 'open' : 'closed') : null;
  // Jay Peak publishes no acres, so the terrain % is the trails % (site rule: trails-based).
  out.terrain = trails ? { pct: pct(+trails[0], +trails[1]) } : null;
  // Base is a range; use the high end (site convention, same as the mtnpowder provider).
  out.baseCm = base ? IN(base[1]) : null;
  out.snow = { h24: s24 ? IN(s24[0]) : null, h48: s48 ? IN(s48[0]) : null, d7: d7 ? IN(d7[0]) : null, season: season ? IN(season[0]) : null };
  out.surface = surface ? surface[0].trim() : null;
  // Hours: span of the per-lift hours listed on the page (same rule as the other providers).
  const span = spanOf([...text.matchAll(/(\d{1,2}:\d{2}\s*[ap]m)\s*-\s*(\d{1,2}:\d{2}\s*[ap]m)/gi)].map(x => [parseClock(x[1]), parseClock(x[2])]));
  if (span) out.hours = { ...span, scheduled: out.status !== 'open' };
  return out;
}

/** Node-side: fetch every resort's intel. prevData is the previous intel resorts map
 *  (from KV / the last snapshot) — providers that fall back to a daily source use it to
 *  avoid re-fetching a report we already have for today. */
export async function fetchAllIntel(cfg, { getJson, getText }, prevData) {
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
      else if (c.provider === 'telluride') res[r.id] = await fetchTelluride(c, tz, getText);
      else if (c.provider === 'loveland') res[r.id] = await fetchLoveland(c, tz, getText);
      else if (c.provider === 'monarch') res[r.id] = await fetchMonarch(c, tz, getText);
      else if (c.provider === 'wolf-creek') res[r.id] = await fetchWolfCreek(c, tz, getText);
      else if (c.provider === 'sierra-at-tahoe') res[r.id] = await fetchSierra(c, tz, getText);
      else if (c.provider === 'sugar-bowl') res[r.id] = await fetchSugarBowl(c, tz, getText);
      else if (c.provider === 'mt-rose') res[r.id] = await fetchMtRose(c, tz, getText);
      else if (c.provider === 'powder-mountain') res[r.id] = await fetchPowderMountain(c, tz, getText);
      else if (c.provider === 'mt-baker') res[r.id] = await fetchMtBaker(c, tz, getText);
      else if (c.provider === 'timberline') res[r.id] = await fetchTimberline(c, tz, getText);
      else if (c.provider === 'whitefish') res[r.id] = await fetchWhitefish(c, tz, getText);
      else if (c.provider === 'bridger-bowl') res[r.id] = await fetchBridgerBowl(c, tz, getText);
      else if (c.provider === 'banff-sunshine') res[r.id] = await fetchSunshine(c, tz, getText);
      else if (c.provider === 'lake-louise') res[r.id] = await fetchLakeLouise(c, tz, getText);
      else if (c.provider === 'norquay') res[r.id] = await fetchNorquay(c, tz, getText);
      else if (c.provider === 'revelstoke') res[r.id] = await fetchRevelstoke(c, tz, getText);
      else if (c.provider === 'panorama') res[r.id] = await fetchPanorama(c, tz, getText);
      else if (c.provider === 'sun-peaks') res[r.id] = await fetchSunPeaks(c, tz, getText);
      else if (c.provider === 'killington') res[r.id] = await fetchKillington(c, tz, getText, prevData?.[r.id]);
      else if (c.provider === 'jay-peak') res[r.id] = await fetchJayPeak(c, tz, getText);
      res[r.id].fetchedAt = new Date().toISOString();
    } catch (e) {
      res[r.id] = { ...empty({ name: c.provider, url: c.page }), error: String(e.message || e) };
    }
  }
  return res;
}
