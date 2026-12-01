// Published parking policy for catalog CO/UT resorts (data/parking.json).
// Pure helpers can be unit-tested in Node. This is not live lot availability
// and never claims a space is held.
const GROUPS = [
  { id: 'free', key: 'park_free' },
  { id: 'paid', key: 'park_paid' },
  { id: 'reservation', key: 'park_res' }
];
const DOW = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

let data = null, pending = null;

export function parkingData() { return data; }

export async function loadParking(getJson) {
  if (data) return data;
  if (pending) return pending;
  pending = getJson(`data/parking.json?v=${Math.floor(Date.now() / 600000)}`)
    .then(j => { data = j; return j; })
    .finally(() => { pending = null; });
  return pending;
}

export function parkingOf(id) { return data?.resorts?.[id] || null; }

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Calendar date + time in a resort time zone. */
export function zonedParts(date, tz = 'America/Denver') {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  const o = {};
  for (const p of fmt.formatToParts(date)) if (p.type !== 'literal') o[p.type] = p.value;
  const ymd = `${o.year}-${o.month}-${o.day}`;
  const hm = `${o.hour}:${o.minute}`;
  const weekday = { Sun: 'sun', Mon: 'mon', Tue: 'tue', Wed: 'wed', Thu: 'thu', Fri: 'fri', Sat: 'sat' }[o.weekday] || 'sun';
  return { ymd, hm, weekday, year: +o.year, month: +o.month, day: +o.day };
}

function inRange(ymd, from, to) {
  if (from && ymd < from) return false;
  if (to && ymd > to) return false;
  return true;
}
function expandSpan(s) {
  if (s.includes('/')) { const [a, b] = s.split('/'); return { from: a, to: b }; }
  return { from: s, to: s };
}
function holidayHit(ymd, holidays = [], except = []) {
  if (except?.includes(ymd)) return false;
  return (holidays || []).some(h => { const { from, to } = expandSpan(h); return inRange(ymd, from, to); });
}

/** True if a today-rule applies to this zoned calendar day (time is checked separately). */
export function ruleMatchesDay(rule, z) {
  if (rule.dates && !rule.dates.includes(z.ymd)) return false;
  if (rule.dates && rule.dates.includes(z.ymd)) return true;
  if (rule.except?.includes(z.ymd)) return false;
  if (!inRange(z.ymd, rule.from, rule.to)) return false;
  if (rule.days && !rule.days.includes(z.weekday) && !holidayHit(z.ymd, rule.holidays, rule.except)) return false;
  if (!rule.days && rule.holidays && !holidayHit(z.ymd, rule.holidays, rule.except)) return false;
  return true;
}

export function todayStatus(entry, now = new Date()) {
  const z = zonedParts(now, entry.tz || 'America/Denver');
  const rules = entry.today || [];
  for (const rule of rules) {
    if (!ruleMatchesDay(rule, z)) continue;
    if (rule.status === 'reservation_required' && rule.until && z.hm >= rule.until) continue;
    if (rule.status === 'paid' && rule.until && z.hm >= rule.until) continue;
    return { ...rule, z };
  }
  return { status: 'free', label: 'see details below', z };
}

function clock(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const am = h < 12, h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${am ? 'AM' : 'PM'}` : `${h12} ${am ? 'AM' : 'PM'}`;
}

function todayLine(entry, t, now) {
  const s = todayStatus(entry, now);
  const prefix = t('park_today');
  const label = s.label || '';
  if (s.status === 'reservation_required') return { text: `${prefix}: ${label}`, cls: 'req' };
  if (s.status === 'reservation_optional') return { text: `${prefix}: ${label}`, cls: 'opt' };
  if (s.status === 'paid') return { text: `${prefix}: ${label}`, cls: 'paid' };
  return { text: `${prefix}: ${label}`, cls: 'ok' };
}

function priceText(lot, t) {
  if (lot.price) return lot.price;
  return t('park_unlisted');
}

function lotHtml(lot, t) {
  const book = lot.bookingUrl
    ? `<p><a class="park-lot-book" data-park-link="parking_booking" href="${esc(lot.bookingUrl)}" target="_blank" rel="noopener">${esc(t('park_book'))} ↗</a></p>` : '';
  return `<li class="park-lot">
    <b>${esc(lot.name)}</b>
    <span class="park-price">${esc(priceText(lot, t))}</span>
    ${lot.when ? `<p>${esc(lot.when)}</p>` : ''}
    ${lot.carpool ? `<p>${esc(lot.carpool)}</p>` : ''}
    ${lot.notes ? `<p>${esc(lot.notes)}</p>` : ''}
    ${book}
  </li>`;
}

function formatChecked(ymd, locale = 'en-US') {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 18)); // afternoon UTC ≈ date in ET/MT
  try { return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(dt); }
  catch { return ymd; }
}

/** Render the parking card HTML for a resort id, or '' if we have no data. */
export function parkingHtml(id, t, now = new Date(), locale = 'en-US') {
  const entry = parkingOf(id); if (!entry) return '';
  const today = todayLine(entry, t, now);
  const groups = GROUPS.map(g => {
    const lots = (entry.lots || []).filter(l => l.group === g.id);
    if (!lots.length) return '';
    return `<div class="park-g"><h4>${esc(t(g.key))}</h4><ul>${lots.map(l => lotHtml(l, t)).join('')}</ul></div>`;
  }).join('');
  const book = entry.bookingUrl
    ? `<a class="btn primary" data-park-link="parking_booking" href="${esc(entry.bookingUrl)}" target="_blank" rel="noopener">${esc(entry.bookingLabel || t('park_book'))} ↗</a>` : '';
  const more = (entry.moreBookings || []).map(b =>
    `<a class="park-more" data-park-link="parking_booking" href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.label)} ↗</a>`).join('');
  const info = entry.infoUrl
    ? `<a class="park-info" data-park-link="parking_info" href="${esc(entry.infoUrl)}" target="_blank" rel="noopener">${esc(t('park_info'))} ↗</a>` : '';
  const notes = (entry.notes || []).map(n => `<p class="park-note">${esc(n)}</p>`).join('');
  const checked = formatChecked(entry.checked || data?.updated || '2026-12-01', locale);
  return `<div class="park" data-parking="${esc(id)}">
    <h3 class="park-h">${esc(t('park_h'))}</h3>
    <p class="park-sum">${esc(entry.headline)}</p>
    <p class="park-today ${today.cls}">${esc(today.text)}</p>
    ${groups}
    <div class="park-act">${book}${more}${info}</div>
    ${notes}
    <p class="park-chk">${esc(t('park_checked', checked))} · ${esc(t('park_nohold'))}</p>
  </div>`;
}

export function renderParking(el, id, t, now, locale) {
  if (!el) return;
  const html = parkingHtml(id, t, now, locale);
  el.innerHTML = html;
  el.hidden = !html;
}

export { clock }; // used only if a caller wants a formatted cutoff
