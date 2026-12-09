// What to Wear outfit customizer v2: a composed flat-lay outfit + a category
// browser. Pick a category, browse its pieces in a horizontal wrapping row,
// tap one — the composed outfit updates live and the choice persists in
// localStorage.
// Not a game — no points or goals. Data: data/wardrobe.json (affiliate-ready
// catalog; prices and affiliate links are intentionally null/hidden — affiliate
// is on hold). The wardrobe spec extends core.js outfitFor: the band for the
// selected day decides which pieces are core / optional / skippable and what
// each piece should do. Copy is English only (site is English-only); the rest
// of the page still uses i18n for its own strings.
import { outfitFor } from './core.js?v=ac0f9c3488';
import { outfitColorChanged } from './analytics.js?v=ac0f9c3488';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The 10 garment slots in the catalog. The customizer shows 7 of them —
// gloves/mittens, socks and neck gaiter are hidden from the outfit grid and
// the browser (kept in data/wardrobe.json, restorable later); `cat` matches
// data/wardrobe.json category.
export const SLOTS = [
  { cat: 'ski jacket', label: 'Ski jacket' },
  { cat: 'ski pants', label: 'Ski pants' },
  { cat: 'base layer top', label: 'Base layer top' },
  { cat: 'base layer leggings', label: 'Base layer leggings' },
  { cat: 'mid layer', label: 'Mid layer' },
  { cat: 'gloves/mittens', label: 'Gloves / mittens' },
  { cat: 'helmet', label: 'Helmet' },
  { cat: 'goggles', label: 'Goggles' },
  { cat: 'socks', label: 'Socks' },
  { cat: 'neck gaiter', label: 'Neck gaiter' },
];

// Categories hidden from the customizer display (kept in data/wardrobe.json so
// they can be restored later). The 7-day outfit cards still recommend them.
const HIDDEN_CATS = new Set(['gloves/mittens', 'socks', 'neck gaiter']);
const VISIBLE_SLOTS = SLOTS.filter(s => !HIDDEN_CATS.has(s.cat));

// Composed flat-lay template: jacket + pants share the left column, the base
// and mid layers fill the centre, helmet + goggles sit right. Each slot has a
// fixed position and size, so any combination of pieces looks coherent.
const FLATLAY = {
  left: ['ski jacket', 'ski pants'],
  centre: ['base layer top', 'base layer leggings', 'mid layer'],
  right: ['helmet', 'goggles'],
};
const SLOT_BY_CAT = Object.fromEntries(SLOTS.map(s => [s.cat, s]));

// Per-band wardrobe spec: for each slot, whether it is core / optional / skip today,
// and a one-line actionable tip. `skip` pieces stay visible (so the customizer is
// always complete) but are muted, with a "skip today" note.
const SPEC = {
  mild: {
    'ski jacket': ['core', 'A waterproof shell is enough today — venting matters more than insulation.'],
    'ski pants': ['core', 'Insulated pants still, but open the thigh vents — you’ll warm up fast.'],
    'base layer top': ['core', 'Lightweight merino crew — wicks sweat without bulk.'],
    'base layer leggings': ['core', 'Lightweight merino leggings — just enough under your pants.'],
    'mid layer': ['optional', 'A light fleece is optional — pack it, wear it only if the wind picks up.'],
    'gloves/mittens': ['core', 'Lighter gloves are fine — no heavy insulation needed.'],
    helmet: ['core', 'Helmet and goggles as always — the sun is strong, so a darker lens helps.'],
    goggles: ['core', 'Pick a lens for the sky — sunny lens for bluebird, low-light lens if clouds roll in.'],
    socks: ['core', 'One pair of merino ski socks — no need to double up.'],
    'neck gaiter': ['skip', 'Skip the gaiter today — too warm for it.'],
  },
  cold: {
    'ski jacket': ['core', 'Insulated jacket — windproof and waterproof, with pit zips for the lift.'],
    'ski pants': ['core', 'Insulated pants — full coverage, no vents needed.'],
    'base layer top': ['core', 'Midweight merino crew — your main warmth layer.'],
    'base layer leggings': ['core', 'Midweight merino leggings — keeps your legs warm all day.'],
    'mid layer': ['core', 'A fleece mid layer adds the warmth your jacket doesn’t.'],
    'gloves/mittens': ['core', 'Warm gloves — insulated, waterproof, with a snug cuff.'],
    helmet: ['core', 'Helmet and goggles — keep the vents mostly closed.'],
    goggles: ['core', 'Helmet and goggles — a low-light lens helps if clouds roll in.'],
    socks: ['core', 'One pair of merino ski socks — thick enough on their own.'],
    'neck gaiter': ['core', 'A gaiter keeps the wind off your neck and chin.'],
  },
  verycold: {
    'ski jacket': ['core', 'Insulated jacket, fully zipped — no gaps for the wind.'],
    'ski pants': ['core', 'Insulated pants — layer your base leggings underneath.'],
    'base layer top': ['core', 'Heavyweight merino crew — your warmest base layer.'],
    'base layer leggings': ['core', 'Heavyweight merino leggings — don’t skimp here.'],
    'mid layer': ['core', 'A puffy mid layer — the most warmth for the least bulk.'],
    'gloves/mittens': ['core', 'Mittens beat gloves today — warmer fingers, less wind.'],
    helmet: ['core', 'Helmet and goggles — keep every vent closed.'],
    goggles: ['core', 'Helmet and goggles — a low-light lens for flat light.'],
    socks: ['core', 'Thick merino socks — and bring toe warmers.'],
    'neck gaiter': ['core', 'Pull the gaiter up over your nose — or swap in a balaclava.'],
  },
  extreme: {
    'ski jacket': ['core', 'Fully insulated jacket, zipped to the chin — seal every gap.'],
    'ski pants': ['core', 'Insulated pants over heavyweight base leggings.'],
    'base layer top': ['core', 'Heavyweight merino crew — your warmest base layer.'],
    'base layer leggings': ['core', 'Heavyweight merino leggings — non-negotiable today.'],
    'mid layer': ['core', 'A puffy mid layer — maximum warmth, minimum bulk.'],
    'gloves/mittens': ['core', 'Mittens + hand warmers — gloves won’t cut it.'],
    helmet: ['core', 'Helmet and goggles — vents shut, no exposed skin.'],
    goggles: ['core', 'Helmet and goggles — low-light lens, full coverage.'],
    socks: ['core', 'Thick merino socks + toe warmers — cold feet end the day early.'],
    'neck gaiter': ['core', 'Full face coverage — gaiter up, or a facemask.'],
  },
  unknown: {
    'ski jacket': ['core', 'Check the forecast — dress for the coldest part of the day.'],
    'ski pants': ['core', 'Check the forecast — dress for the coldest part of the day.'],
    'base layer top': ['core', 'A merino base layer is the safe default.'],
    'base layer leggings': ['core', 'A merino base layer is the safe default.'],
    'mid layer': ['core', 'Bring a mid layer — you can always take it off.'],
    'gloves/mittens': ['core', 'Warm gloves or mittens — bring both if you can.'],
    helmet: ['core', 'Helmet and goggles as always.'],
    goggles: ['core', 'Helmet and goggles as always.'],
    socks: ['core', 'Merino ski socks — one pair.'],
    'neck gaiter': ['core', 'A gaiter is light to pack and useful if the wind picks up.'],
  },
};

// Band labels + the article that goes with them ("an extreme cold outfit",
// "a cold outfit"). Kept as data so the intro reads correctly for every band.
const BAND_LABEL = { mild: 'mild', cold: 'cold', verycold: 'very cold', extreme: 'extreme cold', unknown: 'unknown' };
const BAND_ARTICLE = { mild: 'a', cold: 'a', verycold: 'a', extreme: 'an', unknown: 'an' };

/** Wardrobe spec for a temperature band. Returns { cat: { status, tip } }. */
export function wardrobeFor(band) {
  const spec = SPEC[band] || SPEC.unknown;
  const out = {};
  for (const s of SLOTS) { const [status, tip] = spec[s.cat]; out[s.cat] = { status, tip }; }
  return out;
}

/** Group catalog products by category, keeping catalog order (first = default colour). */
export function groupByCategory(products) {
  const g = {};
  for (const p of products || []) {
    if (!p || p.active === false) continue;
    (g[p.category] = g[p.category] || []).push(p);
  }
  return g;
}

/**
 * Group one category's products by colour, keeping first-seen colour order and
 * catalog order inside each colour. Returns [{ color, products }].
 * Works for the 40-product catalog and the ~80-product expansion alike.
 */
export function groupByColor(products) {
  const groups = [];
  const byColor = new Map();
  for (const p of products || []) {
    if (!p) continue;
    let g = byColor.get(p.color);
    if (!g) { g = { color: p.color, products: [] }; byColor.set(p.color, g); groups.push(g); }
    g.products.push(p);
  }
  return groups;
}

const LS_KEY = 'ski.wardrobe';
function loadChoices() {
  try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch { return {}; }
}
function saveChoices(c) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(c)); } catch {}
}

// Stored choice if that product still exists in the catalog, else the first product.
function chosenFor(list, choices, cat) {
  return (list || []).find(p => p.product_id === choices[cat]) || list?.[0] || null;
}

function statusTag(status) {
  return status === 'skip' ? `<span class="wskip">Skip today</span>`
    : status === 'optional' ? `<span class="wopt">Optional</span>` : '';
}

// One cell of the composed flat-lay: the currently selected piece for a category,
// in its fixed template position. `cur` may be null (empty category).
function cellHtml(slot, products, chosen, specEntry) {
  const cur = chosen;
  const s = specEntry || { status: 'core', tip: '' };
  const img = cur
    ? `<img class="wcell-img" src="${esc(cur.image_url)}" alt="${esc(cur.brand + ' ' + cur.product_name + ' — ' + cur.color)}" loading="lazy" decoding="async" onerror="this.closest('.wcell').classList.add('wcell-broken');this.remove()">`
    : `<div class="wcell-img wcell-missing" aria-hidden="true">—</div>`;
  const brand = cur ? `<span class="wcell-brand">${esc(cur.brand)} · ${esc(cur.color)}</span>` : '';
  return `<figure class="wcell st-${s.status}" data-cat="${esc(slot.cat)}">
    ${img}
    <figcaption class="wcell-cap">
      <span class="wcell-head"><b>${esc(slot.label)}</b>${statusTag(s.status)}</span>
      ${brand}
    </figcaption>
  </figure>`;
}

// The composed outfit: all 10 slots in the fixed three-column template.
function flatLayHtml(catalog, choices, spec) {
  const col = cats => cats.map(cat => {
    const slot = SLOT_BY_CAT[cat];
    return cellHtml(slot, catalog[cat], chosenFor(catalog[cat], choices, cat), spec[cat]);
  }).join('');
  return `<div class="wflat" role="group" aria-label="Your outfit">
    <div class="wflat-col wflat-left">${col(FLATLAY.left)}</div>
    <div class="wflat-col wflat-centre">${col(FLATLAY.centre)}</div>
    <div class="wflat-col wflat-right">${col(FLATLAY.right)}</div>
  </div>`;
}

function chipsHtml(catalog, openCat) {
  return VISIBLE_SLOTS.map(slot => {
    const n = (catalog[slot.cat] || []).length;
    return `<button type="button" class="wchip" role="tab" data-cat="${esc(slot.cat)}" aria-selected="${slot.cat === openCat ? 'true' : 'false'}">${esc(slot.label)} <span class="wchip-n">${n}</span></button>`;
  }).join('');
}

function thumbHtml(p, selected) {
  const label = `${p.brand} ${p.product_name} — ${p.color}`;
  return `<button type="button" class="wthumb" data-cat="${esc(p.category)}" data-pid="${esc(p.product_id)}" data-color="${esc(p.color)}" aria-label="${esc(label)}" aria-pressed="${selected ? 'true' : 'false'}">
    <img src="${esc(p.image_url)}" alt="" loading="lazy" decoding="async">
    <span class="wthumb-brand">${esc(p.brand)}</span>
    <span class="wthumb-color">${esc(p.color)}</span>
    <span class="wthumb-badge" aria-hidden="true">In outfit</span>
  </button>`;
}

// The browser panel for the open category: its tip, then all its pieces in
// one horizontal wrapping row of thumbnails (colour shown on each tile).
function browserHtml(catalog, choices, spec, openCat) {
  const slot = SLOT_BY_CAT[openCat] || VISIBLE_SLOTS[0];
  const list = catalog[slot.cat] || [];
  const cur = chosenFor(list, choices, slot.cat);
  const s = spec[slot.cat] || { status: 'core', tip: '' };
  const thumbsHtml = list.length
    ? `<div class="wthumbs">${list.map(p => thumbHtml(p, cur && p.product_id === cur.product_id)).join('')}</div>`
    : `<p class="muted">No pieces in this category yet.</p>`;
  return `<p class="wtip">${esc(s.tip)}</p>${thumbsHtml}`;
}

/**
 * Render the customizer into `el` for the given forecast day.
 * `catalog` is the grouped wardrobe catalog (groupByCategory output).
 * `ctx` = { band } — the temperature band for the day (from outfitFor).
 * Returns the band used. Safe to call again when the resort/day changes: colour
 * choices persist in localStorage and are kept across re-renders.
 */
export function renderWardrobe(el, day, catalog, ctx = {}) {
  if (!el) return null;
  const band = (day ? outfitFor(day).band : 'unknown');
  const spec = wardrobeFor(band);
  const choices = loadChoices();
  const bandLabel = BAND_LABEL[band] || band;
  const article = BAND_ARTICLE[band] || 'a';
  const openCat = 'ski jacket';
  el.innerHTML = `<div class="wcustom">
    <div class="wcustom-head">
      <h2>Build your outfit</h2>
      <p class="wcustom-sub">Today’s mountain calls for <b>${article} ${esc(bandLabel)} outfit</b> — tap a category below to swap a piece, and watch the outfit change. Pieces marked “Skip today” or “Optional” are still here to play with.</p>
    </div>
    <h3 class="wsec">Your outfit</h3>
    ${flatLayHtml(catalog, choices, spec)}
    <h3 class="wsec">Pick a piece</h3>
    <div class="wchips" role="tablist" aria-label="Clothing categories">${chipsHtml(catalog, openCat)}</div>
    <div class="wbrowser" data-cat="${esc(openCat)}">${browserHtml(catalog, choices, spec, openCat)}</div>
    <p class="wcustom-note">Photos are real products from Backcountry, shown so you can see the colours — this is a wardrobe guide, not a shop. No prices or buy links here.</p>
  </div>`;
  el._wardrobe = { catalog, band, spec, openCat };
  return band;
}

/** Update one composed-outfit cell after a piece is picked. Restores the photo
 *  if it was previously removed by a load error. */
function updateCell(wrap, cat, prod) {
  const cell = wrap.querySelector(`.wcell[data-cat="${cat}"]`);
  if (!cell) return;
  const alt = `${prod.brand} ${prod.product_name} — ${prod.color}`;
  const img = cell.querySelector('.wcell-img');
  if (img && img.tagName === 'IMG') {
    img.src = prod.image_url;
    img.alt = alt;
    cell.classList.remove('wcell-broken');
  } else {
    // No photo element: either the placeholder div (empty category) or a photo
    // removed earlier by a load error — (re)create it in front of the caption.
    const fresh = document.createElement('img');
    fresh.className = 'wcell-img';
    fresh.src = prod.image_url;
    fresh.alt = alt;
    fresh.loading = 'lazy';
    fresh.decoding = 'async';
    fresh.onerror = () => { cell.classList.add('wcell-broken'); fresh.remove(); };
    if (img) img.replaceWith(fresh);
    else cell.prepend(fresh);
    cell.classList.remove('wcell-broken');
  }
  const brand = cell.querySelector('.wcell-brand');
  if (brand) brand.textContent = `${prod.brand} · ${prod.color}`;
}

/** Click handling for category chips and piece thumbnails. Call once on the customizer root. */
export function bindWardrobe(root = document) {
  root.addEventListener('click', e => {
    const chip = e.target.closest('.wchip');
    const thumb = e.target.closest('.wthumb');
    if (!chip && !thumb) return;
    const wrap = document.querySelector('#wp-wardrobe');
    const state = wrap?._wardrobe;
    if (!state) return;
    if (chip) {
      // Open a category: swap the browser panel, keep the outfit as-is.
      const cat = chip.dataset.cat;
      if (!cat || cat === state.openCat) return;
      state.openCat = cat;
      wrap.querySelectorAll('.wchip').forEach(c => c.setAttribute('aria-selected', String(c.dataset.cat === cat)));
      const browser = wrap.querySelector('.wbrowser');
      if (browser) {
        browser.dataset.cat = cat;
        browser.innerHTML = browserHtml(state.catalog, loadChoices(), state.spec, cat);
      }
      return;
    }
    // Pick a piece: persist, update the composed outfit + thumbnail states, fire analytics.
    const cat = thumb.dataset.cat;
    const list = state.catalog[cat] || [];
    const prod = list.find(p => p.product_id === thumb.dataset.pid);
    if (!prod) return;
    const choices = loadChoices(); choices[cat] = prod.product_id; saveChoices(choices);
    updateCell(wrap, cat, prod);
    const browser = thumb.closest('.wbrowser');
    if (browser) browser.querySelectorAll('.wthumb').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pid === prod.product_id)));
    outfitColorChanged(cat, prod.color, state.band, prod.product_id);
  });
}
