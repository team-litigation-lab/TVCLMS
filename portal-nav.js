/* The Virtual Circle VA Bootcamp — shared navigation.
   Every portal page shows the same links (Home, Virtual Circle Training Hub, Blueprint)
   plus a Back button. Virtual Circle Toolkit and Virtual Circle Knowledge Vault aren't in the top bar:
   they open from the Home page and Virtual Circle Training Hub. Portal pages open in the
   same tab; only the training programs themselves (separate sites) open in a new tab.
   The Home / 🏠 Main Portal button is left out where the page's own Back button already
   goes to the landing page: two buttons for one destination is one too many.
   Signed-in admins get one admin bar on every main page instead (PortalNav.adminHtml):
   🏠 Main Portal · Blueprint · System Management · Trainee Monitoring · Attendance ·
   Referrals · Switch view · Logout. Everything else is on the System Management page (system.html).
   Every link to the landing page carries ?stay=1 (.github/scripts/front-door.mjs checks it). The landing
   page itself is never redirected now: functions/_middleware.js sends a signed-in person on to the
   Virtual Circle Training Hub only from the two sign-in pages, and ?stay=1 is what keeps a sign-in page on
   screen (right after logging out). */
const PortalNav = {
    LINKS: [
        ['home', '/index.html?stay=1', 'Home'],
        ['directory', '/programs.html', 'Virtual Circle Training Hub'],
        ['orient', '/blueprint.html', '🧭 Blueprint']
    ],
    // Inside a course's frame, only the way back to the Virtual Circle Toolkit hub makes sense.
    EMBEDDED_LINKS: [
        ['sims', '/simulators.html', '🛠 Virtual Circle Toolkit']
    ],
    embedded() { try { return window.self !== window.top; } catch (e) { return true; } },
    // Back to the previous portal page; a page opened fresh (new tab, bookmark) goes to its parent instead.
    // Except when that parent IS the main page: there "Back" means up to the Main Portal, and it goes
    // straight there. Replaying history from Virtual Circle Training Hub took you to whichever portal page
    // you happened to come from, which is not where the button says it goes.
    back(fallback) {
        const target = fallback || '/index.html?stay=1';
        if (PortalNav.isMain(target)) { location.href = target; return; }
        let same = false;
        try { same = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) {}
        if (same && history.length > 1) history.back();
        else location.href = target;
    },
    // Does this href point at the landing page? Cloudflare serves it as /, /index and /index.html.
    isMain(href) {
        try { return /^\/(index(\.html)?)?$/.test(new URL(href, location.origin).pathname); } catch (e) { return false; }
    },
    // opts: { back: fallback URL or false, cls: extra class for each link, blueprint: false to leave 🧭 Blueprint out }
    // The No Blueprint rule: the Blueprint lives on the Main Portal's own pages (Virtual Circle Training Hub's bar, the
    // admin bar, blueprint.html); a simulator, a program or a tool never links to it.
    html(active, opts) {
        opts = opts || {};
        const cls = opts.cls ? ` ${opts.cls}` : '';
        const backTo = opts.back === false ? '' : (opts.back || '/index.html?stay=1');
        const links = (PortalNav.embedded() ? PortalNav.EMBEDDED_LINKS : PortalNav.LINKS)
            .filter(([id]) => !(opts.blueprint === false && id === 'orient'))
            .filter(([id, href]) => !(id === 'home' && PortalNav.isMain(backTo)));   // Back already goes there
        const back = backTo ? `<a class="pn-back${cls}" onclick="PortalNav.back('${backTo}')" title="Go back">← Back</a>` : '';
        return back + links.map(([id, href, label]) => `<a class="${active === id ? 'on' : ''}${cls}" href="${href}"${active === id ? ' aria-current="page"' : ''}>${label}</a>`).join('');
    },
    // Everything an admin uses less often lives on ONE page, ⚙ System Management (system.html), reached from the admin bar's
    // System Management pill. (The menu list that used to be kept here, SYSTEM_LINKS, was no longer drawn anywhere: a second
    // copy of the same destinations, so it went. Add a new admin destination as a row on its card in system.html.)
    // 🧭 Blueprint: the Platform Blueprint, then (for an admin) every program's and tool's own blueprint.
    // Those decks have no link of their own, so this menu is the only way in — and it lives on the
    // Virtual Circle Training Hub alone, never on the landing page. /api/launch opens each one signed in.
    BLUEPRINT_DECKS: [
        ['Legal VA Foundational Track', '/api/launch?program=STANDARD%20TRAINING&to=blueprint'],
        ['Executive/Personal Assistant Track', '/api/launch?program=EA%20%20PA%20TRAINING-OUTSOURCED%20MANP&to=blueprint'],
        ['Case Management Track', '/api/launch?program=CM%20TRAINING&to=blueprint'],
        ['Property Damage Claims Track', '/api/launch?program=PROPERTY%20DAMAGE&to=blueprint'],
        ['Medsum & Demand Track', '/api/launch?program=MEDSUM%20AND%20DEMAND&to=blueprint'],
        ['Lien Negotiator Track', '/api/launch?program=LIEN%20NEGOTIATION&to=blueprint'],
        ['Closing Specialist Track', '/api/launch?program=SETTLEMENTS%20CLOSING&to=blueprint'],
        ['Health Subro Track', '/api/launch?program=HEALTH%20SUBRO&to=blueprint'],
        ['Lien Verification Track', '/api/launch?program=LIEN%20VERIFICATION&to=blueprint'],
        ['Immigration Law Track', '/api/launch?program=IMMIGRATION%20LAW&to=blueprint'],   // (no Blueprint of its own yet: opens the course)
        ['🗂 Virtual Circle Case Desk', '/api/launch?tool=cms&to=blueprint'],
        ['☎️ Virtual Circle Call Studio', '/api/launch?tool=ringchannel&to=blueprint'],
        ['📚 Virtual Circle Knowledge Vault', '/api/launch?tool=kb&to=blueprint']
    ],
    // The Blueprint pill as a drop-down: the Platform Blueprint first, the program and tool decks under it.
    blueprintMenuHtml(active, href) {
        const items = `<a href="${href}">Platform Blueprint</a>`
            + PortalNav.BLUEPRINT_DECKS.map(([name, url]) => `<a href="${url}" target="_blank" rel="noopener">${name}</a>`).join('');
        return `<button type="button" class="pn-pill${active === 'orient' ? ' on' : ''}" aria-haspopup="true" aria-expanded="false" onclick="PortalNav.toggleMenu(this, event)" title="The Platform Blueprint, and every program's and tool's own blueprint">Blueprint ▾</button><div class="pn-menu">${items}</div>`;
    },
    // 👁 Switch view: an admin sees Virtual Circle Training Hub as a trainee does (this tab only).
    traineeView() { try { return sessionStorage.getItem('TVC_VIEW_AS') === 'trainee'; } catch (e) { return false; } },
    switchView() {
        const tv = PortalNav.traineeView();
        try { if (tv) sessionStorage.removeItem('TVC_VIEW_AS'); else sessionStorage.setItem('TVC_VIEW_AS', 'trainee'); } catch (e) {}
        if (location.pathname === '/programs.html') location.reload(); else location.href = '/programs.html';
    },
    // The admin top bar. active: 'orient' | 'sys' | 'monitor' | 'attendance' | 'referrals'; opts.back as in html()
    adminHtml(active, opts) {
        opts = opts || {};
        const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
        const pill = (id, href, label, title) => `<a class="pn-pill${active === id ? ' on' : ''}" href="${href}"${active === id ? ' aria-current="page"' : ''} title="${esc(title)}">${label}</a>`;
        const backTo = opts.back === false ? '' : (opts.back || '/programs.html');
        const back = backTo ? `<a class="pn-back" onclick="PortalNav.back('${backTo}')" title="Go back">← Back</a>` : '';
        // Back and 🏠 Main Portal sat side by side on the pages whose Back goes to the landing
        // page, two buttons for one destination. There the named one is dropped: Back says where
        // it goes on those pages, and the smoke test wants the Back button on every page.
        const tv = PortalNav.traineeView();
        return back
            + (PortalNav.isMain(backTo) ? '' : pill('home', '/index.html?stay=1', '🏠 Main Portal', 'The Virtual Circle VA Bootcamp landing page'))
            + (opts.blueprintMenu ? PortalNav.blueprintMenuHtml(active, '/blueprint.html?track=admin')
                : pill('orient', '/blueprint.html?track=admin', 'Blueprint', 'The Platform Blueprint: how the portal works, for screen sharing'))
            + pill('sys', '/system.html', 'System Management <b class="pn-reg-badge" id="idx-reg-badge"></b>', 'Master Control: access, AI usage, feedback, referrals, GitHub and Cloudflare, the Blueprint')
            + pill('decks', '/decks/', 'Training Decks', 'Every training deck, in The Virtual Circle look')
            + pill('monitor', '/progress.html', 'Trainee Monitoring', "Every trainee's progress and feedback in every program")
            + pill('attendance', '/attendance.html', 'Attendance', 'Take and review attendance: every program, batch by batch. The one place it is taken.')
            + pill('referrals', '/referrals.html', 'Referrals', 'People referred from “Got a referral?” on the home page')
            + `<button type="button" class="pn-pill${tv ? ' on' : ''}" onclick="PortalNav.switchView()" title="${tv ? 'Back to the admin view' : 'See Virtual Circle Training Hub as a trainee does'}"${tv ? ' aria-pressed="true"' : ''}>Switch view</button>`
            + `<button type="button" class="pn-pill" onclick="PortalNav.logout()">Logout</button>`;
    },
    // The trainee top bar on Virtual Circle Training Hub: Blueprint · My Evaluations · Logout (signed out: Log In).
    traineeHtml(active, opts) {
        opts = opts || {};
        const pill = (id, href, label, title) => `<a class="pn-pill${active === id ? ' on' : ''}" href="${href}"${active === id ? ' aria-current="page"' : ''} title="${title}">${label}</a>`;
        const backTo = opts.back === false ? '' : (opts.back || '/index.html?stay=1');
        const back = backTo ? `<a class="pn-back" onclick="PortalNav.back('${backTo}')" title="Go back">← Back</a>` : '';
        // As in adminHtml: no Home pill beside a Back button that already goes there.
        return back
            + (PortalNav.isMain(backTo) ? '' : pill('home', '/index.html?stay=1', 'Home', 'The Virtual Circle VA Bootcamp main page'))
            + pill('orient', '/blueprint.html', 'Blueprint', 'The Platform Blueprint: how the portal works')
            + (opts.signedIn
                ? pill('decks', '/decks/', 'Training Decks', 'Every training deck, in The Virtual Circle look')
                  + pill('mine', '/simulators/my-evaluations.html', 'My Evaluations', 'Your calendars in progress, submitted, and your trainer’s reports')
                  + `<button type="button" class="pn-pill" onclick="PortalNav.logout()">Logout</button>`
                : pill('login', '/trainee-login.html', 'Log In', 'Log in once for every program'));
    },
    // app.js's logoutSession where the page loads it; otherwise the same steps by hand.
    logout() {
        try { sessionStorage.removeItem('TVC_VIEW_AS'); } catch (e) {}
        if (typeof logoutSession === 'function') return logoutSession();
        try { sessionStorage.removeItem('TVC_SESSION_V1'); localStorage.removeItem('TVC_SESSION_V1'); } catch (e) {}
        Promise.race([fetch('/api/logout', { method: 'POST', credentials: 'include' }).catch(() => {}), new Promise(r => setTimeout(r, 2500))])
            .then(() => { location.href = '/index.html?stay=1'; });
    },
    closeMenus() {
        document.querySelectorAll('.pn-menu.open').forEach(m => { m.classList.remove('open'); const b = m.previousElementSibling; if (b) b.setAttribute('aria-expanded', 'false'); });
    },
    // The menu is fixed to the screen under its button, so a top bar that scrolls sideways (phones) can't clip it.
    toggleMenu(btn, ev) {
        if (ev) ev.stopPropagation();
        const menu = btn.nextElementSibling, wasOpen = menu.classList.contains('open');
        PortalNav.closeMenus();
        if (wasOpen) return;
        menu.classList.add('open'); btn.setAttribute('aria-expanded', 'true');
        const r = btn.getBoundingClientRect(), w = menu.offsetWidth;
        menu.style.top = (r.bottom + 6) + 'px';
        menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
    }
};
document.addEventListener('click', (e) => { if (!e.target.closest || !e.target.closest('.pn-menu')) PortalNav.closeMenus(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') PortalNav.closeMenus(); });
window.addEventListener('resize', () => PortalNav.closeMenus());
window.addEventListener('scroll', () => PortalNav.closeMenus(), true);
(function () {
    const st = document.createElement('style');
    st.textContent = `.pn-back{display:inline-flex;align-items:center;gap:6px;padding:7px 15px !important;border-radius:10px;border:1px solid rgba(255,255,255,.4);background:rgba(255,255,255,.06);color:#fff !important;font-weight:700;cursor:pointer;text-decoration:none;white-space:nowrap;}
        .pn-back:hover{background:rgba(255,255,255,.10);border-color:rgba(255,255,255,.6);}
        .pn-pill{display:inline-flex;align-items:center;padding:7px 15px !important;border:1px solid rgba(255,255,255,.28);border-radius:10px;background:rgba(255,255,255,.06);color:#fff !important;font-family:inherit;font-size:14px !important;font-weight:700 !important;line-height:1.2;text-decoration:none;white-space:nowrap;cursor:pointer;}
        .pn-pill:hover{background:rgba(255,255,255,.10);border-color:rgba(255,255,255,.6);}
        .pn-pill.on{background:#f5b915;border-color:#f5b915;color:#0f1b4d !important;}
        .pn-sys{display:inline-flex;}
        .pn-menu{display:none;position:fixed;z-index:9500;min-width:260px;max-height:70vh;overflow-y:auto;padding:8px;background:#fff;border:1px solid #e2dcf7;border-radius:14px;box-shadow:0 26px 50px -22px rgba(15,27,77,.5);white-space:normal;}
        .pn-menu.open{display:block;}
        .pn-menu a{display:flex !important;align-items:center;gap:8px;padding:10px 12px !important;border-radius:10px;color:#0f1b4d !important;font-size:14px !important;font-weight:600 !important;text-decoration:none;white-space:nowrap;}
        .pn-menu a:hover{background:#ece6ff;}
        .pn-reg-badge{display:none;margin-left:6px;background:#f5b915;color:#0f1b4d;border-radius:999px;padding:1px 8px;font-size:11.5px;font-weight:800;}
        .pn-reg-badge.has{display:inline-block;}
        .pn-trainee-view{background:#fff6cf;border-bottom:1px solid #f3dc8a;color:#0f1b4d;font-size:14px;font-weight:600;text-align:center;padding:10px 16px;}
        .pn-trainee-view button{margin-left:8px;border:0;background:none;color:#2545d3;font:inherit;font-weight:800;text-decoration:underline;cursor:pointer;}`;
    document.head.appendChild(st);
})();
// Safety net: every portal page gets a Back button, even one built without the shared
// nav bar. If no "← Back" is on the page shortly after it loads (Home excepted), a
// floating one is added. The Checks workflow also fails any page without one. The sign-in
// and registration pages have their own "← Go to Main Portal" (.back-link), so they get none.
(function () {
    const PARENT = { '/core.html': '/programs.html', '/progress.html': '/core.html', '/admin-login.html': '/index.html?stay=1', '/registration.html': '/index.html?stay=1', '/blueprint.html': '/index.html?stay=1', '/orientation.html': '/index.html?stay=1', '/referrals.html': '/core.html', '/attendance.html': '/core.html', '/system.html': '/programs.html' };
    function ensureBack() {
        // Cloudflare serves pages without ".html" too (/, /index, /programs): the main page never gets one.
        const path = location.pathname.replace(/\/$/, '/index.html').replace(/^(\/[^.]*[^/.])$/, '$1.html');
        if (path === '/index.html' || PortalNav.embedded() || document.querySelector('.pn-back, .back-link')) return;
        const st = document.createElement('style');
        st.textContent = `.pn-back.pn-float{position:fixed;left:16px;bottom:16px;z-index:9000;background:#182a7a;color:#fff !important;border-color:#182a7a;box-shadow:0 8px 20px -10px rgba(15,27,77,.55);font:700 14px/1 'Plus Jakarta Sans',Arial,sans-serif;}
            .pn-back.pn-float:hover{background:#1c37b4;}
            @media print{.pn-back.pn-float{display:none;}}`;
        document.head.appendChild(st);
        const a = document.createElement('a');
        a.className = 'pn-back pn-float'; a.title = 'Go back'; a.textContent = '← Back'; a.setAttribute('role', 'button'); a.tabIndex = 0;
        a.onclick = () => PortalNav.back(PARENT[path] || '/programs.html');
        a.onkeydown = (e) => { if (e.key === 'Enter') a.click(); };
        document.body.appendChild(a);
    }
    // Pages draw their top bars after load; check once they have.
    const later = () => setTimeout(ensureBack, 1500);
    if (document.readyState === 'complete') later(); else window.addEventListener('load', later);
})();
// Phones: a table wider than the screen scrolls sideways inside its own box instead of
// pushing the whole page off the right edge (several pages lock body scrolling, so the
// overflow would otherwise be out of reach). Only tables that actually overflow, and that
// have no scrolling box around them already, are wrapped — in a .pn-scroll div (theme.css).
// Tables drawn later (Master Control, the sims, progress) are caught as they appear.
(function () {
    const NARROW = window.matchMedia('(max-width: 760px)');
    function scrolls(el) {
        for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
            const o = getComputedStyle(a).overflowX;
            if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true;
        }
        return false;
    }
    function fit() {
        if (!NARROW.matches) return;
        document.querySelectorAll('table:not([data-pn-fit])').forEach((t) => {
            const p = t.parentElement;
            if (!p || !t.offsetWidth) return;                    // hidden for now: look again when it shows
            t.setAttribute('data-pn-fit', '');
            if (t.offsetWidth <= p.clientWidth + 1 || scrolls(t)) return;
            const box = document.createElement('div');
            box.className = 'pn-scroll';
            p.insertBefore(box, t); box.appendChild(t);
        });
    }
    let queued = false;
    const soon = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; fit(); }); } };
    function start() {
        fit();
        new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
        window.addEventListener('resize', soon);
    }
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
// The standard footer on every portal page: one copyright line, the same everywhere (theme.css .tvc-footer).
// Not inside a course's frame, where the course's own page is the one with the footer.
(function () {
    function addFooter() {
        if (PortalNav.embedded() || document.querySelector('.tvc-footer')) return;
        const f = document.createElement('footer');
        f.className = 'tvc-footer'; f.setAttribute('role', 'contentinfo');
        f.textContent = '\u00a9 ' + new Date().getFullYear() + ' The Virtual Circle. All Rights Reserved.';
        document.body.appendChild(f);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addFooter); else addFooter();
})();
// The standard Virtual Circle logo leads each page's hero card instead of sitting in the top bar (theme.css .tvc-hero-logo).
// The first hero on the page gets it: a simulator's or a Portal page's .sim-hero, or the Blueprint's .or-head. A
// page with no hero card (Virtual Circle Training Hub, the dashboard) keeps the logo in its top bar. body.tvc-logo-in-hero tells
// theme.css to take the logo out of the bar. Run again when a page draws its hero after load.
(function () {
    function heroLogo() { return;   // no logo on this platform

        if (PortalNav.embedded()) return;
        const hero = document.querySelector('.sim-hero, .or-head');
        if (!hero || hero.querySelector(':scope > .tvc-hero-logo')) return;
        const img = document.createElement('img');
        img.className = 'tvc-hero-logo'; img.src = '/tvc-logo-dark.svg'; img.alt = 'The Virtual Circle'; img.width = 646; img.height = 397;   // the logo made for dark backgrounds: white outline and wordmark
        hero.insertBefore(img, hero.firstChild);
        hero.classList.add('has-tvc-logo');
        document.body.classList.add('tvc-logo-in-hero');
        // a narrow hero (a simulator's side panel, 264px): the logo above the text, not beside it squeezing the text to a sliver
        const fit = () => hero.classList.toggle('tvc-logo-stack', hero.getBoundingClientRect().width < 560);
        fit(); if (window.ResizeObserver) new ResizeObserver(fit).observe(hero); else window.addEventListener('resize', fit);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', heroLogo); else heroLogo();
    window.addEventListener('load', heroLogo);
    PortalNav.heroLogo = heroLogo;
})();
// 🎄 The Christmas look (holiday.js), on every Portal page until 5 January 2027, when it takes itself off.
(function () { if (Date.now() >= Date.parse('2027-01-04T16:00:00Z')) return; const s = document.createElement('script'); s.src = '/holiday.js'; s.defer = true; document.head.appendChild(s); })();
