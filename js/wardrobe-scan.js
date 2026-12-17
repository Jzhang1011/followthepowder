// My Ski Wardrobe receipt scanning — pure logic, no DOM, no imports, so it can be
// unit-tested in node. OCR itself (Tesseract.js, in-browser) lives in
// js/my-wardrobe.js; this module turns OCR text into candidate clothing items,
// suggests a wardrobe category from keywords, and matches candidates against the
// shared product catalog (data/wardrobe.json). Nothing here ever leaves the device.

// Lines that are never items: totals, tax, shipping, discounts, payment, headers.
const NOISE = /^(subtotal|sub\s*total|total|tax|vat|change|cash|balance|amount\s*due|items?\s*sold|thank\s*you|thanks|welcome|store|receipt|order|visa|mastercard|amex|american\s*express|debit|credit|card|payment|discount|savings|you\s*saved|coupon|markdown|promo|shipping|delivery|handling|gift\s*card|returns?|exchange|member|dividend|points?|compare\s+and\s+save|code(?:\s*:|\s+\d))/i;

/** Strip leading system/item codes from a receipt description, e.g.
 *  "0044 PATAGONIA NANO PUFF" -> "PATAGONIA NANO PUFF". A leading token is a
 *  code when it contains an underscore, is all digits with a leading zero, or
 *  is 4+ digits (an item/SKU number). Small plain numbers are quantities and
 *  mixed alphanumeric tokens are brands — both kept. Never strips the last token. */
export function stripCodes(desc) {
  const parts = String(desc || '').trim().split(/\s+/).filter(Boolean);
  while (parts.length > 1) {
    const tok = parts[0];
    const isCode = tok.indexOf('_') !== -1 ||
      (/^\d+$/.test(tok) && ((tok.length >= 2 && tok.charAt(0) === '0') || tok.length >= 4));
    if (!isCode) break;
    parts.shift();
  }
  return parts.join(' ');
}

/** Parse OCR text from a clothing receipt into candidate items.
 *  A line is a candidate when it ends with a price-like token and has a
 *  description before it. Size/colour sub-lines carry no price, so they are
 *  skipped naturally. Quantities come from a leading number ("2 SMARTWOOL
 *  SOCKS") or a "2 @ 24.00 NAME" pattern; quantity > 1 expands to that many
 *  candidates (two pairs of socks are two wardrobe items only if the user
 *  keeps both rows checked — suggest-then-confirm). Returns [{name, quantity}]. */
export function parseReceiptText(text) {
  const out = [];
  String(text || '').split(/\r?\n/).forEach(rawLine => {
    const line = rawLine.trim();
    if (!line) return;
    const m = line.match(/^(.*?)[\s]*\$?\s*(\d+[.,]\d{2})\s*[A-Za-z0-9]{0,4}$/);
    if (!m) return;
    let desc = m[1].trim();
    if (!desc) return;
    desc = stripCodes(desc); // codes first: a coded noise line must read as noise
    if (!desc) return;
    desc = desc.replace(/^code(?:\s*:\s*\d*|\s+\d+)\s*/i, '');
    if (!desc) return;
    if (/^[\d\s.,$]+$/.test(desc)) return; // only a price/number
    if (NOISE.test(desc.replace(/^[^A-Za-z0-9]+/, ''))) return;
    let qty = 1;
    const at = desc.match(/^(\d+(?:\.\d+)?)\s*@\s*\d+[.,]\d{2}\s+(.+)$/);
    if (at) { qty = Number(at[1]); desc = at[2].trim(); }
    else {
      const lead = desc.match(/^(\d+(?:\.\d+)?)\s+([A-Za-z].*)$/);
      if (lead) { qty = Number(lead[1]); desc = lead[2].trim(); }
    }
    desc = stripCodes(desc); // codes after a leading quantity
    if (!desc || /@/.test(desc)) return; // pricing fragment, no item name
    if (!/[A-Za-z]{3,}/.test(desc)) return; // OCR-mangled fragment, no real word
    if (!(qty > 0)) qty = 1;
    qty = Math.min(4, Math.round(qty)); // a receipt line is never 40 jackets
    // Title-case shouty receipt text for display; user can edit before adding.
    const name = desc === desc.toUpperCase()
      ? desc.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase())
      : desc;
    for (let i = 0; i < qty; i++) out.push({ name, quantity: qty });
  });
  return out;
}

// Category suggestion by keyword, most specific first. Returns a CAT_KEYS key
// or null when nothing matches (caller preselects a neutral default).
const CAT_RULES = [
  ['goggles', /\bgoggles?\b|\blens(es)?\b/],
  ['helmet', /\bhelmet\b/],
  ['gloves', /\bgloves?\b|\bmittens?\b|\bmitts?\b/],
  ['face', /\bgaiter\b|\bbalaclava\b|\bface\s*mask\b|\bneck\s*(warmer|tube)\b/],
  ['socks', /\bsocks?\b/],
  ['base-leggings', /\bleggings?\b|\blong\s*johns?\b|\bbottoms?\b.*\b(base|thermal|merino)\b|\b(base|thermal|merino)\b.*\bbottoms?\b/],
  ['base-top', /\bbase\s*layer\b|\bthermal\s*(top|shirt|crew)\b|\bmerino\s*(top|crew|shirt|200|250|150)\b|\bcrew\s*neck\b.*\bmerino\b/],
  ['pants', /\bpants?\b|\bbibs?\b|\btrousers\b/],
  ['mid', /\bfleece\b|\bmid\s*layer\b|\bmidlayer\b|\bhoody\b|\bhoodie\b|\bpuffy\b|\binsulated\s*(top|hoody|hoodie)\b|\bsweater\b|\bpullover\b/],
  ['jacket', /\bjacket\b|\bjkt\b|\bcoat\b|\bshell\b|\bparka\b|\banorak\b/]
];
export function suggestCategory(name) {
  const n = String(name || '').toLowerCase();
  for (const [key, re] of CAT_RULES) if (re.test(n)) return key;
  return null;
}

// --- catalog matching -------------------------------------------------------
const ABBREV = { jkt: 'jacket', pnt: 'pant', pants: 'pant', glv: 'glove', gloves: 'glove',
  mittens: 'mitten', socks: 'sock', leggings: 'legging', insul: 'insulated', wtrprf: 'waterproof' };
const STOP = new Set(['mens', 'men', 'womens', 'women', 'kids', 'kid', 'youth', 'unisex',
  'size', 'the', 'and', 'with', 'for', 'ski', 'snowboard', 'winter', 'new', 'xs', 's', 'm', 'l', 'xl', 'xxl']);
export function tokens(s) {
  return String(s || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/).filter(Boolean)
    .map(w => ABBREV[w] || w)
    .filter(w => !STOP.has(w) && !/^\d+$/.test(w));
}

/** Best catalog match for a scanned name, or null. Confident means the brand
 *  matches and at least two significant product-name tokens appear in the
 *  scanned line (or the whole product name is contained in it). Colour/size
 *  variants of the same product tie — first wins; the user can unmatch. */
export function matchProduct(name, products) {
  const cand = new Set(tokens(name));
  if (!cand.size) return null;
  let best = null, bestScore = 0;
  for (const p of products || []) {
    if (p.active === false) continue;
    const brandToks = tokens(p.brand);
    if (!brandToks.length || !brandToks.every(w => cand.has(w))) continue;
    const nameToks = [...new Set(tokens(p.product_name))].filter(w => !brandToks.includes(w));
    if (!nameToks.length) continue;
    const hits = nameToks.filter(w => cand.has(w)).length;
    const score = hits / nameToks.length;
    if ((hits >= 2 || score === 1) && score > bestScore) { best = p; bestScore = score; }
  }
  return best;
}

/** Brand guess for an unmatched candidate: a known catalog brand named at the
 *  start of the scanned line, else ''. */
export function guessBrand(name, products) {
  const cand = tokens(name);
  const brands = [...new Set((products || []).map(p => p.brand))];
  for (const b of brands) {
    const bt = tokens(b);
    if (bt.length && bt.every((w, i) => cand[i] === w)) return b;
  }
  return '';
}
