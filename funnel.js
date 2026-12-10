// 📈 The sales funnel, on the page (functions/api/funnel.js). Anonymous: this browser is a random id kept in localStorage,
// plus where it first came from (utm_source, a referral link, a referring site). Nothing personal is sent.
// window.VCFunnel = {
//   track(step)     record a step once for this browser (landing, start, quiz_done, register_view, registered, programs_view,
//                   checkout_open, payment_submitted, free_claimed); never throws, never blocks the page
//   src()           this browser's first source tag ('direct' when none)
//   carry(href)     href with this page's ?ref= and utm_* added (so a CTA keeps the ad's tags)
// }
// <script src="/funnel.js" data-step="landing"></script> tracks that step as soon as it loads.
(function () {
    if (window.VCFunnel) return;
    const SID = 'tvc_fsid', SRC = 'tvc_fsrc', SENT = 'tvc_fsent';
    const get = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
    const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked: still works for this page */ } };
    const clean = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    let mem = { sid: '', sent: {} };

    function sid() {
        let s = get(SID) || mem.sid;
        if (!/^[A-Za-z0-9_-]{12,40}$/.test(s)) {
            try { s = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''); }
            catch (e) { s = (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 24); }
            set(SID, s);
        }
        mem.sid = s; return s;
    }
    // first touch wins: the source this browser came in with the first time
    (function firstSource() {
        try {
            if (get(SRC)) return;
            const q = new URLSearchParams(location.search);
            let s = clean(q.get('utm_source') || q.get('src'));
            if (s && q.get('utm_medium')) s = clean(s + '-' + q.get('utm_medium')).slice(0, 40);
            if (!s && q.get('ref')) s = 'referral';
            if (!s && document.referrer) { const h = new URL(document.referrer).hostname; if (h && h !== location.hostname) s = clean(h.replace(/^(www|m|l|lm)\./, '')); }
            set(SRC, s || 'direct');
        } catch (e) { /* no URL */ }
    })();
    const src = () => get(SRC) || 'direct';
    const sentList = () => { try { return JSON.parse(get(SENT) || '{}') || {}; } catch (e) { return {}; } };

    function track(step) {
        try {
            const done = Object.assign({}, mem.sent, sentList());
            if (done[step]) return;
            done[step] = 1; mem.sent = done; set(SENT, JSON.stringify(done));
            const body = JSON.stringify({ step, sid: sid(), src: src() });
            fetch('/api/funnel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true, credentials: 'omit' })
                .then((r) => { if (!r.ok && r.status >= 500) { const d = sentList(); delete d[step]; delete mem.sent[step]; set(SENT, JSON.stringify(d)); } })
                .catch(() => { const d = sentList(); delete d[step]; delete mem.sent[step]; set(SENT, JSON.stringify(d)); });   // offline: try again next time
        } catch (e) { /* never in the way */ }
    }
    function carry(href) {
        try {
            const here = new URLSearchParams(location.search), u = new URL(href, location.href);
            for (const [k, v] of here) if ((k === 'ref' || /^utm_[a-z]+$/.test(k)) && !u.searchParams.has(k) && v.length <= 80) u.searchParams.set(k, v);
            return u.origin === location.origin ? u.pathname + u.search + u.hash : u.href;
        } catch (e) { return href; }
    }
    window.VCFunnel = { track, src, carry };
    try { const me = document.currentScript, step = me && me.dataset && me.dataset.step; if (step) track(step); } catch (e) { /* no step */ }
})();
