/* =========================================================================================================================
   ↩ Back to the module (the strip's top-right buttons, before 🎓 Training Hub)
   A trainee who opens the CMS from a training course gets a button back to that course. The course is known from the link
   (?from=cm, as the Case Management course sends; or ?from=ft / eapa / pd / md / ln / cs) or, failing that, from the page
   that sent them, when it is one of the course sites. It is remembered for this tab (sessionStorage), so it survives
   opening cases and reloading. With no course known (opened from the Training Hub or typed in), or no COURSE_DOMAIN set, there is no button.
   ========================================================================================================================= */
(function () {
    // Each course is its own site at https://<name>.<COURSE_DOMAIN>/ (site-config.js; COURSE_DOMAIN blank = no button).
    const COURSES = {
        ft: ['Foundational', 'foundational-training'],
        eapa: ['EA / PA', 'ea-pa-training'],
        cm: ['Case Management', 'case-management-training'],
        pd: ['PD Claims', 'propertydamageclaimstraining'],
        md: ['Medsum & Demand', 'medsumanddemandtraining'],
        ln: ['Lien Negotiator', 'liennegotiatortraining'],
        cs: ['Closing Specialist', 'closingspecialisttraining']
    };
    const courseUrl = (name) => (window.TVC_SITE ? window.TVC_SITE.course(name) : '');
    const KEY = 'cmsBackToModule';
    function source() {
        try {
            const from = (new URLSearchParams(location.search).get('from') || '').toLowerCase();
            if (COURSES[from]) { const url = courseUrl(COURSES[from][1]); return url ? { name: COURSES[from][0], url } : null; }
            const ref = document.referrer ? new URL(document.referrer) : null;
            if (ref && ref.host !== location.host) {
                const hit = Object.values(COURSES).find(([, n]) => { const u = courseUrl(n); return u && new URL(u).host === ref.host; });
                if (hit) return { name: hit[0], url: ref.origin + ref.pathname };   // back to the course page they left (no query: it may carry a one-time ticket)
            }
        } catch (e) { /* an odd link: no button */ }
        return null;
    }
    function draw() {
        let back = null;
        try { back = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { back = null; }
        const s = source();
        if (s) { back = s; try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* not remembered */ } }
        const home = document.getElementById('portal-home-btn');
        if (!back || !home || document.getElementById('module-back-btn')) return;
        const a = document.createElement('a');
        a.id = 'module-back-btn'; a.className = 'cls-btn'; a.href = back.url;
        a.title = 'Back to the ' + back.name + ' training, where you came from';
        a.innerHTML = '↩ <span class="lbl"></span>'; a.querySelector('.lbl').textContent = 'Back to ' + back.name;
        home.parentNode.insertBefore(a, home);
    }
    const start = () => { if (window.TVC_SITE) window.TVC_SITE.ready.then(draw, draw); else draw(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    window.tvcModuleBack = { source };
})();
