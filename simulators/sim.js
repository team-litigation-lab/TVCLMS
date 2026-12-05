/* The Virtual Circle VA Bootcamp — shared simulator helpers (loaded after app.js / portal.js) */
const Sim = {
    esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
    session() { try { return (typeof getSession === 'function' ? getSession() : JSON.parse(sessionStorage.getItem('TVC_SESSION_V1') || localStorage.getItem('TVC_SESSION_V1') || 'null')) || {}; } catch (e) { return {}; } },
    isAdmin() { return Sim.session().userType === 'Admin'; },
    // Everyone signs in on the Portal (Admin and Trainee alike), and the tab's copy of who is what keeps the heartbeat going (app.js beats
    // only for a person it knows); with no beat for 150 s the Portal's APIs answer 401. A page opened in a new tab (a link that opens
    // with noopener, a bookmark, the trainer's live review) has the signed cookie but no copy in the tab's own storage, so isAdmin()
    // reads false for a signed-in admin and nothing beats. Ask /api/me once, as programs.html does, keep the answer for the tab and start
    // the heartbeat. Resolves to the session ({} when signed out). A page awaits it before its first render.
    async restore() {
        if (!Sim.session().userType) {
            if (!Sim._me) Sim._me = (async () => {   // (two callers share the one request)
                try {
                    const r = await fetch('/api/me', { credentials: 'include', cache: 'no-store' });
                    const d = r.ok ? await r.json().catch(() => null) : null;
                    if (d && d.success && d.user && d.user.userType) {
                        if (typeof setSession === 'function') setSession(d.user); else sessionStorage.setItem('TVC_SESSION_V1', JSON.stringify(d.user));
                        if (typeof startHeartbeat === 'function') startHeartbeat();
                    }
                } catch (e) { /* signed out, or offline: the page shows what it shows without a session */ }
            })().then(() => { Sim._me = null; });
            await Sim._me;
        }
        const s = Sim.session();
        Sim.claim(s);
        return s;
    },
    // Who is signed in, known once per page. A page a course opened (its links open in a new tab, with noopener) and a
    // bookmark both carry the signed cookie but no copy of the person in the tab, so until /api/me answers a signed-in
    // trainee reads as a visitor. Everything that decides by who is practicing waits for this: the top bar (which would
    // otherwise leave another person's name on screen) and a saved score (which would be written under a name typed in this browser, or
    // dropped as "just practice", instead of reaching the trainee's own record). Started at the foot of this file, so no
    // page has to remember; a page should still `await Sim.restore()` before its first render, to start the heartbeat at
    // once and paint the right name the first time.
    ready: null,
    // 📚 Demand Packets & Binders belong to Case Management and Medsum and Demand, not Standard Foundational Training. Open when the
    // course that opened the page (?program= / ?from=) is one of those two, or, with no course named, when the person is an administrator
    // or a trainee with approved (or passed) access to one of them. Used by the packet page itself and by Drafting's tab to it.
    PACKET_PROGRAMS: ['cm', 'cm training', 'case management', 'cms', 'md', 'medsum', 'medsum and demand'],
    PACKET_TOPICS: ['CM TRAINING', 'REVISED CM TRAINING', 'MEDSUM AND DEMAND'],
    packetProgram() { const q = new URLSearchParams(location.search); return (q.get('program') || q.get('from') || '').trim(); },
    async packetAccess() {
        const named = Sim.packetProgram().toLowerCase();
        if (named) return Sim.PACKET_PROGRAMS.includes(named);
        await Sim.restore();
        if (Sim.isAdmin()) return true;
        try {
            const r = await Sim.fetchRetry('/api/topics', { credentials: 'include', cache: 'no-store' });
            const d = await r.json();
            return !!(d && d.success && (d.access || []).some(a => Sim.PACKET_TOPICS.includes(a.topic_key) && /^(Approved|Passed)$/i.test(a.status || '')));
        } catch (e) { return false; }
    },
    // The portal's own APIs refuse a session whose heartbeat is more than 150 s old (401, code SESSION_EXPIRED): a laptop that slept, a tab
    // the browser throttled. /api/me re-seeds it, so ask once and send the request again once. Returns the Response either way. (opts
    // are used twice: pass a string body, not a stream.)
    async fetchRetry(url, opts) {
        const r = await fetch(url, opts);
        if (r.status !== 401) return r;
        const d = await r.clone().json().catch(() => null);
        if (!d || d.code !== 'SESSION_EXPIRED') return r;
        try { await fetch('/api/me', { credentials: 'include', cache: 'no-store' }); } catch (e) { return r; }
        return fetch(url, opts);
    },
    // Who is practicing: { name, batch, program }, typed in this browser (not taken from the account; see claim()).
    whoRaw() { try { return JSON.parse(localStorage.getItem('TVC_SIM_WHO') || '{}') || {}; } catch (e) { return {}; } },
    // A trainee signed in to the Portal is who they are signed in as: their name and batch always come from
    // the account (a name typed earlier in this browser, or passed by a link, never replaces it: their results were saved under that other
    // name). Only the program (?program=) is kept from the link.
    who() { const w = Sim.whoRaw(), s = Sim.session(); if (s && s.userType === 'Trainee' && (s.fullName || s.username)) return Object.assign({}, w, { name: String(s.fullName || s.username).slice(0, 80), batch: String(s.batchId || '').slice(0, 40), skipped: false }); return w; },
    setWho(w) { try { localStorage.setItem('TVC_SIM_WHO', JSON.stringify(Object.assign(Sim.whoRaw(), w))); } catch (e) {} },
    // A program can pass who is practicing: /simulators/email.html?program=CM&name=Jane%20Doe&batch=B-2026-014
    fromQuery() {
        try {
            const q = new URLSearchParams(location.search);
            if (q.get('name') || q.get('batch') || q.get('program')) {
                const cur = Sim.whoRaw();
                ['name', 'batch', 'program'].forEach(k => { if (q.get(k)) cur[k] = q.get(k).slice(0, k === 'name' ? 80 : 40); });
                localStorage.setItem('TVC_SIM_WHO', JSON.stringify(cur));
            }
        } catch (e) {}
    },
    // The name, the calendars (tvc_gcal[.track]:<name>, tvc_gcal_seen) and the results history live in this browser, not in the account, so a
    // second trainee on the same browser would inherit the first one's calendar and upload it as their own draft. TVC_SIM_USER remembers whose
    // they are: when someone else is signed in, drop them (their own calendar comes back from their account). Nobody remembered yet (a first
    // visit, or kept before this): take them over as they are.
    claim(user) {
        const id = String((user && user.username) || '').trim().toLowerCase();
        if (!id) return false;
        try {
            const prev = localStorage.getItem('TVC_SIM_USER');
            if (prev === id) return false;
            if (prev) {
                const drop = [];
                for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i) || ''; if (k === 'TVC_SIM_WHO' || k === 'TVC_SIM_HISTORY' || k.indexOf('tvc_gcal') === 0) drop.push(k); }
                drop.forEach(k => localStorage.removeItem(k));
            }
            localStorage.setItem('TVC_SIM_USER', id);
            if (prev) Sim.fromQuery();   // (the link that brought them may name them: ?name=&batch=)
            return !!prev;
        } catch (e) { return false; }
    },
    embedded() { try { return window.self !== window.top; } catch (e) { return true; } },
    topbar(active) {
        Sim._active = active;
        // Drawn before /api/me has answered (a page that didn't await Sim.restore()): draw it again as soon as who is signed
        // in is known, so a signed-in trainee is never left with the editable name.
        if (!Sim._synced && Sim.ready) { Sim._synced = 'waiting'; Sim.ready.then(() => { Sim._synced = true; Sim.retopbar(); }); }
        const s = Sim.session(), w = Sim.who(), admin = s.userType === 'Admin';
        const me = admin ? `<span class="who">${Sim.esc(s.fullName || s.username || '')}</span><a onclick="logoutSession()">Log Out</a>`
            : s.userType === 'Trainee' ? `<span class="who" title="Your results are saved to your account">Practicing as ${Sim.esc(w.name)}${w.batch ? ' · ' + Sim.esc(typeof batchLabel === 'function' ? batchLabel(w.batch) : w.batch) : ''}</span>`
            : w.name ? `<span class="who" title="The link that opened this page says who is practicing">Practicing as ${Sim.esc(w.name)}${w.batch ? ' · ' + Sim.esc(w.batch) : ''}</span>` : `<a class="who" href="/trainee-login.html">Sign in</a>`;
        return `<div class="sim-top">
            <a class="sim-brand" href="/index.html?stay=1"><span class="sim-title">${PortalNav.icon('wrench')}REALeX</span></a>
            <div class="sim-nav">
                ${PortalNav.html(active === 'hub' ? 'sims' : '', { back: active === 'hub' ? '/programs.html' : '/simulators.html', blueprint: false })}
                ${active === 'hub' ? `<a href="${admin ? '/simulators/gcal-review.html' : '/simulators/my-evaluations.html'}" title="${admin ? 'Each trainee\u2019s calendars with their AI review and your feedback' : 'My calendars and the reports my trainer sent'}">${PortalNav.icon(admin ? 'presenter' : 'clipboard')}${admin ? 'Trainee Evaluations' : 'My Evaluations'}</a>` : ''}
                ${me}
            </div></div>`;
    },
    // Draw the top bar again where the page put it, keeping whichever page it is.
    retopbar() { const tb = document.getElementById('topbar'); if (tb && tb.querySelector('.sim-top')) tb.innerHTML = Sim.topbar(Sim._active || ''); },
    label(name) { try { __currentViewLabel = name; } catch (e) { /* app.js not loaded */ } },
    // Gemini through the portal's own signed-in endpoint.
    // `module` names the call flow (standard, cms, reception, intake, calendaring, pd, ea-pa): the AI gateway counts every flow
    // against the one shared budget. A page sets Sim.module once; a call can pass its own.
    module: 'portal',
    async ai({ system, messages, json, maxTokens, module }) {
        const res = await Sim.fetchRetry('/api/sim-ai', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ module: module || Sim.module, system, messages, json: !!json, maxTokens }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || `Request failed (${res.status})`);
        if (!json) return data.text;
        let t = String(data.text).trim().replace(/^```json\s*/i, '').replace(/^```\s*/, '').replace(/```\s*$/, '');
        const s = t.search(/[\[{]/); if (s > 0) t = t.slice(s);
        return JSON.parse(t);
    },
    async saveResult(r) {
        await Sim.ready;   // the score is the signed-in trainee's, whether or not the page waited for /api/me itself
        const w = Sim.who();
        // Trainees keep their own history in this browser (the server list is admin-only).
        try {
            const mine = JSON.parse(localStorage.getItem('TVC_SIM_HISTORY') || '[]');
            // (user: who was signed in, so another person signing in on this browser never sees these as theirs)
            mine.unshift({ simulator: r.simulator, scenario: r.scenario, score: r.score, summary: r.summary, created_at: new Date().toISOString(), user: Sim.session().username || '' });
            localStorage.setItem('TVC_SIM_HISTORY', JSON.stringify(mine.slice(0, 50)));
        } catch (e) {}
        if (!Sim.isAdmin() && !(w.name && w.name.length >= 2)) return;   // "just practice": not sent to the trainer
        try { await Sim.fetchRetry('/api/sim-results', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({}, r, { who: { name: w.name, batch: w.batch, program: r.program || w.program } })) }); } catch (e) { /* best effort */ }
    },
    // The results a person sees as their history. A signed-in trainee: every result saved to their account, from any device
    // (GET /api/sim-results, read page by page), with what this browser kept that the server doesn't have ("just practice" runs),
    // the same run never twice. A visitor (not signed in): this browser's own list. An administrator: everyone's latest 200, as before.
    // opts.since (an ISO date) limits a trainee's to results from then on.
    async results(opts) {
        await Sim.ready;
        const local = Sim.localHistory();
        const s = Sim.session();
        if (!s.userType) return { success: true, admin: false, results: local.filter((l) => l && !l.user) };   // (a visitor's own runs only)
        const page = async (before) => {
            const q = new URLSearchParams({ limit: '200' });
            if (before) q.set('before', before);
            if (opts && opts.since) q.set('since', opts.since);
            const res = await Sim.fetchRetry('/api/sim-results?' + q, { credentials: 'include' });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || 'Could not load results.');
            return data;
        };
        if (Sim.isAdmin()) return page('');
        let rows = [], before = '', pages = 0;
        try {
            do { const d = await page(before); rows = rows.concat(d.results || []); before = d.next || ''; } while (before && ++pages < 100);
        } catch (e) { if (!rows.length) return { success: true, admin: false, results: local, offline: true }; }
        // (only this browser's runs made while this trainee was signed in: a visitor's or someone else's are never shown as theirs)
        const me = s.username || '';
        return { success: true, admin: false, results: Sim.mergeHistory(rows, local.filter((l) => l && l.user && l.user === me)) };
    },
    localHistory() { try { const v = JSON.parse(localStorage.getItem('TVC_SIM_HISTORY') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } },
    // The server's rows plus the browser's that aren't among them: the same simulator, scenario and score saved within 10 minutes
    // of each other is one run (the browser's copy carries the browser's clock, the server's its own). Newest first.
    mergeHistory(server, local) {
        const t = (r) => Date.parse(r && r.created_at) || 0;
        const left = (server || []).slice();
        const extra = (local || []).filter((l) => {
            const sc = (x) => (x == null || x === '' || !Number.isFinite(Number(x)) ? null : Math.round(Number(x)));   // (the server keeps the score rounded)
            const i = left.findIndex((r) => r.simulator === l.simulator && String(r.scenario || '') === String(l.scenario || '') && sc(r.score) === sc(l.score) && Math.abs(t(r) - t(l)) <= 10 * 60 * 1000);
            if (i < 0) return true;
            left.splice(i, 1);   // (each server row stands for one browser copy at most)
            return false;
        });
        return (server || []).concat(extra).sort((a, b) => t(b) - t(a));
    },
    scoreChip(n) { if (n == null) return '<span class="sim-score">—</span>'; const c = n >= 85 ? 'good' : n >= 70 ? 'mid' : 'low'; return `<span class="sim-score ${c}">${n}%</span>`; },
    fmtDate(iso) { try { return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return iso; } }
};

// On every page: a different person than the one this browser's name and calendars were kept for loses them, before anything reads them;
// then the link's ?name=&batch=&program= (if it has them) says who is practicing.
Sim.claim(Sim.session());
Sim.fromQuery();
// Then ask who is signed in, once, on every simulator page: Sim.ready is what the top bar and Sim.saveResult wait for, so a
// signed-in trainee is never treated as a visitor on a page that renders before /api/me answers.
Sim.ready = Sim.restore().catch(() => Sim.session());
