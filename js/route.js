// Dynamic route helpers: OSRM route → polyline + legs, camera picking and road-event matching.
// Pure functions (no DOM) so they can be unit-tested in Node.

export const CO_BOX = { w: -109.0603, e: -102.0415, s: 36.9925, n: 41.0034 };
export const inCO = ([lon, lat]) => lon >= CO_BOX.w && lon <= CO_BOX.e && lat >= CO_BOX.s && lat <= CO_BOX.n;
export const UT_BOX = { w: -114.0529, e: -109.0418, s: 36.9975, n: 42.0017 };
export const inUT = ([lon, lat]) => lon >= UT_BOX.w && lon <= UT_BOX.e && lat >= UT_BOX.s && lat <= UT_BOX.n;
export const CA_BOX = { w: -124.4096, e: -114.1315, s: 32.5343, n: 42.0095 };
export const inCA = ([lon, lat]) => lon >= CA_BOX.w && lon <= CA_BOX.e && lat >= CA_BOX.s && lat <= CA_BOX.n;
export const NE_BOX = { w: -74.6, e: -69.9, s: 42.0, n: 45.2 };
export const inNE = ([lon, lat]) => lon >= NE_BOX.w && lon <= NE_BOX.e && lat >= NE_BOX.s && lat <= NE_BOX.n;
// Rockies states (one box each — the region spans four states, so no single box fits).
export const WY_BOX = { w: -111.06, e: -104.05, s: 41.0, n: 45.01 };
export const MT_BOX = { w: -116.05, e: -104.04, s: 44.36, n: 49.0 };
export const ID_BOX = { w: -117.24, e: -111.04, s: 42.0, n: 49.0 };
export const NM_BOX = { w: -109.05, e: -103.0, s: 31.33, n: 37.0 };
export const inWY = ([lon, lat]) => lon >= WY_BOX.w && lon <= WY_BOX.e && lat >= WY_BOX.s && lat <= WY_BOX.n;
export const inMT = ([lon, lat]) => lon >= MT_BOX.w && lon <= MT_BOX.e && lat >= MT_BOX.s && lat <= MT_BOX.n;
export const inID = ([lon, lat]) => lon >= ID_BOX.w && lon <= ID_BOX.e && lat >= ID_BOX.s && lat <= ID_BOX.n;
export const inNM = ([lon, lat]) => lon >= NM_BOX.w && lon <= NM_BOX.e && lat >= NM_BOX.s && lat <= NM_BOX.n;
export const inRK = p => inWY(p) || inMT(p) || inID(p) || inNM(p);
// Pacific Northwest states (one box each — the region spans three states, so no single box fits).
export const WA_BOX = { w: -124.79, e: -116.91, s: 45.54, n: 49.01 };
export const OR_BOX = { w: -124.57, e: -116.46, s: 41.99, n: 46.30 };
export const AK_BOX = { w: -179.15, e: -129.99, s: 51.21, n: 71.44 };
export const inWA = ([lon, lat]) => lon >= WA_BOX.w && lon <= WA_BOX.e && lat >= WA_BOX.s && lat <= WA_BOX.n;
export const inOR = ([lon, lat]) => lon >= OR_BOX.w && lon <= OR_BOX.e && lat >= OR_BOX.s && lat <= OR_BOX.n;
export const inAK = ([lon, lat]) => lon >= AK_BOX.w && lon <= AK_BOX.e && lat >= AK_BOX.s && lat <= AK_BOX.n;
export const inPNW = p => inWA(p) || inOR(p) || inAK(p);
// Canada provinces (one box each — the region spans four provinces, so no single box fits).
export const BC_BOX = { w: -139.1, e: -114.0, s: 48.3, n: 60.0 };
export const AB_BOX = { w: -120.0, e: -110.0, s: 49.0, n: 60.0 };
export const QC_BOX = { w: -79.8, e: -55.0, s: 45.0, n: 62.7 };
export const ON_BOX = { w: -95.2, e: -74.3, s: 41.7, n: 56.9 };
export const inBC = ([lon, lat]) => lon >= BC_BOX.w && lon <= BC_BOX.e && lat >= BC_BOX.s && lat <= BC_BOX.n;
export const inAB = ([lon, lat]) => lon >= AB_BOX.w && lon <= AB_BOX.e && lat >= AB_BOX.s && lat <= AB_BOX.n;
export const inQC = ([lon, lat]) => lon >= QC_BOX.w && lon <= QC_BOX.e && lat >= QC_BOX.s && lat <= QC_BOX.n;
export const inON = ([lon, lat]) => lon >= ON_BOX.w && lon <= ON_BOX.e && lat >= ON_BOX.s && lat <= ON_BOX.n;
export const inCAN = p => inBC(p) || inAB(p) || inQC(p) || inON(p);

export function decodePolyline(str, precision = 6) {
  const f = 10 ** precision, out = [];
  let i = 0, lat = 0, lon = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let b, shift = 0, res = 0;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = (res & 1) ? ~(res >> 1) : (res >> 1);
      if (which === 0) lat += d; else lon += d;
    }
    out.push([lon / f, lat / f]);
  }
  return out;
}

const R = 6371008.8, RAD = Math.PI / 180;
export function haversine(a, b) {
  const dLat = (b[1] - a[1]) * RAD, dLon = (b[0] - a[0]) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function osrmRouteUrl(base, from, to) {
  const c = p => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`;
  return `${base}/route/v1/driving/${c(from)};${c(to)}?overview=false&steps=true&geometries=polyline6&generate_hints=false`;
}
export function osrmTableUrl(base, from, tos) {
  const c = p => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`;
  return `${base}/table/v1/driving/${[from, ...tos].map(c).join(';')}?sources=0&annotations=duration,distance&generate_hints=false`;
}

const normRef = s => String(s || '').trim().replace(/^([A-Z]{1,3})[\s-]+(\d+[A-Z]?)$/i, (m, a, n) => `${a.toUpperCase()}-${n}`);
/** Display aliases for refs that are the same road under two names, or read oddly verbatim:
 *  OSRM splits CA-88 into "SR-88" then "CA-88" (one road — merge the legs), and "US 40 Hist"
 *  is Donner Pass Road. OSRM also misspells Roxbury Mountain Road as "Roxburry" (Sugarbush approach).
 *  Aliases apply to the leg key only; the raw refs still match events. */
const REF_ALIAS = { 'SR-88': 'CA-88', 'US 40 Hist': 'Donner Pass Rd', 'Roxburry Mountain Road': 'Roxbury Mountain Road', 'I 84 Business': 'US-20', 'NF-7190': 'Crystal Mountain Blvd', '95': 'BC-95', '1': 'Hwy 1', '201': 'Stoney Trail' };
// '95' is BC Highway 95 (bare OSM ref on the Cranbrook–Radium stretch; US-95 is ref'd 'US-95', no collision).
// '1' is the Trans-Canada Highway in Canada (bare OSM ref; US-1 is 'US-1'). '201' is Stoney Trail, Calgary.
// No bare '15' alias: it would mislabel Ontario Hwy 15 (Quebec legs carry explicit routes arrays).
/** First ref of an OSRM step ("I 70; US 6" → "I-70"), else the street name. */
function stepKey(s) {
  const ref = String(s.ref || '').split(';')[0].trim();
  const key = ref ? normRef(ref) : (s.name || '').trim();
  return REF_ALIAS[key] || key;
}

/** Build a compact route model from an OSRM /route response (steps=true, polyline6). */
export function buildRoute(json) {
  const r = json?.routes?.[0];
  if (!r) throw new Error(json?.code || 'no route');
  const pts = [], stepIdx = [];
  const steps = r.legs.flatMap(l => l.steps);
  steps.forEach((s, k) => {
    const g = decodePolyline(s.geometry, 6);
    g.forEach((p, j) => { if (j === 0 && pts.length) return; pts.push(p); stepIdx.push(k); });
  });
  // Thin the polyline to ~100 m spacing (keeps math cheap for long routes).
  const keep = [0]; let acc = 0;
  for (let i = 1; i < pts.length; i++) { acc += haversine(pts[i - 1], pts[i]); if (acc >= 100 || i === pts.length - 1) { keep.push(i); acc = 0; } }
  const P = keep.map(i => pts[i]), S = keep.map(i => stepIdx[i]);
  const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + haversine(P[i - 1], P[i]));

  // Legs = consecutive steps on the same road, short bits folded into neighbours.
  let legs = [];
  steps.forEach((s, k) => {
    const key = stepKey(s) || '…';
    const last = legs[legs.length - 1];
    if (last && last.key === key) { last.distM += s.distance; last.steps.push(k); }
    else legs.push({ key, distM: s.distance, steps: [k], refs: String(s.ref || '').split(';').map(normRef).filter(Boolean) });
  });
  const MIN = 4000;
  const fold = arr => {
    const res = [];
    for (const l of arr) {
      const last = res[res.length - 1];
      if (last && last.key === l.key) { last.distM += l.distM; last.steps.push(...l.steps); }
      else res.push({ ...l, steps: [...l.steps] });
    }
    return res;
  };
  legs = fold(legs);
  for (let pass = 0; pass < 3 && legs.length > 1; pass++) {
    const i = legs.findIndex(l => l.distM < MIN);
    if (i < 0) break;
    // fold short leg into its longer neighbour
    const j = i === 0 ? 1 : (i === legs.length - 1 ? i - 1 : (legs[i - 1].distM >= legs[i + 1].distM ? i - 1 : i + 1));
    const big = legs[j], small = legs[i];
    big.distM += small.distM; big.steps = j < i ? [...big.steps, ...small.steps] : [...small.steps, ...big.steps];
    legs.splice(i, 1);
    legs = fold(legs);
    pass--; if (legs.length < 2) break;
    if (!legs.some(l => l.distM < MIN)) break;
  }
  // Unnamed legs (OSRM steps with no ref or street name — typically the departure
  // step) must never reach the UI as a "…" leg: fold each into its previous
  // named neighbour, or the next one when it leads the route.
  {
    const merged = [];
    for (const l of legs) {
      if (l.key !== '…') { merged.push(l); continue; }
      const prev = merged[merged.length - 1];
      if (prev && prev.key !== '…') { prev.distM += l.distM; prev.steps.push(...l.steps); prev.refs.push(...l.refs); continue; }
      merged.push(l);
    }
    if (merged.length > 1 && merged[0].key === '…') {
      const first = merged.shift(), next = merged[0];
      next.distM += first.distM; next.steps = [...first.steps, ...next.steps]; next.refs = [...new Set([...first.refs, ...next.refs])];
    }
    legs = fold(merged); // re-join same-road neighbours split by a folded unnamed leg
  }
  const stepToLeg = new Map(); legs.forEach((l, i) => l.steps.forEach(k => stepToLeg.set(k, i)));
  const legOf = S.map(k => stepToLeg.get(k) ?? 0);
  legs.forEach((l, i) => { l.from = legOf.indexOf(i); l.to = legOf.lastIndexOf(i); });

  // Colorado portion
  const coFirst = P.findIndex(inCO);
  const startsInCO = inCO(P[0]);
  // Utah portion (same shape, for Utah resorts)
  const utFirst = P.findIndex(inUT);
  const startsInUT = inUT(P[0]);
  // California portion (same shape, for California resorts)
  const caFirst = P.findIndex(inCA);
  const startsInCA = inCA(P[0]);
  // Rockies portion (same shape, for Rockies resorts — the four-state union box)
  const rkFirst = P.findIndex(inRK);
  const startsInRK = inRK(P[0]);
  // Pacific Northwest portion (same shape, for PNW resorts — the three-state union box)
  const pnwFirst = P.findIndex(inPNW);
  const startsInPNW = inPNW(P[0]);
  // Canada portion (same shape, for Canada resorts — the four-province union box)
  const canFirst = P.findIndex(inCAN);
  const startsInCAN = inCAN(P[0]);
  return {
    pts: P, cum, legOf, legs, durS: r.duration, distM: r.distance,
    bbox: P.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [180, 90, -180, -90]),
    startsInCO, coEntry: coFirst, coEntryAlongM: coFirst >= 0 ? cum[coFirst] : null,
    startsInUT, utEntry: utFirst, utEntryAlongM: utFirst >= 0 ? cum[utFirst] : null,
    startsInCA, caEntry: caFirst, caEntryAlongM: caFirst >= 0 ? cum[caFirst] : null,
    startsInRK, rkEntry: rkFirst, rkEntryAlongM: rkFirst >= 0 ? cum[rkFirst] : null,
    startsInPNW, pnwEntry: pnwFirst, pnwEntryAlongM: pnwFirst >= 0 ? cum[pnwFirst] : null,
    startsInCAN, canEntry: canFirst, canEntryAlongM: canFirst >= 0 ? cum[canFirst] : null
  };
}

/** Distance (m) from point q to the route and its along-route position. */
export function nearestOnRoute(route, q) {
  const lat0 = q[1] * RAD, kx = Math.cos(lat0) * 111320, ky = 110574;
  const qx = q[0] * kx, qy = q[1] * ky;
  let best = { d: Infinity, along: 0, i: 0 };
  const P = route.pts;
  for (let i = 1; i < P.length; i++) {
    const ax = P[i - 1][0] * kx, ay = P[i - 1][1] * ky, bx = P[i][0] * kx, by = P[i][1] * ky;
    // cheap reject
    if (Math.abs(ax - qx) > 30000 && Math.abs(bx - qx) > 30000) continue;
    if (Math.abs(ay - qy) > 30000 && Math.abs(by - qy) > 30000) continue;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, ((qx - ax) * dx + (qy - ay) * dy) / L2)) : 0;
    const px = ax + t * dx, py = ay + t * dy, d = Math.hypot(qx - px, qy - py);
    if (d < best.d) best = { d, along: route.cum[i - 1] + t * (route.cum[i] - route.cum[i - 1]), i: t < 0.5 ? i - 1 : i };
  }
  return best;
}

const inBox = (b, p, pad) => p[0] >= b[0] - pad && p[0] <= b[2] + pad && p[1] >= b[1] - pad && p[1] <= b[3] + pad;

/**
 * Pick up to `max` cameras within `maxDist` m of the route, spread evenly along it.
 * cams: [{id, lon, lat, name, route, local, img, stream, broken}]
 */
export function selectCameras(route, cams, { max = 15, maxDist = 1500 } = {}) {
  const refs = new Set(route.legs.flatMap(l => l.refs));
  const cand = [];
  for (const c of cams) {
    if (c.broken || !c.img) continue;
    const p = [c.lon, c.lat];
    if (!inBox(route.bbox, p, 0.03)) continue;
    const n = nearestOnRoute(route, p);
    if (n.d > maxDist) continue;
    const onRef = c.route && refs.has(normRef(c.route));
    // Lower score is better: distance, penalise local streets and cams on a different road.
    const score = n.d + (c.local ? 1500 : 0) + (onRef ? 0 : 600);
    cand.push({ ...c, d: Math.round(n.d), along: n.along, leg: route.legOf[n.i], score });
  }
  if (cand.length <= max) return cand.sort((a, b) => a.along - b.along);
  // Even spread: `max` evenly spaced targets from the first to the last candidate (so both ends are covered);
  // each target takes the nearest unpicked camera, nudged toward better (closer, on-route) cameras.
  const lo = Math.min(...cand.map(c => c.along)), hi = Math.max(...cand.map(c => c.along));
  const picked = new Set();
  for (let k = 0; k < max; k++) {
    const target = lo + (hi - lo) * k / (max - 1);
    let best = null, bc = Infinity;
    for (const c of cand) {
      if (picked.has(c)) continue;
      const cost = Math.abs(c.along - target) + 0.5 * c.score;
      if (cost < bc) { bc = cost; best = c; }
    }
    if (best) picked.add(best);
  }
  return [...picked].sort((a, b) => a.along - b.along);
}

/**
 * Match road events (with `geo` = [[lon,lat],…]) to the route by proximity.
 * Returns events with `legIdx`, or drops them when not on the route.
 */
export function matchEvents(route, events) {
  const refs = new Set(route.legs.flatMap(l => l.refs));
  const out = [];
  for (const e of events) {
    const g = e.geo || [];
    if (!g.length) continue;
    if (!g.some(p => inBox(route.bbox, p, 0.02))) continue;
    const sameRoad = e.route && refs.has(normRef(e.route));
    const tol = sameRoad ? 400 : 150;
    const near = g.map(p => nearestOnRoute(route, p)).filter(n => n.d <= tol);
    const ok = g.length === 1 ? near.length === 1 : (near.length >= 2 && (sameRoad || near.length / g.length >= 0.5));
    if (!ok) continue;
    const mid = near[Math.floor(near.length / 2)];
    out.push({ ...e, legIdx: route.legOf[mid.i], along: mid.along, oppDir: oppositeDirection(route, mid.i, e) });
  }
  return out;
}

const DIRS = { northbound: [0, 1], southbound: [0, -1], eastbound: [1, 0], westbound: [-1, 0] };
/** True when the event only affects the direction opposite to our travel (e.g. "I-70 eastbound" while driving west). */
export function oppositeDirection(route, i, e) {
  const txt = `${e.title || ''} ${e.tooltip || ''}`.toLowerCase();
  if (/both directions/.test(txt)) return false;
  const hits = Object.keys(DIRS).filter(d => txt.includes(d));
  if (hits.length !== 1) return false;
  const a = route.pts[Math.max(0, i - 5)], b = route.pts[Math.min(route.pts.length - 1, i + 5)];
  const dx = (b[0] - a[0]) * Math.cos(a[1] * RAD), dy = b[1] - a[1], L = Math.hypot(dx, dy);
  if (!L) return false;
  const [ux, uy] = DIRS[hits[0]];
  return (dx * ux + dy * uy) / L < -0.3;
}

/** Turn a route into verdictFor-compatible {segments, legs[], events[]} with synthetic seg ids.
 *  `region` ('UT', 'CA', 'NE', 'RK', 'PNW', 'CAN' or 'CO', default 'CO') decides which state a leg is "outside" of: legs mostly
 *  outside the resort's home region get the unknown level (no DOT data there), as Colorado legs do today. */
export function routeSegments(route, events, startLabel, region) {
  const inHome = region === 'UT' ? inUT : region === 'CA' ? inCA : region === 'NE' ? inNE : region === 'RK' ? inRK : region === 'PNW' ? inPNW : region === 'CAN' ? inCAN : inCO;
  const segments = {}, legs = [];
  route.legs.forEach((l, i) => {
    const id = `dyn-${i}`;
    const km = Math.round(l.distM / 1000);
    const label = l.key === '…' ? 'Local roads' : l.key; // degenerate all-unnamed route only
    const labelZh = l.key === '…' ? '本地道路' : l.key;
    const lp = route.pts.slice(l.from, l.to + 1);
    const outside = lp.filter(inHome).length < lp.length / 2; // mostly outside the home state
    segments[id] = { name: { en: `${label} · ${km} km`, zh: `${labelZh} · ${km} 公里` }, routes: l.refs, km, key: l.key, outside };
    // A full closure on a long highway leg has no easy detour; short local legs usually do.
    legs.push({ seg: id, closure: l.distM > 15000 && l.refs.length ? 'nogo' : 'caution' });
  });
  const matched = matchEvents(route, events).map(e => ({ ...e, segs: [`dyn-${e.legIdx}`] }));
  return { segments, legs, events: matched };
}
