// My Ski Wardrobe (/my-wardrobe/): the visitor's own ski clothing, stored only in
// this browser (localStorage ski.wardrobe.v1 — no account, no backend, no AI).
// Items come from the shared product catalog (data/wardrobe.json) or custom entry;
// each carries the owner's own warmth rating (1-4). Get My Outfit reuses the site's
// weather API and core.js outfitFor bands, then picks from registered items only
// (rules in js/wardrobe-rec.js). Analytics events carry categories/bands only —
// never item names, brands, or wardrobe contents.
import './site.js';
import { locale, units, t } from './site.js?v=675bbc1bb9';
import { openMeteoUrl, splitOpenMeteo, dailyRows, fmt, outfitFor, resortUrl, wxGroupOf } from './core.js?v=675bbc1bb9';
import { dl } from './analytics.js?v=675bbc1bb9';
import { CATS, CAT_KEYS, catalogCatOf, keyOfCatalogCat, DEFAULT_WARMTH, recommend } from './wardrobe-rec.js?v=9e92ce891c';
import { parseReceiptText, suggestCategory, matchProduct, guessBrand } from './wardrobe-scan.js?v=9e92ce891c';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tt = (k, ...a) => { let s = t(k); a.forEach((v, i) => { s = s.replace(`{${i}}`, v); }); return s; };
const catLabel = key => t('mw_cat_' + key);
const warmthLabel = w => t('mw_w' + Math.min(4, Math.max(1, Math.round(w || 2))));

function track(e, v) {
  try { dl({ event: e, clothing_category: v && CAT_KEYS.includes(v) ? v : null, temperature_band: v && ['mild', 'cold', 'verycold', 'extreme', 'unknown'].includes(v) ? v : null }); } catch {}
  try {
    if (!/^(www\.)?followthepowder\.com$/.test(location.hostname) || !navigator.sendBeacon) return;
    navigator.sendBeacon('/api/event', new Blob([JSON.stringify({ e, v: String(v ?? '') })], { type: 'text/plain' }));
  } catch { /* stats are optional */ }
}

/* ---------------- storage ---------------- */
const KEY = 'ski.wardrobe.v1';
function loadStore() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { version: 1, items: [], lastVisit: null };
    const j = JSON.parse(raw);
    if (!j || !Array.isArray(j.items)) return { version: 1, items: [], lastVisit: null };
    const items = j.items.filter(it => it && CAT_KEYS.includes(it.category) && it.name)
      .map(it => ({ id: String(it.id || uid()), productId: it.productId || null, name: String(it.name),
        brand: String(it.brand || ''), category: it.category,
        warmth: Math.min(4, Math.max(1, Math.round(Number(it.warmth) || 2))),
        custom: !!it.custom, notes: String(it.notes || '') }));
    return { version: 1, items, lastVisit: Number(j.lastVisit) || null };
  } catch { return { version: 1, items: [], lastVisit: null }; }
}
let store = loadStore();
function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} }
const uid = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const LS = {
  get: (k, d) => { try { const v = localStorage.getItem('ski.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('ski.' + k, JSON.stringify(v)); } catch {} }
};

/* ---------------- state ---------------- */
let products = [];           // catalog products from data/wardrobe.json
let cat = null, byId = new Map(), wxUrl = 'https://api.open-meteo.com/v1/forecast';
let resort = null, days = null, dayIdx = 0;
let addOpen = false, addTab = 'catalog', searchQ = '', searchCat = 'all';
let selProduct = null, selWarmth = 2;
let scanStatus = '', scanCandidates = []; // receipt scan: status line + confirm rows
let swaps = {};              // slot -> itemId chosen by the user over the recommendation
let msg = '';

const productImg = p => p?.image_url || null;
const itemImg = it => it.productId ? productImg(products.find(p => p.product_id === it.productId)) : null;
const dispName = (brand, name) => brand && !String(name).toLowerCase().startsWith(String(brand).toLowerCase()) ? brand + ' ' + name : name;
const placeholder = key => `<div class="mw-ph" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v3"/><path d="M12 6 3.5 13.5a1.5 1.5 0 0 0 1 2.5h15a1.5 1.5 0 0 0 1-2.5L12 6Z"/></svg><span>${esc(catLabel(key))}</span></div>`;

/* ---------------- dashboard ---------------- */
function itemCard(it) {
  const img = itemImg(it);
  return `<div class="mw-item">
    <div class="mw-item-img">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : placeholder(it.category)}</div>
    <div class="mw-item-body">
      <b>${esc(dispName(it.brand, it.name))}</b>
      <span class="mw-item-meta">${esc(catLabel(it.category))}${it.custom ? ' · ' + esc(t('mw_custom')) : ''}</span>
      ${it.notes ? `<span class="mw-item-meta">${esc(it.notes)}</span>` : ''}
      <div class="mw-item-row">
        <label class="mw-warm-sel"><span>${esc(t('mw_warmth'))}</span>
          <select data-warmth="${esc(it.id)}" aria-label="${esc(t('mw_warmth'))}">
            ${[1, 2, 3, 4].map(w => `<option value="${w}"${w === it.warmth ? ' selected' : ''}>${esc(warmthLabel(w))}</option>`).join('')}
          </select></label>
        <button type="button" class="mw-link" data-remove="${esc(it.id)}">${esc(t('mw_remove'))}</button>
      </div>
    </div></div>`;
}

function renderDashboard() {
  const n = store.items.length;
  $('#mw-count').textContent = n === 1 ? t('mw_count1') : tt('mw_count', n);
  const el = $('#mw-list');
  if (!n) {
    el.innerHTML = `<div class="mw-empty"><h2>${esc(t('mw_empty_h'))}</h2><p>${esc(t('mw_empty_p'))}</p>
      <button type="button" class="mw-btn" data-open-add>${esc(t('mw_add'))}</button></div>`;
    return;
  }
  el.innerHTML = CATS.map(({ key }) => {
    const items = store.items.filter(it => it.category === key);
    if (!items.length) return '';
    return `<section class="mw-group"><h2>${esc(catLabel(key))} <span class="mw-group-n">${items.length}</span></h2>
      <div class="mw-grid">${items.map(itemCard).join('')}</div></section>`;
  }).join('');
}

/* ---------------- add item ---------------- */
const NO_WARMTH = ['goggles', 'helmet'];
const warmHint = key => NO_WARMTH.includes(key) ? '' :
  `<p class="mw-hint">${esc(tt('mw_warm_hint', catLabel(key).toLowerCase()))}<br>${esc(t('mw_scale_' + key))}</p>`;
function warmthPicker(cur, attr) {
  return `<div class="mw-warm" role="group" aria-label="${esc(t('mw_warmth'))}">
    ${[1, 2, 3, 4].map(w => `<button type="button" class="mw-chip${w === cur ? ' on' : ''}" ${attr}="${w}">${esc(warmthLabel(w))}</button>`).join('')}</div>`;
}


/* ---------------- receipt scanning (Tesseract.js, in-browser only) ----------------
   The receipt photo is read entirely in the browser — it never leaves the
   device and no AI service is called. OCR suggests, the user confirms:
   nothing enters the wardrobe until "Add selected" is tapped. */
const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
let tesseractLoading = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (tesseractLoading) return tesseractLoading;
  tesseractLoading = new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = TESSERACT_CDN;
    sc.onload = () => resolve(window.Tesseract);
    sc.onerror = () => { tesseractLoading = null; reject(new Error('reader failed to load')); };
    document.head.appendChild(sc);
  });
  return tesseractLoading;
}

async function onScanFile(file) {
  if (!file) return;
  scanCandidates = []; scanStatus = t('mw_scan_loading'); renderAdd();
  try {
    const Tesseract = await loadTesseract();
    scanStatus = t('mw_scan_reading'); renderAdd();
    const result = await Tesseract.recognize(file, 'eng');
    const found = parseReceiptText(result?.data?.text || '');
    if (!found.length) { scanStatus = t('mw_scan_none'); renderAdd(); return; }
    scanCandidates = found.map(c => {
      const product = matchProduct(c.name, products);
      // Matched product decides the category; otherwise keyword suggestion,
      // else 'mid' as a neutral preselect the user can change.
      const category = product ? (keyOfCatalogCat(product.category) || 'mid')
        : (suggestCategory(c.name) || 'mid');
      return { name: product ? product.product_name : c.name,
        brand: product ? product.brand : guessBrand(c.name, products),
        category, warmth: DEFAULT_WARMTH[category] || 2, checked: true, product };
    });
    scanStatus = '';
    track('wardrobe_receipt_scanned');
    renderAdd();
  } catch (err) {
    console.warn('[wardrobe] receipt scan failed:', err);
    scanStatus = t('mw_scan_err'); renderAdd();
  }
}

function scanPanel() {
  const rows = scanCandidates.map((c, i) => `
    <div class="mw-scan-row">
      <label class="mw-scan-check"><input type="checkbox" data-scan-check="${i}"${c.checked ? ' checked' : ''} aria-label="${esc(c.name)}"></label>
      <div class="mw-scan-img">${c.product?.image_url ? `<img src="${esc(c.product.image_url)}" alt="" loading="lazy">` : placeholder(c.category)}</div>
      <div class="mw-scan-body">
        <input class="mw-scan-name" data-scan-name="${i}" value="${esc(c.name)}" maxlength="80" aria-label="${esc(t('mw_name'))}">
        ${c.product ? `<span class="mw-item-meta">${esc(t('mw_scan_matched'))} · ${esc(dispName(c.product.brand, c.product.product_name))} <button type="button" class="mw-link" data-scan-unmatch="${i}">${esc(t('mw_scan_unmatch'))}</button></span>` : ''}
        <div class="mw-item-row">
          <label class="mw-warm-sel"><span>${esc(t('mw_category'))}</span>
            <select data-scan-cat="${i}">${CAT_KEYS.map(k => `<option value="${k}"${k === c.category ? ' selected' : ''}>${esc(catLabel(k))}</option>`).join('')}</select></label>
          ${NO_WARMTH.includes(c.category) ? '' : `<label class="mw-warm-sel"><span>${esc(t('mw_warmth'))}</span>
            <select data-scan-warmth="${i}">${[1, 2, 3, 4].map(w => `<option value="${w}"${w === c.warmth ? ' selected' : ''}>${esc(warmthLabel(w))}</option>`).join('')}</select></label>`}
        </div>
        ${warmHint(c.category)}
      </div>
    </div>`).join('');
  return `<div class="mw-scan">
    <p>${esc(t('mw_scan_p'))}</p>
    <p class="mw-hint">${esc(t('mw_scan_privacy'))}</p>
    <div class="mw-row">
      <label class="mw-btn" for="mw-scan-file">${esc(t('mw_scan_btn'))}</label>
      <input id="mw-scan-file" type="file" accept="image/*" hidden>
    </div>
    ${scanStatus ? `<p class="mw-msg" role="status">${esc(scanStatus)}</p>` : ''}
    ${scanCandidates.length ? `<h3>${esc(t('mw_scan_confirm_h'))}</h3>
      <p class="mw-hint">${esc(t('mw_scan_confirm_p'))}</p>
      <div class="mw-scan-rows">${rows}</div>
      <div class="mw-row"><button type="button" class="mw-btn" data-scan-add>${esc(t('mw_scan_add'))}</button></div>` : ''}
  </div>`;
}

function renderAdd() {
  const el = $('#mw-add');
  el.hidden = !addOpen;
  if (!addOpen) { el.innerHTML = ''; return; }
  const chips = ['all', ...CAT_KEYS].map(k =>
    `<button type="button" class="mw-chip${searchCat === k ? ' on' : ''}" data-search-cat="${k}">${esc(k === 'all' ? t('mw_all') : catLabel(k))}</button>`).join('');
  let results = '';
  if (addTab === 'catalog') {
    const q = searchQ.trim().toLowerCase();
    const list = products.filter(p => p.active !== false)
      .filter(p => searchCat === 'all' || keyOfCatalogCat(p.category) === searchCat)
      .filter(p => !q || (p.brand + ' ' + p.product_name).toLowerCase().includes(q))
      .slice(0, 60);
    results = list.length ? `<div class="mw-grid mw-results">${list.map(p => `
      <button type="button" class="mw-item mw-pick${selProduct?.product_id === p.product_id ? ' on' : ''}" data-pick="${esc(p.product_id)}">
        <span class="mw-item-img">${p.image_url ? `<img src="${esc(p.image_url)}" alt="" loading="lazy">` : placeholder(keyOfCatalogCat(p.category) || 'jacket')}</span>
        <span class="mw-item-body"><b>${esc(dispName(p.brand, p.product_name))}</b>
        <span class="mw-item-meta">${esc(catLabel(keyOfCatalogCat(p.category) || 'jacket'))}${p.color ? ' · ' + esc(p.color) : ''}</span></span>
      </button>`).join('')}</div>`
      : `<p class="muted">${esc(t('mw_no_results'))}</p>`;
  }
  const selKey = selProduct ? (keyOfCatalogCat(selProduct.category) || 'jacket') : 'jacket';
  const selPanel = addTab === 'catalog' && selProduct ? `<div class="mw-sel">
      <b>${esc(dispName(selProduct.brand, selProduct.product_name))}</b>
      ${NO_WARMTH.includes(selKey) ? '' : `<span>${esc(t('mw_warmth'))}</span>${warmthPicker(selWarmth, 'data-sel-warmth')}${warmHint(selKey)}`}
      <div class="mw-row"><button type="button" class="mw-btn" data-add-selected>${esc(t('mw_add_btn'))}</button>
      <button type="button" class="mw-btn2" data-cancel-sel>${esc(t('mw_cancel'))}</button></div></div>` : '';
  const customForm = addTab === 'custom' ? `<form id="mw-custom" class="mw-form">
      <label>${esc(t('mw_name'))}<input name="name" required maxlength="80" placeholder="${esc(t('mw_name_ph'))}"></label>
      <label>${esc(t('mw_brand'))}<input name="brand" maxlength="40" placeholder="${esc(t('mw_brand_ph'))}"></label>
      <label>${esc(t('mw_category'))}<select name="category">${CAT_KEYS.map(k => `<option value="${k}">${esc(catLabel(k))}</option>`).join('')}</select></label>
      <label id="mw-custom-warm">${esc(t('mw_warmth'))}<select name="warmth">${[1, 2, 3, 4].map(w => `<option value="${w}"${w === 2 ? ' selected' : ''}>${esc(warmthLabel(w))}</option>`).join('')}</select></label>
      <div id="mw-custom-hint">${warmHint('base-top')}</div>
      <label>${esc(t('mw_notes'))}<input name="notes" maxlength="80"></label>
      <div class="mw-row"><button type="submit" class="mw-btn">${esc(t('mw_add_btn'))}</button></div></form>` : '';
  el.innerHTML = `<div class="mw-panel"><h2>${esc(t('mw_add_h'))}</h2>
    <div class="mw-tabs" role="tablist">
      <button type="button" role="tab" aria-selected="${addTab === 'catalog'}" class="mw-chip${addTab === 'catalog' ? ' on' : ''}" data-tab="catalog">${esc(t('mw_tab_catalog'))}</button>
      <button type="button" role="tab" aria-selected="${addTab === 'custom'}" class="mw-chip${addTab === 'custom' ? ' on' : ''}" data-tab="custom">${esc(t('mw_tab_custom'))}</button>
      <button type="button" role="tab" aria-selected="${addTab === 'scan'}" class="mw-chip${addTab === 'scan' ? ' on' : ''}" data-tab="scan">${esc(t('mw_tab_scan'))}</button>
    </div>
    ${addTab === 'catalog' ? `<input id="mw-search" class="mw-search" type="search" autocomplete="off" placeholder="${esc(t('mw_search_ph'))}" value="${esc(searchQ)}">
      <div class="mw-chips">${chips}</div>${selPanel}${results}` : addTab === 'scan' ? scanPanel() : customForm}
    ${msg ? `<p class="mw-msg" role="status">${esc(msg)}</p>` : ''}</div>`;
  const inp = $('#mw-search');
  if (inp) inp.addEventListener('input', () => {
    searchQ = inp.value;
    const pos = inp.selectionStart;
    renderAdd();
    const again = $('#mw-search'); if (again) { again.focus(); again.setSelectionRange(pos, pos); }
  });
  const form = $('#mw-custom');
  if (form) {
    const catSel = form.querySelector('select[name="category"]');
    const syncHint = () => {
      const h = $('#mw-custom-hint'); if (h) h.innerHTML = warmHint(catSel.value);
      const wl = $('#mw-custom-warm'); if (wl) wl.style.display = NO_WARMTH.includes(catSel.value) ? 'none' : '';
    };
    catSel.addEventListener('change', syncHint); syncHint();
  }
  if (form) form.addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(form);
    const name = String(f.get('name') || '').trim(); if (!name) return;
    const category = CAT_KEYS.includes(f.get('category')) ? f.get('category') : 'jacket';
    store.items.push({ id: uid(), productId: null, name, brand: String(f.get('brand') || '').trim(),
      category, warmth: Number(f.get('warmth')) || 2, custom: true, notes: String(f.get('notes') || '').trim() });
    save(); msg = t('mw_added'); track('wardrobe_item_added', category); track('wardrobe_custom_item_added', category);
    renderDashboard(); renderAdd(); renderOutfit();
  });
}

/* ---------------- outfit ---------------- */
function resolveResort(v) {
  if (!v || !cat) return null;
  if (byId.has(v)) return byId.get(v);
  const n = String(v).toLowerCase().trim();
  return cat.resorts.find(r => r.name.toLowerCase() === n || (r.aliases || []).some(a => a.toLowerCase() === n)) || null;
}
const dayLabel = date => {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', weekday: 'short', month: 'numeric', day: 'numeric' })
    .format(new Date(Date.UTC(y, m - 1, d, 12)));
};
const WHY = { 'base-top': 'mw_why_base', 'base-leggings': 'mw_why_leggings', mid: 'mw_why_mid', jacket: 'mw_why_jacket',
  pants: 'mw_why_pants', gloves: 'mw_why_gloves', face: 'mw_why_face', socks: 'mw_why_socks', goggles: 'mw_why_goggles', helmet: 'mw_why_helmet' };

function renderOutfit(fireEvents = false) {
  const el = $('#mw-result');
  if (!resort) { el.innerHTML = ''; return; }
  $('#mw-name').textContent = resort.name;
  $('#mw-meta').textContent = `${resort.city}, ${resort.state} · ${fmt.elevRange(resort.baseElevM, resort.summitElevM, units())}`;
  $('#mw-dash').href = resortUrl(resort.id);
  const inp = $('#mw-input'); if (inp) inp.placeholder = t('wp_pick_ph');
  if (!days) { el.innerHTML = `<p class="muted">${esc(t('wp_loading'))}</p>`; return; }
  if (!days.length) { el.innerHTML = `<p class="muted">${esc(t('wp_unavailable'))}</p>`; return; }
  const dayChips = days.slice(0, 7).map((d, i) =>
    `<button type="button" class="mw-chip${i === dayIdx ? ' on' : ''}" data-day="${i}">${esc(dayLabel(d.date))}</button>`).join('');
  if (!store.items.length) {
    el.innerHTML = `<div class="mw-chips">${dayChips}</div>
      <div class="mw-empty"><p>${esc(t('mw_empty_outfit'))}</p>
      <button type="button" class="mw-btn" data-open-add>${esc(t('mw_add'))}</button></div>`;
    return;
  }
  const day = days[Math.min(dayIdx, days.length - 1)];
  const { band, feels } = outfitFor(day);
  const slots = recommend(store.items, band).map(s => {
    const swapId = swaps[s.slot];
    if (swapId && s.alts.some(a => a.id === swapId)) {
      const chosen = s.alts.find(a => a.id === swapId);
      return { ...s, chosen, alts: [s.chosen, ...s.alts.filter(a => a.id !== swapId)].filter(Boolean) };
    }
    return s;
  });
  const rows = slots.filter(s => s.chosen || !s.optional).map(s => {
    if (!s.chosen) return `<div class="mw-slot mw-slot-gap"><div class="mw-slot-cat">${esc(catLabel(s.slot))}</div>
      <div class="mw-slot-body"><span class="muted">${esc(tt('mw_gap_none', catLabel(s.slot).toLowerCase()))}</span></div></div>`;
    const it = s.chosen, img = itemImg(it);
    const alts = s.alts.length ? `<div class="mw-alts"><span>${esc(t('mw_alts'))}:</span>${s.alts.map(a =>
      `<button type="button" class="mw-chip" data-swap="${esc(s.slot)}:${esc(a.id)}">${esc(t('mw_swap'))} · ${esc(dispName(a.brand, a.name))} (${esc(warmthLabel(a.warmth))})</button>`).join('')}</div>` : '';
    return `<div class="mw-slot">
      <div class="mw-slot-img">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : placeholder(s.slot)}</div>
      <div class="mw-slot-body">
        <div class="mw-slot-cat">${esc(catLabel(s.slot))}${s.optional ? ` <span class="mw-opt">${esc(t('mw_optional'))}</span>` : ''}</div>
        <b>${esc(dispName(it.brand, it.name))}</b>
        <span class="mw-warm-pill">${esc(warmthLabel(it.warmth))}</span>
        <span class="mw-why">${esc(t(WHY[s.slot]))}</span>${alts}
      </div></div>`;
  }).join('');
  const gaps = slots.filter(s => s.gap);
  const gapHtml = gaps.length ? `<div class="mw-gaps"><h3>${esc(t('mw_gap_h'))}</h3><ul>${gaps.map(s =>
    `<li>${esc(tt(s.gap === 'none' ? 'mw_gap_none' : 'mw_gap_light', catLabel(s.slot).toLowerCase()))}</li>`).join('')}</ul></div>` : '';
  el.innerHTML = `<div class="mw-chips">${dayChips}</div>
    <h2>${esc(tt('mw_outfit_h', resort.name))}</h2>
    <p class="mw-band"><b>${esc(t('mw_band_' + band))}</b>${feels !== 99 ? ' · ' + esc(tt('mw_feels', fmt.temp(feels, units()))) : ''} · ${esc(dayLabel(day.date))}</p>
    <div class="mw-slots">${rows}</div>${gapHtml}`;
  if (fireEvents) {
    track('wardrobe_outfit_generated', band);
    if (gaps.length) track('wardrobe_gap_displayed', band);
  }
}

/** Same weather path as js/wear-page.js: ski-data Worker first (group 0 rides in
 *  /api/latest.json, other groups /api/weather.json?g=N), Open-Meteo fail-open. */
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
  LS.set('resort', r.id);
  resort = r; days = null; dayIdx = 0; swaps = {}; renderOutfit();
  try {
    days = dailyRows(await loadWorkerWx(r), r);
    if (!days?.length) throw new Error('no forecast rows');
  } catch (e) {
    console.warn('[wardrobe] worker forecast failed, trying Open-Meteo:', e);
    try {
      const cfg = { resorts: [r], sources: { weather: wxUrl }, trip: { timezone: r.tz || 'America/Denver' } };
      const res = await fetch(openMeteoUrl(cfg));
      if (!res.ok) throw new Error('forecast ' + res.status);
      const wx = splitOpenMeteo(cfg, await res.json())[r.id];
      days = wx ? dailyRows(wx, r) : null;
      if (!days) throw new Error('no forecast rows');
    } catch (e2) { console.warn('[wardrobe] forecast failed:', e2); days = []; }
  }
  renderOutfit(true);
}
function pick(v) {
  const r = resolveResort(v); if (!r) return false;
  const inp = $('#mw-input'); if (inp && inp.value !== r.name) inp.value = r.name;
  track('wardrobe_outfit_requested');
  loadForecast(r);
  return true;
}

/* ---------------- export / import ---------------- */
function exportWardrobe() {
  const blob = new Blob([JSON.stringify({ version: 1, items: store.items }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'my-ski-wardrobe.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importWardrobe(file) {
  try {
    const j = JSON.parse(await file.text());
    if (!j || !Array.isArray(j.items)) throw new Error('bad file');
    store = { version: 1, items: j.items, lastVisit: store.lastVisit };
    store = loadStoreFrom(store);
    if (!store.items.length && j.items.length) throw new Error('no valid items');
    save(); msg = tt('mw_import_ok', store.items.length);
    renderDashboard(); renderOutfit();
    const m = $('#mw-msg'); if (m) m.textContent = msg;
  } catch { const m = $('#mw-msg'); if (m) m.textContent = t('mw_import_err'); }
}
function loadStoreFrom(s) { // validate an in-memory store the same way loadStore does
  const items = (s.items || []).filter(it => it && CAT_KEYS.includes(it.category) && it.name)
    .map(it => ({ id: String(it.id || uid()), productId: it.productId || null, name: String(it.name),
      brand: String(it.brand || ''), category: it.category,
      warmth: Math.min(4, Math.max(1, Math.round(Number(it.warmth) || 2))),
      custom: !!it.custom, notes: String(it.notes || '') }));
  return { version: 1, items, lastVisit: s.lastVisit || null };
}

/* ---------------- wiring ---------------- */
function renderAll() { renderDashboard(); renderAdd(); renderOutfit(); }

async function main() {
  track('wardrobe_page_view');
  if (store.items.length && store.lastVisit && Date.now() - store.lastVisit > 86400000) track('wardrobe_return_visit');
  store.lastVisit = Date.now(); save();

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-open-add],[data-remove],[data-tab],[data-search-cat],[data-pick],[data-sel-warmth],[data-add-selected],[data-cancel-sel],[data-day],[data-swap],[data-scan-unmatch],[data-scan-add],#mw-add-btn,#mw-get-btn,#mw-export,#mw-import-btn');
    if (!el) return;
    if (el.matches('[data-open-add],#mw-add-btn')) { addOpen = true; msg = ''; renderAdd(); $('#mw-add').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (el.id === 'mw-get-btn') { track('wardrobe_outfit_requested'); renderOutfit(true); $('#mw-outfit').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (el.id === 'mw-export') exportWardrobe();
    else if (el.id === 'mw-import-btn') $('#mw-import-file').click();
    else if (el.dataset.remove) {
      const it = store.items.find(x => x.id === el.dataset.remove);
      store.items = store.items.filter(x => x.id !== el.dataset.remove); save();
      if (it) track('wardrobe_item_removed', it.category);
      renderDashboard(); renderOutfit();
    }
    else if (el.dataset.tab) { addTab = el.dataset.tab; msg = ''; renderAdd(); }
    else if (el.dataset.searchCat) { searchCat = el.dataset.searchCat; renderAdd(); }
    else if (el.dataset.pick) {
      selProduct = products.find(p => p.product_id === el.dataset.pick) || null;
      if (selProduct) selWarmth = DEFAULT_WARMTH[keyOfCatalogCat(selProduct.category)] || 2;
      msg = ''; renderAdd();
      $('.mw-sel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    else if (el.dataset.selWarmth) { selWarmth = Number(el.dataset.selWarmth); renderAdd(); }
    else if (el.hasAttribute('data-add-selected') && selProduct) {
      const category = keyOfCatalogCat(selProduct.category) || 'jacket';
      store.items.push({ id: uid(), productId: selProduct.product_id, name: selProduct.product_name,
        brand: selProduct.brand, category, warmth: selWarmth, custom: false, notes: '' });
      save(); msg = t('mw_added'); selProduct = null; track('wardrobe_item_added', category);
      renderDashboard(); renderAdd(); renderOutfit();
    }
    else if (el.hasAttribute('data-cancel-sel')) { selProduct = null; renderAdd(); }
    else if (el.dataset.day != null && el.hasAttribute('data-day')) { dayIdx = Number(el.dataset.day); swaps = {}; track('wardrobe_outfit_requested'); renderOutfit(true); }
    else if (el.dataset.scanUnmatch != null && el.hasAttribute('data-scan-unmatch')) {
      const c = scanCandidates[Number(el.dataset.scanUnmatch)];
      if (c) { c.product = null; renderAdd(); }
    }
    else if (el.hasAttribute('data-scan-add')) {
      const chosen = scanCandidates.filter(c => c.checked && c.name.trim());
      chosen.forEach(c => {
        store.items.push({ id: uid(), productId: c.product?.product_id || null,
          name: c.name.trim(), brand: c.brand || '', category: c.category,
          warmth: c.warmth, custom: !c.product, notes: '' });
        track('wardrobe_item_added', c.category);
      });
      if (chosen.length) {
        save(); msg = tt('mw_scan_added', chosen.length);
        scanCandidates = []; scanStatus = '';
        renderDashboard(); renderAdd(); renderOutfit();
      }
    }
    else if (el.dataset.swap) {
      const [slot, id] = el.dataset.swap.split(':'); swaps[slot] = id;
      track('wardrobe_item_swapped', slot); renderOutfit();
    }
  });
  document.addEventListener('change', e => {
    const sel = e.target.closest('[data-warmth]');
    if (sel) {
      const it = store.items.find(x => x.id === sel.dataset.warmth);
      if (it) { it.warmth = Number(sel.value); save(); renderOutfit(); }
    }
    if (e.target.id === 'mw-import-file' && e.target.files?.[0]) { importWardrobe(e.target.files[0]); e.target.value = ''; }
    if (e.target.id === 'mw-scan-file' && e.target.files?.[0]) { onScanFile(e.target.files[0]); e.target.value = ''; }
    const sc = e.target.closest('[data-scan-check],[data-scan-cat],[data-scan-warmth]');
    if (sc) {
      const i = Number(sc.dataset.scanCheck ?? sc.dataset.scanCat ?? sc.dataset.scanWarmth);
      const c = scanCandidates[i];
      if (c) {
        if (sc.hasAttribute('data-scan-check')) c.checked = sc.checked;
        else if (sc.hasAttribute('data-scan-cat')) { c.category = sc.value; renderAdd(); }
        else c.warmth = Number(sc.value);
      }
    }
  });
  document.addEventListener('input', e => {
    const inp2 = e.target.closest('[data-scan-name]');
    if (inp2) { const c = scanCandidates[Number(inp2.dataset.scanName)]; if (c) c.name = inp2.value; }
  });

  renderDashboard();
  try {
    const [c, cfg, w] = await Promise.all([
      fetch('/data/catalog.json').then(r => r.json()),
      fetch('/data/resorts.json').then(r => r.json()).catch(() => null),
      fetch('/data/wardrobe.json').then(r => r.json()).catch(() => null)
    ]);
    cat = c;
    // wxGroup lives in resorts.json, not catalog.json — merge it so every resort
    // uses the Worker weather groups instead of falling back to Open-Meteo.
    const groups = new Map((cfg?.resorts || []).map(r => [r.id, r.wxGroup]));
    cat.resorts.forEach(r => { if (groups.has(r.id)) r.wxGroup = groups.get(r.id); byId.set(r.id, r); });
    if (cfg?.sources?.weather) wxUrl = cfg.sources.weather;
    if (w?.products?.length) products = w.products;
  } catch (e) { console.warn('[wardrobe] catalog failed:', e); }
  renderDashboard(); // catalog images may now resolve
  const list = $('#mw-list-resorts');
  if (list && cat) list.innerHTML = cat.resorts.map(r => `<option value="${esc(r.name)}">${esc(r.city)}, ${esc(r.state)}</option>`).join('');
  const q = new URLSearchParams(location.search).get('resort');
  const start = resolveResort(q) || resolveResort(LS.get('resort', null)) || byId.get('palisades') || cat?.resorts?.[0];
  const inp = $('#mw-input');
  if (inp) {
    inp.addEventListener('change', () => { if (!pick(inp.value)) inp.value = resort ? resort.name : ''; });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!pick(inp.value)) inp.value = resort ? resort.name : ''; } });
  }
  if (start) { if (inp) inp.value = start.name; loadForecast(start); }
  window.addEventListener('ski:units', () => renderOutfit());
  window.addEventListener('ski:lang', renderAll);
}

main();
