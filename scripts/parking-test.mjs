// Unit tests for day-aware parking summaries. Run: node --test scripts/parking-test.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { zonedParts, ruleMatchesDay, todayStatus, parkingHtml, parkingPeekHtml, loadParking } = await import(pathToFileURL(join(root, 'js/parking.js')).href);

const raw = JSON.parse(readFileSync(join(root, 'data/parking.json'), 'utf8'));
await loadParking(async () => raw);

const ids = Object.keys(raw.resorts);
test('catalog-sized parking file', () => {
  const catalog = JSON.parse(readFileSync(join(root, 'data/catalog.json'), 'utf8'));
  const catalogIds = catalog.resorts.map(r => r.id);
  assert.equal(ids.length, catalogIds.length);
  assert.deepEqual([...ids].sort(), [...catalogIds].sort());
  for (const id of ids) {
    const r = raw.resorts[id];
    assert.ok(r.headline, id);
    assert.ok(r.infoUrl, id);
    assert.ok(r.checked, id);
    assert.ok(Array.isArray(r.lots) && r.lots.length, id);
    assert.ok(Array.isArray(r.today) && r.today.length, id);
    assert.ok(Array.isArray(r.sources) && r.sources.length, id);
  }
});

const t = (k, ...a) => { let s = ({ park_today: 'Today', park_h: 'Parking', park_free: 'Free', park_paid: 'Paid (pay on arrival)', park_res: 'Reservation', park_book: 'Book parking', park_info: 'Official parking info', park_unlisted: 'Price not listed', park_checked: 'Checked {0}', park_nohold: 'no hold', park_sources: 'Sources', park_lots: 'Lots & details' })[k] || k; a.forEach((v, i) => { s = s.replace(`{${i}}`, v); }); return s; };

// Tuesday Dec 1, 2026 10:00 America/Denver = 17:00 UTC
const tueMorning = new Date('2026-12-01T17:00:00Z');
const satMorningJan = new Date('2027-01-09T17:00:00Z'); // Sat Jan 9 2027 10 AM MT
const satAfternoonJan = new Date('2027-01-09T20:30:00Z'); // 1:30 PM MT
const parkCityNoon = new Date('2026-12-01T19:05:00Z'); // 12:05 PM MT

test('zonedParts uses resort timezone', () => {
  const z = zonedParts(tueMorning, 'America/Denver');
  assert.equal(z.ymd, '2026-12-01');
  assert.equal(z.weekday, 'tue');
  assert.equal(z.hm, '10:00');
});

test('A-Basin: free on a Tuesday in December, required Saturday morning in season', () => {
  const a = raw.resorts.abasin;
  assert.equal(todayStatus(a, tueMorning).status, 'free');
  const sat = todayStatus(a, satMorningJan);
  assert.equal(sat.status, 'reservation_required');
  assert.equal(todayStatus(a, satAfternoonJan).status, 'free');
});

test('Alta: not required Dec 1, required Saturday in season before 1 PM', () => {
  const a = raw.resorts.alta;
  assert.equal(todayStatus(a, tueMorning).status, 'free');
  const sat = new Date('2026-12-12T17:00:00Z'); // Sat Dec 12 2026 10 AM MT, after Dec 11 start
  assert.equal(todayStatus(a, sat).status, 'reservation_required');
  // holiday Monday Jan 18 2027
  const hol = new Date('2027-01-18T17:00:00Z');
  assert.equal(todayStatus(a, hol).status, 'reservation_required');
});

test('Park City required before noon on Dec 1, not after', () => {
  const p = raw.resorts['park-city'];
  assert.equal(todayStatus(p, tueMorning).status, 'reservation_required');
  assert.notEqual(todayStatus(p, parkCityNoon).status, 'reservation_required');
});

test('Loveland is always free', () => {
  assert.equal(todayStatus(raw.resorts.loveland, tueMorning).status, 'free');
  assert.equal(todayStatus(raw.resorts.loveland, satMorningJan).status, 'free');
});

test('Powder Mountain paid on Saturday before 1 PM, free on Tuesday', () => {
  assert.equal(todayStatus(raw.resorts['powder-mountain'], tueMorning).status, 'free');
  const sat = new Date('2026-12-05T17:00:00Z'); // Sat Dec 5 10 AM MT
  assert.equal(todayStatus(raw.resorts['powder-mountain'], sat).status, 'paid');
});

test('Brighton Christmas exception: Dec 25 2026 is Friday but not a required holiday', () => {
  const xmas = new Date('2026-12-25T17:00:00Z'); // Fri 10 AM MT
  // except Dec 25, and from Dec 4, Friday would otherwise require a reservation
  // except should exclude it
  const st = todayStatus(raw.resorts.brighton, xmas);
  assert.equal(st.status, 'free', JSON.stringify(st));
});

test('html includes booking link, no live-availability wording, and official info', () => {
  const html = parkingHtml('alta', t, tueMorning);
  assert.match(html, /Book parking/);
  assert.match(html, /reserve\.inflowparking\.com/);
  assert.match(html, /Official parking info/);
  assert.doesNotMatch(html.toLowerCase(), /spots? (left|available|open now)|live availability|held until you arrive/);
  assert.match(html, /no hold/);
  const love = parkingHtml('loveland', t, tueMorning);
  assert.doesNotMatch(love, /Book parking/);
  assert.match(love, /Free parking/);
});

test('every resort renders a card', () => {
  for (const id of ids) {
    const html = parkingHtml(id, t, tueMorning);
    assert.ok(html.includes('class="park"'), id);
    assert.ok(html.includes('Official parking info'), id);
  }
});

test('ruleMatchesDay honors date ranges', () => {
  const z = zonedParts(tueMorning, 'America/Denver');
  assert.equal(ruleMatchesDay({ days: ['sat'], from: '2027-01-02', to: '2027-05-02' }, z), false);
  const zsat = zonedParts(satMorningJan, 'America/Denver');
  assert.equal(ruleMatchesDay({ days: ['sat','sun'], from: '2027-01-02', to: '2027-05-02' }, zsat), true);
});

test('sources footer, markers, and no inline caveats in the main card', () => {
  const stripSrc = html => html.replace(/<div class="park-src"[\s\S]*?<\/div>/, '');
  const caveats = /confirm before you go|per resort statements|last season'?s price|Source: Ski Utah|Official FAQ did not list|could not be read|did not load during research|\(reported\)|Ski Utah lists/i;

  const steam = parkingHtml('steamboat', t, tueMorning);
  assert.match(steam, /class="park-src"/);
  assert.match(steam, /steamboatpilot\.com/);
  assert.match(steam, /News report, Nov 2026/);
  assert.match(steam, /<sup class="park-cite">\*<\/sup>/);
  assert.doesNotMatch(stripSrc(steam), caveats);
  assert.doesNotMatch(steam, /\(reported\)/);
  assert.match(steam, /\$15 Mon–Thu, \$20 Fri–Sun/);

  const cb = parkingHtml('crested-butte', t, tueMorning);
  assert.match(cb, /2025\/26 season/);
  assert.match(cb, /skicb\.com/);
  assert.doesNotMatch(stripSrc(cb), /last season/i);
  assert.match(cb, /\$20 non-peak, \$30 peak<sup class="park-cite">\*<\/sup>/);

  const sb = parkingHtml('snowbasin', t, tueMorning);
  assert.match(sb, /Ski Utah/);
  assert.match(sb, /skiutah\.com/);
  assert.doesNotMatch(stripSrc(sb), /Source: Ski Utah/);

  const beach = parkingHtml('abasin', t, tueMorning);
  assert.match(beach, /Price not listed/);

  for (const id of ids) {
    const html = parkingHtml(id, t, tueMorning);
    assert.match(html, /Sources/, id);
    assert.doesNotMatch(stripSrc(html), caveats, id);
  }
});

test('peek shows summary, today line, and book button when a URL exists', () => {
  const alta = parkingPeekHtml('alta', t, tueMorning);
  assert.match(alta, /park-peek/);
  assert.match(alta, /Reservation required Fri–Sun/);
  assert.match(alta, /Today:/);
  assert.match(alta, /Book parking/);
  assert.match(alta, /Lots &amp; details|Lots & details/);
  const steam = parkingPeekHtml('steamboat', t, tueMorning);
  assert.match(steam, /Paid parking; Upper Knoll/);
  assert.doesNotMatch(steam, /Book parking/);
  assert.doesNotMatch(steam, /park-src/);
});

test('Palisades: free midweek Dec 1, required Saturday Dec 5 before 1 PM PT', () => {
  const p = raw.resorts.palisades;
  const tuePT = new Date('2026-12-01T18:00:00Z'); // 10 AM PT
  assert.equal(todayStatus(p, tuePT).status, 'free');
  const satAM = new Date('2026-12-05T18:00:00Z'); // Sat Dec 5 10 AM PT
  assert.equal(todayStatus(p, satAM).status, 'reservation_required');
  const satPM = new Date('2026-12-05T21:30:00Z'); // 1:30 PM PT
  assert.equal(todayStatus(p, satPM).status, 'free');
});

test('Crystal: required Saturday morning through Mar 28, not after noon or midweek', () => {
  const c = raw.resorts.crystal;
  const satAM = new Date('2027-01-09T18:00:00Z'); // Sat Jan 9 10 AM PT
  assert.equal(todayStatus(c, satAM).status, 'reservation_required');
  const satPM = new Date('2027-01-09T20:30:00Z'); // 12:30 PM PT
  assert.equal(todayStatus(c, satPM).status, 'free');
  const tuePT = new Date('2026-12-01T18:00:00Z');
  assert.equal(todayStatus(c, tuePT).status, 'free');
  const afterSeason = new Date('2027-04-03T18:00:00Z'); // Sat after Mar 28
  assert.equal(todayStatus(c, afterSeason).status, 'free');
});

test('Whistler: no reservation required on Tuesday Dec 1; required Saturday morning', () => {
  const w = raw.resorts.whistler;
  const tuePT = new Date('2026-12-01T18:00:00Z'); // 10 AM PT
  assert.notEqual(todayStatus(w, tuePT).status, 'reservation_required');
  const satAM = new Date('2026-12-05T16:00:00Z'); // Sat Dec 5 8 AM PT
  assert.equal(todayStatus(w, satAM).status, 'reservation_required');
  const satLate = new Date('2026-12-05T19:00:00Z'); // 11 AM PT, after 10:30
  assert.notEqual(todayStatus(w, satLate).status, 'reservation_required');
});

test('Canadian prices are labelled CAD', () => {
  const cyp = parkingHtml('cypress', t, tueMorning);
  assert.match(cyp, /CAD \$15/);
  assert.match(cyp, /CAD \$10/);
  const blu = parkingHtml('blue-mountain-on', t, tueMorning);
  assert.match(blu, /CAD \$15/);
  assert.match(blu, /CAD \$30/);
  const wh = parkingHtml('whistler', t, tueMorning);
  assert.match(wh, /CAD \$21/);
  assert.match(wh, /CAD \$13/);
});

test('known systems that do not require a general reservation this season', () => {
  const tueMT = new Date('2026-12-05T17:00:00Z'); // Sat 10 AM MT
  assert.notEqual(todayStatus(raw.resorts['big-sky'], tueMT).status, 'reservation_required');
  assert.notEqual(todayStatus(raw.resorts['jackson-hole'], tueMT).status, 'reservation_required');
  assert.notEqual(todayStatus(raw.resorts.mammoth, new Date('2026-12-05T18:00:00Z')).status, 'reservation_required');
  const bach = todayStatus(raw.resorts['mt-bachelor'], new Date('2026-12-05T18:00:00Z'));
  assert.notEqual(bach.status, 'reservation_required');
});
