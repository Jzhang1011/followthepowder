// followthepowder: SkiDay at the root of followthepowder.com.
//   www.followthepowder.com/*  -> 301 https://followthepowder.com/* (query kept)
//   /api/whereami              -> approximate visitor location from Cloudflare's request.cf (never logged or stored)
//   /api/*                     -> ski-data Worker (service binding)
//   everything else            -> GitHub Pages of Jzhang1011/followthepowder (repo root = site root)
const APEX = 'followthepowder.com';
const PAGES = 'https://jzhang1011.github.io';
const PAGES_PATH = '/followthepowder'; // project-site path on github.io; never visible on followthepowder.com
// Repo internals that are not part of the site.
const BLOCKED = ['/workers/', '/scripts/', '/.github/', '/README.md', '/.gitignore', '/.nojekyll'];

// ---- Clean resort URLs (SEO) ----
// /resorts/<slug>/ serves index.html with per-resort meta injected; /?resort=<id> 301s there.
// The catalog lookup never breaks the dashboard: on any failure the request falls through
// to the normal Pages fetch below (or skips the redirect).
const CATALOG_URL = `${PAGES}${PAGES_PATH}/data/catalog.json`;
const CAT_TTL_MS = 10 * 60 * 1000;
let catCache = { at: 0, data: null };
async function loadCatalog() {
  if (catCache.data && Date.now() - catCache.at < CAT_TTL_MS) return catCache.data;
  try {
    const res = await fetch(CATALOG_URL, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error('catalog ' + res.status);
    const json = await res.json();
    if (!json || !Array.isArray(json.resorts)) throw new Error('catalog shape');
    catCache = { at: Date.now(), data: json };
    return json;
  } catch (e) {
    return catCache.data; // stale cache on failure; null if never loaded (fail open)
  }
}
// Mirror of js/discover.js norm(): lowercase, strip diacritics, punctuation -> space.
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\u4e00-\u9fff ]+/g, ' ').replace(/\s+/g, ' ').trim();
function resolveSlug(cat, slug) {
  if (!cat) return null;
  const byId = cat.resorts.find(r => r.id === slug);
  if (byId) return byId;
  const n = norm(slug);
  if (!n) return null;
  return cat.resorts.find(r => norm(r.name) === n || (r.aliases || []).some(a => norm(a) === n)) || null;
}
// ---- Server-rendered conditions summary (SEO + GEO) ----
// Resort pages are a JS shell: crawlers that don't run JS see no snow numbers.
// The Worker injects a visible "today at a glance" summary + SkiResort JSON-LD
// built from the same live data the dashboard shows, plus a specific meta
// description. Everything fails open: on any fetch failure the page falls
// back to the generic meta (previous behavior) and the summary is omitted.
const RESORTS_URL = `${PAGES}${PAGES_PATH}/data/resorts.json`;
let resortsCache = { at: 0, data: null };
async function loadResorts() {
  if (resortsCache.data && Date.now() - resortsCache.at < CAT_TTL_MS) return resortsCache.data;
  try {
    const res = await fetch(RESORTS_URL, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error('resorts ' + res.status);
    const json = await res.json();
    if (!json || !Array.isArray(json.resorts)) throw new Error('resorts shape');
    resortsCache = { at: Date.now(), data: json };
    return json;
  } catch (e) {
    return resortsCache.data;
  }
}
// Live data via the ski-data service binding (same KV the dashboard reads).
// Short in-isolate cache: the underlying values change at most every 2h.
const LIVE_TTL_MS = 120 * 1000;
let liveCache = { at: 0, cond: undefined, wx: {} };
async function bindingJson(env, path) {
  const res = await env.SKI_DATA_SVC.fetch(new Request(`http://ski-data${path}`));
  if (!res.ok) throw new Error('binding ' + res.status);
  return res.json();
}
async function loadConditions(env) {
  if (liveCache.cond !== undefined && Date.now() - liveCache.at < LIVE_TTL_MS) return liveCache.cond;
  try {
    const json = await bindingJson(env, '/api/catalog-conditions.json');
    liveCache = { at: Date.now(), cond: json, wx: liveCache.wx };
    return json;
  } catch (e) {
    return liveCache.cond === undefined ? null : liveCache.cond;
  }
}
async function loadWeather(env, g) {
  const hit = liveCache.wx[g];
  if (hit && Date.now() - hit.at < LIVE_TTL_MS) return hit.data;
  try {
    const json = await bindingJson(env, `/api/weather.json?g=${g}`);
    liveCache.wx[g] = { at: Date.now(), data: json };
    return json;
  } catch (e) {
    return hit ? hit.data : null;
  }
}
const fmtCm = x => (x === null || x === undefined) ? null : (x === Math.round(x) ? String(Math.round(x)) : x.toFixed(1));
const fmtF = c => (c === null || c === undefined) ? null : `${Math.round(c * 9 / 5 + 32)}°F`;
const fmtDate = (iso, tz) => {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz || 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
  } catch (e) { return ''; }
};
function todayStr(tz) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch (e) { return new Date().toISOString().slice(0, 10); }
}
// Build the summary from a catalog-conditions report + the resort's weather day.
// Returns { text, desc, updated } or null when there is no usable report.
function buildSummary(r, rep, wxDay, wx7) {
  if (!rep || rep.failed) return null;
  const parts = [];
  const s24 = fmtCm(rep.s24Cm);
  if (s24 !== null) parts.push(`${s24} cm of fresh snow in the last 24 hours`);
  const base = fmtCm(rep.baseCm);
  if (base !== null) parts.push(`${base} cm base depth`);
  if (rep.pct !== null && rep.pct !== undefined) {
    const tr = rep.trails || {};
    parts.push(tr.open !== undefined && tr.total ? `${rep.pct}% of terrain open (${tr.open} of ${tr.total} trails)` : `${rep.pct}% of terrain open`);
  }
  const li = rep.lifts || {};
  if (rep.status === 'open' && li.open !== undefined) parts.push(li.total ? `${li.open} of ${li.total} lifts running` : `${li.open} lifts running`);
  else if (li.total) {
    const h = rep.hours || {};
    const short = s => String(s || '').replace(':00', '');
    parts.push(h.open && h.close ? `${li.total} lifts, open ${short(h.open)}–${short(h.close)}` : `${li.total} lifts`);
  }
  if (wxDay) {
    const hi = fmtF(wxDay.tMax), fl = fmtF(wxDay.feelsMin);
    if (hi) parts.push(`summit high ${hi}${fl ? `, feels like ${fl}` : ''}`);
  }
  if (wx7 !== null && wx7 !== undefined) parts.push(`${fmtCm(wx7)} cm of snow expected over the next 7 days`);
  if (!parts.length) return null;
  const updated = fmtDate(rep.fetchedAt || rep.snowAt, r.tz);
  const text = `Today at ${r.name}: ${parts.join(', ')}.`;
  const desc = s24 !== null && base !== null
    ? `${r.name} — ${s24} cm fresh in the last 24 hours, ${base} cm base${rep.pct !== null && rep.pct !== undefined ? `, ${rep.pct}% of terrain open` : ''}. Today's snow, lifts, road conditions and what to wear.`
    : null;
  return { text, desc, updated };
}
function summaryHtml(r, s) {
  const url = `https://followthepowder.com/resorts/${r.id}/`;
  return `<section id="today-glance" style="max-width:1060px;margin:18px auto 0;padding:18px 20px;background:#fff;border:1px solid #e3ddd2;border-radius:14px;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;color:#182a3c;">
  <h2 style="margin:0 0 8px;font-size:19px;line-height:1.3;">Today at ${escHtml(r.name)}</h2>
  <p style="margin:0;font-size:16px;line-height:1.55;">${escHtml(s.text)}</p>
  <p style="margin:10px 0 0;font-size:13px;color:#6e7680;">${s.updated ? `Updated ${escHtml(s.updated)} · ` : ''}Live conditions from <a href="${url}" style="color:#14283f;">Follow the Powder</a> · <a href="/what-to-wear/?resort=${escHtml(r.id)}" style="color:#14283f;">What to wear today</a></p>
</section>`;
}
function resortJsonLd(r, s) {
  const ld = { '@context': 'https://schema.org', '@type': 'SkiResort', name: r.name,
    description: s ? s.text : `${r.name} ski conditions — today's snow, base depth, terrain open, lifts, road conditions and what to wear.`,
    url: `https://followthepowder.com/resorts/${r.id}/`,
    address: { '@type': 'PostalAddress', addressLocality: r.city || undefined, addressRegion: r.state || undefined, addressCountry: r.country || undefined } };
  if (r.lat !== undefined && r.lon !== undefined) ld.geo = { '@type': 'GeoCoordinates', latitude: r.lat, longitude: r.lon };
  if (r.range) ld.containedInPlace = { '@type': 'Place', name: r.range };
  return `<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
}
const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function resortMetaHtml(html, r, s) {
  const url = `https://followthepowder.com/resorts/${r.id}/`;
  const title = `${r.name} Ski Conditions Today | Follow the Powder`;
  const desc = (s && s.desc) || `${r.name} ski conditions — today's snow, base depth, terrain open, lifts, road conditions and what to wear. ${r.state}, ${r.country}.`;
  let out = html;
  out = out.replace(/<title>[^<]*<\/title>/, () => `<title>${escHtml(title)}</title>`);
  out = out.replace(/(<meta name="description" content=")[^"]*(" \/>)/, (m, a, b) => `${a}${escHtml(desc)}${b}`);
  out = out.replace(/(<link rel="canonical" href=")[^"]*(" \/>)/, (m, a, b) => `${a}${url}${b}`);
  out = out.replace(/(<meta property="og:title" content=")[^"]*(" \/>)/, (m, a, b) => `${a}${escHtml(title)}${b}`);
  out = out.replace(/(<meta property="og:description" content=")[^"]*(" \/>)/, (m, a, b) => `${a}${escHtml(desc)}${b}`);
  out = out.replace(/(<meta property="og:url" content=")[^"]*(" \/>)/, (m, a, b) => `${a}${url}${b}`);
  const photo = r.photo && typeof r.photo === 'object' ? r.photo.src : (typeof r.photo === 'string' ? r.photo : null);
  if (photo) {
    const img = /^https?:\/\//.test(photo) ? photo : `https://followthepowder.com/${String(photo).replace(/^\/+/, '')}`;
    if (/^https:\/\//.test(img)) out = out.replace(/(<meta property="og:url" content="[^"]*" \/>)/, m => `${m}\n  <meta property="og:image" content="${escHtml(img)}" />`);
  }
  out = out.replace('</head>', () => `${resortJsonLd(r, s)}\n</head>`);
  if (s) out = out.replace('<main class="wrap" id="dash-main">', () => `${summaryHtml(r, s)}\n  <main class="wrap" id="dash-main">`);
  return withBase(out);
}
// Direct loads of /resorts/<slug>/ resolve the shell's relative asset/fetch URLs
// (css/, js/, img/, fonts/, api/, data/) against /resorts/<slug>/, where they 404 —
// the page renders unstyled and the app never boots. A <base> pins them to root.
function withBase(html) {
  return html.replace('<head>', '<head>\n  <base href="/" />');
}
async function serveResort(slug, env) {
  const cat = await loadCatalog();
  if (!cat) {
    // Catalog unreachable and no stale cache: serve the dashboard shell unmodified (fail open).
    try {
      const res = await fetch(new URL(PAGES_PATH + '/', PAGES), { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error('index ' + res.status);
      const headers = new Headers(res.headers);
      headers.set('Content-Type', 'text/html; charset=utf-8');
      return new Response(withBase(await res.text()), { status: 200, headers });
    } catch (e) { return null; }
  }
  const r = resolveSlug(cat, slug);
  if (!r) return new Response(null, { status: 302, headers: { Location: '/' } });
  // Live summary data in parallel with the shell fetch; each part fails open.
  const summaryP = (async () => {
    const [cond, resorts] = await Promise.all([loadConditions(env), loadResorts()]);
    const rep = cond && cond.reports ? cond.reports[r.id] : null;
    let wxDay = null, wx7 = null;
    if (resorts) {
      const rr = resorts.resorts.find(x => x.id === r.id);
      if (rr && rr.wxGroup !== undefined && rr.wxGroup !== null) {
        const wx = await loadWeather(env, rr.wxGroup);
        const day = wx && wx.weather && wx.weather[r.id];
        if (day && day.summit && day.summit.daily) {
          const d = day.summit.daily;
          const t = d.time || [];
          const idx = Math.max(0, t.indexOf(todayStr(r.tz)));
          const snow = d.snowfall_sum || [];
          wxDay = { tMax: (d.temperature_2m_max || [])[idx], feelsMin: (d.apparent_temperature_min || [])[idx] };
          wx7 = snow.slice(idx, idx + 7).reduce((a, b) => a + (b || 0), 0);
        }
      }
    }
    return buildSummary(r, rep, wxDay, wx7);
  })().catch(() => null);
  try {
    const res = await fetch(new URL(PAGES_PATH + '/', PAGES), { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error('index ' + res.status);
    const html = await res.text();
    const headers = new Headers(res.headers);
    headers.set('Content-Type', 'text/html; charset=utf-8');
    return new Response(resortMetaHtml(html, r, await summaryP), { status: 200, headers });
  } catch (e) {
    return null; // fall through to the normal Pages fetch (404 -> 302 / for HTML)
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname !== APEX) {
      return new Response(null, { status: 301, headers: { Location: `https://${APEX}${url.pathname}${url.search}`, 'Cache-Control': 'public, max-age=86400' } });
    }
    if (url.pathname === '/api/whereami' || url.pathname === '/api/whereami.json') return whereami(request);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return env.SKI_DATA_SVC.fetch(request);
    if (BLOCKED.some(p => url.pathname === p || url.pathname.startsWith(p))) return new Response('Not found', { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    // Clean resort URLs: /resorts/<slug>/ (meta-injected dashboard) and /?resort= (301 to clean).
    if (url.pathname === '/resorts' || url.pathname === '/resorts/') return new Response(null, { status: 301, headers: { Location: '/' } });
    const rm = url.pathname.match(/^\/resorts\/([A-Za-z0-9-]+)(\/)?$/);
    if (rm && !rm[2]) return new Response(null, { status: 301, headers: { Location: `/resorts/${rm[1]}/${url.search}` } });
    if (rm) { const res = await serveResort(rm[1], env); if (res) return res; }
    if (url.pathname === '/' && url.searchParams.has('resort')) {
      const r = resolveSlug(await loadCatalog(), url.searchParams.get('resort'));
      if (r) {
        const rest = new URLSearchParams(url.searchParams); rest.delete('resort');
        const qs = rest.toString();
        return new Response(null, { status: 301, headers: { Location: `/resorts/${r.id}/${qs ? '?' + qs : ''}` } });
      }
    }
    // Someone typing the old layout (followthepowder.com/ski/...) -> the same page at the root.
    if (url.pathname === '/ski' || url.pathname.startsWith('/ski/')) {
      return new Response(null, { status: 301, headers: { Location: (url.pathname.slice(4) || '/') + url.search } });
    }
    const target = new URL(PAGES_PATH + url.pathname + url.search, PAGES);
    const fwd = new Headers();
    for (const h of ['accept', 'accept-language', 'if-none-match', 'if-modified-since', 'range', 'user-agent']) {
      const v = request.headers.get(h); if (v) fwd.set(h, v);
    }
    const res = await fetch(target, { method: request.method, headers: fwd, redirect: 'manual' });
    const headers = new Headers(res.headers);
    const loc = headers.get('location');
    if (loc) { // e.g. Pages "/followthepowder/foo" -> "/followthepowder/foo/": keep it on this host
      const l = new URL(loc, target);
      if (l.hostname === new URL(PAGES).hostname) {
        const p = l.pathname === PAGES_PATH || l.pathname.startsWith(PAGES_PATH + '/') ? l.pathname.slice(PAGES_PATH.length) || '/' : l.pathname;
        headers.set('location', `https://${APEX}${p}${l.search}`);
      }
    }
    if (res.status === 404 && (request.headers.get('accept') || '').includes('text/html')) {
      return new Response(null, { status: 302, headers: { Location: '/' } });
    }
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
};

/** Approximate location of the visitor's network (Cloudflare's own IP geolocation, request.cf): city-level,
 *  rounded to 2 decimals (~1 km). Answered from memory per request; nothing is logged, stored or cached. */
function whereami(request) {
  const cf = request.cf || {};
  const lat = parseFloat(cf.latitude), lon = parseFloat(cf.longitude);
  const ok = isFinite(lat) && isFinite(lon);
  const body = ok ? { source: 'ip', approximate: true, city: cf.city || null, region: cf.region || null, regionCode: cf.regionCode || null,
    country: cf.country || null, lat: +lat.toFixed(2), lon: +lon.toFixed(2) } : { source: 'none' };
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });
}
