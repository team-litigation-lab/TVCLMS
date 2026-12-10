// 🎁 The launch promo and referrals, on the page (functions/api/promo.js, rules in functions/_promo.js).
// window.VCPromo = {
//   ref()                 the referral code this browser came in with (?ref=CODE on any page, kept until it is used)
//   banner(el)            the landing page's launch banner (no sign-in needed): "VA Foundations free for the first 50…"
//   join()                a signed-in trainee who came through a referral link: link them to their referrer (once)
//   mount(el, onChange)   the trainee's 🤝 Refer & earn card: their link, their progress, their rewards
//   claim(item)           take a Suite that is free for them (a launch slot or a free reward) → { label }
// }
(function () {
    if (window.VCPromo) return;
    const KEY = 'tvc_ref';
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const store = { get() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }, set(v) { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch (e) { /* storage blocked */ } } };
    // ?ref=CODE on any page: keep it (the latest link wins) until it is used after signing in
    try { const c = new URLSearchParams(location.search).get('ref'); if (c && /^[A-Za-z0-9]{6}$/.test(c)) store.set(c.toUpperCase()); } catch (e) { /* no URL */ }

    const CSS = `
    .vp-banner{display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:center;padding:10px 16px;background:linear-gradient(90deg,#0f1b4d,#2545d3);color:#fff;font:700 14px/1.4 var(--font-body,'Plus Jakarta Sans',system-ui,sans-serif);text-align:center}
    .vp-banner b{color:var(--tvc-gold,#f5b915)} .vp-banner a{display:inline-block;padding:7px 14px;border-radius:999px;background:var(--tvc-gold,#f5b915);color:#0f1b4d;font-weight:800;text-decoration:none;white-space:nowrap}
    .vp-left{display:inline-block;padding:2px 9px;border-radius:999px;background:rgba(255,255,255,.16);font-size:12px}
    .vp-card{margin-top:14px;padding:16px;border-radius:18px;background:linear-gradient(160deg,#fffdf0,#f6f3ff);border:1px solid #e4e2f0;font-family:var(--font-body,'Plus Jakarta Sans',system-ui,sans-serif)}
    .vp-card h3{margin:0 0 4px;font:800 17px var(--font-display,'Outfit',sans-serif);color:#0f1b4d} .vp-card p{margin:0 0 10px;font-size:13.5px;line-height:1.5;color:#434d74}
    .vp-link{display:flex;gap:6px} .vp-link input{flex:1;min-width:0;padding:9px 10px;border:1.5px solid #e4e2f0;border-radius:10px;font:600 13px ui-monospace,monospace;color:#0f1b4d;background:#fff}
    .vp-btn{border:0;border-radius:10px;padding:9px 12px;font:800 13px var(--font-body,'Plus Jakarta Sans',system-ui,sans-serif);cursor:pointer;background:#0f1b4d;color:#fff;white-space:nowrap}
    .vp-bar{height:10px;border-radius:999px;background:#e4e2f0;overflow:hidden;margin:12px 0 6px} .vp-bar i{display:block;height:100%;background:linear-gradient(90deg,#f5b915,#127a52);border-radius:999px}
    .vp-small{font-size:12.5px;color:#434d74;margin:0} .vp-steps{margin:10px 0 0;padding:0;list-style:none;font-size:12.5px;color:#434d74} .vp-steps li{margin:3px 0}
    .vp-steps li.done{color:#127a52;font-weight:700} .vp-rw{display:inline-block;margin:8px 6px 0 0;padding:4px 10px;border-radius:999px;background:#127a52;color:#fff;font-size:12px;font-weight:800}
    .vp-rw.used{background:#cbd5e1;color:#334155}
    @media (max-width:480px){.vp-banner{font-size:13px;padding:10px 12px}.vp-link{flex-direction:column}}`;
    let styled = false;
    const style = () => { if (styled) return; styled = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); };
    const left = (iso) => { const ms = Date.parse(iso) - Date.now(); if (!(ms > 0)) return ''; const d = Math.floor(ms / 86400000), h = Math.floor(ms / 3600000) % 24; return d ? `${d} day${d > 1 ? 's' : ''}${h ? ` ${h}h` : ''}` : `${Math.max(1, h)} hour${h > 1 ? 's' : ''}`; };
    const post = async (body) => {
        const r = await fetch('/api/promo', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const d = await r.json().catch(() => ({})); if (!r.ok || !d.success) { const e = new Error(d.error || 'That did not go through. Please try again.'); e.status = r.status; throw e; } return d;
    };

    async function banner(el) {
        if (!el) return;
        try {
            const d = await (await fetch('/api/promo?public=1', { cache: 'no-store' })).json();
            const l = d && d.launch;
            if (!l || !l.on) { el.hidden = true; return; }
            style(); el.hidden = false; el.className = 'vp-banner'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Launch promo');
            el.innerHTML = `<span>🚀 <b>Launch promo:</b> the VA Foundational Suite is <b>FREE</b> for the first ${esc(l.slots)} members</span>
                <span class="vp-left">${esc(l.left)} slot${l.left === 1 ? '' : 's'} left · ends in ${esc(left(l.endsAt))}</span><a href="/registration.html">Claim my free slot &rarr;</a>`;
        } catch (e) { el.hidden = true; }
    }

    async function join() {
        const code = store.get(); if (!code) return false;
        try { await post({ action: 'JOIN', code }); store.set(''); return true; }
        catch (e) { if (e.status && e.status !== 401 && e.status < 500) store.set(''); return false; }   // (a bad or own code is dropped; signed out or offline: kept for later)
    }

    let last = '';   // the card as last drawn: shown at once when the page redraws, then refreshed
    async function mount(el, onChange) {
        if (!el) return;
        if (last && !el.innerHTML) el.innerHTML = last;
        let d; try { d = await (await fetch('/api/promo', { credentials: 'include', cache: 'no-store' })).json(); } catch (e) { return; }
        if (!d || !d.success || !d.me) { el.innerHTML = ''; return; }
        style();
        const m = d.me, r = m.rules;
        if (m.locked) {
            el.innerHTML = `<div class="vp-card"><h3>🔒 Refer &amp; earn</h3>
                <p>Your referral link unlocks after your <b>first confirmed payment</b> for a Suite (free promo Suites don't count). Then friends who join with it get <b>${r.friendPct}% off</b> their first Suite, and you earn: <b>${r.halfAt} paying</b> = 50% off your next Suite, <b>${r.freeAt}</b> = your next Suite <b>free</b>.</p>
                ${m.referred && !m.friendUsed ? `<p class="vp-small">🎉 You joined with a friend's link: your first Suite is ${r.friendPct}% off.</p>` : ''}</div>`;
            last = el.innerHTML;
            if (typeof onChange === 'function') onChange(d);
            return;
        }
        const url = location.origin + m.path, n = m.paidReferrals, next = m.next;
        const from = n < r.halfAt ? 0 : n < r.freeAt ? r.halfAt : next.at - r.freeAt, pct = Math.min(100, Math.round(100 * (n - from) / Math.max(1, next.at - from)));
        const open = m.rewards.filter((x) => !x.used_at), used = m.rewards.filter((x) => x.used_at);
        el.innerHTML = `<div class="vp-card"><h3>🤝 Refer &amp; earn</h3>
            <p>Share your link. Friends who join with it get <b>${r.friendPct}% off</b> their first Suite. When they pay, you earn: <b>${r.halfAt} paying</b> = 50% off your next Suite, <b>${r.freeAt}</b> = your next Suite <b>free</b>.</p>
            <div class="vp-link"><input readonly value="${esc(url)}" aria-label="Your referral link" onclick="this.select()"><button type="button" class="vp-btn" data-vp="copy">${navigator.share ? 'Share' : 'Copy link'}</button></div>
            <div class="vp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Progress to your next reward"><i style="width:${pct}%"></i></div>
            <p class="vp-small"><b>${n}</b> paying referral${n === 1 ? '' : 's'}${m.joinedReferrals > n ? ` · ${m.joinedReferrals - n} joined, not paid yet` : ''}. <b>${next.more} more</b> for ${esc(next.reward)}.</p>
            <ul class="vp-steps"><li class="${n >= r.halfAt ? 'done' : ''}">${n >= r.halfAt ? '✓' : '○'} ${r.halfAt} paying referrals → 50% off your next Suite</li><li class="${n >= r.freeAt ? 'done' : ''}">${n >= r.freeAt ? '✓' : '○'} ${r.freeAt} paying referrals → your next Suite free (then every ${r.freeAt} more)</li></ul>
            ${open.map((x) => `<span class="vp-rw">🎁 ${x.kind === 'free' ? 'Free Suite' : '50% off a Suite'} ready</span>`).join('')}${used.map((x) => `<span class="vp-rw used">✓ ${x.kind === 'free' ? 'Free Suite' : '50% off'} used</span>`).join('')}
            ${open.length ? '<p class="vp-small" style="margin-top:8px">Your reward applies by itself: pick any Suite and its price shows the discount.</p>' : ''}
            ${m.referred && !m.friendUsed ? `<p class="vp-small" style="margin-top:8px">🎉 You joined with a friend's link: your first Suite is ${r.friendPct}% off.</p>` : ''}</div>`;
        last = el.innerHTML;
        const b = el.querySelector('[data-vp="copy"]');
        b.onclick = async () => {
            const text = 'Train as a virtual assistant with The Virtual Circle VA Bootcamp. Use my link for ' + r.friendPct + '% off your first Suite:';
            if (navigator.share) { try { await navigator.share({ title: 'The Virtual Circle VA Bootcamp', text, url }); return; } catch (e) { /* cancelled: copy instead */ } }
            try { await navigator.clipboard.writeText(url); b.textContent = 'Copied ✓'; } catch (e) { el.querySelector('input').select(); b.textContent = 'Press Ctrl+C'; }
            setTimeout(() => { b.textContent = navigator.share ? 'Share' : 'Copy link'; }, 2200);
        };
        if (typeof onChange === 'function') onChange(d);
    }

    const claim = (item) => post({ action: 'CLAIM', item });
    window.VCPromo = { ref: () => store.get(), banner, join, mount, claim };
})();
