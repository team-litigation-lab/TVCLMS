// 💰 Checkout (functions/api/payments.js): payment is per Suite. A subscriber pays for a Suite or the Full Suite straight to the
// Master Account: GCash or bank transfer (QR) in pesos, Wise or PayPal in dollars, then types the reference from the receipt.
// 🌐 When PayMongo is set up (functions/api/paymongo.js), "Pay online" comes first: the subscriber pays on PayMongo's secure
// page (GCash, Maya, card, GrabPay) and the Suite unlocks by itself, with nothing to type.
// Account details are shown masked (the server never sends them in full). The Master Account verifies it and the Suite unlocks.
// 🎁 A trainee's prices are their own (functions/_promo.js): after their best offer (a referral's 50% off, a referral reward, the
// launch promo). A Suite that is free for them opens a "Claim it free" panel instead of the payment steps (promo.js VCPromo.claim).
// window.VCCheckout = { load() → the payments data, priceOf(item), pendingFor(item), open(item, title, onDone) }
(function () {
    if (window.VCCheckout) return;
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const money = (minor, cur) => minor ? (cur === 'USD' ? '$' : '₱') + (minor / 100).toLocaleString('en-US', { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 }) : '';
    let data = null, loading = null, sheet = null, current = null;
    // 📈 the sales funnel (funnel.js): checkout opened, payment submitted, a free Suite claimed (never in the way)
    const track = (step) => { try { if (window.VCFunnel) window.VCFunnel.track(step); } catch (e) { /* ignore */ } };

    async function load(force) {
        if (data && !force) return data;
        if (loading && !force) return loading;
        loading = fetch('/api/payments', { credentials: 'include', cache: 'no-store' }).then((r) => r.json()).then((d) => { data = d && d.success ? d : null; loading = null; return data; })
            .catch(() => { loading = null; return null; });
        return loading;
    }
    const priceOf = (item) => (data && data.prices && data.prices[item]) || null;
    const pendingFor = (item) => !!(data && (data.mine || []).some((p) => p.item === item && p.status === 'Submitted'));
    const label = (item) => { const p = priceOf(item); return p ? [money(p.php, 'PHP'), money(p.usd, 'USD')].filter(Boolean).join(' · ') : ''; };
    // the same, as HTML: a discounted price shows its original struck through (<s>₱499</s> ₱299)
    const was = (now, before, cur) => before && before > now ? `<s class="co-was">${money(before, cur)}</s> ` : '';
    const off = (now, before) => before && now && before > now ? `<span class="co-off">${Math.round((1 - now / before) * 100)}% off</span>` : '';
    const labelHtml = (item) => { const p = priceOf(item); if (p && p.free) return `${p.phpWas ? `<s class="co-was">${money(p.phpWas, 'PHP')}</s> ` : ''}Free 🎁`;
        return p ? [p.php ? was(p.php, p.phpWas, 'PHP') + money(p.php, 'PHP') : '', p.usd ? was(p.usd, p.usdWas, 'USD') + money(p.usd, 'USD') : ''].filter(Boolean).join(' · ') : ''; };
    const promoNote = (p) => p && p.promo ? `<p class="co-promo">🎁 ${esc(p.promo.label)}</p>` : '';

    const CSS = `
    #vc-co{position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(15,27,77,.55);backdrop-filter:blur(6px)}
    #vc-co.open{display:flex}
    .co-panel{width:100%;max-width:520px;max-height:calc(100vh - 32px);overflow:auto;background:#fff;border-radius:22px;box-shadow:0 30px 80px rgba(15,27,77,.35);font-family:var(--font-body,'Plus Jakarta Sans',system-ui,sans-serif);color:var(--tvc-ink,#0f1b4d)}
    .co-top{position:relative;padding:22px 24px 18px;background:linear-gradient(135deg,#0f1b4d,#2545d3);color:#fff;border-radius:22px 22px 0 0}
    .co-top small{display:block;font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--tvc-gold,#f5b915)}
    .co-top h2{margin:6px 40px 0 0;font:800 22px/1.2 var(--font-display,'Outfit',sans-serif)}
    .co-x{position:absolute;top:16px;right:16px;width:36px;height:36px;border-radius:50%;border:0;background:rgba(255,255,255,.14);color:#fff;font-size:16px;cursor:pointer}
    .co-body{padding:20px 24px 24px}
    .co-cur{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}
    .co-ways{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 16px}
    .co-ways button{border:1.5px solid var(--tvc-line,#e4e2f0);background:#fff;border-radius:999px;padding:8px 14px;font:800 13px var(--font-body,'Plus Jakarta Sans',system-ui,sans-serif);cursor:pointer;color:inherit}
    .co-ways button[aria-pressed="true"]{background:var(--tvc-ink,#0f1b4d);border-color:var(--tvc-ink,#0f1b4d);color:#fff}
    .co-lock{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:800;color:#127a52;margin:0 0 10px}
    .co-cur button{border:1.5px solid var(--tvc-line,#e4e2f0);background:#fff;border-radius:14px;padding:12px;font:inherit;cursor:pointer;text-align:left;color:inherit}
    .co-cur button b{display:block;font:800 22px var(--font-display,'Outfit',sans-serif)}
    .co-cur button b s,.co-was{font-weight:600;opacity:.6;text-decoration-thickness:2px}.co-cur button b s{font-size:15px;margin-right:4px}
    .co-off,.co-cur button .co-off{display:inline-block;margin-left:6px;padding:2px 7px;border-radius:999px;background:#127a52;color:#fff;font:800 10px var(--font-body,'Plus Jakarta Sans',system-ui,sans-serif);vertical-align:middle}
    .co-cur button span{font-size:12px;font-weight:700;color:var(--tvc-muted,#5b6178)}
    .co-cur button .co-off{color:#fff;font-size:10px;font-weight:800}
    .co-cur button[aria-pressed="true"]{border-color:var(--tvc-blue,#2545d3);box-shadow:0 0 0 3px rgba(37,69,211,.15);background:#f5f7ff}
    .co-cur button:disabled{opacity:.4;cursor:not-allowed}
    .co-step{display:flex;gap:12px;margin:0 0 14px}
    .co-n{flex:none;width:26px;height:26px;border-radius:50%;background:var(--tvc-gold,#f5b915);color:#0f1b4d;font-weight:800;font-size:13px;display:grid;place-items:center}
    .co-step p{margin:2px 0 0;font-size:14px;line-height:1.55}
    .co-gcash{display:flex;gap:16px;align-items:center;padding:14px;border-radius:16px;background:#f5f7ff;border:1px solid #dfe5ff;margin:0 0 14px}
    .co-gcash img{width:132px;height:132px;object-fit:contain;border-radius:10px;background:#fff;flex:none}
    .co-gcash dl{margin:0;font-size:13px}.co-gcash dt{color:var(--tvc-muted,#5b6178);font-weight:700;font-size:11px;letter-spacing:.06em;text-transform:uppercase}
    .co-gcash dd{margin:0 0 8px;font-weight:800;font-size:16px}
    .co-copy{border:0;background:none;color:var(--tvc-blue,#2545d3);font:700 12px var(--font-body,'Plus Jakarta Sans',system-ui,sans-serif);cursor:pointer;padding:0 0 0 6px}
    .co-field{display:block;margin:0 0 12px}.co-field span{display:block;font-size:12px;font-weight:800;margin-bottom:6px}
    .co-field input{width:100%;box-sizing:border-box;padding:12px 14px;border:1.5px solid var(--tvc-line,#e4e2f0);border-radius:12px;font:600 16px var(--font-body,'Plus Jakarta Sans',system-ui,sans-serif);color:inherit}
    .co-field input:focus{outline:none;border-color:var(--tvc-blue,#2545d3);box-shadow:0 0 0 3px rgba(37,69,211,.15)}
    .co-go{width:100%;border:0;border-radius:999px;padding:15px;font:800 16px var(--font-body,'Plus Jakarta Sans',system-ui,sans-serif);background:linear-gradient(135deg,#f5b915,#ffd24d);color:#0f1b4d;cursor:pointer}
    .co-go:disabled{opacity:.5;cursor:wait}
    .co-link{display:inline-block;margin-top:4px;padding:10px 16px;border-radius:999px;background:#0f1b4d;color:#fff;text-decoration:none;font-weight:800;font-size:14px}
    .co-msg{min-height:20px;margin:10px 0 0;font-size:13px;font-weight:700}.co-msg.bad{color:#b42318}.co-msg.good{color:#127a52}
    .co-fine{font-size:12px;color:var(--tvc-muted,#5b6178);margin:12px 0 0;line-height:1.5}
    .co-promo{margin:0 0 12px;padding:8px 12px;border-radius:12px;background:#ecfdf3;color:#127a52;font-size:13px;font-weight:800}
    .co-done{text-align:center;padding:10px 0}.co-done b{display:block;font:800 20px var(--font-display,'Outfit',sans-serif);margin:8px 0}
    @media (max-width:480px){.co-gcash{flex-direction:column;text-align:center}.co-top h2{font-size:19px}}`;

    function build() {
        const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
        sheet = document.createElement('div'); sheet.id = 'vc-co';
        sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'co-title');
        sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('.co-x')) close(); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet.classList.contains('open')) close(); });
        document.body.appendChild(sheet);
    }
    function close() { if (sheet) sheet.classList.remove('open'); }

    const WAYS = { PHP: ['online', 'gcash', 'bank'], USD: ['wise', 'paypal'] };
    const WAY_NAME = { online: 'Pay online', gcash: 'GCash', bank: 'Bank transfer', wise: 'Wise', paypal: 'PayPal' };
    const ways = (cur) => WAYS[cur].filter((k) => data && data.settings && (k === 'online' ? data.settings.online : data.settings.methods && data.settings.methods[k]));
    // a PayPal.me link can carry the amount (paypal.me/name/49USD)
    const payLink = (k, m, amount) => k === 'paypal' && /^https:\/\/(www\.)?paypal\.me\/[^/?#]+\/?$/i.test(m.link) ? m.link.replace(/\/?$/, '/') + (amount / 100).toFixed(2) + 'USD' : m.link;

    function top(title) {
        return `<div class="co-top"><small>Unlock the Suite</small><h2 id="co-title">${esc(title)}</h2><button type="button" class="co-x" aria-label="Close">✕</button></div>`;
    }
    function curButtons(p, cur) {
        return `<div class="co-cur" role="group" aria-label="Currency">
              <button type="button" data-cur="PHP" aria-pressed="${cur === 'PHP'}"${p.php && ways('PHP').length ? '' : ' disabled'}><b>${p.php ? was(p.php, p.phpWas, 'PHP') : ''}${money(p.php, 'PHP') || '—'}${off(p.php, p.phpWas)}</b><span>Pesos · ${data.settings.online ? 'GCash, Maya or card' : 'GCash or bank'}</span></button>
              <button type="button" data-cur="USD" aria-pressed="${cur === 'USD'}"${p.usd && ways('USD').length ? '' : ' disabled'}><b>${p.usd ? was(p.usd, p.usdWas, 'USD') : ''}${money(p.usd, 'USD') || '—'}${off(p.usd, p.usdWas)}</b><span>Dollars · Wise or PayPal</span></button>
            </div>
            <div class="co-ways" role="group" aria-label="Pay with">${ways(cur).map((k) => `<button type="button" data-way="${k}" aria-pressed="${k === current.way}">${WAY_NAME[k]}</button>`).join('')}</div>`;
    }
    function wire() {
        sheet.querySelectorAll('[data-cur]').forEach((b) => b.onclick = () => { current.cur = b.dataset.cur; current.way = ways(current.cur)[0]; render(); });
        sheet.querySelectorAll('[data-way]').forEach((b) => b.onclick = () => { current.way = b.dataset.way; render(); });
    }
    // 🌐 Pay online: off to PayMongo's checkout page; it sends the subscriber back to /paid.html, which unlocks the Suite
    function renderOnline() {
        const { title, cur } = current, p = priceOf(current.item) || {}, s = (data && data.settings) || {};
        sheet.innerHTML = `<div class="co-panel">${top(title)}<div class="co-body">${promoNote(p)}${curButtons(p, cur)}
            <div class="co-step"><span class="co-n">1</span><p>Pay <b>${money(p.php, 'PHP')}</b> on PayMongo's secure page with <b>GCash, Maya, a card or GrabPay</b>.</p></div>
            <div class="co-step"><span class="co-n">2</span><p>That's it. <b>${esc(title)}</b> unlocks by itself as soon as you've paid. Nothing to type.</p></div>
            <button type="button" class="co-go" id="co-go">Pay ${money(p.php, 'PHP')} securely &rarr;</button>
            <p class="co-msg" id="co-msg"></p>
            <span class="co-lock">🔒 Payments go to ${esc(s.payeeName || 'TVC Learning Suite')}, processed by PayMongo</span>
          </div></div>`;
        wire();
        sheet.querySelector('#co-go').onclick = async () => {
            const btn = sheet.querySelector('#co-go'), msg = sheet.querySelector('#co-msg');
            btn.disabled = true; msg.className = 'co-msg'; msg.textContent = 'Opening the secure payment page…';
            try {
                const r = await fetch('/api/paymongo', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'START', item: current.item }) });
                const out = await r.json().catch(() => ({}));
                if (!r.ok || !out.success || !out.url) throw new Error(out.error || 'The payment page could not be opened. Please try again.');
                track('payment_submitted');
                location.href = out.url;
            } catch (e) { msg.className = 'co-msg bad'; msg.textContent = e.message; btn.disabled = false; }
        };
    }

    function render() {
        if (current.way === 'online') return renderOnline();
        const { item, title, cur, way } = current, p = priceOf(item) || {}, s = (data && data.settings) || {}, m = (s.methods || {})[way] || {};
        const amount = cur === 'USD' ? p.usd : p.php;
        const rows = [m.bank ? ['Bank', esc(m.bank)] : null, ['Pay to', esc(m.name || s.payeeName || 'TVC Learning Suite')], m.number ? [way === 'gcash' ? 'GCash number' : 'Account number', esc(m.number)] : null, ['Amount', money(amount, cur)]].filter(Boolean);
        const link = m.link ? payLink(way, m, amount) : '';
        const how = m.qr ? `Scan the QR with your ${way === 'gcash' ? 'GCash' : way === 'bank' ? 'banking or GCash' : WAY_NAME[way]} app and send exactly <b>${money(amount, cur)}</b>.`
            : link ? `Pay exactly <b>${money(amount, cur)}</b> through the secure ${WAY_NAME[way]} link.` : `Send exactly <b>${money(amount, cur)}</b>.`;
        const refLabel = way === 'gcash' ? 'GCash reference number' : way === 'bank' ? 'Bank reference / transaction number' : WAY_NAME[way] + ' transaction ID';
        sheet.innerHTML = `<div class="co-panel">${top(title)}
          <div class="co-body">${promoNote(p)}${curButtons(p, cur)}
            <div class="co-step"><span class="co-n">1</span><p>${how}</p></div>
            <div class="co-gcash">${m.qr ? `<img src="${esc(m.qr)}" alt="${WAY_NAME[way]} QR code">` : ''}<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></div>
            ${link ? `<p style="margin:-4px 0 14px 38px"><a class="co-link" href="${esc(link)}" target="_blank" rel="noopener">Pay ${money(amount, cur)} with ${WAY_NAME[way]} &rarr;</a></p>` : ''}
            <span class="co-lock">🔒 Payments go to ${esc(s.payeeName || 'TVC Learning Suite')}. Account details are masked for your security</span>
            <div class="co-step"><span class="co-n">2</span><p>Type the <b>${way === 'gcash' ? '13-digit reference number' : 'reference / transaction ID'}</b> from your receipt.</p></div>
            <label class="co-field"><span>${refLabel}</span><input id="co-ref" ${way === 'gcash' ? 'inputmode="numeric" placeholder="e.g. 1009 876 543 210" maxlength="20"' : 'placeholder="from your receipt" maxlength="40"'} autocomplete="off"></label>
            <label class="co-field"><span>Name on the payment <small style="font-weight:600;color:#5b6178">(optional)</small></span><input id="co-name" autocomplete="name" maxlength="80"></label>
            <button type="button" class="co-go" id="co-go">I've paid: confirm my payment</button>
            <p class="co-msg" id="co-msg"></p>
            <p class="co-fine">${esc(s.paymentsNote || 'We check your payment and unlock the Suite for you, usually within the day. Every reference number can be used once.')}</p>
          </div></div>`;
        wire();
        sheet.querySelector('#co-go').onclick = submit;
        setTimeout(() => { const r = sheet.querySelector('#co-ref'); if (r) r.focus(); }, 30);
    }

    async function submit() {
        const btn = sheet.querySelector('#co-go'), msg = sheet.querySelector('#co-msg');
        const reference = sheet.querySelector('#co-ref').value, payerName = sheet.querySelector('#co-name').value;
        if (!reference.trim()) { msg.className = 'co-msg bad'; msg.textContent = 'Type the reference number from your receipt first.'; return; }
        btn.disabled = true; msg.className = 'co-msg'; msg.textContent = 'Sending…';
        try {
            const r = await fetch('/api/payments', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'SUBMIT', item: current.item, method: WAY_NAME[current.way], reference, payerName }) });
            const out = await r.json().catch(() => ({}));
            if (!r.ok || !out.success) throw new Error(out.error || 'That did not go through. Please try again.');
            track('payment_submitted');
            await load(true);
            sheet.querySelector('.co-body').innerHTML = `<div class="co-done"><div style="font-size:40px">✓</div><b>Payment sent for confirmation</b>
                <p class="co-fine" style="font-size:14px">We'll check your ${WAY_NAME[current.way]} payment and unlock <b>${esc(current.title)}</b> for you. You'll see it open here once it's verified.</p>
                <button type="button" class="co-go" style="margin-top:12px" onclick="VCCheckout.close()">Done</button></div>`;
            if (typeof current.onDone === 'function') current.onDone();
        } catch (e) { msg.className = 'co-msg bad'; msg.textContent = e.message; btn.disabled = false; }
    }

    // 🎁 a Suite that is free for this trainee: one button, no payment
    function renderFree() {
        const { title, item } = current, p = priceOf(item) || {};
        sheet.innerHTML = `<div class="co-panel">${top(title)}<div class="co-body">${promoNote(p)}
            <div class="co-done"><div style="font-size:40px">🎁</div><b>${esc(title)} is free for you</b>
            <p class="co-fine" style="font-size:14px">${p.phpWas ? `Normally ${money(p.phpWas, 'PHP')}. ` : ''}Claim it now and it unlocks straight away, nothing to pay.</p></div>
            <button type="button" class="co-go" id="co-go">Claim it free &rarr;</button><p class="co-msg" id="co-msg"></p></div></div>`;
        sheet.querySelector('#co-go').onclick = async () => {
            const btn = sheet.querySelector('#co-go'), msg = sheet.querySelector('#co-msg');
            btn.disabled = true; msg.className = 'co-msg'; msg.textContent = 'Unlocking…';
            try {
                if (!window.VCPromo) throw new Error('Please reload the page and try again.');
                await VCPromo.claim(item); track('free_claimed'); await load(true);
                sheet.querySelector('.co-body').innerHTML = `<div class="co-done"><div style="font-size:40px">✓</div><b>${esc(title)} is unlocked</b>
                    <p class="co-fine" style="font-size:14px">Enjoy, at your own pace. Share your referral link to earn more free Suites.</p>
                    <button type="button" class="co-go" style="margin-top:12px" onclick="VCCheckout.close()">Start learning</button></div>`;
                if (typeof current.onDone === 'function') current.onDone();
            } catch (e) { msg.className = 'co-msg bad'; msg.textContent = e.message; btn.disabled = false; await load(true); }
        };
    }

    async function open(item, title, onDone) {
        track('checkout_open');
        if (!sheet) build();
        await load();
        const p = priceOf(item);
        if (!p) { alert('This Suite has no price yet. Please contact us.'); return; }
        if (p.free) { current = { item, title, onDone }; renderFree(); sheet.classList.add('open'); return; }
        const cur = p.php && ways('PHP').length ? 'PHP' : p.usd && ways('USD').length ? 'USD' : '';
        if (!cur) { alert('Payments are not set up yet. Please contact us.'); return; }
        current = { item, title, onDone, cur, way: ways(cur)[0] };
        render(); sheet.classList.add('open');
    }
    window.VCCheckout = { load, priceOf, pendingFor, label, labelHtml, money, open, close };
})();
