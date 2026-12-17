// My Ski Wardrobe recommendation rules — pure logic, no DOM, no imports, so it can be
// unit-tested in node. Items are the user's own registered clothing:
// {id, category, warmth (1-4), ...}. Bands come from core.js outfitFor(day):
// mild / cold / verycold / extreme (unknown is treated as cold here).
// The engine only ever picks items the user registered; a slot with nothing suitable
// is reported as a gap, never filled with an invented item.

// Internal category keys, in outfit order. `catalog` is the category string used by
// data/wardrobe.json products.
export const CATS = [
  { key: 'base-top', catalog: 'base layer top' },
  { key: 'base-leggings', catalog: 'base layer leggings' },
  { key: 'mid', catalog: 'mid layer' },
  { key: 'jacket', catalog: 'ski jacket' },
  { key: 'pants', catalog: 'ski pants' },
  { key: 'gloves', catalog: 'gloves/mittens' },
  { key: 'face', catalog: 'neck gaiter' },
  { key: 'socks', catalog: 'socks' },
  { key: 'goggles', catalog: 'goggles' },
  { key: 'helmet', catalog: 'helmet' }
];
export const CAT_KEYS = CATS.map(c => c.key);
export const catalogCatOf = key => CATS.find(c => c.key === key)?.catalog || null;
export const keyOfCatalogCat = cat => CATS.find(c => c.catalog === cat)?.key || null;

// Warmth is a CATEGORY-RELATIVE ordinal, never a universal scale: a "warm" (3) base
// layer and a "warm" (3) jacket are not equivalent, and the engine never compares
// warmth across categories. pickForSlot only ever sees items from one category, and
// TARGETS below translate each band into what that slot needs on its own scale
// (e.g. a cold day wants jacket 3 but base layer 2).
// Target warmth (1 lightweight … 4 very warm) per slot per band. 0 = warmth does not
// matter (goggles, helmet). `optional` slots are not a gap when missing in that band.
export const TARGETS = {
  mild:     { 'base-top': 1, 'base-leggings': 1, mid: 1, jacket: 1, pants: 1, gloves: 1, face: 1, socks: 1, goggles: 0, helmet: 0 },
  cold:     { 'base-top': 2, 'base-leggings': 2, mid: 2, jacket: 3, pants: 2, gloves: 3, face: 2, socks: 2, goggles: 0, helmet: 0 },
  verycold: { 'base-top': 3, 'base-leggings': 3, mid: 3, jacket: 3, pants: 3, gloves: 4, face: 3, socks: 3, goggles: 0, helmet: 0 },
  extreme:  { 'base-top': 4, 'base-leggings': 4, mid: 4, jacket: 4, pants: 3, gloves: 4, face: 4, socks: 4, goggles: 0, helmet: 0 }
};
const OPTIONAL = { mild: ['mid', 'face'], cold: [], verycold: [], extreme: [] };
// Sensible preselected warmth when adding an item of each category.
export const DEFAULT_WARMTH = { 'base-top': 2, 'base-leggings': 2, mid: 2, jacket: 3, pants: 2, gloves: 3, face: 2, socks: 2, goggles: 1, helmet: 1 };

const clampWarmth = w => Math.min(4, Math.max(1, Math.round(Number(w) || 2)));

/** Pick the owned item closest to the target warmth. In cold bands a tie prefers the
 *  warmer item (under-dressing is the risk); in mild it prefers the lighter one. */
export function pickForSlot(items, target, band) {
  if (!items.length) return null;
  if (!target) return items[0];
  const score = it => {
    const w = clampWarmth(it.warmth);
    const d = Math.abs(w - target);
    const tie = band === 'mild' ? (w > target ? 0.5 : 0) : (w < target ? 0.5 : 0);
    return d + tie;
  };
  return [...items].sort((a, b) => score(a) - score(b))[0];
}

/** Build the outfit for a band from the user's items.
 *  Returns [{slot, target, optional, chosen, alts, gap}] in CATS order.
 *  gap: null | 'none' (nothing registered) | 'light' (best registered item is more
 *  than one warmth step below target in a cold band). */
export function recommend(items, band) {
  const b = TARGETS[band] ? band : 'cold';
  const targets = TARGETS[b];
  const optional = OPTIONAL[b] || [];
  return CATS.map(({ key }) => {
    const owned = (items || []).filter(it => it.category === key);
    const target = targets[key];
    const chosen = pickForSlot(owned, target, b);
    const alts = owned.filter(it => it !== chosen);
    let gap = null;
    if (!chosen && !optional.includes(key)) gap = 'none';
    else if (chosen && b !== 'mild' && target && clampWarmth(chosen.warmth) < target - 1) gap = 'light';
    return { slot: key, target, optional: optional.includes(key), chosen, alts, gap };
  });
}
