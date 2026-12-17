// Standalone What to Wear page (/what-to-wear/): the full outfit guide for one resort.
// Forecast comes from the site's own weather API (ski-data Worker: /api/latest.json for
// wxGroup 0, /api/weather.json?g=N otherwise) — direct Open-Meteo fetches from the
// browser are rate-limited per IP. Reuses the dashboard's own logic — core.js
// (splitOpenMeteo / dailyRows) for the forecast shape, the recommendation rules in
// core.js outfitFor, and the shared card renderer in js/wear.js. No duplicated weather
// or recommendation code. Direct Open-Meteo remains only as a fail-open fallback.
import './site.js';
import { locale, units, t } from './site.js?v=9e92ce891c';
import { openMeteoUrl, splitOpenMeteo, dailyRows, fmt, outfitFor, resortUrl, wxGroupOf } from './core.js?v=9e92ce891c';
import { wearCard, bindWearExpand } from './wear.js?v=9e92ce891c';
import { renderWardrobe, bindWardrobe, groupByCategory } from './wardrobe.js?v=9e92ce891c';
import { initAnalytics, selectResort, clothingWidgetViewed, clothingRecommendationGenerated } from './analytics.js?v=9e92ce891c';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get: (k, d) => { try { const v = localStorage.getItem('ski.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('ski.' + k, JSON.stringify(v)); } catch {} }
};
const dayLabel = (date, opts = { weekday: 'short', month: 'numeric', day: 'numeric' }) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...opts }).format(new Date(Date.UTC(y, m - 1, d, 12)));
};

let cat = null, byId = new Map(), wxUrl = 'https://api.open-meteo.com/v1/forecast';
let resort = null, days = null, viewedKey = '';
let wardrobe = null; // grouped wardrobe catalog (groupByCategory output), or null if it failed to load

function resolveResort(v) {
  if (!v || !cat) return null;
  if (byId.has(v)) return byId.get(v);
  const n = String(v).toLowerCase().trim();
  return cat.resorts.find(r => r.name.toLowerCase() === n || r.aliases.some(a => a.toLowerCase() === n)) || null;
}

function render() {
  const el = $('#wp-guide');
  if (!resort) return;
  const u = units();
  const inp = $('#wp-input'); if (inp) inp.placeholder = t('wp_pick_ph');
  $('#wp-name').textContent = resort.name;
  $('#wp-meta').textContent = `${resort.city}, ${resort.state} · ${fmt.elevRange(resort.baseElevM, resort.summitElevM, u)}`;
  $('#wp-dash').href = resortUrl(resort.id);
  if (!days) { el.innerHTML = `<p class="muted">${esc(t('wp_loading'))}</p>`; return; }
  if (!days.length) { el.innerHTML = `<p class="muted">${esc(t('wp_unavailable'))}</p>`; const wEl0 = $('#wp-wardrobe'); if (wEl0) wEl0.innerHTML = ''; return; }
  el.innerHTML = `<div class="scroll"><div class="wtrack">${days.slice(0, 7).map((d, i) => wearCard(d, i, { t, fmt, u, dayLabel })).join('')}</div></div>`;
  // Outfit customizer: flat-lay of real products for today's band. Re-renders when the
  // resort/day changes; colour choices persist in localStorage (see js/wardrobe.js).
  const wEl = $('#wp-wardrobe');
  if (wEl && wardrobe) renderWardrobe(wEl, days[0], wardrobe);
  // Phase 1 analytics: widget view + recommendation generation, once per resort forecast.
  const vk = resort.id + ':' + days.length;
  if (vk !== viewedKey) { viewedKey = vk; const band = days[0] ? outfitFor(days[0]).band : null; clothingWidgetViewed(band); clothingRecommendationGenerated(band); }
}

/** Forecast from the site's own weather API (ski-data Worker, cached server-side):
 *  group 0 rides inside /api/latest.json, other groups come from /api/weather.json?g=N.
 *  Absolute /api/ paths — the page lives at /what-to-wear/, so a relative 'api/' would
 *  resolve under /what-to-wear/ and 404. Returns the same {base, summit} shape the
 *  dashboard consumes, so dailyRows applies unchanged. */
async function loadWorkerWx(r) {
  const g = wxGroupOf(r);
  const bust = Math.floor(Date.now() / 60000);
  const url = g === 0 ? `/api/latest.json?v=${bust}` : `/api/weather.json?g=${g}&v=${bust}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('worker weather ' + res.status);
  const j = await res.json();
  if (g === 0 && j.sources?.weather?.ok === false) throw new Error('worker weather not ok');
  if (g > 0 && j.source?.ok === false) throw new Error('worker weather not ok');
  const wx = j.weather?.[r.id];
  if (!wx?.base?.hourly || !wx?.summit?.hourly) throw new Error('no worker weather for ' + r.id);
  return wx;
}

async function loadForecast(r) {
  resort = r; days = null; render();
  try {
    days = dailyRows(await loadWorkerWx(r), r);
    if (!days?.length) throw new Error('no forecast rows');
  } catch (e) {
    // Fail-open: the Worker is the primary source (direct Open-Meteo is rate-limited
    // per IP from browsers), but if it is down, fall back to a direct fetch.
    console.warn('[wear] worker forecast failed, trying Open-Meteo:', e);
    try {
      const cfg = { resorts: [r], sources: { weather: wxUrl }, trip: { timezone: r.tz || 'America/Denver' } };
      const res = await fetch(openMeteoUrl(cfg));
      if (!res.ok) throw new Error('forecast ' + res.status);
      const wx = splitOpenMeteo(cfg, await res.json())[r.id];
      days = wx ? dailyRows(wx, r) : null;
      if (!days) throw new Error('no forecast rows');
    } catch (e2) { console.warn('[wear] forecast failed:', e2); days = []; }
  }
  if (days && !days.length) $('#wp-guide').innerHTML = `<p class="muted">${esc(t('wp_unavailable'))}</p>`;
  else render();
}

function pick(v, push = true) {
  const r = resolveResort(v); if (!r) return false;
  const changed = !resort || resort.id !== r.id;
  LS.set('resort', r.id);
  if (push) { try { history.replaceState({}, '', `?resort=${encodeURIComponent(r.id)}`); } catch {} }
  const inp = $('#wp-input'); if (inp && inp.value !== r.name) inp.value = r.name;
  loadForecast(r);
  if (changed) selectResort(r.id, 'what_to_wear');
  return true;
}

async function main() {
  bindWearExpand(document);
  bindWardrobe(document);
  try {
    const [c, cfg, w] = await Promise.all([
      fetch('/data/catalog.json').then(r => r.json()),
      fetch('/data/resorts.json').then(r => r.json()).catch(() => null),
      fetch('/data/wardrobe.json').then(r => r.json()).catch(() => null)
    ]);
    cat = c;
    const groups = new Map((cfg?.resorts || []).map(r => [r.id, r.wxGroup]));
    cat.resorts.forEach(r => { if (groups.has(r.id)) r.wxGroup = groups.get(r.id); byId.set(r.id, r); });
    if (cfg?.sources?.weather) wxUrl = cfg.sources.weather;
    if (w?.products?.length) wardrobe = groupByCategory(w.products);
  } catch (e) { console.warn('[wear] catalog failed:', e); }
  initAnalytics({ nameOf: id => byId.get(id)?.name || id, currentId: () => resort?.id || null });
  const list = $('#wp-list');
  if (list && cat) list.innerHTML = cat.resorts.map(r => `<option value="${esc(r.name)}">${esc(r.city)}, ${esc(r.state)}</option>`).join('');
  const q = new URLSearchParams(location.search).get('resort');
  const start = resolveResort(q) || resolveResort(LS.get('resort', null)) || byId.get('palisades') || cat?.resorts?.[0];
  if (start) pick(start.id, false);
  const inp = $('#wp-input');
  if (inp) {
    inp.addEventListener('change', () => { if (!pick(inp.value)) inp.value = resort ? resort.name : ''; });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!pick(inp.value)) inp.value = resort ? resort.name : ''; } });
  }
  window.addEventListener('ski:units', render);
  window.addEventListener('ski:lang', render);
}

main();
