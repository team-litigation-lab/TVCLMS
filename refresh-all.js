// 🔄 Refresh everyone's Portal and programs (Master Control → 🔒 Site-Wide Access Control): an admin's button that makes every open Portal
// page, trainees' and trainers', reload the latest version within about 20 seconds, with nobody signed out. Each open page
// already asks /api/live every 20 s (portal.js pollLive); its siteState now carries refreshAll, the moment the button was last
// pressed, and a page that sees it change since it opened reloads. The program sites hear the same moment through tvc-refresh.js
// (functions/api/refresh-signal.js). A page opened from an old bookmarked copy of the Portal (a
// past deployment's own address) is moved to the live Portal instead (functions/_middleware.js does the same for a new visit).
(function () {
    const LIVE = '';   // (no per-deployment copies on this site: a Worker)
    let seen;   // refreshAll as this page first saw it
    function reloadLatest() {
        if (LIVE && location.hostname.endsWith('.' + LIVE)) { location.replace('https://' + LIVE + location.pathname + location.search + location.hash); return; }
        location.reload();
    }
    function check(data) {
        if (!data || data.success === false) return;
        const at = data.refreshAll || null;
        if (seen === undefined) { seen = at; return; }
        if (at && at !== seen) { seen = at; reloadLatest(); }
    }
    if (typeof window.applySiteStateData === 'function') {
        const orig = window.applySiteStateData;
        window.applySiteStateData = function (data) { check(data); return orig.apply(this, arguments); };
    }

    // the admin's button
    window.refreshEveryone = async function () {
        if (!window.confirm('Reload the Virtual Circle Portal and every Virtual Circle program for everyone who has one open now?\n\nOpen Portal pages reload the latest version within about 20 seconds, program pages within about 30. Nobody is signed out; anyone on a call or typing reloads once they finish.')) return;
        const b = document.getElementById('refresh-all-btn'); if (b) b.disabled = true;
        try {
            const res = await fetch('/api/site-state', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'REFRESH_ALL' }) });
            const data = await res.json().catch(() => null);
            if (!res.ok || !data || !data.success) throw new Error((data && data.error) || 'The refresh could not be sent.');
            seen = data.refreshAll;   // (this page doesn't reload itself)
            const el = document.getElementById('refresh-all-at'); if (el) el.textContent = 'Sent ' + new Date(data.refreshAll).toLocaleString() + ': open Portal and program pages reload within about 30 seconds.';
            if (typeof showToast === 'function') showToast('🔄 Sent: open Portal and program pages reload within about 30 seconds.', 'success');
        } catch (e) {
            if (typeof showToast === 'function') showToast(e.message, 'error'); else alert(e.message);
        } finally { if (b) b.disabled = false; }
    };
})();
