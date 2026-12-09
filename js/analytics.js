// Google Tag Manager dataLayer events (container GTM-WQH2HB5M is loaded from index.html).
// Params are ids, names of resorts and UI labels only: never search text, typed text, addresses,
// coordinates or city names. Every push carries the same keys (null when n/a) so GTM's data model
// never carries a stale value from an earlier event into the next one.
const KEYS = ['resort_name', 'resort_id', 'source', 'tab', 'location_type', 'start_preset', 'clothing_category', 'audience', 'day',
  'forecast_type', 'action', 'section', 'resort_names', 'resort_count', 'item', 'list', 'link_type', 'link_domain', 'page_type',
  'filter_name', 'filter_value', 'temperature_band', 'color', 'product_id'];
let ctx = { nameOf: () => null, currentId: () => null };
export function dl(o) {
  try {
    const base = {}; for (const k of KEYS) base[k] = null;
    (window.dataLayer = window.dataLayer || []).push({ ...base, ...o });
  } catch {}
}
// gtag('event', name, params) also works: forwarded into dataLayer as a Custom Event (only if no real gtag exists).
if (typeof window.gtag !== 'function') {
  window.gtag = function (cmd, name, params) {
    if (cmd === 'event' && typeof name === 'string') dl({ event: name, ...(params || {}) });
    else (window.dataLayer = window.dataLayer || []).push(arguments);
  };
}
const curName = () => { const id = ctx.currentId(); return id ? ctx.nameOf(id) || id : null; };
const once = new Set(); // per page view: scroll interactions fire once per chart

export function selectResort(id, source) { dl({ event: 'resort_selected', resort_id: id, resort_name: ctx.nameOf(id) || id, source }); }
export function resortSearch() { dl({ event: 'resort_search', source: 'search' }); }
export function resortFilter(name, value) { dl({ event: 'resort_filter_applied', filter_name: name, filter_value: value }); }
export function resortSaved(id) { dl({ event: 'resort_saved', resort_id: id, resort_name: ctx.nameOf(id) || id }); }
export function compareStarted(id) { dl({ event: 'resort_compare_started', resort_id: id, resort_name: ctx.nameOf(id) || id, resort_count: 1 }); }
export function resortCompare(ids) { dl({ event: 'resort_compare_completed', resort_names: ids.map(id => ctx.nameOf(id) || id).join(', '), resort_count: ids.length }); }
export function resortDetailView(id, type) { dl({ event: 'resort_detail_view', resort_id: id, resort_name: ctx.nameOf(id) || id, page_type: type }); }
export function forecastViewed() { dl({ event: 'forecast_viewed', resort_name: curName(), resort_id: ctx.currentId() }); }
export function clothingWidgetViewed(band) { dl({ event: 'clothing_widget_viewed', resort_name: curName(), resort_id: ctx.currentId(), temperature_band: band || null }); }
export function clothingRecommendationGenerated(band) { dl({ event: 'clothing_recommendation_generated', resort_name: curName(), resort_id: ctx.currentId(), temperature_band: band || null }); }
export function outfitColorChanged(category, color, band, productId) { dl({ event: 'outfit_color_changed', resort_name: curName(), resort_id: ctx.currentId(), clothing_category: category, color: color || null, temperature_band: band || null, product_id: productId || null }); }
export function outfitAudienceChanged(audience, band) { dl({ event: 'outfit_audience_changed', resort_name: curName(), resort_id: ctx.currentId(), audience: audience || null, temperature_band: band || null }); }
export function packingListViewed() { dl({ event: 'packing_list_viewed', resort_name: curName(), resort_id: ctx.currentId() }); }
export function packingItemChecked(item, checked) { dl({ event: 'packing_item_checked', resort_name: curName(), resort_id: ctx.currentId(), item, action: checked ? 'check' : 'uncheck' }); }
export function forecast(type, action) { dl({ event: 'forecast_interaction', resort_name: curName(), forecast_type: type, action }); }
export function gear(item, list, action) { dl({ event: 'gear_recommendation_click', resort_name: curName(), item, list, action }); }
export function tabChange(tab) { dl({ event: 'tab_change', tab }); }
export function startSet(s) {
  const k = s.kind === 'auto-ip' ? 'ip' : s.kind === 'auto-geo' ? 'auto' : 'manual';
  dl({ event: 'start_location_set', location_type: k, start_preset: s.kind === 'preset' ? s.id : null });
}
let vpvReady = false; // the first page_view comes from GTM's own page-load trigger
export function pageView(type, id) {
  once.clear();
  if (!vpvReady) { vpvReady = true; return; }
  dl({ event: 'virtual_page_view', page_type: type, resort_id: id || null, resort_name: id ? ctx.nameOf(id) || id : null,
    page_path: location.pathname + location.search, page_location: location.origin + location.pathname + location.search, page_title: document.title });
}

const host = h => h.replace(/^www\./, '');
function linkType(a, u) {
  const park = a.closest('[data-park-link]');
  if (park) return park.getAttribute('data-park-link') || a.getAttribute('data-park-link') || 'parking_info';
  const h = host(u.hostname);
  if (/(^|\.)cotrip\.org$/.test(h)) return 'cotrip';
  if (/(^|\.)weather\.gov$/.test(h)) return 'nws';
  if (/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(h)) return 'live_stream';
  if (/^maps\.app\.goo\.gl$|^(maps\.)?google\.[a-z.]+$/.test(h) && (/maps/.test(u.hostname + u.pathname))) return 'google_maps';
  if (a.closest('.thumb')) return a.querySelector('.play') || a.classList.contains('live') ? 'live_stream' : 'webcam';
  if (/(^|\.)(wikimedia|wikipedia)\.org$/.test(h)) return 'wikipedia';
  if (/(^|\.)openstreetmap\.org$/.test(h)) return 'map_attribution';
  if (a.closest('#resorts')) return /cam/i.test(u.href) ? 'webcam' : 'resort_site';
  if (a.closest('#intel, #b-mtn, #mtn-now, .blinks, .links, .bhero, .dcard, .alt')) return 'resort_site';
  return 'other';
}
const SEC_TILES = ['snow_report', 'temperature', 'lifts', 'runs', 'terrain', 'base_depth'];
const SEC_ITILES = ['lifts', 'runs', 'terrain', 'base_depth', 'season_status', 'lift_hours'];

export function initAnalytics(c) {
  ctx = { ...ctx, ...c };
  const onLink = e => {
    const a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
    let u; try { u = new URL(a.href, location.href); } catch { return; }
    if (!/^https?:$/.test(u.protocol) || u.host === location.host) return;
    const card = a.closest('[data-id], [data-alt]');
    const id = ctx.currentId() || card?.dataset.id || card?.dataset.alt || null;
    const lt = linkType(a, u);
    if (lt === 'webcam' || lt === 'live_stream') dl({ event: 'camera_opened', resort_name: id ? ctx.nameOf(id) || id : null, resort_id: id, link_type: lt, link_domain: host(u.hostname) });
    dl({ event: 'external_link_click', resort_name: id ? ctx.nameOf(id) || id : null, resort_id: id, link_type: lt, link_domain: host(u.hostname) });
  };
  document.addEventListener('click', onLink, true);
  document.addEventListener('auxclick', e => { if (e.button === 1) onLink(e); }, true);
  document.addEventListener('click', e => {
    const t = e.target; if (!t.closest) return;
    // in-page live stream embed
    if (t.closest('.yt[data-yt]') && !t.closest('.yt iframe')) {
      dl({ event: 'camera_opened', resort_name: curName(), resort_id: ctx.currentId(), link_type: 'live_stream', link_domain: 'youtube-nocookie.com' });
      dl({ event: 'external_link_click', resort_name: curName(), resort_id: ctx.currentId(), link_type: 'live_stream', link_domain: 'youtube-nocookie.com', action: 'embed_play' });
    }
    // snow conditions: snowfall tiles vs terrain tiles
    const tile = t.closest('#mtn-now .tiles .tile, #b-mtn .tiles .tile');
    if (tile) { const i = [...tile.parentElement.children].indexOf(tile); const s = SEC_TILES[i] || 'other'; dl({ event: ['lifts', 'runs', 'terrain'].includes(s) ? 'terrain_status_viewed' : 'snowfall_detail_viewed', resort_name: curName(), resort_id: ctx.currentId(), section: s }); }
    const it = t.closest('#intel .itile');
    if (it) { const i = [...it.parentElement.children].indexOf(it); const s = SEC_ITILES[i] || 'other'; dl({ event: ['lifts', 'runs', 'terrain', 'season_status', 'lift_hours'].includes(s) ? 'terrain_status_viewed' : 'snowfall_detail_viewed', resort_name: curName(), resort_id: ctx.currentId(), section: s }); }
    if (t.closest('#intel .sbars')) dl({ event: 'snowfall_detail_viewed', resort_name: curName(), resort_id: ctx.currentId(), section: 'snow_chart' });
    // road conditions: expanding a road-segment row
    if (t.closest('#roads summary')) { const k = 'road:' + (ctx.currentId() || ''); if (!once.has(k)) { once.add(k); dl({ event: 'road_conditions_viewed', resort_name: curName(), resort_id: ctx.currentId() }); } }
    // forecast
    const fc = t.closest('[data-fc]'); if (fc && !t.closest('summary')) forecast(fc.dataset.fc, 'click');
    const sum = t.closest('summary');
    if (sum) {
      const d = sum.parentElement, opening = !d.open;
      if (d.closest('#outlook')) forecast('snow_outlook', opening ? 'expand' : 'collapse');
      else if (d.closest('#weather')) forecast('daily', opening ? 'info_open' : 'info_close');
    }
    // what to wear: per-category expand
    const wx = t.closest('[data-wexp]');
    if (wx) {
      const card = wx.closest('[data-day]'), col = wx.closest('[data-aud]');
      if (wx.getAttribute('aria-expanded') !== 'true') dl({ event: 'clothing_item_expanded', resort_name: curName(), resort_id: ctx.currentId(), clothing_category: wx.dataset.wexp, audience: col?.dataset.aud || null, day: card?.dataset.day || null });
    }
    const chip = t.closest('.wi[data-k]');
    if (chip) gear(chip.dataset.k.replace(/^[wn]_/, ''), 'what_to_wear', 'click');
  });
  // first horizontal scroll of a forecast chart
  document.addEventListener('scroll', e => {
    const el = e.target; if (!(el instanceof Element)) return;
    const fc = el.closest('[data-fc]'); if (!fc) return;
    const k = 'scroll:' + fc.dataset.fc; if (once.has(k)) return; once.add(k); forecast(fc.dataset.fc, 'scroll');
  }, true);
}
