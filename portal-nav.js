/* The Virtual Circle VA Bootcamp — shared navigation.
   Every portal page shows the same links (Home, Virtual Circle Training Hub, Blueprint)
   plus a Back button. REALeX and VAult aren't in the top bar:
   they open from the Home page and Virtual Circle Training Hub. Portal pages open in the
   same tab; only the training programs themselves (separate sites) open in a new tab.
   The Home / Main Portal button is left out where the page's own Back button already
   goes to the landing page: two buttons for one destination is one too many.
   Signed-in admins get one admin bar on every main page instead (PortalNav.adminHtml):
   Main Portal · Blueprint · System Management · Trainee Monitoring · Attendance ·
   More (Training Decks, Referrals, Switch view) · Logout. Everything else is on the System Management page (system.html).
   Every link to the landing page carries ?stay=1 (.github/scripts/front-door.mjs checks it). The landing
   page itself is never redirected now: functions/_middleware.js sends a signed-in person on to the
   Virtual Circle Training Hub only from the two sign-in pages, and ?stay=1 is what keeps a sign-in page on
   screen (right after logging out). */
const PortalNav = {
    // The platform's one icon set (no emoji in the chrome): 24px line icons drawn in the text's own colour,
    // 1.75 stroke, round ends. PortalNav.icon('home') gives the <svg>; theme.css sizes .tvc-ico to the text.
    // Static pages carry the same paths inline.
    ICONS: {
        'home': '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9v11.5h13V9"/><path d="M10 20.5v-6h4v6"/>',
        'compass': '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8z"/>',
        'sliders': '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
        'clock': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
        'cards': '<rect x="3" y="7" width="13.5" height="13.5" rx="2"/><path d="M7.5 3.5H19a2 2 0 0 1 2 2V17"/>',
        'book': '<path d="M4 19.5v-14A2.5 2.5 0 0 1 6.5 3H20v18H6.5A2.5 2.5 0 0 1 4 18.5"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/><path d="M9 7.5h6"/>',
        'wrench': '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.4-3.4a6 6 0 0 1-7.9 7.9l-6.6 6.6a2.1 2.1 0 0 1-3-3l6.6-6.6a6 6 0 0 1 7.9-7.9z"/>',
        'phone': '<path d="M21.5 16.6v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 1.6 3.9 2 2 0 0 1 3.6 1.7h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L7.6 9.6a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
        'headset': '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/><path d="M20 20a3 3 0 0 1-3 2.5h-3"/>',
        'briefcase': '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7"/><path d="M3 12.5h18"/>',
        'folder': '<path d="M3 7.5A2 2 0 0 1 5 5.5h4l2 2h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
        'key': '<circle cx="8" cy="15" r="4"/><path d="m10.9 12.1 8.6-8.6M16.5 6.5l3 3M14.5 8.5l2 2"/>',
        'users': '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6"/>',
        'user': '<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
        'user-check': '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="m16 11.5 2 2 4-4.5"/>',
        'user-plus': '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M19 8v6M16 11h6"/>',
        'lock': '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
        'shield': '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
        'cpu': '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M10 10h4v4h-4zM9.5 2.5V6M14.5 2.5V6M9.5 18v3.5M14.5 18v3.5M2.5 9.5H6M2.5 14.5H6M18 9.5h3.5M18 14.5h3.5"/>',
        'git': '<circle cx="6" cy="5.5" r="2.5"/><circle cx="6" cy="18.5" r="2.5"/><circle cx="18" cy="8" r="2.5"/><path d="M6 8v8M18 10.5c0 4.5-7 3.5-11 6"/>',
        'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.8 2.7L16 9.5"/>',
        'check': '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
        'cloud': '<path d="M7 19a4.5 4.5 0 0 1-.7-8.95A6 6 0 0 1 17.8 8.6 4.2 4.2 0 0 1 17.5 19z"/>',
        'message': '<path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.6L3.5 20.5l1.4-4.6A8.5 8.5 0 1 1 21 11.5z"/>',
        'megaphone': '<path d="M3.5 10v4a1 1 0 0 0 1 1H7l6.5 4.5v-15L7 9H4.5a1 1 0 0 0-1 1z"/><path d="M17 9a4.5 4.5 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11"/>',
        'mail': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>',
        'inbox': '<path d="M3 13.5 5.6 5.4A2 2 0 0 1 7.5 4h9a2 2 0 0 1 1.9 1.4L21 13.5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 13.5h5l1.5 2.5h5l1.5-2.5h5"/>',
        'slides': '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4.5M8 20.5h8"/>',
        'chart': '<path d="M3.5 20.5h17"/><path d="M6.5 16.5v-5M11 16.5V7M15.5 16.5v-7M20 16.5V4"/>',
        'trend': '<path d="M3.5 17.5 9 12l4 4 7.5-8"/><path d="M15 8h5.5v5.5"/>',
        'calendar': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
        'scale': '<path d="M12 3.5v17M7.5 20.5h9M4.5 7.5h15"/><path d="m4.5 7.5-3 6.5a3 3 0 0 0 6 0zM19.5 7.5l-3 6.5a3 3 0 0 0 6 0z"/>',
        'landmark': '<path d="M3 21h18M5 21v-9.5M9.7 21v-9.5M14.3 21v-9.5M19 21v-9.5"/><path d="M2.5 8.5 12 3l9.5 5.5z"/>',
        'file': '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
        'pen': '<path d="M12 20.5h8.5"/><path d="M16.5 3.6a2.1 2.1 0 0 1 3 3L7.2 18.9l-4 1 1-4z"/>',
        'layers': '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12.5 9 5 9-5"/><path d="m3 16.8 9 5 9-5"/>',
        'chevron-down': '<path d="m6 9 6 6 6-6"/>',
        'logout': '<path d="M9.5 20.5H5.5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2h4"/><path d="m16 16.5 4.5-4.5L16 7.5M20.5 12H9.5"/>',
        'eye': '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
        'grad': '<path d="m22 9.5-10-5-10 5 10 5z"/><path d="M6 11.5V16c3.5 2.4 8.5 2.4 12 0v-4.5M22 9.5v5"/>',
        'presenter': '<rect x="3" y="3.5" width="18" height="11" rx="1.5"/><path d="M8 21l4-6.5 4 6.5"/>',
        'activity': '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
        'server': '<rect x="3.5" y="4" width="17" height="7" rx="1.5"/><rect x="3.5" y="13" width="17" height="7" rx="1.5"/><path d="M7.5 7.5h.01M7.5 16.5h.01"/>',
        'alert': '<path d="M10.3 3.9 2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4.5M12 17.5h.01"/>',
        'refresh': '<path d="M20.5 12a8.5 8.5 0 0 1-14.6 5.9M3.5 12A8.5 8.5 0 0 1 18.1 6.1"/><path d="M18.5 2.5v4h-4M5.5 21.5v-4h4"/>',
        'broom': '<path d="m19.5 3.5-7 7"/><path d="M9.6 9.6 14.4 14.4 11 20.5c-3.5-.6-6.4-3.5-7-7z"/><path d="M6 17.5l2.5-2.5"/>',
        'trash': '<path d="M4 6.5h16M9.5 6.5V4h5v2.5M6.5 6.5l1 14h9l1-14"/><path d="M10 10.5v6.5M14 10.5v6.5"/>',
        'sheet': '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 3v18"/>',
        'copy': '<rect x="8" y="8" width="12.5" height="12.5" rx="2"/><path d="M16 8V5.5a2 2 0 0 0-2-2H5.5a2 2 0 0 0-2 2V14a2 2 0 0 0 2 2H8"/>',
        'shuffle': '<path d="M3 7h3.5c4.5 0 6.5 10 11 10H21M3 17h3.5c1.6 0 2.8-1.3 3.8-3M13.7 10c1-1.7 2.2-3 3.8-3H21"/><path d="m18.5 4.5 2.5 2.5-2.5 2.5M18.5 14.5l2.5 2.5-2.5 2.5"/>',
        'send': '<path d="m21.5 2.5-19 7.5 7.5 3 3 7.5z"/><path d="m21.5 2.5-11.5 10.5"/>',
        'sparkle': '<path d="M12 3.5 13.8 9 19.5 11l-5.7 2-1.8 5.5-1.8-5.5-5.7-2L10.2 9z"/>',
        'bot': '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4.5V8M9 13.5h.01M15 13.5h.01M9.5 17h5"/><circle cx="12" cy="3.5" r="1"/>',
        'pause': '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
        'stop': '<rect x="5.5" y="5.5" width="13" height="13" rx="2"/>',
        'flag': '<path d="M5 21V4M5 4.5h11.5l-2 4 2 4H5"/>',
        'hourglass': '<path d="M6.5 3h11M6.5 21h11M7.5 3c0 5 9 5 9 9s-9 4-9 9M16.5 3c0 5-9 5-9 9"/>',
        'download': '<path d="M12 3.5v12M7 10.5l5 5 5-5M4 20.5h16"/>',
        'video': '<rect x="2.5" y="6" width="13.5" height="12" rx="2"/><path d="m16 10.5 5.5-3v9L16 13.5z"/>',
        'clipboard': '<rect x="5" y="4.5" width="14" height="17" rx="2"/><path d="M9 4.5V3h6v1.5M9 11h6M9 15h4"/>',
        'dot': '<circle cx="12" cy="12" r="4.5" fill="currentColor" stroke="none"/>',
        'globe': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
        'search': '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.6-4.6"/>',
        'satellite': '<path d="M5 13a6 6 0 0 0 6 6M5 9a10 10 0 0 1 10 10"/><circle cx="5.5" cy="18.5" r="1.5"/><path d="m13 11 6.5-6.5M16 4.5l3.5 3.5"/>'
    },
    icon(name, cls) {
        const p = PortalNav.ICONS[name];
        return p ? `<svg class="${cls || 'tvc-ico'}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>` : '';
    },
    LINKS: [
        ['home', '/index.html?stay=1', 'Home'],
        ['directory', '/programs.html', 'Virtual Circle Training Hub'],
        ['orient', '/blueprint.html', 'Blueprint']
    ],
    // Inside a course's frame, only the way back to the REALeX hub makes sense.
    EMBEDDED_LINKS: [
        ['sims', '/simulators.html', 'REALeX']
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
        ['Legal VA Foundational Suite', '/api/launch?program=STANDARD%20TRAINING&to=blueprint'],
        ['Executive/Personal Assistant Suite', '/api/launch?program=EA%20%20PA%20TRAINING-OUTSOURCED%20MANP&to=blueprint'],
        ['Case Management Suite', '/api/launch?program=CM%20TRAINING&to=blueprint'],
        ['Property Damage Claims Suite', '/api/launch?program=PROPERTY%20DAMAGE&to=blueprint'],
        ['Medsum & Demand Suite', '/api/launch?program=MEDSUM%20AND%20DEMAND&to=blueprint'],
        ['Lien Negotiator Suite', '/api/launch?program=LIEN%20NEGOTIATION&to=blueprint'],
        ['Closing Specialist Suite', '/api/launch?program=SETTLEMENTS%20CLOSING&to=blueprint'],
        ['Health Subro Suite', '/api/launch?program=HEALTH%20SUBRO&to=blueprint'],
        ['Lien Verification Suite', '/api/launch?program=LIEN%20VERIFICATION&to=blueprint'],
        ['Immigration Law Suite', '/api/launch?program=IMMIGRATION%20LAW&to=blueprint'],   // (no Blueprint of its own yet: opens the course)
        ['CASEVINE', '/api/launch?tool=cms&to=blueprint'],
        ['RING CIRCLE', '/api/launch?tool=ringchannel&to=blueprint'],
        ['VAult', '/api/launch?tool=kb&to=blueprint']
    ],
    // The Blueprint pill as a drop-down: the Platform Blueprint first, the program and tool decks under it.
    blueprintMenuHtml(active, href) {
        const items = `<a href="${href}">Platform Blueprint</a>`
            + PortalNav.BLUEPRINT_DECKS.map(([name, url]) => `<a href="${url}" target="_blank" rel="noopener">${name}</a>`).join('');
        return `<button type="button" class="pn-pill${active === 'orient' ? ' on' : ''}" aria-haspopup="true" aria-expanded="false" onclick="PortalNav.toggleMenu(this, event)" title="The Platform Blueprint, and every program's and tool's own blueprint">Blueprint${PortalNav.icon('chevron-down', 'tvc-ico pn-caret')}</button><div class="pn-menu">${items}</div>`;
    },
    // 👁 Switch view: an admin sees Virtual Circle Training Hub as a trainee does (this tab only).
    traineeView() { try { return sessionStorage.getItem('TVC_VIEW_AS') === 'trainee'; } catch (e) { return false; } },
    switchView() {
        const tv = PortalNav.traineeView();
        try { if (tv) sessionStorage.removeItem('TVC_VIEW_AS'); else sessionStorage.setItem('TVC_VIEW_AS', 'trainee'); } catch (e) {}
        if (location.pathname === '/programs.html') location.reload(); else location.href = '/programs.html';
    },
    // The admin top bar. active: 'orient' | 'sys' | 'decks' | 'monitor' | 'attendance' | 'referrals'; opts.back as in html()
    // It fits one line at 1440px: the everyday destinations are pills, and Training Decks, Referrals and Switch view
    // sit under More (the More pill lights up when the page is one of them; Switch view comes out as its own lit pill
    // while the trainee view is on, so the way back is never hidden).
    adminHtml(active, opts) {
        opts = opts || {};
        const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
        const pill = (id, href, label, title) => `<a class="pn-pill${active === id ? ' on' : ''}" href="${href}"${active === id ? ' aria-current="page"' : ''} title="${esc(title)}">${label}</a>`;
        const item = (id, href, icon, label, title) => `<a href="${href}"${active === id ? ' class="on" aria-current="page"' : ''} title="${esc(title)}">${PortalNav.icon(icon)}${label}</a>`;
        const backTo = opts.back === false ? '' : (opts.back || '/programs.html');
        const back = backTo ? `<a class="pn-back" onclick="PortalNav.back('${backTo}')" title="Go back">← Back</a>` : '';
        // Back and Main Portal sat side by side on the pages whose Back goes to the landing
        // page, two buttons for one destination. There the named one is dropped: Back says where
        // it goes on those pages, and the smoke test wants the Back button on every page.
        const tv = PortalNav.traineeView();
        const switchBtn = (cls) => `<button type="button" class="${cls}" onclick="PortalNav.switchView()" title="${tv ? 'Back to the admin view' : 'See Virtual Circle Training Hub as a trainee does'}"${tv ? ' aria-pressed="true"' : ''}>${cls ? '' : PortalNav.icon('eye')}${tv ? 'Admin view' : 'Switch view'}</button>`;
        const moreOn = active === 'decks' || active === 'referrals';
        const more = `<button type="button" class="pn-pill pn-more${moreOn ? ' on' : ''}" aria-haspopup="true" aria-expanded="false" onclick="PortalNav.toggleMenu(this, event)" title="Training Decks, Referrals, Switch view">More${PortalNav.icon('chevron-down', 'tvc-ico pn-caret')}</button>`
            + `<div class="pn-menu">`
            + item('decks', '/decks/', 'slides', 'Training Decks', 'Every training deck, in The Virtual Circle look')
            + item('referrals', '/referrals.html', 'user-plus', 'Referrals', 'People referred from “Got a referral?” on the home page')
            + (tv ? '' : switchBtn(''))
            + `</div>`;
        return back
            + (PortalNav.isMain(backTo) ? '' : pill('home', '/index.html?stay=1', PortalNav.icon('home') + 'Main Portal', 'The Virtual Circle VA Bootcamp landing page'))
            + (opts.blueprintMenu ? PortalNav.blueprintMenuHtml(active, '/blueprint.html?track=admin')
                : pill('orient', '/blueprint.html?track=admin', 'Blueprint', 'The Platform Blueprint: how the portal works, for screen sharing'))
            + pill('sys', '/system.html', 'System Management <b class="pn-reg-badge" id="idx-reg-badge"></b>', 'Master Control: access, AI usage, feedback, referrals, GitHub and Cloudflare, the Blueprint')
            + pill('monitor', '/progress.html', 'Trainee Monitoring', "Every trainee's progress and feedback in every program")
            + pill('attendance', '/attendance.html', 'Attendance', 'Take and review attendance: every program, batch by batch. The one place it is taken.')
            + more
            + (tv ? switchBtn('pn-pill on') : '')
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
        .pn-pill{display:inline-flex;align-items:center;gap:6px;padding:7px 15px !important;border:1px solid rgba(255,255,255,.28);border-radius:10px;background:rgba(255,255,255,.06);color:#fff !important;font-family:inherit;font-size:14px !important;font-weight:700 !important;line-height:1.2;text-decoration:none;white-space:nowrap;cursor:pointer;}
        .pn-pill:hover{background:rgba(255,255,255,.10);border-color:rgba(255,255,255,.6);}
        .pn-pill.on{background:#f5b915;border-color:#f5b915;color:#0f1b4d !important;}
        .pn-sys{display:inline-flex;}
        .pn-menu{display:none;position:fixed;z-index:9500;min-width:260px;max-height:70vh;overflow-y:auto;padding:8px;background:#fff;border:1px solid #e2dcf7;border-radius:14px;box-shadow:0 26px 50px -22px rgba(15,27,77,.5);white-space:normal;}
        .pn-menu.open{display:block;}
        .pn-menu a,.pn-menu button{display:flex !important;align-items:center;gap:10px;width:100%;box-sizing:border-box;padding:10px 12px !important;border:0;border-radius:10px;background:none;color:#0f1b4d !important;font:inherit;font-size:14px !important;font-weight:600 !important;text-align:left;text-decoration:none;white-space:nowrap;cursor:pointer;}
        .pn-menu a:hover,.pn-menu button:hover{background:#ece6ff;}
        .pn-menu a.on{background:#fff0bf;font-weight:800 !important;}
        .pn-menu .tvc-ico{color:#5b3fc4;}
        .tvc-ico{width:1.15em;height:1.15em;flex:none;display:inline-block;vertical-align:-.2em;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;}
        .pn-caret{width:1em;height:1em;margin:0 -3px 0 -1px;opacity:.85;}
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
