/* =========================================================================================================================
   🧭 Where the rest of The Virtual Circle VA Bootcamp lives (window.TVC_SITE)
   CASEVINE is a standalone platform: no other site's address is written into the page. /api/site-config answers from
   this project's variables (functions/_site.js): PORTAL_URL (the Training Portal) and COURSE_DOMAIN (the course sites,
   each at https://<name>.<COURSE_DOMAIN>/). Until it answers, or when a variable is blank, every link that would leave
   CASEVINE for that site is hidden, and nothing from that site is trusted.
     TVC_SITE.ready            a promise of the settings, once known
     TVC_SITE.portal(path)     the Portal's address + path, or ''
     TVC_SITE.course(name)     https://<name>.<COURSE_DOMAIN>/, or ''
     TVC_SITE.isPortalOrigin(o) / isCourseOrigin(o)   for postMessage checks (course-bridge.js)
   Links: <a data-portal-path="/programs.html"> gets its href here, and stays hidden with no Portal.
   ========================================================================================================================= */
(function () {
    'use strict';
    const cfg = { portalUrl: '', courseDomain: '', refreshScript: '' };
    const originOf = (u) => { try { return new URL(u).origin; } catch (e) { return ''; } };
    const site = {
        cfg,
        portal(path) { return cfg.portalUrl ? cfg.portalUrl + (path || '') : ''; },
        course(name) { return cfg.courseDomain && /^[a-z0-9-]+$/.test(String(name || '')) ? 'https://' + name + '.' + cfg.courseDomain + '/' : ''; },
        isPortalOrigin(o) { return !!cfg.portalUrl && String(o || '') === originOf(cfg.portalUrl); },
        isCourseOrigin(o) {
            if (!cfg.courseDomain) return false;
            let u; try { u = new URL(String(o || '')); } catch (e) { return false; }
            return u.protocol === 'https:' && !u.port && u.origin === String(o) && u.hostname.endsWith('.' + cfg.courseDomain);
        }
    };
    function paint() {
        document.querySelectorAll('a[data-portal-path]').forEach((a) => {
            const href = site.portal(a.getAttribute('data-portal-path'));
            if (href) { a.href = href; a.hidden = false; a.style.removeProperty('display'); }
            else { a.removeAttribute('href'); a.hidden = true; a.style.display = 'none'; }
        });
        if (cfg.refreshScript && cfg.portalUrl && !document.getElementById('tvc-portal-refresh')) {
            const s = document.createElement('script');
            s.id = 'tvc-portal-refresh'; s.defer = true; s.src = cfg.portalUrl + cfg.refreshScript;
            document.body.appendChild(s);
        }
    }
    site.ready = fetch('/api/site-config', { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .then((d) => {
            if (d && typeof d === 'object') {
                const p = String(d.portalUrl || '').replace(/\/+$/, '');
                if (/^https?:\/\/[^\s"'<>]+$/i.test(p)) cfg.portalUrl = p;
                const c = String(d.courseDomain || '').toLowerCase();
                if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(c)) cfg.courseDomain = c;
                const r = String(d.refreshScript || '');
                if (/^\/[A-Za-z0-9._\/-]*$/.test(r)) cfg.refreshScript = r;
            }
            return cfg;
        });
    const go = () => { paint(); site.ready.then(paint); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
    window.TVC_SITE = site;
})();
