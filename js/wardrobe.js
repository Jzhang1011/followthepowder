// What to Wear outfit customizer: a flat-lay of real Backcountry products with colour
// swatches. Pick a colour, see that garment's real product photo change. Not a game —
// no points or goals. Data: data/wardrobe.json (affiliate-ready catalog; prices and
// affiliate links are intentionally null/hidden — affiliate is on hold). The wardrobe
// spec extends core.js outfitFor: the band for the selected day decides which pieces
// are core / optional / skippable and what each piece should do. Copy is English only
// (site is English-only); the rest of the page still uses i18n for its own strings.
import { outfitFor } from './core.js?v=0380991dcb';
import { outfitColorChanged } from './analytics.js?v=0380991dcb';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The 10 garment slots, in flat-lay order. `cat` matches data/wardrobe.json category.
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

const LS_KEY = 'ski.wardrobe';
function loadChoices() {
  try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch { return {}; }
}
function saveChoices(c) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(c)); } catch {}
}

function swatchBtn(p, selected) {
  const label = `${p.brand} ${p.product_name} — ${p.color}`;
  return `<button type="button" class="wsw" data-cat="${esc(p.category)}" data-pid="${esc(p.product_id)}" data-color="${esc(p.color)}" title="${esc(label)}" aria-label="${esc(label)}" aria-pressed="${selected ? 'true' : 'false'}" style="--sw:${esc(p.swatch || '#999')}"><span class="sr-only">${esc(p.color)}</span></button>`;
}

function slotHtml(slot, products, chosen, spec, band) {
  const list = products || [];
  const cur = list.find(p => p.product_id === chosen) || list[0];
  const s = spec[slot.cat] || { status: 'core', tip: '' };
  const statusTag = s.status === 'skip' ? `<span class="wskip">Skip today</span>`
    : s.status === 'optional' ? `<span class="wopt">Optional</span>` : '';
  const img = cur
    ? `<img class="wimg" src="${esc(cur.image_url)}" alt="${esc(cur.brand + ' ' + cur.product_name + ' — ' + cur.color)}" loading="lazy" decoding="async" onerror="this.closest('.wslot').classList.add('wimg-broken');this.remove()">`
    : `<div class="wimg wimg-missing" aria-hidden="true">—</div>`;
  const name = cur ? `<p class="wprod">${esc(cur.brand)} · ${esc(cur.color)}</p>` : '';
  const swatches = list.map(p => swatchBtn(p, cur && p.product_id === cur.product_id)).join('');
  return `<div class="wslot st-${s.status}" data-cat="${esc(slot.cat)}" data-band="${esc(band)}">
    ${img}
    <div class="wslot-body">
      <div class="wslot-head"><b>${esc(slot.label)}</b>${statusTag}</div>
      ${name}
      <div class="wswatches" role="group" aria-label="${esc(slot.label)} colours">${swatches}</div>
      <p class="wtip">${esc(s.tip)}</p>
    </div>
  </div>`;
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
  const bandLabel = { mild: 'Mild', cold: 'Cold', verycold: 'Very cold', extreme: 'Extreme cold', unknown: 'Unknown' }[band] || band;
  el.innerHTML = `<div class="wcustom">
    <div class="wcustom-head">
      <h2>Build your outfit</h2>
      <p class="wcustom-sub">Tap a colour to see that piece change. Today’s mountain calls for a <b>${esc(bandLabel.toLowerCase())}</b> outfit — pieces marked “Skip today” or “Optional” are still here to play with.</p>
    </div>
    <div class="wgrid">${SLOTS.map(slot => slotHtml(slot, catalog[slot.cat], choices[slot.cat], spec, band)).join('')}</div>
    <p class="wcustom-note">Photos are real products from Backcountry, shown so you can see the colours — this is a wardrobe guide, not a shop. No prices or buy links here.</p>
  </div>`;
  el._wardrobe = { catalog, band };
  return band;
}

/** Click handling for swatches. Call once on the customizer root. */
export function bindWardrobe(root = document) {
  root.addEventListener('click', e => {
    const sw = e.target.closest('.wsw');
    if (!sw) return;
    const slot = sw.closest('.wslot');
    if (!slot) return;
    const cat = sw.dataset.cat;
    const state = slot.parentElement?.closest('#wp-wardrobe')?._wardrobe
      || document.querySelector('#wp-wardrobe')?._wardrobe;
    if (!state) return;
    const list = state.catalog[cat] || [];
    const prod = list.find(p => p.product_id === sw.dataset.pid);
    if (!prod) return;
    // Persist choice, update this slot's photo/name/swatch states, fire analytics.
    const choices = loadChoices(); choices[cat] = prod.product_id; saveChoices(choices);
    const img = slot.querySelector('.wimg');
    if (img && img.tagName === 'IMG') {
      img.src = prod.image_url;
      img.alt = `${prod.brand} ${prod.product_name} — ${prod.color}`;
      slot.classList.remove('wimg-broken');
    }
    const name = slot.querySelector('.wprod');
    if (name) name.textContent = `${prod.brand} · ${prod.color}`;
    slot.querySelectorAll('.wsw').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pid === prod.product_id)));
    outfitColorChanged(cat, prod.color, state.band, prod.product_id);
  });
}
