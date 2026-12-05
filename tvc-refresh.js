// 🔄 Refresh everyone's Portal and programs, on a program's own site. Every Virtual Circle program loads this from the Portal
// (<script src="https://<the Portal's address>/tvc-refresh.js" defer>). It asks the Portal every 30 seconds when an
// admin last pressed the button (functions/api/refresh-signal.js); when that changes, the page reloads the latest version of itself,
// with nobody signed out. A copy opened from an old deployment's own address (<id>.<project>.pages.dev) moves to the live site.
// Someone in the middle of something is not cut off: while the microphone is live (a call), something is being typed, or the page
// asks to wait (window.tvcRefreshHold = () => true), a small bar offers "Reload now" and the page reloads by itself once they're free.
// Inside a frame it does nothing: the page around it reloads it.
(function () {
    if (window.__tvcRefresh) return; window.__tvcRefresh = true;
    try { if (window.top !== window.self) return; } catch (e) { return; }
    // the Portal this script was loaded from
    let SIGNAL; try { SIGNAL = new URL('/api/refresh-signal', document.currentScript.src).href; } catch (e) { return; }

    // streams the page opened from the microphone or camera: a call is on while one of them is live
    const streams = [];
    try {
        const md = navigator.mediaDevices, gum = md && md.getUserMedia && md.getUserMedia.bind(md);
        if (gum) md.getUserMedia = function () { return gum.apply(null, arguments).then((s) => { streams.push(s); return s; }); };
    } catch (e) { /* no microphone access to watch */ }
    function busy() {
        try { if (typeof window.tvcRefreshHold === 'function' && window.tvcRefreshHold()) return true; } catch (e) { /* ignore a broken hold */ }
        if (streams.some((s) => s.getTracks().some((t) => t.readyState === 'live'))) return true;
        const a = document.activeElement;
        return !!a && (a.isContentEditable || (/^(TEXTAREA|INPUT)$/.test(a.tagName) && !/^(button|submit|checkbox|radio|range|file|reset)$/i.test(a.type || '') && !!a.value));
    }
    function reloadLatest() {
        const m = location.hostname.match(/^[0-9a-f]{8}\.(.+\.pages\.dev)$/);
        if (m) location.replace('https://' + m[1] + location.pathname + location.search + location.hash);
        else location.reload();
    }
    let waiting = null, bar = null;
    function showBar() {
        if (bar) return;
        bar = document.createElement('div'); bar.setAttribute('role', 'status');
        bar.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483000;background:#1e3a8a;color:#fff;font:700 15px/1.4 system-ui,sans-serif;padding:10px 12px 10px 16px;border-radius:10px;box-shadow:0 6px 20px rgba(0,0,0,.35);display:flex;gap:12px;align-items:center;max-width:calc(100vw - 32px)';
        bar.innerHTML = '<span>\u{1F504} A newer version is ready. It loads when you finish.</span><button type="button" style="background:#c9a227;color:#fff;border:0;border-radius:6px;padding:7px 12px;font:inherit;cursor:pointer">Reload now</button>';
        bar.querySelector('button').onclick = reloadLatest;
        document.body.appendChild(bar);
    }
    function refreshWhenFree() {
        if (!busy()) { reloadLatest(); return; }
        showBar();
        if (!waiting) waiting = setInterval(() => { if (!busy()) { clearInterval(waiting); reloadLatest(); } }, 5000);
    }
    let seen, asking = false, lastAt = 0;
    async function check() {
        if (asking || document.visibilityState === 'hidden') return; asking = true; lastAt = Date.now();
        try {
            const res = await fetch(SIGNAL, { cache: 'no-store', credentials: 'omit' });
            const data = await res.json(), at = (data && data.refreshAll) || null;
            if (seen === undefined) seen = at;
            else if (at && at !== seen) { seen = at; refreshWhenFree(); }
        } catch (e) { /* the Portal can't be reached just now: try again next time */ } finally { asking = false; }
    }
    check(); setInterval(check, 30000);
    // back on the tab: ask now only if the last ask was a while ago (a quick look at another tab and back asks nothing)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'hidden' && Date.now() - lastAt >= 30000) check(); });
})();
