import { openMeteoUrl, splitOpenMeteo, dailyRows, hourlyRows, weatherEmoji, carsUrl, slimEvents, EVENT_CLASSES,
  nwsUrl, slimAlerts, verdictFor, recommendFrom, fmt, wxGroupOf, wxGroupCfg, wxGroupCount, wyHtmlDecode,
  utahCarsUrl, slimUtahEvents, caRoadsUrl, CA_DISTRICTS, slimCaEvents,
  c2cUrl, slimNeEvents, ny511Url, slimNyEvents, massdotUrl, slimMaEvents,
  slimWyTextEvents, wyoroadTextUrl, mdtGeoUrl, slimMtEvents, nmEventsUrl, slimNmEvents,
  idahoWzdxUrl, slimIdWzdx, idahoMapIconsUrl, slimIdMapIcons,
  wsdotPassUrl, wsdotAlertsUrl, slimWaPasses, slimWaAlerts, tripcheckUrl, slimOrRoads,
  alaskaMapIconsUrl, slimAkMapIcons,
  driveBcEventsUrl, slimBcEvents, albertaMapIconsUrl, slimAbMapIcons,
  ontarioMapIconsUrl, slimOnMapIcons, qcWfsUrl, slimQcRoads, outfitFor, resortUrl, ticketTxt, shareRow } from './core.js?v=d5fa413bcc';
import { STR, PACK_DEFAULT } from './i18n.js?v=d5fa413bcc';
import { selectCameras, routeSegments, inCO, inUT, inRK, inPNW, inCAN } from './route.js?v=d5fa413bcc';
import { dl, initAnalytics, selectResort, resortCompare, forecast, startSet, pageView, resortSearch, resortFilter, resortSaved, compareStarted, resortDetailView, forecastViewed, clothingWidgetViewed, clothingRecommendationGenerated, packingListViewed, packingItemChecked } from './analytics.js?v=d5fa413bcc';
import { loadStart, saveStart, closestAirport, isAutoStart, hasManualStart, autoLocate, getRoute, mountStartUI } from './start.js?v=d5fa413bcc';
import { initDiscover, loadCatalog, loadConditions, renderDiscover, resolveResort, resortFromUrl, addRecent, showBasic, renderBasic, renderPlan, renderAlts, catalogReport, catalogResort, favs, toggleFav } from './discover.js?v=d5fa413bcc';
import { wearCard } from './wear.js?v=d5fa413bcc';
import { loadParking, renderParking } from './parking.js?v=d5fa413bcc';

const LS = {
  get: (k, d) => { try { const v = localStorage.getItem('ski.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('ski.' + k, JSON.stringify(v)); } catch {} }
};
// Language persists in localStorage (ski.lang); only en/zh/es are accepted. With no saved
// choice, follow the browser language (zh* → zh, es* → es, anything else → en); an invalid
// saved value falls back to the browser rule, then 'en'.
const browserLang = () => { const b = (navigator.language || '').toLowerCase(); return b.startsWith('zh') ? 'zh' : b.startsWith('es') ? 'es' : 'en'; };
const resolveLang = () => { const s = LS.get('lang', null); return ['en', 'zh', 'es'].includes(s) ? s : browserLang(); };
const state = {
  lang: resolveLang(),
  units: LS.get('units', 'imperial'),
  resort: LS.get('resort', null),
  point: LS.get('point', 'summit'),
  cfg: null,
  wx: { data: null, mode: null, at: null }, wxG: {}, roads: { data: null, mode: null, at: null }, alerts: { data: null, mode: null, at: null },
  utahRoads: { data: null, mode: null, at: null }, // {events, cameras, passes} from the UDOT feeds; null until loaded
  caRoads: { data: null, mode: null, at: null }, // {events} from the Caltrans CWWP2 feeds; null until loaded
  neRoads: { data: null, mode: null, at: null }, // {events} merged from ne-roads + ny-roads + ma-roads; null until loaded
  wyRoads: { data: null, mode: null, at: null }, // {events} from the WyoRoad feeds; null until loaded
  mtRoads: { data: null, mode: null, at: null }, // {events} from the MDT 511 feeds; null until loaded
  idRoads: { data: null, mode: null, at: null }, // {events} from the Idaho 511 feeds; null until loaded
  nmRoads: { data: null, mode: null, at: null }, // {events} from the NMRoads feeds; null until loaded
  waRoads: { data: null, mode: null, at: null }, // {events} from the WSDOT feeds; null until loaded
  orRoads: { data: null, mode: null, at: null }, // {events} from the ODOT TripCheck feeds; null until loaded
  akRoads: { data: null, mode: null, at: null }, // {events} from the Alaska 511 feeds; null until loaded
  bcRoads: { data: null, mode: null, at: null }, // {events} from the DriveBC Open511 feed; null until loaded
  abRoads: { data: null, mode: null, at: null }, // {events} from the 511 Alberta feeds; null until loaded
  qcRoads: { data: null, mode: null, at: null }, // {events} from the MTMD WFS feeds; null until loaded
  onRoads: { data: null, mode: null, at: null }, // {events} from the Ontario 511 feeds; null until loaded
  intel: { data: {}, at: null, mode: null }, cams: null, camsAt: null, start: null, routes: {}, camsAll: null, startUI: null, map: null, refreshing: false, lastLive: 0
};

const $ = s => document.querySelector(s);
/** Anonymous usage count (allowlisted event + label, no IDs/cookies) on our own Worker, production host only,
 *  plus the same interaction as a Google Tag Manager dataLayer event. Never throws.
 *  dataLayer params are ids/labels only: never search text, addresses, coordinates or city names. */
const GTM_EVENTS = {
  disc_tab: v => ({ event: 'tab_change', tab: v }),
  disc_search: () => ({ event: 'search' }),
  homepage_resort_search: () => ({ event: 'homepage_resort_search' }),
  homepage_resort_selected: v => ({ event: 'homepage_resort_selected', resort_id: v, resort_name: nameOf(v) }),
  homepage_plan_ski_day_click: () => ({ event: 'homepage_plan_ski_day_click' }),
  homepage_what_to_wear_click: () => ({ event: 'homepage_what_to_wear_click' }),
  homepage_learn_click: () => ({ event: 'homepage_learn_click' }),
  homepage_explore_resorts_click: () => ({ event: 'homepage_explore_resorts_click' }),
  disc_fav: (v, x) => ({ event: v === 'add' ? 'favorite_add' : 'favorite_remove', resort_id: x?.resort_id, resort_name: x?.resort_id ? nameOf(x.resort_id) : null }),
  disc_view: v => ({ event: 'list_map_toggle', action: v }),
  lang_toggle: v => ({ event: 'language_change', action: v })
};
function nameOf(id) {
  const f = state.cfg?.resorts?.find(r => r.id === id); if (f) return typeof f.name === 'object' ? f.name.en : f.name;
  try { const c = catalogResort(id); if (c) return c.name; } catch {}
  return null;
}
function track(e, v, extra) {
  try { const m = GTM_EVENTS[e]; if (m) dl(m(v, extra)); } catch {}
  try {
    if (!/^(www\.)?(followthepowder|madeformykids)\.com$/.test(location.hostname) || !navigator.sendBeacon) return;
    navigator.sendBeacon('/api/event', new Blob([JSON.stringify({ e, v: String(v ?? '') })], { type: 'text/plain' }));
  } catch { /* stats are optional */ }
}
// Null-safe element lookup for optional page parts (an older cached index.html may lack them).
const $$ = s => document.querySelector(s) || document.createElement('div');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const t = (k, ...a) => { let s = STR[state.lang][k] ?? STR.en[k] ?? k; a.forEach((v, i) => { s = s.replace(`{${i}}`, v); }); return s; };
const L = o => (o && typeof o === 'object') ? (o[state.lang] || o.en) : o;
const tz = () => state.cfg?.resorts?.find(r => r.id === state.resort)?.tz || state.cfg?.trip?.timezone || 'America/Denver';
const tzAbbr = () => ({ 'America/Denver': ' MT', 'America/Los_Angeles': ' PT', 'America/New_York': ' ET', 'America/Chicago': ' CT', 'America/Phoenix': ' MST', 'America/Anchorage': ' AKT', 'Pacific/Honolulu': ' HT' }[tz()] || '');
const locale = () => ({ en: 'en-US', zh: 'zh-CN', es: 'es-ES' }[state.lang] ?? 'en-US');
const resort = () => state.cfg.resorts.find(r => r.id === state.resort) || state.cfg.resorts[0];
const U = () => state.units;

function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(String(iso).replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  if (isNaN(d)) return '—';
  return new Intl.DateTimeFormat(locale(), { timeZone: tz(), month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d) + tzAbbr();
}
function dayLabel(date, opts = { weekday: 'short' }) {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...opts }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}
function hourLabel(iso) {
  const h = Number(iso.slice(11, 13));
  if (state.lang === 'zh') return `${h}时`;
  return h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`;
}
function resortNowKey() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const g = k => p.find(x => x.type === k).value;
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:00`;
}
const snowVal = cm => cm == null ? null : (U() === 'imperial' ? cm / 2.54 : cm);
const snowUnit = () => U() === 'imperial' ? '″' : 'cm';

async function getJson(url, ms = 20000) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(tm); }
}
async function getText(url, ms = 20000) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } finally { clearTimeout(tm); }
}

/* ---------- Data loading ---------- */

// Data comes from the ski-data Worker (api/ = /api/*: refreshed on a schedule into KV, cached 60 s),
// falling back to the git snapshot (data/*.json, GitHub Action backup). The browser only calls the
// upstream APIs itself when neither copy is fresh enough (see LIMIT), so visitors share one fetch.
const API = '/api/';
const LIMIT = { wx: 180, roads: 30, utahRoads: 30, caRoads: 30, neRoads: 30, wyRoads: 30, mtRoads: 30, idRoads: 30, nmRoads: 30, waRoads: 30, orRoads: 30, akRoads: 30, bcRoads: 30, abRoads: 30, qcRoads: 30, onRoads: 30, alerts: 30, intel: 120 }; // minutes before a copy counts as stale
const ageMin = at => { if (!at) return Infinity; const ms = typeof at === 'number' ? at : new Date(String(at).replace(/([+-]\d{2})(\d{2})$/, '$1:$2')).getTime(); return isNaN(ms) ? Infinity : (Date.now() - ms) / 60000; };
const isStale = slot => !state[slot].data || ageMin(state[slot].at) > LIMIT[slot];

async function getFirst(urls) {
  let err;
  for (const u of urls) { try { return { j: await getJson(u, 15000), from: u.startsWith(API) ? 'server' : 'snapshot' }; } catch (e) { err = e; } }
  throw err;
}
/** Keep the newest copy of a source. */
function take(slot, data, at, mode, status) {
  if (data == null) return;
  const cur = state[slot];
  if (cur.data && cur.at && at && ageMin(at) > ageMin(cur.at)) return;
  state[slot] = { data, mode, at, status: status || 'ok' };
}
async function loadServer() {
  const bust = `?v=${Math.floor(Date.now() / 60000)}`;
  const [snap, intel] = await Promise.allSettled([
    getFirst([`${API}latest.json${bust}`, `data/latest.json${bust}`]),
    getFirst([`${API}intel.json${bust}`, `${state.cfg.sources.intel || 'data/intel.json'}${bust}`])
  ]);
  if (snap.status === 'fulfilled') {
    const s = snap.value.j, from = snap.value.from, src = s.sources || {};
    if (src.weather?.ok && s.weather) takeWx(0, s.weather, src.weather.fetchedAt, from, src.weather.status);
    if (src.roads?.ok && s.roads) take('roads', s.roads.events, src.roads.fetchedAt, from, src.roads.status);
    if (src['utah-roads']?.ok && s['utah-roads']) take('utahRoads', s['utah-roads'], src['utah-roads'].fetchedAt, from, src['utah-roads'].status);
    if (src['ca-roads']?.ok && s['ca-roads']) take('caRoads', s['ca-roads'], src['ca-roads'].fetchedAt, from, src['ca-roads'].status);
    const neKeys = ['ne-roads', 'ny-roads', 'ma-roads'];
    if (neKeys.some(k => src[k]?.ok && s[k])) {
      const evs = neKeys.flatMap(k => s[k]?.events || []);
      const at = neKeys.map(k => src[k]?.fetchedAt).filter(Boolean).sort().pop();
      take('neRoads', { events: evs }, at, from, neKeys.every(k => src[k]?.status === 'ok') ? 'ok' : 'stale');
    }
    // Rockies: one source key per state, each into its own slot (same shape as utah/ca above).
    const rkKeys = { 'wy-roads': 'wyRoads', 'mt-roads': 'mtRoads', 'id-roads': 'idRoads', 'nm-roads': 'nmRoads' };
    for (const [k, slot] of Object.entries(rkKeys)) if (src[k]?.ok && s[k]) take(slot, s[k], src[k].fetchedAt, from, src[k].status);
    // Pacific Northwest: one source key per state, each into its own slot (same shape as the Rockies above).
    const pnwKeys = { 'wa-roads': 'waRoads', 'or-roads': 'orRoads', 'ak-roads': 'akRoads' };
    for (const [k, slot] of Object.entries(pnwKeys)) if (src[k]?.ok && s[k]) take(slot, s[k], src[k].fetchedAt, from, src[k].status);
    // Canada: one source key per province, each into its own slot (same shape as the PNW above).
    const canKeys = { 'bc-roads': 'bcRoads', 'ab-roads': 'abRoads', 'qc-roads': 'qcRoads', 'on-roads': 'onRoads' };
    for (const [k, slot] of Object.entries(canKeys)) if (src[k]?.ok && s[k]) take(slot, s[k], src[k].fetchedAt, from, src[k].status);
    if (s.alerts && src.alerts?.ok !== false && Object.values(s.alerts).some(v => v)) take('alerts', s.alerts, src.alerts?.fetchedAt, from, src.alerts?.status);
    if (s.cameras) state.cams = s.cameras;
  }
  if (intel.status === 'fulfilled') {
    const j = intel.value.j;
    if (!state.intel.at || ageMin(j.generatedAt) <= ageMin(state.intel.at)) {
      for (const [id, v] of Object.entries(j.resorts || {})) state.intel.data[id] = v;
      state.intel.at = j.generatedAt; state.intel.mode = intel.value.from;
    }
  }
}

/* Weather comes in groups of resorts (resorts.json wxGroup): group 0 inside latest.json, the others from
   api/weather.json?g=N. state.wxG keeps each group; state.wx is the merged view, timed by the open resort's group. */
function takeWx(g, data, at, mode, status) {
  if (data == null) return;
  const cur = state.wxG[g];
  if (cur?.data && cur.at && at && ageMin(at) > ageMin(cur.at)) return;
  state.wxG[g] = { data, mode, at, status: status || 'ok' };
  syncWx();
}
function syncWx() {
  const all = Object.assign({}, ...Object.values(state.wxG).map(x => x.data || {}));
  const cur = state.wxG[wxGroupOf(resort())] || {};
  state.wx = { data: Object.keys(all).length ? all : null, mode: cur.mode || null, at: cur.at || null, status: cur.status, error: cur.error };
}
const wxFresh = g => state.wxG[g]?.data && ageMin(state.wxG[g].at) <= LIMIT.wx;
/** Fetch weather groups (the open resort's first); renders as each one lands. */
async function loadWxGroups(groups) {
  const bust = `&v=${Math.floor(Date.now() / 60000)}`;
  await Promise.allSettled(groups.filter(g => g > 0).map(g => getJson(`${API}weather.json?g=${g}${bust}`, 15000)
    .then(j => { if (j?.weather && j.source?.ok !== false) { takeWx(g, j.weather, j.source?.fetchedAt || j.generatedAt, 'server', j.source?.status); if (state.view === 'dash') renderAll(); } })
    .catch(e => { state.wxG[g] = { ...(state.wxG[g] || {}), error: String(e.message || e) }; })));
}
const otherWxGroups = () => { const cur = wxGroupOf(resort()); return Array.from({ length: wxGroupCount(state.cfg) }, (_, i) => i).filter(g => g !== cur && g > 0 && !wxFresh(g)); };

/* ---------- Rockies (region 'RK'): one road source per state, not one per region ---------- */
/** Resort state: the resort object carries `state` when the data adds it; until then the
 *  resort-id map below (research §2/§3 — JH + Targhee WY; Big Sky, Whitefish, Bridger MT;
 *  Sun Valley + Schweitzer ID; Taos NM). A gateway alone cannot determine it: Targhee's
 *  gateway is IDA (Idaho) but the resort is in Wyoming. */
const RK_STATE = { 'jackson-hole': 'WY', 'grand-targhee': 'WY', 'big-sky': 'MT', 'whitefish': 'MT', 'bridger-bowl': 'MT', 'sun-valley': 'ID', 'schweitzer': 'ID', 'taos': 'NM' };
const rkState = r => r?.region === 'RK' ? (r?.state || RK_STATE[r?.id] || null) : null;
/** The road-data slot for one Rockies state (WY/MT/ID/NM have different road sources). */
const rkSlot = r => ({ WY: state.wyRoads, MT: state.mtRoads, ID: state.idRoads, NM: state.nmRoads })[rkState(r)] || null;
/** Empty stand-in slot: an RK resort with no known state shows roads unavailable, never another state's data. */
const RK_NO_SLOT = { data: null, mode: null, at: null };
/** Chain levels exist as data only in Wyoming (WyoRoad CL1/CL2); MT/ID/NM feeds carry none. */
const rkChainKnown = r => rkState(r) === 'WY';
/* ---------- Pacific Northwest (region 'PNW'): one road source per state, not one per region ---------- */
/** Resort state: the resort object carries `state` when the data adds it; until then the
 *  resort-id map below (research — Crystal, Snoqualmie, Stevens Pass, Mt. Baker WA;
 *  Mt. Hood Meadows, Timberline, Mt. Bachelor OR; Alyeska AK). */
const PNW_STATE = { 'crystal': 'WA', 'snoqualmie': 'WA', 'stevens-pass': 'WA', 'mt-baker': 'WA', 'mt-hood-meadows': 'OR', 'timberline': 'OR', 'mt-bachelor': 'OR', 'alyeska': 'AK' };
const pnwState = r => r?.region === 'PNW' ? (r?.state || PNW_STATE[r?.id] || null) : null;
/** The road-data slot for one PNW state (WA/OR/AK have different road sources). */
const pnwSlot = r => ({ WA: state.waRoads, OR: state.orRoads, AK: state.akRoads })[pnwState(r)] || null;
/** Empty stand-in slot: a PNW resort with no known state shows roads unavailable, never another state's data. */
const PNW_NO_SLOT = { data: null, mode: null, at: null };
/** Chain levels exist as data in Washington (WSDOT restriction text) and Oregon (ODOT chain
 *  codes); Alaska publishes no chain data at all. */
const pnwChainKnown = r => pnwState(r) === 'WA' || pnwState(r) === 'OR';
/** Per-state road-source strings + links (research §1: WSDOT, ODOT TripCheck, Alaska 511). */
const PNW_ROAD_META = {
  WA: { srcRoads: 'src_roads_wa', src: 'src_wa', gSrc: 'g_src_wa', open: 'open_wa', url: 'https://wsdot.wa.gov/traffic/api/', traffic: 'g_traffic_link_wa', rest: 'rec_src_rest_wa' },
  OR: { srcRoads: 'src_roads_or', src: 'src_or', gSrc: 'g_src_or', open: 'open_or', url: 'https://tripcheck.com/', traffic: 'g_traffic_link_or', rest: 'rec_src_rest_or' },
  AK: { srcRoads: 'src_roads_ak', src: 'src_ak', gSrc: 'g_src_ak', open: 'open_ak', url: 'https://511.alaska.gov/', traffic: 'g_traffic_link_ak', rest: 'rec_src_rest_ak' }
};
const pnwMeta = r => PNW_ROAD_META[pnwState(r)] || null;
/* ---------- Canada (region 'CAN'): one road source per province, not one per region ---------- */
/** Resort province: the resort object carries `state` when the data adds it; until then the
 *  resort-id map below (research — BC: Revelstoke, RED, Panorama, Sun Peaks, SilverStar, Cypress,
 *  Whistler, Fernie, Kicking Horse; AB: Sunshine, Lake Louise, Norquay; QC: Tremblant; ON: Blue Mountain). */
const CAN_STATE = { 'revelstoke': 'BC', 'red-mountain': 'BC', 'panorama': 'BC', 'sun-peaks': 'BC', 'silverstar': 'BC', 'cypress': 'BC', 'whistler': 'BC', 'fernie': 'BC', 'kicking-horse': 'BC', 'banff-sunshine': 'AB', 'lake-louise': 'AB', 'norquay': 'AB', 'tremblant': 'QC', 'blue-mountain-on': 'ON' };
const canState = r => r?.region === 'CAN' ? (r?.state || CAN_STATE[r?.id] || null) : null;
/** The road-data slot for one Canadian province (BC/AB/QC/ON have different road sources). */
const canSlot = r => ({ BC: state.bcRoads, AB: state.abRoads, QC: state.qcRoads, ON: state.onRoads })[canState(r)] || null;
/** Empty stand-in slot: a Canada resort with no known province shows roads unavailable, never another province's data. */
const CAN_NO_SLOT = { data: null, mode: null, at: null };
/** No province publishes a live chain level, so chain status is never known for Canada. */
const canChainKnown = r => false;
/** Per-province road-source strings + links (research §1: DriveBC, 511 Alberta, Québec 511 / MTMD, Ontario 511). */
const CAN_ROAD_META = {
  BC: { srcRoads: 'src_roads_bc', src: 'src_bc', gSrc: 'g_src_bc', open: 'open_bc', url: 'https://www.drivebc.ca/', traffic: 'g_traffic_link_bc', rest: 'rec_src_rest_bc' },
  AB: { srcRoads: 'src_roads_ab', src: 'src_ab', gSrc: 'g_src_ab', open: 'open_ab', url: 'https://511.alberta.ca/', traffic: 'g_traffic_link_ab', rest: 'rec_src_rest_ab' },
  QC: { srcRoads: 'src_roads_qc', src: 'src_qc', gSrc: 'g_src_qc', open: 'open_qc', url: 'https://quebec511.info/', traffic: 'g_traffic_link_qc', rest: 'rec_src_rest_qc' },
  ON: { srcRoads: 'src_roads_on', src: 'src_on', gSrc: 'g_src_on', open: 'open_on', url: 'https://511on.ca/', traffic: 'g_traffic_link_on', rest: 'rec_src_rest_on' }
};
const canMeta = r => CAN_ROAD_META[canState(r)] || null;
/** Whether absence of a chain event is positive evidence (go) rather than "not reported". */
const chainKnownFor = r => r?.region === 'UT' || r?.region === 'NE' ? false : r?.region === 'RK' ? rkChainKnown(r) : r?.region === 'PNW' ? pnwChainKnown(r) : r?.region === 'CAN' ? canChainKnown(r) : true;
/** Per-state road-source strings + links (research §1: WYDOT, MDT 511, Idaho 511, NMRoads). */
const RK_ROAD_META = {
  WY: { srcRoads: 'src_roads_wy', src: 'src_wy', gSrc: 'g_src_wy', open: 'open_wy', url: 'https://www.wyoroad.info/', traffic: 'g_traffic_link_wy', rest: 'rec_src_rest_wy' },
  MT: { srcRoads: 'src_roads_mt', src: 'src_mt', gSrc: 'g_src_mt', open: 'open_mt', url: 'https://www.511mt.net/', traffic: 'g_traffic_link_mt', rest: 'rec_src_rest_mt' },
  ID: { srcRoads: 'src_roads_id', src: 'src_id', gSrc: 'g_src_id', open: 'open_id', url: 'https://511.idaho.gov/', traffic: 'g_traffic_link_id', rest: 'rec_src_rest_id' },
  NM: { srcRoads: 'src_roads_nm', src: 'src_nm', gSrc: 'g_src_nm', open: 'open_nm', url: 'https://www.nmroads.com/', traffic: 'g_traffic_link_nm', rest: 'rec_src_rest_nm' }
};
const rkMeta = r => RK_ROAD_META[rkState(r)] || null;

/** The road-data slot for a resort: CDOT for Colorado, UDOT for Utah, Caltrans for California, the three Northeast feeds merged for the Northeast, one slot per state for the Rockies and the Pacific Northwest, one slot per province for Canada. */
const roadsSlot = r => r?.region === 'UT' ? state.utahRoads : r?.region === 'CA' ? state.caRoads : r?.region === 'NE' ? state.neRoads : r?.region === 'RK' ? (rkSlot(r) || RK_NO_SLOT) : r?.region === 'PNW' ? (pnwSlot(r) || PNW_NO_SLOT) : r?.region === 'CAN' ? (canSlot(r) || CAN_NO_SLOT) : state.roads;
/** The slim events array for a resort's road slot (null when not loaded — the verdict then says roads
 *  are unavailable instead of a false all-clear). */
const roadsEvents = r => r?.region === 'UT' ? (state.utahRoads.data?.events || null) : r?.region === 'CA' ? (state.caRoads.data?.events || null) : r?.region === 'NE' ? (state.neRoads.data?.events || null) : r?.region === 'RK' ? (rkSlot(r)?.data?.events || null) : r?.region === 'PNW' ? (pnwSlot(r)?.data?.events || null) : r?.region === 'CAN' ? (canSlot(r)?.data?.events || null) : state.roads.data;

/** Browser-side direct fetch for one Rockies state (last resort when the worker copy is stale).
 *  Keyless feeds only: the WyoRoad PBF decode and the keyed Idaho 511 API are worker-only and are
 *  never attempted here. If every fetch fails, the slot keeps no data and roads show unavailable —
 *  an RK resort NEVER falls through to the CDOT fetch below.
 *  Assumed core.js signatures (cross-check against the worker agent's exports):
 *  wyoroadTextUrl(town) / slimWyTextEvents(cfg, html); mdtGeoUrl(layer) with layer in
 *  'events'|'construction'|'restrictions' / slimMtEvents(cfg, {events, construction, restrictions});
 *  nmEventsUrl(type) with a numeric event type / slimNmEvents(cfg, [responses in type order]);
 *  idahoWzdxUrl() / slimIdWzdx(cfg, json); idahoMapIconsUrl(layer) / slimIdMapIcons(cfg, json). */
async function rkLiveFallback(cfg, st) {
  const slot = { WY: 'wyRoads', MT: 'mtRoads', ID: 'idRoads', NM: 'nmRoads' }[st];
  if (!slot) return;
  const done = evs => { state[slot] = { data: { events: evs }, mode: 'live', at: new Date().toISOString(), status: 'ok' }; };
  const fail = e => { state[slot].error = String(e?.message || e); };
  try {
    if (st === 'WY') {
      // Classic text pages only (PBF decode is worker-only). Jackson covers the WY-22
      // Teton Pass + US-26/89 Jackson Hole approaches; Targhee's Idaho half has no WY page.
      const html = await getText(wyoroadTextUrl('Jackson'), 30000);
      done(slimWyTextEvents(cfg, html));
    } else if (st === 'MT') {
      const [events, construction, restrictions] = await Promise.all(['events', 'construction', 'restrictions'].map(f => getJson(mdtGeoUrl(f), 30000)));
      done(slimMtEvents(cfg, { events, construction, restrictions }));
    } else if (st === 'NM') {
      // Numeric event types only (a string name 500s): closure, crash, alert, lane closure,
      // roadwork, fair / difficult / severe driving conditions, seasonal closure.
      const types = [5, 6, 7, 8, 9, 13, 16, 17, 20];
      const all = await Promise.all(types.map(tp => getJson(nmEventsUrl(tp), 30000)));
      done(slimNmEvents(cfg, all));
    } else if (st === 'ID') {
      // Keyless only — never the keyed Developer API in the browser. Each feed on its own:
      // one failing must not drop the other.
      const parts = await Promise.allSettled([
        getJson(idahoWzdxUrl(), 30000).then(j => slimIdWzdx(cfg, j)),
        ...['ActiveClosures', 'Incidents'].map(layer => getJson(idahoMapIconsUrl(layer), 30000).then(j => slimIdMapIcons(cfg, j)))
      ]);
      const evs = parts.flatMap(p => p.status === 'fulfilled' ? p.value : []);
      if (parts.some(p => p.status === 'fulfilled')) done(evs);
      else throw new Error(parts.map(p => String(p.reason?.message || p.reason)).join('; '));
    }
  } catch (e) { fail(e); }
}

/** Browser-side direct fetch for one PNW state (last resort when the worker copy is stale).
 *  Keyless feeds only: the keyed Alaska 511 API is worker-only and is never attempted here.
 *  If every fetch fails, the slot keeps no data and roads show unavailable — a PNW resort
 *  NEVER falls through to the CDOT fetch below. NOTE (verified 2026-11-26): none of the three
 *  PNW feeds sends an Access-Control-Allow-Origin header, so this fallback is currently CORS-
 *  blocked in the browser and the worker copy (15-min cron) is the real source; the code stays
 *  so it starts working if the DOTs ever add CORS.
 *  Assumed core.js signatures (cross-check against the worker agent's exports):
 *  wsdotPassUrl() / slimWaPasses(cfg, xml); wsdotAlertsUrl() / slimWaAlerts(cfg, kml);
 *  tripcheckUrl(file) / slimOrRoads(cfg, {rw, incd, event});
 *  alaskaMapIconsUrl(layer) / slimAkMapIcons(cfg, json, layer). */
async function pnwLiveFallback(cfg, st) {
  const slot = { WA: 'waRoads', OR: 'orRoads', AK: 'akRoads' }[st];
  if (!slot) return;
  const done = evs => { state[slot] = { data: { events: evs }, mode: 'live', at: new Date().toISOString(), status: 'ok' }; };
  const fail = e => { state[slot].error = String(e?.message || e); };
  try {
    if (st === 'WA') {
      // Both feeds, either failing throws (same rule as the worker collector): a partial
      // tick would silently drop the other feed's events, so last good is kept instead.
      const [passes, alerts] = await Promise.all([
        getText(wsdotPassUrl(), 30000),
        getText(wsdotAlertsUrl(), 30000)
      ]);
      done([...slimWaPasses(cfg, passes).events, ...slimWaAlerts(cfg, alerts).events]);
    } else if (st === 'OR') {
      // TripCheck 406s on application/json — fetch as plain text and parse.
      const [rw, incd, event] = await Promise.all(['rw', 'INCD', 'EVENT'].map(f => getText(tripcheckUrl(f), 30000).then(JSON.parse)));
      done(slimOrRoads(cfg, { rw, incd, event }).events);
    } else if (st === 'AK') {
      // Keyless only — never the keyed Developer API in the browser. Each layer on its own:
      // one failing must not drop the others.
      const parts = await Promise.allSettled(['Closures', 'Incidents', 'Construction'].map(layer => getJson(alaskaMapIconsUrl(layer), 30000).then(j => slimAkMapIcons(cfg, j, layer))));
      const evs = parts.flatMap(p => p.status === 'fulfilled' ? p.value.events : []);
      if (parts.some(p => p.status === 'fulfilled')) done(evs);
      else throw new Error(parts.map(p => String(p.reason?.message || p.reason)).join('; '));
    }
  } catch (e) { fail(e); }
}

/** Browser-side direct fetch for one Canadian province (last resort when the worker copy is stale).
 *  Keyless feeds only: the keyed 511 Alberta / Ontario 511 APIs are worker-only and are never
 *  attempted here. If every fetch fails, the slot keeps no data and roads show unavailable — a
 *  Canada resort NEVER falls through to the CDOT fetch below. NOTE: like the PNW feeds, none of
 *  these is known to send an Access-Control-Allow-Origin header, so this fallback may be CORS-
 *  blocked in the browser and the worker copy (15-min cron) is the real source; the code stays
 *  so it starts working if the provinces ever add CORS.
 *  Assumed core.js signatures (cross-check against the worker agent's exports):
 *  driveBcEventsUrl() / slimBcEvents(cfg, json);
 *  albertaMapIconsUrl(layer) / slimAbMapIcons(cfg, json, layer);
 *  ontarioMapIconsUrl(layer) / slimOnMapIcons(cfg, json, layer);
 *  qcWfsUrl(layer) / slimQcRoads(cfg, {crh, chantiers, evenements}). */
async function canLiveFallback(cfg, st) {
  const slot = { BC: 'bcRoads', AB: 'abRoads', QC: 'qcRoads', ON: 'onRoads' }[st];
  if (!slot) return;
  const done = evs => { state[slot] = { data: { events: evs }, mode: 'live', at: new Date().toISOString(), status: 'ok' }; };
  const fail = e => { state[slot].error = String(e?.message || e); };
  try {
    if (st === 'BC') {
      done(slimBcEvents(cfg, await getJson(driveBcEventsUrl(), 30000)).events);
    } else if (st === 'QC') {
      // All three WFS layers must succeed or the source throws (last good kept).
      const [crh, chantiers, evenements] = await Promise.all(['conditions_routieres', 'chantiers_mtmdet', 'evenements'].map(l => getJson(qcWfsUrl(l), 30000)));
      done(slimQcRoads(cfg, { crh, chantiers, evenements }).events);
    } else if (st === 'AB') {
      // Keyless only — never the keyed Developer API in the browser. Each layer on its own:
      // one failing must not drop the others.
      const parts = await Promise.allSettled(['Closures', 'Incidents', 'Construction'].map(layer => getJson(albertaMapIconsUrl(layer), 30000).then(j => slimAbMapIcons(cfg, j, layer))));
      const evs = parts.flatMap(p => p.status === 'fulfilled' ? p.value.events : []);
      if (parts.some(p => p.status === 'fulfilled')) done(evs);
      else throw new Error(parts.map(p => String(p.reason?.message || p.reason)).join('; '));
    } else if (st === 'ON') {
      // Keyless only — never the keyed Developer API in the browser. Each layer on its own:
      // one failing must not drop the others.
      const parts = await Promise.allSettled(['Closures', 'Incidents', 'ConstructionClosures'].map(layer => getJson(ontarioMapIconsUrl(layer), 30000).then(j => slimOnMapIcons(cfg, j, layer))));
      const evs = parts.flatMap(p => p.status === 'fulfilled' ? p.value.events : []);
      if (parts.some(p => p.status === 'fulfilled')) done(evs);
      else throw new Error(parts.map(p => String(p.reason?.message || p.reason)).join('; '));
    }
  } catch (e) { fail(e); }
}

/** Last resort: fetch upstream directly, only for sources with no fresh copy. */
async function loadLiveFallback() {
  const cfg = state.cfg; const jobs = []; const g = wxGroupOf(resort());
  // Only the open resort's weather group, and only the open resort's NWS alerts: one visitor never fans out to every resort.
  if (!wxFresh(g)) { const gc = wxGroupCfg(cfg, g); jobs.push(getJson(openMeteoUrl(gc)).then(j => { const d = splitOpenMeteo(gc, j); if (!Object.keys(d).length) throw new Error('empty'); takeWx(g, d, new Date().toISOString(), 'live', 'ok'); })
    .catch(e => { state.wx.error = String(e.message || e); })); }
  const rr = resort().region;
  // The slot whose freshness gates the road fallback. RK resolves per state; an RK resort
  // with no known state gets null and skips the block entirely (roads stay unavailable).
  // Same for PNW.
  const roadSlotName = rr === 'UT' ? 'utahRoads' : rr === 'CA' ? 'caRoads' : rr === 'NE' ? 'neRoads'
    : rr === 'RK' ? ({ WY: 'wyRoads', MT: 'mtRoads', ID: 'idRoads', NM: 'nmRoads' })[rkState(resort())] || null
    : rr === 'PNW' ? ({ WA: 'waRoads', OR: 'orRoads', AK: 'akRoads' })[pnwState(resort())] || null
    : rr === 'CAN' ? ({ BC: 'bcRoads', AB: 'abRoads', QC: 'qcRoads', ON: 'onRoads' })[canState(resort())] || null : 'roads';
  if (roadSlotName && isStale(roadSlotName)) {
    if (rr === 'UT') jobs.push(getJson(utahCarsUrl(cfg), 30000)
      .then(j => { state.utahRoads = { data: { events: slimUtahEvents(cfg, j), cameras: [], passes: [] }, mode: 'live', at: new Date().toISOString(), status: 'ok' }; })
      .catch(e => { state.utahRoads.error = String(e.message || e); }));
    else if (rr === 'CA') jobs.push(Promise.all(CA_DISTRICTS.flatMap(d => [getJson(caRoadsUrl(d, 'cc'), 30000), getJson(caRoadsUrl(d, 'lcs'), 30000)]))
      .then(all => { const cc = [], lcs = []; all.forEach((j, i) => (i % 2 === 0 ? cc : lcs).push(...(j.data || []))); state.caRoads = { data: { events: slimCaEvents(cfg, { cc, lcs }) }, mode: 'live', at: new Date().toISOString(), status: 'ok' }; })
      .catch(e => { state.caRoads.error = String(e.message || e); }));
    else if (rr === 'NE') jobs.push((async () => {
      // Each feed on its own: one failing must not drop the other two. The NY winter file
      // (18 MB) is skipped here — closures + incidents only; the worker copy carries winter.
      const parts = await Promise.allSettled([
        Promise.all([getText(c2cUrl('incidentData'), 30000), getText(c2cUrl('laneClosureData'), 30000)]).then(([i, l]) => slimNeEvents(cfg, i, l)),
        Promise.all([getJson(ny511Url('closures'), 30000), getJson(ny511Url('incidents'), 30000)]).then(([c, i]) => slimNyEvents(cfg, { closures: c, winter: { features: [] }, incidents: i })),
        getText(massdotUrl(), 30000).then(x => slimMaEvents(cfg, x))
      ]);
      const evs = parts.flatMap(p => p.status === 'fulfilled' ? p.value : []);
      if (parts.some(p => p.status === 'fulfilled')) state.neRoads = { data: { events: evs }, mode: 'live', at: new Date().toISOString(), status: 'ok' };
      else state.neRoads.error = parts.map(p => String(p.reason?.message || p.reason)).join('; ');
    })());
    else if (rr === 'RK') jobs.push(rkLiveFallback(cfg, rkState(resort())));
    else if (rr === 'PNW') jobs.push(pnwLiveFallback(cfg, pnwState(resort())));
    else if (rr === 'CAN') jobs.push(canLiveFallback(cfg, canState(resort())));
    else jobs.push(Promise.all(EVENT_CLASSES.map(c => getJson(carsUrl(cfg, c), 30000).then(j => slimEvents(cfg, c, j))))
      .then(all => { state.roads = { data: all.flat(), mode: 'live', at: new Date().toISOString(), status: 'ok' }; })
      .catch(e => { state.roads.error = String(e.message || e); }));
  }
  if (isStale('alerts') || !state.alerts.data?.[resort().id]) jobs.push(Promise.all([resort()].map(r => getJson(nwsUrl(cfg, r)).then(j => [r.id, slimAlerts(j)])))
    .then(all => { state.alerts = { data: { ...(state.alerts.data || {}), ...Object.fromEntries(all) }, mode: state.alerts.data ? state.alerts.mode : 'live', at: state.alerts.at || new Date().toISOString(), status: 'ok' }; })
    .catch(e => { state.alerts.error = String(e.message || e); }));
  await Promise.all(jobs);
}

async function refresh() {
  if (state.refreshing) return;
  state.refreshing = true; $('#btn-refresh').classList.add('spin');
  try { await Promise.allSettled([loadServer(), loadCams(), loadWxGroups([wxGroupOf(resort())])]); await loadLiveFallback(); loadWxGroups(otherWxGroups()); state.lastLive = Date.now(); if (Object.values(state.routes).some(x => x.status === 'fail')) { for (const k in state.routes) if (state.routes[k].status === 'fail') delete state.routes[k]; routeAll(); } } finally { state.refreshing = false; $('#btn-refresh').classList.remove('spin'); renderAll(); }
}

/* ---------- Derived ---------- */

function daysFor(r) { const w = state.wx.data?.[r.id]; try { return w ? dailyRows(w, r) : null; } catch { return null; } }
/** Resort report: the dashboard's own feed (intel.json) or, for resorts marked intelFrom:'catalog', the same
 *  lift/terrain/snow report the catalog already fetches hourly (api/catalog-conditions.json) — one integration per resort. */
function intelFor(r) {
  const own = state.intel.data[r.id]; if (own || r.intelFrom !== 'catalog') return own || null;
  const c = catalogReport(r.id); if (!c) return null;
  const ac = c.acres;
  const terrain = c.basis === 'trails' ? (c.pct != null ? { pct: c.pct } : null) : (ac?.total ? { openAcres: ac.open, totalAcres: ac.total, pct: c.pct } : null);
  return { ok: true, viaCatalog: true, source: c.source, asOf: c.at, snowAsOf: c.snowAt, fetchedAt: c.fetchedAt, status: c.status, note: null,
    lifts: c.lifts, trails: c.trails, terrain,
    hours: c.hours || null, baseCm: c.baseCm ?? null, surface: null,
    snow: { h24: c.s24Cm ?? null, h48: c.s48Cm ?? null, d7: c.s7dCm ?? null, season: c.seasonCm ?? null } };
}
/** A catalog-fed resort that publishes no machine-readable report (never guessed). */
const noFeed = r => r.intelFrom === 'catalog' && !!catalogResort(r.id) && !catalogResort(r.id).report;
const intelNa = r => noFeed(r) ? t('intel_nofeed') : t('intel_unavailable');
const ctxMemo = new Map();
/** Dynamic route context for a resort: synthetic segments/legs, matched events and picked cameras. */
function ctxFor(r) {
  const rs = state.routes[r.id];
  if (!rs || rs.status !== 'ok') return null;
  const ut = r.region === 'UT'; const ca = r.region === 'CA'; const ne = r.region === 'NE'; const rk = r.region === 'RK'; const pnw = r.region === 'PNW'; const can = r.region === 'CAN';
  const rkSlotData = rk ? rkSlot(r)?.data : null;
  const pnwSlotData = pnw ? pnwSlot(r)?.data : null;
  const canSlotData = can ? canSlot(r)?.data : null;
  const evData = ut ? (state.utahRoads.data?.events || []) : ca ? (state.caRoads.data?.events || []) : ne ? (state.neRoads.data?.events || []) : rk ? (rkSlotData?.events || []) : pnw ? (pnwSlotData?.events || []) : can ? (canSlotData?.events || []) : (state.roads.data || []);
  // Cameras: the resort state's own feed when the worker copy carries them (UDOT pattern),
  // otherwise the statewide CDOT list — proximity-filtered by selectCameras, so a Rockies
  // route only ever picks up cameras actually near it (e.g. on a Colorado start leg).
  const camData = ut ? (state.utahRoads.data?.cameras || null) : rk ? (rkSlotData?.cameras || state.camsAll) : state.camsAll;
  const key = `${rs.key}|${ut ? state.utahRoads.at : ca ? state.caRoads.at : ne ? state.neRoads.at : rk ? (rkSlot(r)?.at || null) : pnw ? (pnwSlot(r)?.at || null) : can ? (canSlot(r)?.at || null) : state.roads.at}|${camData ? camData.length : 0}`;
  if (ctxMemo.get(r.id)?.key === key) return ctxMemo.get(r.id);
  const route = rs.route;
  const dyn = routeSegments(route, evData, undefined, r.region);
  const cams = camData ? selectCameras(route, camData, { max: 15, maxDist: 1500 }) : null;
  // Does the route leave the home state after entering it (e.g. Fort Collins → Steamboat via Wyoming)?
  const e = Math.max(0, route.coEntry);
  const leaves = route.coEntry >= 0 && route.pts.slice(e).some(p => !inCO(p));
  const ue = Math.max(0, route.utEntry);
  const leavesUt = route.utEntry >= 0 && route.pts.slice(ue).some(p => !inUT(p));
  const rke = Math.max(0, route.rkEntry);
  const leavesRk = rk && route.rkEntry >= 0 && route.pts.slice(rke).some(p => !inRK(p));
  const pnwe = Math.max(0, route.pnwEntry);
  const leavesPnw = pnw && route.pnwEntry >= 0 && route.pts.slice(pnwe).some(p => !inPNW(p));
  const cane = Math.max(0, route.canEntry);
  const leavesCan = can && route.canEntry >= 0 && route.pts.slice(cane).some(p => !inCAN(p));
  const c = { key, route, ...dyn, cams, leaves, leavesUt, leavesRk, leavesPnw, leavesCan, camState: !!(ut || (rk && rkSlotData?.cameras)) };
  ctxMemo.set(r.id, c);
  return c;
}
function verdict(r) {
  const c = ctxFor(r);
  const cfg = c ? { ...state.cfg, segments: { ...state.cfg.segments, ...c.segments } } : state.cfg;
  const evs = roadsEvents(r);
  return verdictFor(cfg, c ? { ...r, route: c.legs } : r, {
    roads: evs ? { ok: true, events: c ? c.events : evs, chainKnown: chainKnownFor(r) } : { ok: false },
    alerts: state.alerts.data && state.alerts.data[r.id] ? { ok: true, list: state.alerts.data[r.id] } : { ok: false },
    days: daysFor(r), intel: intelFor(r)
  });
}
function nowRow(r, point = 'base') {
  const w = state.wx.data?.[r.id]; if (!w) return null;
  const rows = hourlyRows(w[point], r); const k = resortNowKey();
  return rows.find(x => x.time >= k) || rows[0];
}

/* ---------- SVG charts ---------- */

function barChart(vals, labels, { h = 90, color = '#5b8db8', unit = '', fmtV = v => v.toFixed(1), barW = 26, gap = 6, labelEvery = 1, hi = null } = {}) {
  const max = Math.max(0.0001, ...vals.map(v => v ?? 0));
  const W = vals.length * (barW + gap);
  const top = 16, bot = 18, ch = h - top - bot;
  const bars = vals.map((v, i) => {
    const x = i * (barW + gap); const bh = v ? Math.max(2, v / max * ch) : 0; const y = top + ch - bh;
    const show = v && v >= max * 0.15;
    return `<rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="3" fill="${hi && hi(i) ? '#14283F' : color}"/>`
      + (show ? `<text x="${x + barW / 2}" y="${y - 4}" text-anchor="middle" class="cv">${esc(fmtV(v))}</text>` : '')
      + (i % labelEvery === 0 ? `<text x="${x + barW / 2}" y="${h - 4}" text-anchor="middle" class="cl">${esc(labels[i])}</text>` : '');
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${h}" width="${W}" height="${h}" role="img">${bars}<line x1="0" x2="${W}" y1="${top + ch}" y2="${top + ch}" class="axis"/></svg>`;
}

function hourlyChart(rows) {
  const n = rows.length, bw = 9, gap = 3, W = n * (bw + gap), h = 150, top = 18, bot = 20, ch = h - top - bot;
  const sv = rows.map(r => snowVal(r.snowModel) || 0);
  const tv = rows.map(r => r.t == null ? null : (U() === 'imperial' ? r.t * 9 / 5 + 32 : r.t));
  const smax = Math.max(0.2, ...sv);
  const tt = tv.filter(v => v != null); const tmin = Math.min(...tt), tmax = Math.max(...tt), tr = Math.max(1, tmax - tmin);
  const ty = v => top + 6 + (1 - (v - tmin) / tr) * (ch - 12);
  let s = '';
  rows.forEach((r, i) => {
    const x = i * (bw + gap); const bh = sv[i] ? Math.max(2, sv[i] / smax * ch * 0.85) : 0;
    if (bh) s += `<rect x="${x}" y="${top + ch - bh}" width="${bw}" height="${bh}" rx="2" fill="#5b8db8"/>`;
    if (r.time.slice(11, 13) % 6 === 0) s += `<text x="${x + bw / 2}" y="${h - 5}" text-anchor="middle" class="cl">${esc(r.time.slice(11, 13) === '00' ? dayLabel(r.time.slice(0, 10)) : hourLabel(r.time))}</text><line x1="${x + bw / 2}" x2="${x + bw / 2}" y1="${top}" y2="${top + ch}" class="grid"/>`;
  });
  const pts = tv.map((v, i) => v == null ? null : `${i * (bw + gap) + bw / 2},${ty(v).toFixed(1)}`).filter(Boolean).join(' ');
  s += `<polyline points="${pts}" fill="none" stroke="#F28C38" stroke-width="2"/>`;
  const iMax = tv.indexOf(tmax), iMin = tv.indexOf(tmin);
  for (const i of [iMax, iMin]) s += `<text x="${i * (bw + gap) + bw / 2}" y="${ty(tv[i]) - 5}" text-anchor="middle" class="ct">${Math.round(tv[i])}°</text>`;
  const iS = sv.indexOf(Math.max(...sv));
  if (sv[iS] > 0) s += `<text x="${iS * (bw + gap) + bw / 2}" y="${top + ch - sv[iS] / smax * ch * 0.85 - 4}" text-anchor="middle" class="cv">${sv[iS].toFixed(1)}${snowUnit()}/h</text>`;
  return `<svg class="chart" viewBox="-16 0 ${W + 32} ${h}" width="${W + 32}" height="${h}" role="img">${s}<line x1="0" x2="${W}" y1="${top + ch}" y2="${top + ch}" class="axis"/></svg>`;
}

const meter = (open, total) => {
  if (open == null || !total) return `<div class="meter"><span style="width:0"></span></div>`;
  return `<div class="meter"><span style="width:${Math.min(100, open / total * 100).toFixed(1)}%"></span></div>`;
};

/* ---------- Render ---------- */

const PILL = { go: 'pass', caution: 'watch', nogo: 'fail', unknown: 'unk', info: 'info' };

// Mark the current language in every language menu (checkmark + aria-current).
// Called from renderChrome, so the marks follow every language change.
function syncLangMenu() {
  document.querySelectorAll('.lang-menu [data-lang]').forEach(b => {
    const on = b.dataset.lang === state.lang;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  });
}

function renderChrome() {
  document.documentElement.lang = ({ en: 'en', zh: 'zh-CN', es: 'es' }[state.lang] ?? 'en');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.title = state.view === 'dash' && state.cfg ? `Follow the Powder · ${t('q_dyn', L(resort().name))}` : 'Follow the Powder';
  $$('#get-h').textContent = `🚗 ${t('get_h')}`;
  // Language dropdown trigger shows the CURRENT language (lang_self), not the next one.
  $('#btn-lang').textContent = t('lang_self');
  const ml = $('#m-lang'); if (ml) ml.textContent = t('lang_self');
  syncLangMenu();
  $('#btn-units').textContent = U() === 'imperial' ? '°F · in' : '°C · cm';
  const mu = $('#m-units'); if (mu) mu.textContent = U() === 'imperial' ? '°F · in' : '°C · cm';
  const items = [['verdict', 'nav_verdict'], ['intel', 'nav_intel'], ['outlook', 'nav_outlook'], ['weather', 'nav_weather'], ['roads', 'nav_roads'], ['wear', 'nav_wear'], ['resorts', 'nav_resorts'], ['pack', 'nav_pack']];
  if (state.cfg?.shop?.enabled) items.push(['shop', 'nav_shop']);
  $('#nav').innerHTML = items.map(([id, k]) => `<a href="#${id}">${esc(t(k))}</a>`).join('');
  const BN = [['hero', '🎯', 'nav_verdict'], ['intel', '🏔️', 'nav_intel'], ['weather', '❄️', 'nav_weather'], ['roads', '🚗', 'nav_roads'], ['wear', '🧥', 'nav_wear']];
  $$('#bnav').innerHTML = BN.map(([id, ic, k]) => `<a href="#${id}"><i aria-hidden="true">${ic}</i><span>${esc(t(k))}</span></a>`).join('');
}

function reasonText(x) {
  const u = U(); const ev = x.ev ? (x.ev.tooltip || x.ev.title) : '';
  // WYDOT chain levels arrive as event text ("Level 1" / "Level 2", or the raw CL1/CL2
  // codes): render them in WYDOT's words, never as Caltrans R-0..R-3 or Colorado Code 15/16.
  // chainLevel() in core.js only sets the level (caution); the wording lives here, in the
  // event data itself — no other region's chain event contains "Level 1/2" or "CL1/CL2".
  if (x.kind === 'chain' && /level [12]\b|CL[12]/i.test(ev)) return t('r_chain_wy', ev.replace(/\bCL([12])\b/gi, 'Level $1'));
  // WSDOT / ODOT chain wording arrives as event text ("Traction Tires Advised", "Carry
  // Chains or Traction Tires", ...): render it in the state's own words, never as Caltrans
  // R-0..R-3 or Colorado Code 15/16. Gated on the event source, not the wording — CO/CA
  // chain titles must not fall through to this branch.
  if (x.kind === 'chain' && (x.ev?.src === 'wa' || x.ev?.src === 'or')) return t('r_chain_pnw', ev);
  switch (x.key) {
    case 'r_heavy_snow': case 'r_heavy_snow_co': case 'r_snow_ok': return t(x.key, fmt.snow(x.val, u));
    case 'r_wind': case 'r_wind_ok': return t(x.key, fmt.wind(x.val, u));
    case 'r_cold': return t(x.key, fmt.temp(x.val, u));
    case 'r_vis_low': case 'r_vis_some': case 'r_vis_ok': return t(x.key, fmt.vis(x.val, u));
    case 'r_nws': return t(x.key, x.alert.event);
    case 'r_resort_closed': return t(x.key, x.note ? ` · ${x.note}` : '');
    case 'r_limited': { const pc = intelFor(resort())?.terrain?.pct; const lv = x.val.total != null ? `${x.val.open}/${x.val.total}` : `${x.val.open}`; return pc != null ? t('r_limited_t', lv, `${pc}%`) : t(x.key, lv); }
    case 'r_lifts_ok': return t(x.key, x.val.total != null ? `${x.val.open}/${x.val.total}` : `${x.val.open}`);
    default: return t(x.key, ev) + (x.ev?.oppDir ? ` (${t('opp_dir')})` : '');
  }
}

/** Plain-language recommendation, derived only from data on the page (resort report + the existing verdict). */
function recommend(r, v, i) { return recommendFrom(i, v.level); }
const SEV = { nogo: 0, caution: 1, unknown: 2, info: 3, go: 4 };
const GROUP = { resort: 'mountain', chain: 'road', closure: 'road', incident: 'road', conditions: 'road', roads: 'road', nws: 'weather', snow: 'weather', wind: 'weather', cold: 'weather', vis: 'weather', weather: 'weather' };
function srcOf(x, r) {
  if (x.kind === 'resort') return intelFor(r)?.source?.name || r.short;
  if (GROUP[x.kind] === 'road') {
    const es = x.ev?.src; // Northeast events carry their feed origin ('ne' | 'ny' | 'ma'); Rockies events may carry theirs ('wy' | 'mt' | 'id' | 'nm')
    if (es === 'ny') return t('src_511ny');
    if (es === 'ma') return t('src_massdot');
    if (es === 'ne') return t('src_tristate');
    if (es === 'wy') return t('src_wy');
    if (es === 'mt') return t('src_mt');
    if (es === 'id') return t('src_id');
    if (es === 'nm') return t('src_nm');
    if (es === 'wa') return t('src_wa');
    if (es === 'or') return t('src_or');
    if (es === 'ak') return t('src_ak');
    if (es === 'bc') return t('src_bc');
    if (es === 'ab') return t('src_ab');
    if (es === 'qc') return t('src_qc');
    if (es === 'on') return t('src_on');
    if (r.region === 'RK') { const m = rkMeta(r); return m ? t(m.src) : t('src_rk'); }
    if (r.region === 'PNW') { const m = pnwMeta(r); return m ? t(m.src) : t('src_pnw'); }
    if (r.region === 'CAN') { const m = canMeta(r); return m ? t(m.src) : t('src_can'); }
    return r.region === 'UT' ? t('src_udot') : r.region === 'CA' ? t('src_caltrans') : r.region === 'NE' ? t('src_ne') : t('src_cdot');
  }
  return x.kind === 'nws' ? t('src_nws') : t('src_om');
}
/* ---------- Shared resort-page components (full dashboards + basic catalog pages, via ctx.ui) ---------- */
const sevPill = lv => `<span class="pill-s p-${PILL[lv]}">${esc(t('sev_' + lv))}</span>`;
const UI = {
  today: () => new Intl.DateTimeFormat(locale(), { timeZone: tz(), weekday: 'long', month: 'short', day: 'numeric' }).format(new Date()),
  /** Recommendation banner: rec from recommendFrom(), up to 3 reason strings (serious/caution only), basis line. */
  rec: (rec, why, basis) => `<div class="rec rec-${rec.cls}"><div class="rec-main"><span class="rec-dot" aria-hidden="true"></span><b>${esc(t(rec.key))}</b></div>
    ${why.length && rec.cls !== 'go' ? `<ul class="rec-why">${why.slice(0, 3).map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    <p class="rec-basis">${esc(UI.today())} · ${esc(basis)}</p></div>`,
  tile: (ic, val, label, sub = '', naTxt = t('unavailable_short')) => `<div class="tile"><span class="ti">${ic}</span>${val != null ? `<b>${val}</b>` : `<b class="nr">${esc(naTxt)}</b>`}<span>${esc(label)}</span>${sub ? `<small class="dnote">${sub}</small>` : ''}</div>`,
  grow: (label, val, cls = '', note = '') => `<li class="grow"><span class="gk">${esc(label)}</span><span class="gv${cls ? ` g-${cls}` : ''}">${val}${note ? `<small>${note}</small>` : ''}</span></li>`,
  /** "What you should know before heading out". groups = [{g:'mountain'|'road'|'weather', items:[{level, text, src, det}], empty, note}] */
  know: (groups, extra = '', checkedAt = '') => `<h2 class="know-h">${esc(t('know_h'))}</h2>${groups.map(({ g, items, empty, note }) => {
    const l = [...items].sort((a, b) => SEV[a.level] - SEV[b.level]);
    const issues = l.filter(x => x.level !== 'go'), ok = l.filter(x => x.level === 'go');
    const srcs = [...new Set(l.map(x => x.src).filter(Boolean))].join(' · ');
    const row = x => `<li class="rrow">${sevPill(x.level)}${x.det ? `<details><summary>${esc(x.text)} <small class="rsrc">${esc(x.src || '')}</small></summary><p>${x.det}</p></details>` : `<span>${esc(x.text)} <small class="rsrc">${esc(x.src || '')}</small></span>`}</li>`;
    const checks = ok.length ? `<li class="rrow rok">${sevPill('go')}<span><b>${esc(t('checked_h'))}${checkedAt ? ` · ${esc(checkedAt)}` : ''}:</b> ${ok.map(x => esc(x.text)).join(' · ')} <small class="rsrc">${esc([...new Set(ok.map(x => x.src).filter(Boolean))].join(' · '))}</small></span></li>` : '';
    const none = !l.length ? `<li class="rrow">${sevPill('unknown')}<span>${esc(empty || t('unavailable'))}</span></li>` : '';
    return `<div class="kgrp"><h3>${esc(t('grp_' + g))}${srcs ? ` <small class="muted">· ${esc(srcs)}</small>` : ''}</h3><ul class="rlist">${issues.map(row).join('')}${checks}${none}</ul>${note ? `<p class="small muted">${esc(note)}</p>` : ''}</div>`;
  }).join('')}${extra}`
};
/** CDOT checks along a route (any resort, e.g. a basic Colorado page): same matching and levels as the full dashboards. */
function roadCheck(r, route) {
  const evs = roadsEvents(r);
  if (!evs || !route) return null;
  const dyn = routeSegments(route, evs, undefined, r.region);
  const cfg = { ...state.cfg, segments: { ...state.cfg.segments, ...dyn.segments } };
  const v = verdictFor(cfg, { ...r, route: dyn.legs }, { roads: { ok: true, events: dyn.events, chainKnown: chainKnownFor(r) }, alerts: { ok: true, list: [] }, days: null });
  const segN = id => { const sg = dyn.segments[id]; return sg ? `${sg.key} · ${km(sg.km * 1000)}` : id; };
  return { at: roadsSlot(r).at, reasons: v.reasons.filter(x => GROUP[x.kind] === 'road').map(x => ({ ...x, text: reasonText(x), segLabel: x.seg ? segN(x.seg) : '' })) };
}
/** Small transient message (used by the share copy-link fallback). */
function showToast(msg) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg; el.classList.add('show');
  clearTimeout(showToast._t); showToast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

/** Share text for a dashboard: resort name + today's numbers + verdict. */
function dashShareText(r, i, v, u) {
  const name = L(r.name);
  if (!i?.ok) return `${name} on Follow the Powder — today's snow, terrain, and what to wear.`;
  const parts = [];
  if (i.snow?.h24 != null) parts.push(`${fmt.snow(i.snow.h24, u)} new snow`);
  if (i.baseCm != null) parts.push(`${fmt.snow(i.baseCm, u)} base`);
  if (i.terrain?.pct != null) parts.push(`${i.terrain.pct}% terrain`);
  const level = { go: 'GO', caution: 'CAUTION', nogo: 'NO-GO' }[v.level] || '';
  return parts.length ? `${name}: ${parts.join(', ')}. ${level} today — Follow the Powder` : `${name} on Follow the Powder — today's snow, terrain, and what to wear.`;
}

/** Favorite star next to the dashboard resort name (mirrors the basic view). */
function renderDashFav() {
  const b = $('#dash-fav'); if (!b) return;
  const f = favs().includes(state.resort);
  b.dataset.fav = state.resort;
  b.classList.toggle('on', f);
  b.setAttribute('aria-pressed', String(f));
  b.textContent = f ? '★' : '☆';
  const label = f ? 'Remove from favorites' : 'Add to favorites';
  b.setAttribute('aria-label', label); b.title = label;
}

function renderVerdict() {
  const r = resort(); const v = verdict(r); const u = U();
  const i = intelFor(r); const days = daysFor(r); const now = nowRow(r, 'base');
  const rec = recommend(r, v, i);
  $$('#dash-q').textContent = t('q_dyn', L(r.name));
  renderDashFav();
  $$('#dash-share').innerHTML = shareRow(location.origin + resortUrl(r.id), dashShareText(r, i, v, u));
  const hero = $$('#hero'); if (r.photo?.src) hero.style.setProperty('--hero-img', `url('${new URL(r.photo.src, location.href).href}')`);
  $$('#hero-credit').innerHTML = r.photo ? `📷 ${esc(r.photo.credit)} · <a href="${esc(r.photo.page)}" target="_blank" rel="noopener">${esc(r.photo.license)}</a>` : '';
  const bad = [...v.reasons].filter(x => x.level === 'nogo' || x.level === 'caution').sort((a, b) => SEV[a.level] - SEV[b.level]);
  const when = i?.ok ? fmtTime([i.asOf, i.snowAsOf].filter(Boolean).sort((a, b) => ageMin(a) - ageMin(b))[0] || i.fetchedAt) : '';
  const basis = rec.key === 'rec_noreport' ? (noFeed(r) ? t('intel_nofeed') : t('rec_noreport_sub')) : t('rec_basis', `${t('rec_src_rep', `${i.source?.name || r.short}, ${when}`)}, ${t(r.region === 'UT' ? 'rec_src_rest_ut' : r.region === 'CA' ? 'rec_src_rest_ca' : r.region === 'NE' ? 'rec_src_rest_ne' : r.region === 'RK' ? (rkMeta(r)?.rest || 'rec_src_rest') : r.region === 'PNW' ? (pnwMeta(r)?.rest || 'rec_src_rest') : r.region === 'CAN' ? (canMeta(r)?.rest || 'rec_src_rest') : 'rec_src_rest')}`);
  $('#verdict').innerHTML = UI.rec(rec, bad.map(reasonText), basis);

  // A. Mountain conditions
  const rep = i?.ok;
  const newSnow = rep && i.snow?.h24 != null ? { v: fmt.snow(i.snow.h24, u), k: 'm_new_rep' } : { v: days ? fmt.snow(days[0].summit.snow, u) : null, k: 'm_new_fc' };
  const frac = o => o ? (o.total ? `${o.open}<small>/${o.total}</small>` : `${o.open}`) : null;
  const ter = i?.terrain;
  const runsTile = rep && i.trails ? UI.tile('⛷️', frac(i.trails), t('m_runs')) : '';
  $$('#mtn-now').innerHTML = `<h2 class="hp-h">🏔️ ${esc(t('mtn_h'))}</h2><div class="tiles ${runsTile ? 't6' : 't5'}">
      ${UI.tile('❄️', newSnow.v, t(newSnow.k))}
      ${UI.tile('🌡️', now ? fmt.temp(now.t, u) : null, t('m_temp'))}
      ${UI.tile('🚡', rep ? frac(i.lifts) : null, t('m_lifts'), rep && freshness('intel', r).cls === 'stale' ? esc(freshness('intel', r).text) : '')}
      ${runsTile}
      ${UI.tile('🗺️', rep && ter?.pct != null ? `${ter.pct}<small>%</small>` : null, t('m_terrain'), ter?.totalAcres ? esc(t('i_terrain_ac', ter.openAcres ?? '—', ter.totalAcres.toLocaleString(locale()))) : '')}
      ${UI.tile('📏', rep && i.baseCm != null ? fmt.snow(i.baseCm, u) : null, t('m_base'))}
    </div><p class="hp-src">${esc(rep ? t('m_src', i.source?.name || r.short, when, fmt.elev(r.baseElevM, u)) : t('m_src_fc'))}</p>`;

  // B. Getting there (start-location UI lives in #start, above this)
  const rs = state.routes[r.id]; const dm = driveMin(r);
  const dur = dm == null ? null : `${Math.floor(dm / 60)}h${String(dm % 60).padStart(2, '0')}`;
  const ut = r.region === 'UT';
  const ca = r.region === 'CA';
  const ne = r.region === 'NE';
  const rk = r.region === 'RK';
  const pnw = r.region === 'PNW';
  const can = r.region === 'CAN';
  const rkM = rk ? rkMeta(r) : null;
  const pnwM = pnw ? pnwMeta(r) : null;
  const canM = can ? canMeta(r) : null;
  const slot = roadsSlot(r);
  const roadsOk = ut ? !!state.utahRoads.data?.events : ca ? !!state.caRoads.data?.events : ne ? !!state.neRoads.data?.events : rk ? !!rkSlot(r)?.data?.events : pnw ? !!pnwSlot(r)?.data?.events : can ? !!canSlot(r)?.data?.events : !!state.roads.data;
  const cnt = kinds => roadCount(v.reasons, kinds, roadsOk);
  const ch0 = cnt(['chain']), cl = cnt(['closure']), inc = cnt(['incident', 'conditions']);
  // Utah feeds carry no chain data, and no Northeast feed reports chain / traction law at all:
  // no chain reason on the route means "not reported", not "none". Same for the Rockies outside
  // Wyoming: only WYDOT reports chain levels as data (CL1/CL2). Same for Alaska: no chain
  // data exists at all (WA/OR do report it, so their no-chain reason is a real "none").
  // Same for Canada: no province publishes a live chain level.
  const ch = ((ut || ne) && !v.reasons.some(x => x.kind === 'chain' && x.seg)) ? { cls: 'unknown', txt: t(ne ? 'g_chain_na_ne' : 'g_chain_na') }
    : (rk && rkState(r) !== 'WY' && !v.reasons.some(x => x.kind === 'chain' && x.seg)) ? { cls: 'unknown', txt: t(rkState(r) === 'MT' ? 'g_chain_na_mt' : 'g_chain_na_rk') }
    : (pnw && pnwState(r) === 'AK' && !v.reasons.some(x => x.kind === 'chain' && x.seg)) ? { cls: 'unknown', txt: t('g_chain_na_ak') }
    : (can && !v.reasons.some(x => x.kind === 'chain' && x.seg)) ? { cls: 'unknown', txt: t('g_chain_na_can') }
    : ch0;
  const traffic = ut
    ? `<a href="https://www.udottraffic.utah.gov/" target="_blank" rel="noopener">${esc(t('g_traffic_link_ut'))} ↗</a>`
    : ca
      ? `<a href="https://quickmap.dot.ca.gov/" target="_blank" rel="noopener">${esc(t('g_traffic_link_ca'))} ↗</a>`
      : ne
        // NY resorts drive from Albany / Burlington: 511NY is their road source.
        ? ((r.gateway === 'ALB' || r.gateway === 'BTV')
          ? `<a href="https://511ny.org/" target="_blank" rel="noopener">${esc(t('g_traffic_link_ny'))} ↗</a>`
          : `<a href="https://newengland511.org/" target="_blank" rel="noopener">${esc(t('g_traffic_link_ne'))} ↗</a>`)
        : rk && rkM
          ? `<a href="${rkM.url}" target="_blank" rel="noopener">${esc(t(rkM.traffic))} ↗</a>`
          : pnw && pnwM
            ? `<a href="${pnwM.url}" target="_blank" rel="noopener">${esc(t(pnwM.traffic))} ↗</a>`
          : can && canM
            ? `<a href="${canM.url}" target="_blank" rel="noopener">${esc(t(canM.traffic))} ↗</a>`
            : `<a href="https://www.cotrip.org/trip-planner" target="_blank" rel="noopener">${esc(t('g_traffic_link'))} ↗</a>`;
  $$('#getthere').innerHTML = `<ul class="glist">
      ${UI.grow(t('g_dist'), rs?.status === 'ok' ? esc(km(rs.route.distM)) : rs?.status === 'loading' ? `<span class="muted">${esc(t('route_loading'))}</span>` : '—')}
      ${UI.grow(t('g_time'), dur ? `~${esc(dur)}` : '—', '', esc(rs?.status === 'ok' ? t('g_time_note') : dur ? t('g_time_static', L((closestAirport(state.cfg, r) || state.cfg.trip.origin).name)) : ''))}
      ${UI.grow(t('g_traffic'), `<span class="muted">${esc(t('g_traffic_na'))}</span>`, '', traffic)}
      ${UI.grow(t('g_chain'), esc(ch.txt), ch.cls)}
      ${UI.grow(t('g_closure'), esc(cl.txt), cl.cls)}
      ${UI.grow(t('g_incident'), esc(inc.txt), inc.cls)}
    </ul><p class="hp-src">${esc(t(ut ? 'g_src_ut' : ca ? 'g_src_ca' : ne ? 'g_src_ne' : rk && rkM ? rkM.gSrc : pnw && pnwM ? pnwM.gSrc : can && canM ? canM.gSrc : 'g_src', roadsOk ? ago(slot.at) : t('unavailable')))} · <a href="#roads">${esc(t('g_more'))} ↓</a></p>`;
  renderParking(document.getElementById('parking'), r.id, t, new Date(), locale(), r.name);

  // What you should know before heading out: Mountain / Road / Weather
  // core.js verdictFor has no RK branch for its two fallbacks: with chainKnown false it emits
  // r_chain_unknown_ca ("...for California routes") for MT/ID/NM, and with no road data it emits
  // r_roads_unavailable ("check COtrip"). Rewrite both here for Rockies resorts only; the keys
  // r_chain_unknown_mt / r_chain_unknown_rk / r_roads_unavailable_rk exist in i18n.js so a
  // one-line core.js change can emit them directly later.
  const rkFallbackText = x => {
    if (r.region !== 'RK') return null;
    if (x.key === 'r_chain_unknown_ca' && rkState(r) !== 'WY') return t(rkState(r) === 'MT' ? 'r_chain_unknown_mt' : 'r_chain_unknown_rk');
    if (x.key === 'r_roads_unavailable') return t('r_roads_unavailable_rk');
    return null;
  };
  // Same story for the Pacific Northwest: core.js verdictFor has no PNW branch for its two
  // fallbacks — with chainKnown false it emits r_chain_unknown_ca ("...for California routes")
  // for Alaska, and with no road data it emits r_roads_unavailable ("check COtrip"). Rewrite
  // both here for PNW resorts only; the keys r_chain_unknown_ak / r_roads_unavailable_pnw
  // exist in i18n.js so a one-line core.js change can emit them directly later.
  const pnwFallbackText = x => {
    if (r.region !== 'PNW') return null;
    if (x.key === 'r_chain_unknown_ca' && pnwState(r) === 'AK') return t('r_chain_unknown_ak');
    if (x.key === 'r_roads_unavailable') return t('r_roads_unavailable_pnw');
    return null;
  };
  // Same story for Canada: core.js verdictFor has no CAN branch for its two fallbacks — with
  // chainKnown false it emits r_chain_unknown_ca ("...for California routes") for every province,
  // and with no road data it emits r_roads_unavailable ("check COtrip"). Rewrite both here for
  // Canada resorts only; the keys r_chain_unknown_can / r_roads_unavailable_can exist in i18n.js
  // so a one-line core.js change can emit them directly later.
  const canFallbackText = x => {
    if (r.region !== 'CAN') return null;
    if (x.key === 'r_chain_unknown_ca') return t('r_chain_unknown_can');
    if (x.key === 'r_roads_unavailable') return t('r_roads_unavailable_can');
    return null;
  };
  const item = x => ({ level: x.level, text: rkFallbackText(x) ?? pnwFallbackText(x) ?? canFallbackText(x) ?? reasonText(x), src: srcOf(x, r),
    det: [x.seg ? `<b>${esc(segName(r, x.seg))}</b>` : '', x.ev?.detail ? esc(wyHtmlDecode(x.ev.detail)) : '', x.alert?.headline ? esc(wyHtmlDecode(x.alert.headline)) : '', x.kind === 'resort' && x.note ? esc(x.note) : ''].filter(Boolean).join('<br>') });
  const groups = ['mountain', 'road', 'weather'].map(g => ({ g, items: v.reasons.filter(x => (GROUP[x.kind] || 'weather') === g).map(item),
    empty: g === 'mountain' ? intelNa(r) : t('unavailable'), note: g === 'weather' ? weatherNote() : '' }));
  $$('#why').innerHTML = UI.know(groups, v.reasons.some(x => x.kind === 'chain') ? `<details class="more"><summary>ⓘ ${esc(t('more_info'))}</summary><p class="small muted">${esc(t('traction_help'))}</p></details>` : '', when);
}
const weatherNote = () => t('vis_note');
/** Count CDOT reasons of some kinds on the route: main vs minor/other-direction. */
function roadCount(reasons, kinds, roadsOk) {
  const l = reasons.filter(x => kinds.includes(x.kind) && x.seg); const main = l.filter(x => x.level !== 'info');
  if (!roadsOk) return { cls: 'unknown', txt: t('g_roads_na') };
  if (!l.length) return { cls: 'go', txt: t('g_none') };
  const lv = main.some(x => x.level === 'nogo') ? 'nogo' : main.length ? 'caution' : 'info';
  return { cls: lv, txt: [main.length ? t('g_n', main.length) : '', l.length - main.length ? t('g_info', l.length - main.length) : ''].filter(Boolean).join(' · ') };
}

function renderResortCards() {
  const u = U();
  $('#resort-cards').innerHTML = state.cfg.resorts.map(r => {
    const v = verdict(r); const i = intelFor(r); const d = daysFor(r);
    const wk = d ? d.slice(0, 7).reduce((a, x) => a + (x.summit.snow || 0), 0) : null;
    const dm = driveMin(r);
    const today = d?.[0];
    return `<button type="button" class="rcard ${r.id === resort().id ? 'on' : ''}" data-resort="${r.id}" aria-pressed="${r.id === resort().id}">
      <span class="rphoto" style="background-image:url('${esc(r.photo?.src || '')}')">
        <span class="badge-v b-${v.level}">${esc(t(v.level))}</span>
        <span class="rname">${esc(r.short)}</span>
      </span>
      <span class="rbody">
        <span class="elev"><span><small>${esc(t('summit'))}</small><b>${today ? fmt.temp(today.summit.tMax, u) : '—'}</b></span><span><small>${esc(t('base'))}</small><b>${today ? fmt.temp(today.base.tMax, u) : '—'}</b></span></span>
        <span class="rstats">
          <span><i>🚡</i><b>${i?.ok && i.lifts ? (i.lifts.total != null ? `${i.lifts.open}/${i.lifts.total}` : `${i.lifts.open}`) : '—'}</b><small>${esc(t('lifts'))}</small></span>
          <span><i>❄️</i><b>${i?.ok && i.snow?.h24 != null ? fmt.snow(i.snow.h24, u) : '—'}</b><small>24h</small></span>
          <span><i>📈</i><b>${wk != null ? fmt.snow(wk, u) : '—'}</b><small>${esc(t('fcst_7'))}</small></span>
          <span><i>🚗</i><b>${dm == null ? '—' : `${Math.floor(dm / 60)}h${String(dm % 60).padStart(2, '0')}`}</b><small>${esc(t('drive'))}*</small></span>
        </span>
      </span>
    </button>`;
  }).join('');
}

function renderIntel() {
  const r = resort(); const i = intelFor(r); const u = U(); const el = $('#intel');
  const head = `<div class="sec-h"><h2>${esc(t('intel_h'))} · ${esc(r.short)}</h2><a class="small" href="${esc(r.links.report)}" target="_blank" rel="noopener">${esc(t('report'))} ↗</a>${badge('intel', r)}</div>`;
  if (!i || !i.ok) {
    el.innerHTML = `${head}<p class="muted">${esc(intelNa(r))}${i?.error ? ` <span class="small">(${esc(i.error)})</span>` : ''}</p>`;
    return;
  }
  const na = `<span class="na">${esc(t('unavailable_short'))}</span>`;
  const frac = o => o ? (o.total ? `${o.open}<small> / ${o.total}</small>` : `${o.open}`) : na;
  const status = i.status ? `<span class="pill-s p-${i.status === 'open' ? 'pass' : 'fail'}">${esc(t('status_' + i.status))}</span>` : na;
  const sn = i.snow || {};
  const snowTiles = [['p24', sn.h24], ['p48', sn.h48], ['p7', sn.d7], ['pseason', sn.season]].filter(([, v]) => v != null);
  const smax = Math.max(0.1, ...snowTiles.map(x => x[1]));
  const runsTile = i.trails ? `<div class="itile"><span class="il">⛷️ ${esc(t('runs'))}</span><b>${frac(i.trails)}</b>${i.trails?.total ? `${meter(i.trails.open, i.trails.total)}<span class="sub">${esc(t('i_runs', i.trails.open, i.trails.total))}</span>` : ''}</div>` : '';
  const src = `<a href="${esc(i.source?.url || r.links.report)}" target="_blank" rel="noopener">${esc(i.source?.name || r.short)}</a>`;
  const when = i.asOf ? t('as_of', fmtTime(i.asOf)) : t('checked', fmtTime(i.fetchedAt));
  const snowWhen = i.snowAsOf ? t('as_of', fmtTime(i.snowAsOf)) : when;
  const hrs = i.hours ? esc(`${i.hours.open}–${i.hours.close}`.replace(/:00/g, '').replace(/ ?([AP])\.?M\.?/gi, (m, a) => a.toLowerCase() + 'm')) : null;
  const ter = i.terrain;
  el.innerHTML = `${head}<p class="small muted isrc">${t('i_by', src, esc(when))}</p>
    <div class="igrid">
      <div class="itile"><span class="il">🚡 ${esc(t('lifts'))}</span><b>${frac(i.lifts)}</b>${i.lifts?.total ? `${meter(i.lifts.open, i.lifts.total)}<span class="sub">${esc(t('i_lifts', i.lifts.open, i.lifts.total))}</span>` : ''}</div>
      ${runsTile}
      <div class="itile"><span class="il">🗺️ ${esc(t('m_terrain'))}</span><b>${ter?.pct != null ? `${ter.pct}<small>%</small>` : na}</b>${ter?.pct != null ? meter(ter.pct, 100) : ''}${ter?.totalAcres ? `<span class="sub">${esc(t('i_terrain_ac', ter.openAcres ?? '—', ter.totalAcres.toLocaleString(locale())))}</span>` : ''}</div>
      <div class="itile"><span class="il">📏 ${esc(t('base_depth'))}</span><b>${i.baseCm != null ? esc(fmt.snow(i.baseCm, u)) : na}</b><span class="sub">${esc(t('source'))}: ${src}${i.surface ? ` · ${esc(t('surface'))}: ${esc(i.surface)}` : ''}</span></div>
      <div class="itile"><span class="il">📅 ${esc(t('i_season_h'))}</span><b class="sm">${status}</b>${i.note ? `<span class="sub">${esc(i.note)}</span>` : ''}</div>
      <div class="itile"><span class="il">🕘 ${esc(t('hours'))}</span><b class="sm">${hrs || na}</b>${hrs ? `<span class="sub">${esc(i.hours.scheduled ? t('hours_sched') : t('i_hours_today'))}</span>` : ''}</div>
    </div>
    ${snowTiles.length ? `<h3>${esc(t('snow_rep_h'))}</h3>
    <div class="sbars">${snowTiles.map(([k, v]) => `<div class="sbar"><div class="sb"><span style="height:${v ? Math.max(4, v / smax * 100) : 0}%"></span></div><b>${esc(fmt.snow(v, u))}</b><span>${esc(t(k))}</span></div>`).join('')}</div>` : ''}
    <p class="note">${t('snow_rep_note', src, esc(snowWhen))}</p>`;
}

function renderTickets() {
  const r = resort(); const tk = r.ticket; const el = $('#tickets');
  if (!el) return;
  if (!tk?.from) { el.innerHTML = ''; el.style.display = 'none'; return; }
  el.style.display = '';
  const price = ticketTxt(tk);
  const checked = tk.asOf ? t('tix_checked', new Intl.DateTimeFormat(locale(), { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(tk.asOf + 'T12:00:00'))) : '';
  el.innerHTML = `<div class="sec-h"><h2>🎟️ ${esc(t('tix_h'))} · ${esc(r.short)}</h2></div>
    <div class="tix"><b>${esc(t('tix_from', price))}</b><span class="muted">${esc(t('tix_adult'))}</span>
    ${tk.url ? `<a class="btn" href="${esc(tk.url)}" target="_blank" rel="noopener">${esc(t('tix_buy'))} ↗</a>` : ''}</div>
    <p class="note">${esc(t('tix_note'))}${checked ? ` ${esc(checked)}` : ''}</p>`;
}

/** "Did this help?" — one-tap feedback, stored in the ski-data Worker (KV). */
function renderFeedback() {
  const r = resort(); const el = $('#feedback');
  if (!el) return;
  const key = `fb:${r.id}`;
  if (LS.get(key, null)) { el.innerHTML = `<div class="sec-h"><h2>💬 ${esc(t('fb_q'))}</h2></div><p class="muted">${esc(t('fb_again'))}</p>`; return; }
  el.innerHTML = `<div class="sec-h"><h2>💬 ${esc(t('fb_q'))}</h2></div>
    <div class="fb-btns">
      <button type="button" class="btn" data-fb="yes">${esc(t('fb_yes'))}</button>
      <button type="button" class="btn" data-fb="no">${esc(t('fb_no'))}</button>
    </div>
    <div class="fb-note" hidden>
      <p class="muted">${esc(t('fb_thanks'))}</p>
      <label class="small muted">${esc(t('fb_note'))}</label>
      <textarea rows="2" maxlength="500" data-fb-comment></textarea>
      <button type="button" class="btn" data-fb-send>${esc(t('fb_send'))}</button>
    </div>`;
  const send = (helpful, comment) => {
    fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ helpful, resort: r.id, comment: comment || '', page: location.pathname }) }).catch(() => {});
  };
  el.querySelectorAll('[data-fb]').forEach(b => b.onclick = () => {
    LS.set(key, b.dataset.fb);
    send(b.dataset.fb, '');
    el.querySelector('.fb-note').hidden = false;
    el.querySelectorAll('[data-fb]').forEach(x => x.disabled = true);
  });
  el.querySelector('[data-fb-send]').onclick = () => {
    const c = el.querySelector('[data-fb-comment]').value.trim();
    if (c) send(LS.get(key, 'yes'), c);
    el.querySelector('.fb-note').innerHTML = `<p class="muted">${esc(t('fb_sent'))}</p>`;
  };
}

function renderOutlook() {
  const u = U();
  const cur = resort();
  // Open resort first, then the others whose forecast is loaded, snowiest next 5 days first; 3 rows shown (as before), the rest folded.
  const s5 = r => { const d = daysFor(r); return d ? d.slice(0, 5).reduce((a, x) => a + (x.summit.snow || 0), 0) : -1; };
  const list = [cur, ...state.cfg.resorts.filter(r => r.id !== cur.id && state.wx.data?.[r.id]).sort((a, b) => s5(b) - s5(a))];
  const rows = list.map(r => {
    const i = intelFor(r); const d = daysFor(r);
    if (!d) return `<div class="orow"><b>${esc(r.short)}</b><span class="muted">${esc(t('r_wx_unavailable'))}</span></div>`;
    const sv = d.map(x => snowVal(x.summit.snow) || 0);
    const lab = d.map(x => dayLabel(x.date, { weekday: 'narrow' }));
    const a = sv.slice(0, 5), b = sv.slice(5, 10);
    const sum = arr => arr.reduce((x, y) => x + y, 0);
    const f = v => `${v.toFixed(v >= 10 ? 0 : 1)}${snowUnit()}`;
    const mx = Math.max(...sv, 0.1);
    const mini = (arr, labs) => `<div class="mini" data-fc="snow_outlook">${arr.map((v, k) => `<span title="${f(v)}"><i style="height:${v ? Math.max(6, v / mx * 100) : 0}%"></i><em>${esc(labs[k])}</em></span>`).join('')}</div>`;
    return `<div class="orow" data-resort="${r.id}">
      <div class="oname"><b>${esc(r.short)}</b><span class="small muted">${esc(t('last24_rep'))}</span><b class="big">${i?.ok && i.snow?.h24 != null ? esc(fmt.snow(i.snow.h24, u)) : '—'}</b></div>
      <div class="oblk"><span class="small muted">${esc(t('next15'))} · <b>${f(sum(a))}</b></span>${mini(a, lab.slice(0, 5))}</div>
      <div class="oblk"><span class="small muted">${esc(t('next610'))} · <b>${f(sum(b))}</b></span>${mini(b, lab.slice(5, 10))}</div>
    </div>`;
  });
  const more = rows.length > 3 ? `<details class="more omore"><summary>${esc(t('show_all'))} (${rows.length})</summary>${rows.slice(3).join('')}</details>` : '';
  const upd = state.wx.at ? ` · ${esc(t('b_forecast', ago(state.wx.at)))}` : '';
  $('#outlook').innerHTML = `<h2>${esc(t('outlook_h'))}</h2>${rows.slice(0, 3).join('')}${more}<p class="note">${esc(t('outlook_src'))}${upd}</p>`;
}

function segCtl(name, opts, cur) {
  return `<div class="seg-ctl" data-ctl="${name}">${opts.map(([v, label]) => `<button type="button" data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${esc(label)}</button>`).join('')}</div>`;
}

function renderWeather() {
  const r = resort(); const u = U(); const el = $('#weather');
  const wx = state.wx.data?.[r.id];
  if (!wx) { el.innerHTML = `<h2>${esc(t('weather_h'))}</h2><p class="muted">${esc(t('r_wx_unavailable'))}</p>`; return; }
  const days = dailyRows(wx, r);
  const rows = hourlyRows(state.point === 'base' ? wx.base : wx.summit, r);
  const k = resortNowKey(); let s0 = rows.findIndex(x => x.time >= k); if (s0 < 0) s0 = 0;
  const hs = rows.slice(s0, s0 + 48);
  const sv = days.map(d => snowVal(d.summit.snow) || 0);
  const elev = state.point === 'base' ? fmt.elev(r.baseElevM, u) : fmt.elev(r.summitElevM, u);
  el.innerHTML = `<div class="sec-h"><h2>${esc(t('weather_h'))} · ${esc(r.short)}</h2>${badge('wx')}</div>
    <div class="row-sb"><h3>${esc(t('hourly_chart'))} · ${esc(elev)}</h3>${segCtl('point', [['summit', t('summit')], ['base', t('base')]], state.point)}</div>
    <div class="legend"><span class="lg-s"></span>${esc(t('legend_snow'))} <span class="lg-t"></span>${esc(t('legend_temp'))}</div>
    <div class="scroll" data-fc="hourly">${hourlyChart(hs)}</div>
    <h3>${esc(t('daily_chart'))}</h3>
    <div class="scroll" data-fc="daily">${barChart(sv, days.map(d => dayLabel(d.date, { weekday: 'short' })), { h: 110, barW: 34, gap: 8, fmtV: v => v.toFixed(v >= 10 ? 0 : 1) + snowUnit(), hi: i => i === 0 })}</div>
    <div class="scroll" data-fc="daily"><div class="dchips">${days.map(d => `<div class="dchip"><b>${esc(dayLabel(d.date, { weekday: 'short' }))}</b><span>${weatherEmoji(d.code)}</span><span>${fmt.temp(d.summit.tMax, u)}</span><span class="muted">${fmt.temp(d.summit.tMin, u)}</span><span title="${esc(t('ratio'))}">${fmt.ratio(d.ratio)}</span><span class="muted" title="${esc(t('snowline'))}">⛰ ${fmt.elevRange(d.snowLineMin, d.snowLineMax, u)}</span></div>`).join('')}</div></div>
    <details class="more"><summary>ⓘ ${esc(t('more_info'))}</summary><p class="small muted">${esc(t('ratio_note'))}</p></details>`;
}

function ago(at) {
  const m = ageMin(at);
  if (!isFinite(m)) return '—';
  if (m < 1.5) return t('just_now');
  if (m < 90) return t('ago_min', Math.round(m));
  if (m < 48 * 60) return t('ago_h', Math.round(m / 60));
  return t('ago_d', Math.round(m / 1440));
}
function localParts(d) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const g = k => p.find(x => x.type === k)?.value;
  return { day: `${g('year')}-${g('month')}-${g('day')}`, min: Number(g('hour')) * 60 + Number(g('minute')) };
}
/** Freshness of one section: cls ok | stale | na, plus a label (live / forecast / resort report / cached Xh ago / unavailable). */
function freshness(kind, r) {
  if (kind === 'intel') {
    const i = r && intelFor(r);
    if (!i || !i.ok) return { cls: 'na', text: t('b_na') };
    const at = i.fetchedAt || state.intel.at, m = ageMin(at), now = localParts(new Date());
    const opHours = now.min >= 7 * 60 && now.min <= 16 * 60 + 30;
    const prevDay = isFinite(m) && localParts(new Date(Date.now() - m * 60000)).day !== now.day && now.min >= 6 * 60; // yesterday's report, after 6 AM local
    const stale = i.stale || (opHours && m > LIMIT.intel) || prevDay;
    return { cls: stale ? 'stale' : 'ok', text: stale ? t('b_cached', ago(at)) : t('b_report', ago(at)) };
  }
  if (kind === 'roads') {
    const s = r?.region === 'UT' ? state.utahRoads : r?.region === 'CA' ? state.caRoads : r?.region === 'NE' ? state.neRoads : r?.region === 'RK' ? (rkSlot(r) || RK_NO_SLOT) : r?.region === 'PNW' ? (pnwSlot(r) || PNW_NO_SLOT) : r?.region === 'CAN' ? (canSlot(r) || CAN_NO_SLOT) : state.roads;
    if (!s?.data) return { cls: 'na', text: t('b_na') };
    if (ageMin(s.at) > LIMIT.roads || s.status === 'stale') return { cls: 'stale', text: t('b_cached', ago(s.at)) };
    return { cls: 'ok', text: t('b_live', ago(s.at)) };
  }
  const slot = state[kind];
  if (!slot?.data) return { cls: 'na', text: t('b_na') };
  if (ageMin(slot.at) > LIMIT[kind] || slot.status === 'stale') return { cls: 'stale', text: t('b_cached', ago(slot.at)) };
  return { cls: 'ok', text: t(kind === 'wx' ? 'b_forecast' : 'b_live', ago(slot.at)) };
}
const badge = (kind, r) => { const f = freshness(kind, r); return `<span class="age age-${f.cls}">${esc(f.text)}</span>`; };
/** One camera tile: visible "camera unavailable" on a broken/failed image, and the image's age. */
function camTile({ href, img, name, ts, broken, extra = '', title = '' }) {
  const m = ageMin(ts), old = isFinite(m) && m > 60;
  const age = isFinite(m) ? `<em class="cage${old ? ' old' : ''}">${esc(old ? `${t('cam_old')} ${ago(ts)}` : ago(ts))}</em>` : '';
  const liveOnly = !img && !broken && extra.includes('play');
  return `<a class="thumb${liveOnly ? ' live' : broken || !img ? ' na' : ''}" data-na="${esc(t('cam_na'))}" href="${esc(href)}" target="_blank" rel="noopener"${title ? ` title="${esc(title)}"` : ''}>
      ${img && !broken ? `<img loading="lazy" alt="${esc(name)}" src="${esc(camImg(img))}" onerror="this.parentNode.classList.add('na')">` : ''}${extra}${broken || !img ? '' : age}${liveOnly ? `<em class="lv">${esc(t('cam_live_only'))}</em>` : ''}<span>${esc(name)}</span></a>`;
}
function camImg(src) { return src + (src.includes('?') ? '&' : '?') + 't=' + Math.floor(Date.now() / 120000); }

function segName(r, id) {
  const c = ctxFor(r);
  const seg = (c && c.segments[id]) || state.cfg.segments[id];
  return seg ? (seg.key ? `${seg.key} · ${km(seg.km * 1000)}` : L(seg.name)) : id;
}
function driveMin(r) {
  const rs = state.routes[r.id];
  if (rs?.status === 'ok') return Math.round(rs.route.durS / 60);
  // The stored figure is the typical drive from the resort's own airport;
  // show it whenever the start is an airport (the usual case). A personal
  // start (search / "Use my location") gets no stored figure.
  if (state.start?.kind === 'preset') return r.driveMin;
  return null;
}
const km = (m, u = U()) => u === 'imperial' ? `${Math.round(m / 1609.34)} mi` : `${Math.round(m / 1000)} km`;
const camShort = n => n.replace(/^((?:I|US|CO|SH)[- ]\d+) MP [\d.]+ ?(?:[NSEW]B)? ?[:]? ?/, '$1 ');

function routeNoteHtml(r) {
  const rs = state.routes[r.id]; const c = ctxFor(r);
  if (!rs || rs.status === 'loading') return `<p class="rnote">${esc(t('route_loading'))}</p>`;
  if (rs.status === 'fail') return `<p class="rnote warn">⚠️ ${esc(t('route_fail', L((closestAirport(state.cfg, r) || state.cfg.trip.origin).name)))}</p>`;
  const bits = [];
  if (r.region === 'UT') {
    if (!c.route.startsInUT) bits.push(`<p class="rnote warn">🗺️ ${esc(t('outside_ut', km(c.route.utEntryAlongM || 0)))}</p>`);
    if (c.leavesUt) bits.push(`<p class="rnote warn">🗺️ ${esc(t('leaves_ut'))}</p>`);
  } else if (r.region === 'CA') {
    // No cameras in the Caltrans feed; road status begins at the California state line.
    if (!c.route.startsInCA) bits.push(`<p class="rnote warn">🗺️ ${esc(t('outside_ca', km(c.route.caEntryAlongM || 0)))}</p>`);
  } else if (r.region === 'NE') {
    // No "outside" note: the Northeast corridor is covered end to end by
    // Tri-State 511 (VT/NH/ME), 511NY (NY) and MassDOT (MA), so road status
    // begins at the departure, not at a state line.
  } else if (r.region === 'RK') {
    // Four state sources cover the Rockies; road status begins at the region boundary.
    if (!c.route.startsInRK) bits.push(`<p class="rnote warn">🗺️ ${esc(t('outside_rk', km(c.route.rkEntryAlongM || 0)))}</p>`);
    if (c.leavesRk) bits.push(`<p class="rnote warn">🗺️ ${esc(t('leaves_rk'))}</p>`);
  } else if (r.region === 'PNW') {
    // Three state sources cover the PNW; road status begins at the region boundary.
    if (!c.route.startsInPNW) bits.push(`<p class="rnote warn">🗺️ ${esc(t('outside_pnw', km(c.route.pnwEntryAlongM || 0)))}</p>`);
    if (c.leavesPnw) bits.push(`<p class="rnote warn">🗺️ ${esc(t('leaves_pnw'))}</p>`);
  } else if (r.region === 'CAN') {
    // Four provincial sources cover Canada; road status begins at the region boundary.
    if (!c.route.startsInCAN) bits.push(`<p class="rnote warn">🗺️ ${esc(t('outside_can', km(c.route.canEntryAlongM || 0)))}</p>`);
    if (c.leavesCan) bits.push(`<p class="rnote warn">🗺️ ${esc(t('leaves_can'))}</p>`);
  } else {
    if (!c.route.startsInCO) bits.push(`<p class="rnote warn">🗺️ ${esc(t('outside_co', km(c.route.coEntryAlongM || 0)))}</p>`);
    if (c.leaves) bits.push(`<p class="rnote warn">🗺️ ${esc(t('leaves_co'))}</p>`);
  }
  return bits.join('');
}

/** Mountain passes along the resort's route (UDOT data): name, surface, air temp, visibility, wind. */
function passBlock(r, c) {
  const passes = state.utahRoads.data?.passes || [];
  if (!passes.length) return '';
  const norm = s => String(s || '').replace(/[\s-]/g, '').toUpperCase();
  const refs = c ? c.route.legs.flatMap(l => l.refs) : r.route.flatMap(l => (state.cfg.segments[l.seg]?.routes || []));
  const onRoute = passes.filter(p => refs.some(ref => norm(p.roadway).startsWith(norm(ref))));
  if (!onRoute.length) return '';
  const u = U();
  const row = p => {
    const temp = p.airTempF != null ? fmt.temp((p.airTempF - 32) * 5 / 9, u) : null;
    const vis = p.visibilityMi != null ? km(p.visibilityMi * 1609.34) : null;
    const wind = p.windMph != null ? fmt.wind(p.windMph * 1.60934, u) : null;
    const bits = [p.surface, temp, vis ? `vis ${vis}` : null, wind].filter(Boolean);
    return `<li>${esc(p.name)} — ${esc(bits.join(' · '))}</li>`;
  };
  return `<h3>⛰️ ${esc(t('passes_h'))}</h3><ul class="plist">${onRoute.map(row).join('')}</ul>`;
}

function renderRoads() {
  const r = resort(); const cfg = state.cfg; const ut = r.region === 'UT'; const ca = r.region === 'CA'; const ne = r.region === 'NE'; const rk = r.region === 'RK'; const rkM = rk ? rkMeta(r) : null; const pnw = r.region === 'PNW'; const pnwM = pnw ? pnwMeta(r) : null; const can = r.region === 'CAN'; const canM = can ? canMeta(r) : null;
  const slot = roadsSlot(r);
  const evs = roadsEvents(r); const el = $('#roads');
  const c = ctxFor(r);
  const segs = c ? c.segments : cfg.segments;
  const routeLegs = c ? c.legs : r.route;
  const evList = c ? c.events : evs;
  const allR = verdict(r).reasons;
  const icon = e => e.cls === 'chainLaws' ? '⛓️' : e.cls === 'roadClosures' ? '⛔' : e.cls === 'roadReports' ? '⚠️' : '❄️';
  const legs = routeLegs.map(leg => {
    const seg = segs[leg.seg];
    const list = evList ? evList.filter(e => e.segs.includes(leg.seg)) : [];
    const segR = allR.filter(x => x.seg === leg.seg);
    const lvl = !evs || seg.outside ? 'unknown' : !segR.length ? 'go' : segR.some(x => x.level === 'nogo') ? 'nogo' : segR.some(x => x.level === 'caution') ? 'caution' : 'info';
    const nm = c ? `${esc(seg.key)} <small class="muted">· ${km(seg.km * 1000)}</small>` : esc(L(seg.name));
    const name = `${nm}${seg.outside ? ` <small class="tag">${esc(t(ut ? 'outside_tag_ut' : ca ? 'outside_tag_ca' : ne ? 'outside_tag_ne' : rk ? 'outside_tag_rk' : pnw ? 'outside_tag_pnw' : can ? 'outside_tag_can' : 'outside_tag'))}</small>` : ''}${leg.alt ? ` <small class="muted">(${esc(t('alt'))})</small>` : ''}`;
    return `<li class="rrow"><span class="pill-s p-${PILL[lvl]}">${esc(t(PILL[lvl]))}</span>${list.length
      ? `<details><summary>${name} <small class="muted">· ${list.length}</small></summary><ul class="evs">${list.map(e => `<li>${icon(e)} ${esc(e.tooltip || e.title)}${e.oppDir ? ` <small class="tag">${esc(t('opp_dir'))}</small>` : ''}<br><small class="muted">${esc(wyHtmlDecode(e.detail))}</small></li>`).join('')}</ul></details>`
      : `<span>${name}</span>`}</li>`;
  }).join('');

  // Mountain passes on the route (UDOT, Utah only): canyon conditions that decide the drive.
  const passesHtml = ut ? passBlock(r, c) : '';

  let camsHtml, camCount;
  if (c && c.cams) {
    camCount = c.cams.length;
    // UDOT cameras have no camera page: link straight to the still image. Same for
    // Rockies state-feed cameras (ctx camState); CDOT-list cameras keep their COtrip page.
    const camHref = m => (ut || c.camState) ? m.img : `https://www.cotrip.org/camera/${m.id}`;
    camsHtml = c.cams.length ? c.cams.map((m, i) => camTile({ href: camHref(m), img: m.img, name: camShort(m.name), title: m.name, ts: m.ts, broken: m.broken,
      extra: `<i class="num">${i + 1}</i><em class="km">${km(m.along)}</em>` })).join('')
      : `<p class="muted">${esc(t(ut ? 'cams_none_ut' : ca ? 'cams_none_ca' : ne ? 'cams_none_ne' : rk ? 'cams_none_rk' : pnw ? 'cams_none_pnw' : can ? 'cams_none_can' : 'cams_none'))}</p>`;
  } else {
    const meta = new Map((state.cams || []).map(x => [x.id, x]));
    const onRoute = new Set(r.route.map(x => x.seg));
    const list = ut ? [] : cfg.cameras.filter(x => onRoute.has(x.seg));
    camCount = list.length;
    camsHtml = list.length ? list.map(x => { const mm = meta.get(x.id); return camTile({ href: `https://www.cotrip.org/camera/${x.id}`, img: mm?.image || x.image, name: camShort(x.name), title: x.name, ts: mm?.ts, broken: mm?.broken }); }).join('')
      : `<p class="muted">${esc(t(ut ? 'cams_none_ut' : ca ? 'cams_none_ca' : ne ? 'cams_none_ne' : rk ? 'cams_none_rk' : pnw ? 'cams_none_pnw' : can ? 'cams_none_can' : 'cams_none'))}</p>`;
  }
  const from = c ? L(state.start.name) : L(state.cfg.trip.origin.name);
  const srcLine = ut
    ? `UDOT · ${slot.data ? `${esc(fmtTime(slot.at))} (${esc(ago(slot.at))})` : esc(t('unavailable'))}${c ? ` · ${esc(t('route_src'))} <a href="https://project-osrm.org/" target="_blank" rel="noopener">OSRM</a> (© OpenStreetMap)` : ''} · <a href="https://www.udottraffic.utah.gov/" target="_blank" rel="noopener">${esc(t('open_udot'))} ↗</a>`
    : ca
      ? `Caltrans · ${slot.data ? `${esc(fmtTime(slot.at))} (${esc(ago(slot.at))})` : esc(t('unavailable'))} · ${esc(t('route_src'))} <a href="https://project-osrm.org/" target="_blank" rel="noopener">OSRM</a> (© OpenStreetMap) · <a href="https://quickmap.dot.ca.gov/" target="_blank" rel="noopener">${esc(t('open_caltrans'))} ↗</a>`
      : ne
        ? `Tri-State 511 · 511NY · ${slot.data ? `${esc(fmtTime(slot.at))} (${esc(ago(slot.at))})` : esc(t('unavailable'))}${c ? ` · ${esc(t('route_src'))} <a href="https://project-osrm.org/" target="_blank" rel="noopener">OSRM</a> (© OpenStreetMap)` : ''} · <a href="https://newengland511.org/" target="_blank" rel="noopener">${esc(t('open_ne511'))} ↗</a> · <a href="https://511ny.org/" target="_blank" rel="noopener">${esc(t('open_511ny'))} ↗</a>`
      : rk && rkM
        ? `${t(rkM.srcRoads)} · ${slot.data ? `${esc(fmtTime(slot.at))} (${esc(ago(slot.at))})` : esc(t('unavailable'))}${c ? ` · ${esc(t('route_src'))} <a href="https://project-osrm.org/" target="_blank" rel="noopener">OSRM</a> (© OpenStreetMap)` : ''} · <a href="${rkM.url}" target="_blank" rel="noopener">${esc(t(rkM.open))} ↗</a>`
      : pnw && pnwM
        ? `${t(pnwM.srcRoads)} · ${slot.data ? `${esc(fmtTime(slot.at))} (${esc(ago(slot.at))})` : esc(t('unavailable'))}${c ? ` · ${esc(t('route_src'))} <a href="https://project-osrm.org/" target="_blank" rel="noopener">OSRM</a> (© OpenStreetMap)` : ''} · <a href="${pnwM.url}" target="_blank" rel="noopener">${esc(t(pnwM.open))} ↗</a>`
        : can && canM
          ? `${t(canM.srcRoads)} · ${slot.data ? `${esc(fmtTime(slot.at))} (${esc(ago(slot.at))})` : esc(t('unavailable'))}${c ? ` · ${esc(t('route_src'))} <a href="https://project-osrm.org/" target="_blank" rel="noopener">OSRM</a> (© OpenStreetMap)` : ''} · <a href="${canM.url}" target="_blank" rel="noopener">${esc(t(canM.open))} ↗</a>`
        : `CDOT COtrip · ${state.roads.data ? `${esc(fmtTime(state.roads.at))} (${esc(ago(state.roads.at))})` : esc(t('unavailable'))}${c ? ` · ${esc(t('route_src'))} <a href="https://project-osrm.org/" target="_blank" rel="noopener">OSRM</a> (© OpenStreetMap)` : ''} · <a href="https://www.cotrip.org/" target="_blank" rel="noopener">${esc(t('open_cotrip'))} ↗</a> · <a href="https://www.cotrip.org/road-conditions" target="_blank" rel="noopener">${esc(t('cotrip_cond'))} ↗</a>`;
  const driveLink = ut
    ? `<a href="https://www.udottraffic.utah.gov/" target="_blank" rel="noopener">${esc(t('open_udot'))} ↗</a>`
    : ca
      ? `<a href="https://quickmap.dot.ca.gov/" target="_blank" rel="noopener">${esc(t('open_caltrans'))} ↗</a>`
      : ne
        ? ((r.gateway === 'ALB' || r.gateway === 'BTV')
          ? `<a href="https://511ny.org/" target="_blank" rel="noopener">${esc(t('open_511ny'))} ↗</a>`
          : `<a href="https://newengland511.org/" target="_blank" rel="noopener">${esc(t('open_ne511'))} ↗</a>`)
        : rk && rkM
          ? `<a href="${rkM.url}" target="_blank" rel="noopener">${esc(t(rkM.open))} ↗</a>`
        : pnw && pnwM
          ? `<a href="${pnwM.url}" target="_blank" rel="noopener">${esc(t(pnwM.open))} ↗</a>`
        : can && canM
          ? `<a href="${canM.url}" target="_blank" rel="noopener">${esc(t(canM.open))} ↗</a>`
          : `<a href="https://www.cotrip.org/trip-planner" target="_blank" rel="noopener">${esc(t('cotrip_tt'))} ↗</a>`;
  el.innerHTML = `<div class="sec-h"><h2>${esc(t('roads_h'))}</h2><span class="sub-h">${esc(from)} → ${esc(r.short)}${c ? ` · ${km(c.route.distM)}` : ''}</span>${badge('roads', r)}</div>
    ${routeNoteHtml(r)}
    ${c ? '' : `<details class="more"><summary>🧭 ${esc(t('route'))}</summary><p class="small">${esc(L(r.routeNote))}</p></details>`}
    <ul class="rlist">${legs}</ul>
    ${passesHtml}
    ${c ? `<div id="route-map" class="rmap" role="img" aria-label="${esc(t('map_label'))}"></div>` : ''}
    <h3>📷 ${esc(c ? t('cams_route') : t('cameras'))} <small class="muted">(${camCount})</small></h3>
    <div class="thumbs">${camsHtml}</div>
    <p class="note">🚗 ${esc(t('drive_note_long'))} ${driveLink}</p>
    <p class="note">${srcLine}</p>`;
  if (c) mountMap(c);
}

/* ---------- Route map (Leaflet + OSM tiles), lazy-loaded when the roads section is near ---------- */
let leafletP = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletP) return leafletP;
  leafletP = new Promise((res, rej) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/leaflet/leaflet.css'; document.head.appendChild(css);
    const js = document.createElement('script'); js.src = 'vendor/leaflet/leaflet.js'; js.onload = () => res(window.L); js.onerror = rej; document.head.appendChild(js);
  });
  return leafletP;
}
let mapObserver = null;
function mountMap(c) {
  const el = document.getElementById('route-map'); if (!el) return;
  const draw = () => loadLeaflet().then(Lf => {
    if (!document.body.contains(el)) return;
    if (state.map) { try { state.map.remove(); } catch {} }
    const m = Lf.map(el, { scrollWheelZoom: false, zoomControl: true, attributionControl: true });
    state.map = m;
    // Tile provider is config (resorts.json sources.tiles / tilesAttribution), so a keyed commercial provider can replace OSM's servers.
    const fix = ' · <a href="https://www.openstreetmap.org/fixthemap">Report a map error</a>';
    Lf.tileLayer(state.cfg.sources.tiles || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 15, attribution: (state.cfg.sources.tilesAttribution || '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors') + fix }).addTo(m);
    const line = Lf.polyline(c.route.pts.map(p => [p[1], p[0]]), { color: '#14283F', weight: 4, opacity: .85 }).addTo(m);
    const a = c.route.pts[0], b = c.route.pts[c.route.pts.length - 1];
    Lf.circleMarker([a[1], a[0]], { radius: 7, color: '#fff', weight: 2, fillColor: '#25845A', fillOpacity: 1 }).addTo(m).bindTooltip(L(state.start.name));
    Lf.circleMarker([b[1], b[0]], { radius: 8, color: '#fff', weight: 2, fillColor: '#F28C38', fillOpacity: 1 }).addTo(m).bindTooltip(resort().short);
    (c.cams || []).forEach((x, i) => Lf.marker([x.lat, x.lon], { icon: Lf.divIcon({ className: 'cam-pin', html: `<b>${i + 1}</b>`, iconSize: [20, 20] }) })
      .addTo(m).bindPopup(`<b>${esc(x.name)}</b><br><img src="${esc(camImg(x.img))}" width="200" alt="">`));
    m.fitBounds(line.getBounds(), { padding: [16, 16] });
  }).catch(() => { el.innerHTML = `<p class="muted small">${esc(t('unavailable'))}</p>`; });
  mapObserver?.disconnect();
  if (!('IntersectionObserver' in window)) { draw(); return; }
  mapObserver = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { mapObserver.disconnect(); draw(); } }, { rootMargin: '300px' });
  mapObserver.observe(el);
}

/* ---------- Start location + routing ---------- */
let routeGen = 0;
async function routeAll() {
  const gen = ++routeGen; const start = state.start;
  const order = [resort()]; // only the open dashboard: switching resorts routes that one (start.js caches recent routes)
  for (const r of order) {
    const key = `${start.lat.toFixed(3)},${start.lon.toFixed(3)}>${r.id}`;
    if (state.routes[r.id]?.key === key && state.routes[r.id].status === 'ok') continue;
    state.routes[r.id] = { status: 'loading', key };
    if (r.id === resort().id) { safe('verdict', renderVerdict); safe('roads', renderRoads); safe('start', updateStartMsg); }
    try {
      const route = await getRoute(state.cfg, start, r);
      if (gen !== routeGen) return;
      state.routes[r.id] = { status: 'ok', key, route };
    } catch (e) {
      if (gen !== routeGen) return;
      state.routes[r.id] = { status: 'fail', key, error: String(e.message || e) };
    }
    renderAll();
  }
}
/** After switching resorts: make sure that resort's weather group (and NWS alerts) are loaded. */
async function ensureWx() {
  const g = wxGroupOf(resort());
  if (!wxFresh(g)) await loadWxGroups([g]);
  try { await loadLiveFallback(); } catch {}
  if (state.view === 'dash') renderAll();
}
function updateStartMsg() {
  if (!state.startUI) return;
  const r = resort(); const rs = state.routes[r.id];
  let h = '';
  if (rs?.status === 'loading') h = `<span class="muted">${esc(t('route_loading'))}</span>`;
  else if (rs?.status === 'fail') h = `<span class="warn">⚠️ ${esc(t('route_fail', L((closestAirport(state.cfg, r) || state.cfg.trip.origin).name)))}</span>`;
  else if (state.start?.kind === 'auto-ip') h = `<span class="muted">${esc(t('approx_loc'))}</span>`;
  state.startUI.setMsg(h);
}
/** The start follows the resort: when the current start is an airport preset, switch it to the new resort's closest airport. Personal starts (search, "Use my location", auto-locate) stay put. */
function resetStartForResort(r) {
  const s = state.start;
  if (!s || s.kind !== 'preset' || !state.cfg) return;
  const d = closestAirport(state.cfg, r || resort());
  if (d && d.id !== s.id) { state.start = { id: d.id, name: d.name, lat: d.lat, lon: d.lon, kind: 'preset' }; saveStart(state.start); }
}
function setStart(s) {
  if (!isAutoStart(s)) state.manualStart = true; // a visitor's own pick wins over auto-location (and is remembered)
  state.start = s; saveStart(s); startSet(s); if (isAutoStart(s)) { applyStart(); return; }
  track('start_select', s.kind === 'preset' ? s.id : 'custom'); /* never the address or coordinates */ state.routes = {}; ctxMemo.clear();
  applyStart();
}
function applyStart() {
  state.routes = {}; ctxMemo.clear();
  state.startUI?.relabel(); updateStartMsg();
  if (!window.__skiReady) return; // first render picks it up
  if (state.view === 'dash') { renderAll(); routeAll(); } else renderView();
}
async function loadCams() {
  try {
    const bust = `?v=${Math.floor(Date.now() / 300e3)}`;
    const { j } = await getFirst([`${API}cameras.json${bust}`, `${state.cfg.sources.cameras}${bust}`]);
    if (!j.cameras?.length) throw new Error('empty');
    state.camsAll = j.cameras; state.camsAt = j.generatedAt;
  } catch {
    try { // fallback: the live statewide list (CORS-enabled)
      const j = await getJson(`${state.cfg.sources.cars}/cameras/map-features`, 30000);
      state.camsAll = (j.features || []).filter(f => f.properties?.public).map(f => { const p = f.properties, v = p.views.find(x => !x.broken) || p.views[0];
        return { id: p.id, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], name: p.name, route: p.route, local: !!p.location?.localRoad, img: v && (v.type === 'STILL_IMAGE' ? v.url : v.videoPreviewUrl), broken: p.views.every(x => x.broken), ts: v?.imageTimestamp || null }; });
    } catch { state.camsAll = null; }
  }
  ctxMemo.clear();
}

function renderWear() {
  const r = resort(); const u = U(); const days = daysFor(r); const el = $('#wear');
  if (!days) { el.innerHTML = `<h2>${esc(t('wear_h'))}</h2><p class="muted">${esc(t('r_wx_unavailable'))}</p>`; return; }
  el.innerHTML = `<h2>${esc(t('wear_h'))} · ${esc(r.short)}</h2>
    <div class="scroll"><div class="wtrack">${days.slice(0, 7).map((d, i) => wearCard(d, i, { t, fmt, u, dayLabel })).join('')}</div></div>
    <p><a class="dlink" href="/what-to-wear/?resort=${esc(r.id)}">${esc(t('wear_full'))} →</a></p>
    <p class="note">°=${esc(t('feels_top', '').replace(/\s+/g, ' ').trim())} · ${esc(t('wear_kid_plus'))}</p>`;
}

function renderResorts() {
  const sel = resort(); const others = state.cfg.resorts.filter(r => r.id !== sel.id);
  const block = r => `<div class="links"><b>${esc(L(r.name))}</b>
      ${r.links.webcams ? `<a href="${esc(r.links.webcams)}" target="_blank" rel="noopener">${esc(t('official'))} ↗</a>` : ''}
      <a href="${esc(r.links.report)}" target="_blank" rel="noopener">${esc(t('report'))} ↗</a></div>
    <div class="thumbs">${(r.webcams || []).map(w => w.youtube
      ? `<div class="thumb yt" data-yt="${esc(w.youtube)}" role="button" tabindex="0" aria-label="${esc(t('play'))}"><img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(w.youtube)}/hqdefault_live.jpg"><b class="play">▶</b><span>${esc(L(w.name))}</span></div>`
      : camTile({ href: w.live || r.links.webcams, img: w.image, name: L(w.name), extra: w.live ? '<b class="play">▶</b>' : '' })).join('')}</div>`;
  $('#resorts').innerHTML = `<h2>${esc(t('cams_h'))}</h2>${block(sel)}
    <details class="more"><summary>${esc(t('show_all'))}</summary>${others.map(block).join('')}</details>`;
}

/* ---------- Packing ---------- */
function packItems() {
  let items = LS.get('pack', null);
  if (!Array.isArray(items)) items = PACK_DEFAULT.map((x, i) => ({ id: 'd' + i, def: i, done: false }));
  return items;
}
function renderPack() {
  const items = packItems();
  const text = it => it.def != null && PACK_DEFAULT[it.def] ? PACK_DEFAULT[it.def][state.lang] : it.text;
  $('#pack').innerHTML = `<h2>🎒 ${esc(t('pack_h'))} <small class="muted">${items.filter(i => i.done).length}/${items.length}</small></h2>
    <details class="more" open><summary class="small muted">${esc(t('pack_sub'))}</summary>
    <ul class="pack-list">${items.map(it => `<li class="${it.done ? 'done' : ''}" data-id="${esc(it.id)}"><input type="checkbox" id="pk-${esc(it.id)}" ${it.done ? 'checked' : ''}><label for="pk-${esc(it.id)}">${esc(text(it))}</label><button class="x" type="button" aria-label="Remove">×</button></li>`).join('')}</ul>
    <form class="pack-add" id="pack-form"><input id="pack-input" maxlength="140" placeholder="${esc(t('add_item'))}"><button class="btn primary" type="submit">${esc(t('add'))}</button></form>
    <p><button class="btn small" type="button" id="pack-reset">${esc(t('reset'))}</button></p></details>`;
}
function bindPack() {
  const body = $('#pack');
  body.addEventListener('change', e => {
    if (e.target.type !== 'checkbox') return;
    const id = e.target.closest('li').dataset.id; const items = packItems();
    const it = items.find(x => x.id === id); if (it) it.done = e.target.checked; LS.set('pack', items); renderPack();
    if (it) packingItemChecked(it.def != null && PACK_DEFAULT[it.def] ? PACK_DEFAULT[it.def].en : 'custom_item', e.target.checked); // never the user's own text
  });
  body.addEventListener('click', e => {
    if (e.target.classList.contains('x')) { const id = e.target.closest('li').dataset.id; LS.set('pack', packItems().filter(x => x.id !== id)); renderPack(); }
    else if (e.target.id === 'pack-reset') { LS.set('pack', null); renderPack(); }
  });
  body.addEventListener('submit', e => {
    e.preventDefault(); const v = $('#pack-input').value.trim(); if (!v) return;
    const items = packItems(); items.push({ id: 'u' + Date.now(), text: v, done: false }); LS.set('pack', items); renderPack();
  });
}

function renderSources() {
  const via = m => t(m === 'live' ? 'via_live' : m === 'server' ? 'via_server' : 'via_snapshot');
  const cls = f => f.cls === 'ok' ? 'ok' : f.cls === 'stale' ? 'snap' : 'bad';
  const r = resort();
  const item = (k, slot, rr) => { const f = freshness(slot, rr), s = (slot === 'roads' && rr?.region === 'UT') ? state.utahRoads : (slot === 'roads' && rr?.region === 'CA') ? state.caRoads : (slot === 'roads' && rr?.region === 'NE') ? state.neRoads : (slot === 'roads' && rr?.region === 'RK') ? (rkSlot(rr) || RK_NO_SLOT) : (slot === 'roads' && rr?.region === 'PNW') ? (pnwSlot(rr) || PNW_NO_SLOT) : (slot === 'roads' && rr?.region === 'CAN') ? (canSlot(rr) || CAN_NO_SLOT) : state[slot];
    return `<span class="${cls(f)}">${esc(t(k))}: ${esc(f.text)}${s.data ? ` · ${esc(fmtTime(s.at))} · ${esc(via(s.mode))}` : ''}</span>`; };
  const fi = freshness('intel', r);
  const roadsItem = r?.region === 'CA' ? item('src_roads_ca', 'roads', r) : r?.region === 'NE' ? item('src_roads_ne', 'roads', r) : r?.region === 'RK' ? item(rkMeta(r)?.srcRoads || 'src_roads', 'roads', r) : r?.region === 'PNW' ? item(pnwMeta(r)?.srcRoads || 'src_roads', 'roads', r) : r?.region === 'CAN' ? item(canMeta(r)?.srcRoads || 'src_roads', 'roads', r) : item(r?.region === 'UT' ? 'src_roads_ut' : 'src_roads', 'roads', r);
  $('#sources').innerHTML = roadsItem + item('src_weather', 'wx') + item('src_alerts', 'alerts')
    + `<span class="${cls(fi)}">${esc(t('intel_h'))}: ${esc(fi.text)}${(() => { const ii = intelFor(r); const at = ii?.asOf || ii?.fetchedAt || state.intel.at; return at ? ` · ${esc(fmtTime(at))} · ${esc(via(state.intel.mode))}` : ''; })()}</span>`
    + (state.camsAt ? `<span class="${ageMin(state.camsAt) > 60 ? 'snap' : 'ok'}">${esc(t('cameras'))}: ${esc(t('cam_list'))} ${esc(ago(state.camsAt))}</span>` : '');
  $('#credits').innerHTML = state.cfg.resorts.filter(r => r.photo).map(r => `${esc(r.short)} ${esc(t('photo_by', r.photo.credit))}, <a href="${esc(r.photo.page)}" target="_blank" rel="noopener">Wikimedia Commons</a>, <a href="${esc(r.photo.licenseUrl)}" target="_blank" rel="noopener">${esc(r.photo.license)}</a>`).join(' · ');
}

/** Run one section renderer; a failure shows a short note in that section instead of breaking the page. */
function safe(id, fn) {
  try { fn(); }
  catch (e) {
    console.warn(`[ski] ${id} failed:`, e);
    const el = document.getElementById(id);
    if (el) el.innerHTML = `<p class="muted small">${esc(t('unavailable'))} (${esc(id)})</p>`;
  }
}
function renderAll() {
  safe('nav', renderChrome);
  safe('start', () => { state.startUI?.relabel(); updateStartMsg(); });
  safe('verdict', renderVerdict); safe('mountains', renderResortCards); safe('intel', renderIntel); safe('tickets', renderTickets); safe('outlook', renderOutlook);
  safe('weather', renderWeather); safe('roads', renderRoads); safe('wear', renderWear); safe('resorts', renderResorts);
  safe('pack', renderPack); safe('alts', () => renderAlts(resort().id, $('#alts'))); safe('feedback', renderFeedback); safe('sources', renderSources);
}

function bind() {
  // Language dropdown (replaces the en→zh→es cycle toggle): the trigger shows the
  // CURRENT language; the menu lists all three. Only a selection fires lang_toggle —
  // opening/closing the menu and the initial default resolution fire nothing.
  const closeLangMenus = focusTrigger => {
    document.querySelectorAll('.lang-menu').forEach(m => { m.hidden = true; });
    document.querySelectorAll('[data-lang-toggle]').forEach(b => b.setAttribute('aria-expanded', 'false'));
    if (focusTrigger) focusTrigger.focus();
  };
  const setLang = l => {
    if (!['en', 'zh', 'es'].includes(l)) return;
    closeLangMenus();
    if (l === state.lang) return; // re-picking the current language changes nothing, fires nothing
    state.lang = l; LS.set('lang', l); renderView(); track('lang_toggle', l);
  };
  document.querySelectorAll('[data-lang-toggle]').forEach(b => b.addEventListener('click', () => {
    const menu = b.parentElement.querySelector('.lang-menu');
    if (!menu) return;
    const willOpen = menu.hidden;
    closeLangMenus();
    if (willOpen) { menu.hidden = false; b.setAttribute('aria-expanded', 'true'); }
  }));
  document.querySelectorAll('.lang-menu [data-lang]').forEach(b => b.addEventListener('click', () => {
    setLang(b.dataset.lang);
    // Selecting a language inside the mobile menu closes the mobile menu too.
    const mnav = b.closest('#mnav');
    if (mnav) { mnav.hidden = true; $('#btn-menu')?.setAttribute('aria-expanded', 'false'); }
  }));
  document.addEventListener('click', e => { if (!e.target.closest('.lang-dd')) closeLangMenus(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { const open = document.querySelector('.lang-menu:not([hidden])'); if (open) closeLangMenus(open.parentElement.querySelector('[data-lang-toggle]')); return; }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.matches('.lang-menu [data-lang]')) {
      e.preventDefault();
      const items = [...e.target.closest('.lang-menu').querySelectorAll('[data-lang]')];
      const i = items.indexOf(e.target);
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
    }
  });
  const toggleUnits = () => {
    state.units = state.units === 'imperial' ? 'metric' : 'imperial';
    LS.set('units', state.units);
    renderView();
  };
  $('#btn-units').onclick = toggleUnits;
  const mu = $('#m-units'); if (mu) mu.onclick = toggleUnits;
  const mr = $('#m-refresh'); if (mr) mr.onclick = () => $('#btn-refresh').click();
  const menu = $('#mnav'), hamb = $('#btn-menu');
  const closeMenu = () => { if (menu && !menu.hidden) { menu.hidden = true; hamb?.setAttribute('aria-expanded', 'false'); } };
  if (hamb && menu) hamb.onclick = () => { const open = menu.hidden; menu.hidden = !open; hamb.setAttribute('aria-expanded', String(open)); };
  document.addEventListener('click', e => {
    const home = e.target.closest('[data-home-link]');
    if (home) { e.preventDefault(); closeMenu(); goHome(); return; }
    const plan = e.target.closest('[data-plan-link]');
    if (plan) { e.preventDefault(); closeMenu(); track('homepage_plan_ski_day_click'); openPlan(); return; }
    if (e.target.closest('#mnav a:not([data-home-link]):not([data-plan-link])')) closeMenu();
  });
  $('#btn-refresh').onclick = () => { if (state.view === 'dash') refresh(); else { const b = $('#btn-refresh'); b.classList.add('spin'); loadConditions(true).finally(() => { b.classList.remove('spin'); renderView(); }); } };
  const df = $('#dash-fav'); if (df) df.onclick = e => { e.preventDefault(); toggleFav(state.resort); renderDashFav(); };
  document.addEventListener('click', async e => {
    const sb = e.target.closest('[data-share]'); if (!sb) return;
    e.preventDefault(); e.stopPropagation();
    const url = sb.dataset.url, text = sb.dataset.text, kind = sb.dataset.share;
    const copyLink = async msg => { try { await navigator.clipboard.writeText(url); } catch { const ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch {} ta.remove(); } showToast(msg); };
    if (kind === 'x') { window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`, '_blank', 'noopener,width=600,height=500'); track('share', 'x'); return; }
    if (kind === 'fb') { window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, '_blank', 'noopener,width=600,height=500'); track('share', 'facebook'); return; }
    // Instagram has no web share URL: use the native sheet (which lists
    // Instagram on mobile) and fall back to copy-link.
    if (navigator.share) { try { await navigator.share({ title: 'Follow the Powder', text, url }); track('share', kind); } catch (err) { if (err?.name !== 'AbortError') copyLink(kind === 'ig' ? 'Link copied — paste it into Instagram' : 'Link copied'); } return; }
    copyLink(kind === 'ig' ? 'Link copied — paste it into Instagram' : 'Link copied');
  });
  document.addEventListener('click', e => {
    const rc = e.target.closest('[data-resort]');
    if (rc && (!e.target.closest('details') || e.target.closest('.omore'))) { state.resort = rc.dataset.resort; LS.set('resort', state.resort); track('resort_select', state.resort); selectResort(state.resort, 'card'); resetStartForResort(resort()); try { addRecent(state.resort); history.replaceState({ resort: state.resort }, '', keepUtm(resortUrl(state.resort))); } catch {} syncWx(); renderAll(); routeAll(); if (state.view === 'dash') ensureWx(); if (rc.classList.contains('orow') || rc.classList.contains('rcard')) $('#verdict').scrollIntoView({ behavior: 'smooth' }); return; }
    const b = e.target.closest('.seg-ctl button');
    if (b && !b.closest('#basic')) { if (b.parentElement.dataset.ctl === 'point') { state.point = b.dataset.v; LS.set('point', state.point); forecast('summit_base', b.dataset.v); } renderWeather(); return; }
    const wx = e.target.closest('[data-wexp]');
    if (wx) { const open = wx.getAttribute('aria-expanded') !== 'true'; const det = wx.parentElement.querySelector('.wdet'); setTimeout(() => { wx.setAttribute('aria-expanded', String(open)); if (det) det.hidden = !open; }, 0); return; }
    const yt = e.target.closest('.yt[data-yt]');
    if (yt && !yt.querySelector('iframe')) yt.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(yt.dataset.yt)}?autoplay=1&mute=1&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen title="live"></iframe>`;
  });
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.yt[data-yt]')) { e.preventDefault(); e.target.click(); } });
  bindPack();
  const tick = () => { if (state.view === 'dash') refresh(); else loadConditions(true).then(() => { if (state.view !== 'dash') renderView(); }); };
  setInterval(() => { if (!document.hidden) tick(); }, 10 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - state.lastLive > 10 * 60 * 1000) { state.lastLive = Date.now(); tick(); } });
}

/* ---------- Views: discovery (default) | full dashboard (?resort=<full id>) | basic resort view ---------- */
let dashLoaded = false;
function setBodyView(v) {
  state.view = v;
  document.body.classList.remove('v-disc', 'v-dash', 'v-basic', 'v-plan');
  document.body.classList.add(`v-${v}`);
  if (v !== 'disc') document.body.classList.remove('dmap-full');
}
function renderView() {
  safe('nav', renderChrome);
  if (state.view === 'dash') renderAll();
  else if (state.view === 'basic') safe('basic', renderBasic);
  else if (state.view === 'plan') safe('plan', renderPlan);
  else safe('discover', renderDiscover);
}
async function showDash(id) {
  setBodyView('dash');
  { const st = document.getElementById('start'), gt = document.getElementById('getthere'); if (st && gt && st.nextElementSibling !== gt) gt.before(st); }
  if (state.resort !== id) { state.resort = id; LS.set('resort', id); }
  safe('nav', renderChrome);
  if (!dashLoaded) {
    dashLoaded = true;
    $$('#verdict').innerHTML = '<div class="skeleton"></div>';
    await Promise.allSettled([loadServer(), loadCams(), loadWxGroups([wxGroupOf(resort())])]);
    syncWx(); renderAll();
    routeAll().catch(e => console.warn('[ski] routing failed:', e));
    try { await loadLiveFallback(); } catch (e) { console.warn('[ski] live fallback failed:', e); }
    state.lastLive = Date.now();
    renderAll();
    loadWxGroups(otherWxGroups()); // the other resorts' forecasts for the cards and the outlook, after the page is up
  } else { syncWx(); renderAll(); routeAll().catch(() => {}); ensureWx(); }
  // Phase 1 analytics: section views, once per dashboard view (showDash runs once per navigation).
  const d0 = daysFor(resort())?.[0];
  if (d0) { const band = outfitFor(d0).band; forecastViewed(); clothingWidgetViewed(band); clothingRecommendationGenerated(band); }
  packingListViewed();
}
/* The Worker injects a server-rendered "Today at <resort>" summary into the
 * page shell for the resort in the URL at full page load. SPA navigation
 * re-renders the dashboard without touching it, so it would keep naming the
 * first resort loaded (e.g. Mammoth on every dashboard after it). Drop it
 * whenever it doesn't name the resort now on screen; a full page load
 * re-injects the right one. */
function syncGlance(target) {
  const g = document.getElementById('today-glance');
  if (!g) return;
  const h = g.querySelector('h2');
  const named = h ? h.textContent.replace(/^today at\s+/i, '').trim().toLowerCase() : '';
  const cur = target ? String(target.name || '').trim().toLowerCase() : '';
  if (!target || !named || named !== cur) g.remove();
}
/** Route from the URL (/resorts/<slug>/ or ?resort=<id|name>); push=true adds a history entry. */
async function route(push) {
  const q = resortFromUrl();
  const full = q && state.cfg.resorts.find(r => r.id === q);
  const cr = !full && q ? resolveResort(q) : null;
  syncGlance(full || cr || null);
  window.scrollTo(0, 0);
  if (full || cr?.detail === 'full') { const id = full ? full.id : cr.id; resetStartForResort(full || cr); addRecent(id); await showDash(id); pageView('resort_full', id); resortDetailView(id, 'resort_full'); }
  else if (cr) { resetStartForResort(cr); addRecent(cr.id); setBodyView('basic'); safe('nav', renderChrome); await showBasic(cr.id); pageView('resort_basic', cr.id); resortDetailView(cr.id, 'resort_basic'); }
  else if (new URLSearchParams(location.search).has('plan')) { setBodyView('plan'); safe('nav', renderChrome); safe('plan', renderPlan); pageView('plan'); }
  else { setBodyView('disc'); safe('nav', renderChrome); renderDiscover(); pageView('home'); }
}
/** Keep any utm_* tracking tags in the URL when the app rewrites it (SPA
 * navigation). Without this, a QR / ad click that lands with utm params
 * loses them the moment the user opens a resort, so GA4 attributes the
 * session as direct instead of the real source. */
function keepUtm(path) {
  const utm = new URLSearchParams();
  for (const [k, v] of new URLSearchParams(location.search)) if (k.startsWith('utm_')) utm.set(k, v);
  const s = utm.toString();
  if (!s) return path;
  return path + (path.includes('?') ? '&' : '?') + s;
}
function openResort(id, source = 'card') {
  track('resort_select', id); selectResort(id, source);
  try { history.pushState({ resort: id }, '', keepUtm(resortUrl(id))); } catch { location.href = resortUrl(id); return; }
  route();
}
function openPlan() {
  track('disc_tab', 'plan');
  try { history.pushState({ plan: 1 }, '', keepUtm('?plan=1')); } catch { location.search = '?plan=1'; return; }
  route();
}
function goHome() {
  try { history.pushState({}, '', keepUtm('/')); } catch {}
  route();
}

(async function main() {
  try { state.cfg = await getJson(`data/resorts.json?v=${Math.floor(Date.now() / 600000)}`); }
  catch { window.__skiReady = true; $$('#verdict').innerHTML = `<div class="why"><p>${esc(t('unavailable'))}: resorts.json · <a href="" onclick="location.reload();return false">↻</a></p></div>`; return; }
  if (!state.cfg.resorts.some(r => r.id === state.resort)) state.resort = state.cfg.resorts[0].id;
  initAnalytics({ nameOf, currentId: () => (state.view === 'dash' || state.view === 'basic') ? resortFromUrl() : null });
  try { state.start = loadStart(state.cfg, resort()); } catch { state.start = { ...state.cfg.trip.origin, kind: 'preset' }; }
  state.manualStart = hasManualStart();
  if (!state.manualStart) autoLocate({ api: API, onUpdate: setStart, shouldStop: () => state.manualStart }).catch(() => {});
  // Alternate gateways (Nov 2026): resort().altGateway offers a second airport where the catalog sets one (Targhee→JAC, Taos→ABQ).
  try { if ($('#start')) state.startUI = mountStartUI($('#start'), { cfg: state.cfg, t, L, getStart: () => state.start, getRegion: () => resort().region, getGateway: () => resort().gateway, getAltGateway: () => resort().altGateway, onChange: setStart }); }
  catch (e) { console.warn('[ski] start UI failed:', e); }
  initDiscover({ compare: resortCompare, forecast, gaSearch: resortSearch, gaFilter: resortFilter, gaSaved: resortSaved, gaCompareStarted: compareStarted, state, L, t, ui: UI, roadCheck, roadCount, reasonText, getJson, track, loadLeaflet, getStart: () => state.start, setStart, open: openResort, loadRoads: async () => { if (!state.roads.data) { try { await loadServer(); } catch {} } return state.roads; }, home: goHome, plan: openPlan, view: () => state.view });
  try { bind(); } catch (e) { console.warn('[ski] bind failed:', e); }
  document.querySelector('.brand')?.addEventListener('click', e => { e.preventDefault(); goHome(); });
  $$('#dash-back').addEventListener('click', e => { e.preventDefault(); goHome(); });
  window.addEventListener('popstate', () => route());
  safe('nav', renderChrome);
  const q = resortFromUrl();
  const isFull = q && state.cfg.resorts.some(r => r.id === q);
  if (q) selectResort(q, 'url');
  // Discovery needs the catalog; the full dashboard can start without it.
  const catP = loadCatalog().catch(e => { console.warn('[ski] catalog failed:', e); });
  const condP = loadConditions().catch(() => {});
  const parkP = loadParking(getJson).catch(e => { console.warn('[ski] parking failed:', e); });
  if (!isFull) await Promise.all([catP, condP, parkP]);
  await route();
  window.__skiReady = true;
  track('page_view', state.lang);
  if (isFull) { await Promise.all([catP, condP, parkP]); if (state.view === 'dash') renderAll(); } // catalog-fed resort reports + alternatives
})();
