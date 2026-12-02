// Generate sitemap.xml from the live catalog: homepage + one /resorts/<id>/ URL per resort + static pages.
// Run: node scripts/build-sitemap.mjs  (reads the remote catalog; writes only sitemap.xml)
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG_URL = 'https://raw.githubusercontent.com/Jzhang1011/followthepowder/main/data/catalog.json';
const SITE = 'https://followthepowder.com';
const STATIC_PAGES = ['/privacy/', '/terms/', '/learn/', '/what-to-wear/'];

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const res = await fetch(CATALOG_URL);
if (!res.ok) throw new Error(`catalog fetch failed: ${res.status}`);
const cat = await res.json();
if (!cat || !Array.isArray(cat.resorts)) throw new Error('catalog shape: no resorts array');
const lastmod = cat.updated || new Date().toISOString().slice(0, 10);
const urls = [
  { loc: SITE + '/', lastmod },
  ...[...cat.resorts].sort((a, b) => a.id.localeCompare(b.id)).map(r => ({ loc: `${SITE}/resorts/${r.id}/`, lastmod })),
  ...STATIC_PAGES.map(p => ({ loc: SITE + p, lastmod })),
];
const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url>\n    <loc>${esc(u.loc)}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n  </url>`).join('\n')}\n</urlset>\n`;
writeFileSync(join(root, 'sitemap.xml'), xml);
console.log(`sitemap.xml: ${urls.length} urls (${cat.resorts.length} resorts), lastmod ${lastmod}`);
