// Shared page chrome for the standalone pages (/what-to-wear/, /learn/): header nav,
// hamburger menu, language + units toggles, footer localisation. These pages are plain
// HTML files (no app.js), so this module wires the same header the main app has.
// Language and units are read from the same localStorage keys the main app uses
// (ski.lang / ski.units), so a visitor's choice carries across pages.
import { STR } from './i18n.js?v=9375fa4715';
import { dl } from './analytics.js?v=9375fa4715';

const LS = {
  get: (k, d) => { try { const v = localStorage.getItem('ski.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('ski.' + k, JSON.stringify(v)); } catch {} }
};
// Language persists in localStorage (ski.lang), shared with app.js; only en/zh/es are accepted.
// With no saved choice, follow the browser language (zh* → zh, es* → es, else en); an invalid
// saved value falls back to the browser rule, then 'en'.
const browserLang = () => { const b = (typeof navigator !== 'undefined' && navigator.language || '').toLowerCase(); return b.startsWith('zh') ? 'zh' : b.startsWith('es') ? 'es' : 'en'; };
export const lang = () => { const v = LS.get('lang', null); return ['en', 'zh', 'es'].includes(v) ? v : browserLang(); };
export const locale = () => ({ en: 'en-US', zh: 'zh-CN', es: 'es-ES' }[lang()] ?? 'en-US');
export const units = () => LS.get('units', 'imperial');
export const t = k => (STR[lang()] || STR.en)[k] ?? STR.en[k] ?? k;

function localize() {
  document.documentElement.lang = ({ en: 'en', zh: 'zh-CN', es: 'es' }[lang()] ?? 'en');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  // Language dropdown trigger shows the CURRENT language (lang_self), not the next one.
  // The trigger carries no data-i18n, so the loop above cannot clobber its label.
  document.querySelectorAll('[data-lang-toggle]').forEach(b => { b.textContent = t('lang_self'); });
  document.querySelectorAll('.lang-menu [data-lang]').forEach(b => {
    const on = b.dataset.lang === lang();
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  });
  const u = units();
  document.querySelectorAll('[data-units-label]').forEach(el => { el.textContent = u === 'imperial' ? '°F · in' : '°C · cm'; });
  // Active nav item for this page.
  const here = location.pathname.replace(/\/$/, '') || '/';
  document.querySelectorAll('.mainnav a, .mnav a').forEach(a => {
    const p = new URL(a.href, location.origin).pathname.replace(/\/$/, '') || '/';
    if (p === here) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

export function initSite() {
  if (window.__siteInit) return; window.__siteInit = true;
  const run = () => {
    localize();
    const menu = document.getElementById('mnav'), hamb = document.getElementById('btn-menu');
    if (hamb && menu) hamb.addEventListener('click', () => {
      const open = menu.hidden; menu.hidden = !open; hamb.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', e => {
      if (e.target.closest('#mnav a')) { if (menu) menu.hidden = true; hamb?.setAttribute('aria-expanded', 'false'); }
    });
    // lang_toggle analytics (previously missing on subpages): same payload as app.js —
    // GTM dataLayer {event:'language_change', action:<lang>} + /api/event beacon, on user selection only.
    const trackLang = l => {
      try { dl({ event: 'language_change', action: l }); } catch {}
      try {
        if (!/^(www\.)?(followthepowder|madeformykids)\.com$/.test(location.hostname) || !navigator.sendBeacon) return;
        navigator.sendBeacon('/api/event', new Blob([JSON.stringify({ e: 'lang_toggle', v: String(l) })], { type: 'text/plain' }));
      } catch { /* stats are optional */ }
    };
    // Language dropdown (replaces the en→zh→es cycle toggle): the trigger shows the
    // CURRENT language; the menu lists all three. Only a selection fires lang_toggle —
    // opening/closing the menu and the initial default resolution fire nothing.
    const closeLangMenus = focusTrigger => {
      document.querySelectorAll('.lang-menu').forEach(m => { m.hidden = true; });
      document.querySelectorAll('[data-lang-toggle]').forEach(b => b.setAttribute('aria-expanded', 'false'));
      if (focusTrigger) focusTrigger.focus();
    };
    const setLang = l => {
      if (!['en', 'zh', 'es'].includes(l)) return;
      closeLangMenus();
      if (l === lang()) return; // re-picking the current language changes nothing, fires nothing
      LS.set('lang', l); localize(); window.dispatchEvent(new CustomEvent('ski:lang')); trackLang(l);
    };
    document.querySelectorAll('[data-lang-toggle]').forEach(b => b.addEventListener('click', () => {
      const menu = b.parentElement.querySelector('.lang-menu');
      if (!menu) return;
      const willOpen = menu.hidden;
      closeLangMenus();
      if (willOpen) { menu.hidden = false; b.setAttribute('aria-expanded', 'true'); }
    }));
    document.querySelectorAll('.lang-menu [data-lang]').forEach(b => b.addEventListener('click', () => {
      setLang(b.dataset.lang);
      // Selecting a language inside the mobile menu closes the mobile menu too.
      const mnav = b.closest('#mnav');
      if (mnav) { mnav.hidden = true; document.getElementById('btn-menu')?.setAttribute('aria-expanded', 'false'); }
    }));
    document.addEventListener('click', e => { if (!e.target.closest('.lang-dd')) closeLangMenus(); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') { const open = document.querySelector('.lang-menu:not([hidden])'); if (open) closeLangMenus(open.parentElement.querySelector('[data-lang-toggle]')); return; }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.matches('.lang-menu [data-lang]')) {
        e.preventDefault();
        const items = [...e.target.closest('.lang-menu').querySelectorAll('[data-lang]')];
        const i = items.indexOf(e.target);
        items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
      }
    });
    const setUnits = u => { LS.set('units', u); localize(); window.dispatchEvent(new CustomEvent('ski:units')); };
    document.querySelectorAll('[data-units-toggle]').forEach(b => b.addEventListener('click', () => setUnits(units() === 'imperial' ? 'metric' : 'imperial')));
    try { dl({ event: 'page_view', page_path: location.pathname + location.search }); } catch {}
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
}

// Auto-run when loaded as the page's own module script.
initSite();
