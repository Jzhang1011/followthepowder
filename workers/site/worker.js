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
const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function resortMetaHtml(html, r) {
  const url = `https://followthepowder.com/resorts/${r.id}/`;
  const title = `${r.name} Ski Conditions Today | Follow the Powder`;
  const desc = `${r.name} ski conditions — today's snow, base depth, terrain open, lifts, road conditions and what to wear. ${r.state}, ${r.country}.`;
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
  return out;
}
async function serveResort(slug) {
  const cat = await loadCatalog();
  if (!cat) {
    // Catalog unreachable and no stale cache: serve the dashboard shell unmodified (fail open).
    try {
      const res = await fetch(new URL(PAGES_PATH + '/', PAGES), { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error('index ' + res.status);
      return new Response(res.body, { status: 200, headers: res.headers });
    } catch (e) { return null; }
  }
  const r = resolveSlug(cat, slug);
  if (!r) return new Response(null, { status: 302, headers: { Location: '/' } });
  try {
    const res = await fetch(new URL(PAGES_PATH + '/', PAGES), { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error('index ' + res.status);
    const html = await res.text();
    const headers = new Headers(res.headers);
    headers.set('Content-Type', 'text/html; charset=utf-8');
    return new Response(resortMetaHtml(html, r), { status: 200, headers });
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
    if (rm) { const res = await serveResort(rm[1]); if (res) return res; }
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
