// 💰 Master Control → Program Access: Financials (functions/api/payments.js). The Master Account's only: revenue in pesos and
// dollars, payments waiting to be verified, the full ledger (verify, reject, refund, CSV export), a payment taken another way,
// the price of every Suite and the Full Suite (payment is per Suite, never per day), and the four ways subscribers pay:
// GCash, bank transfer, Wise and PayPal (subscribers only ever see these masked).
(function () {
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const money = (minor, cur) => (cur === 'USD' ? '$' : '₱') + ((minor || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: (minor || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
    const both = (o) => `${money(o.PHP, 'PHP')} <small>· ${money(o.USD, 'USD')}</small>`;
    const when = (v) => { if (!v) return ''; const d = new Date(String(v).replace(' ', 'T') + 'Z'); return isNaN(d) ? esc(v) : d.toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };
    const users = () => { try { return typeof __usersCache !== 'undefined' && Array.isArray(__usersCache) ? __usersCache : []; } catch (e) { return []; } };
    const nameOf = (u) => { const x = users().find((r) => r.username === u); return x && x.fullName ? esc(x.fullName) + ' <span class="fi-muted">' + esc(u) + '</span>' : esc(u); };
    let data = null, promo = null, funnel = null, funnelDays = 30, topics = [], lessons = [], filter = 'Submitted', search = '', tab = 'overview';

    const CSS = `
    #finance-panel{margin:0 0 26px}
    .fi-wrap{border:1px solid var(--tvc-line,#e4e2f0);border-radius:var(--r-lg,18px);background:#fff;box-shadow:var(--sh-sm,0 4px 18px rgba(15,27,77,.06));overflow:hidden;font-family:var(--font-body,'Plus Jakarta Sans',sans-serif);color:var(--tvc-ink,#0f1b4d)}
    .fi-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:18px 22px;background:linear-gradient(135deg,#0f1b4d 0%,#1b2c7a 55%,#5b3fc4 100%);color:#fff}
    .fi-head h3{margin:0;font:800 20px/1.2 var(--font-display,'Outfit',sans-serif)}.fi-head p{margin:4px 0 0;font-size:13px;opacity:.85}
    .fi-tabs{display:flex;gap:6px;flex-wrap:wrap}
    .fi-tabs button{border:0;border-radius:999px;padding:8px 14px;font:800 13px var(--font-body,sans-serif);background:rgba(255,255,255,.12);color:#fff;cursor:pointer}
    .fi-tabs button[aria-pressed="true"]{background:var(--tvc-gold,#f5b915);color:#0f1b4d}
    .fi-body{padding:20px 22px}
    .fi-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px;margin-bottom:20px}
    .fi-kpi{border:1px solid var(--tvc-line,#e4e2f0);border-radius:16px;padding:14px 16px;background:var(--tvc-cream,#fffcf0)}
    .fi-kpi.hero{background:linear-gradient(135deg,#fff6d6,#fffcf0);border-color:#f2d98a}
    .fi-kpi.warn{background:#fff4ec;border-color:#f6c9a8}
    .fi-kpi span{display:block;font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--tvc-muted,#5b6178)}
    .fi-kpi b{display:block;margin-top:6px;font:800 24px/1.15 var(--font-display,'Outfit',sans-serif)}
    .fi-kpi b small{font-size:15px;color:var(--tvc-muted,#5b6178);font-weight:700}
    .fi-bars{display:flex;align-items:flex-end;gap:10px;height:140px;padding:10px 4px 0;border-bottom:1px solid var(--tvc-line,#e4e2f0);margin-bottom:6px}
    .fi-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:4px;font-size:11px;font-weight:700;color:var(--tvc-muted,#5b6178)}
    .fi-bar i{display:block;width:100%;max-width:48px;border-radius:8px 8px 0 0;background:linear-gradient(180deg,#2545d3,#0f1b4d);min-height:2px}
    .fi-axis{display:flex;gap:10px;padding:0 4px}.fi-axis span{flex:1;text-align:center;font-size:11px;font-weight:700;color:var(--tvc-muted,#5b6178)}
    .fi-h{margin:18px 0 10px;font:800 15px var(--font-display,'Outfit',sans-serif)}
    .fi-table{width:100%;border-collapse:collapse;font-size:13.5px}
    .fi-table th{text-align:left;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--tvc-muted,#5b6178);padding:8px;border-bottom:1px solid var(--tvc-line,#e4e2f0);white-space:nowrap}
    .fi-table td{padding:9px 8px;border-bottom:1px solid var(--tvc-line,#e4e2f0);vertical-align:middle}
    .fi-table td.n{text-align:right;font-variant-numeric:tabular-nums;font-weight:800;white-space:nowrap}
    .fi-table td.act{text-align:right;white-space:nowrap}
    .fi-ref{font-family:var(--font-mono,monospace);font-size:12.5px}
    .fi-scroll{overflow-x:auto}
    .fi-pill{display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:800}
    .fi-pill.Submitted{background:#fff1d6;color:#8a6200}.fi-pill.Verified{background:#dcf5e9;color:#127a52}.fi-pill.Rejected{background:#fde4e1;color:#b42318}.fi-pill.Refunded{background:#efeaff;color:#5b3fc4}
    .fi-btn{border:0;border-radius:10px;padding:8px 13px;font:800 12.5px var(--font-body,sans-serif);cursor:pointer;background:var(--tvc-ink,#0f1b4d);color:#fff;white-space:nowrap}
    .fi-btn.ok{background:#127a52}.fi-btn.no{background:#b42318}.fi-btn.gold{background:var(--tvc-gold,#f5b915);color:#0f1b4d}.fi-btn.ghost{background:#fff;color:var(--tvc-ink,#0f1b4d);box-shadow:inset 0 0 0 1.5px var(--tvc-line,#e4e2f0)}
    .fi-bar-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
    .fi-bar-row input,.fi-bar-row select,.fi-form input,.fi-form select,.fi-form textarea{padding:9px 12px;border:1.5px solid var(--tvc-line,#e4e2f0);border-radius:10px;font:600 14px var(--font-body,sans-serif);color:var(--tvc-ink,#0f1b4d);background:#fff;min-width:0}
    .fi-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;align-items:end}
    .fi-form label{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:800}
    .fi-price{width:110px}
    .fi-muted{color:var(--tvc-muted,#5b6178);font-size:12px;font-weight:600}
    .fi-msg{min-height:18px;font-size:13px;font-weight:700;margin-top:8px}.fi-msg.bad{color:#b42318}.fi-msg.good{color:#127a52}
    .fi-qr{display:flex;gap:16px;align-items:center;flex-wrap:wrap}
    .fi-qr img{width:150px;height:150px;object-fit:contain;border:1px solid var(--tvc-line,#e4e2f0);border-radius:12px;background:#fff}
    .fi-ways{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}
    .fi-way{border:1px solid var(--tvc-line,#e4e2f0);border-radius:16px;padding:14px 16px;background:var(--tvc-cream,#fffcf0);display:flex;flex-direction:column;gap:8px}
    .fi-way label{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:800}
    .fi-way input:not([type=file]){padding:9px 12px;border:1.5px solid var(--tvc-line,#e4e2f0);border-radius:10px;font:600 14px var(--font-body,sans-serif);color:var(--tvc-ink,#0f1b4d);background:#fff}
    .fi-way-h{display:flex;align-items:center;gap:8px}.fi-way-h b{font:800 16px var(--font-display,'Outfit',sans-serif)}.fi-way-h span{font-size:12px;font-weight:700;color:var(--tvc-muted,#5b6178)}
    .fi-way-h i{margin-left:auto;font-style:normal;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;background:#dcf5e9;color:#127a52}.fi-way-h i.off{background:#eef0f6;color:#5b6178}
    .fi-way .fi-qr img{width:110px;height:110px}
    .fi-file input{font-size:12px;font-weight:600}
    .fi-note{font-size:13px;color:var(--tvc-muted,#5b6178);line-height:1.6;margin:0 0 14px}
    .fi-range{display:inline-flex;gap:4px;padding:4px;border-radius:999px;background:var(--tvc-lilac-50,#f6f3ff);border:1px solid var(--tvc-line,#e4e2f0);margin-bottom:16px}
    .fi-range button{border:0;border-radius:999px;padding:7px 14px;font:800 12.5px var(--font-body,sans-serif);background:transparent;color:var(--tvc-ink,#0f1b4d);cursor:pointer}
    .fi-range button[aria-pressed="true"]{background:var(--tvc-ink,#0f1b4d);color:#fff}
    .fi-fun{display:flex;flex-direction:column;gap:8px;margin:0 0 8px}
    .fi-fun-row{display:grid;grid-template-columns:minmax(0,190px) minmax(0,1fr);gap:12px;align-items:center}
    .fi-fun-lab{font-size:13px;font-weight:800;line-height:1.25;min-width:0}
    .fi-fun-lab small{display:block;font-size:11.5px;font-weight:700;color:var(--tvc-muted,#5b6178)}
    .fi-fun-track{position:relative;height:34px;border-radius:10px;background:var(--tvc-lilac-50,#f6f3ff);overflow:hidden;min-width:0}
    .fi-fun-track i{position:absolute;left:0;top:0;bottom:0;border-radius:10px;background:linear-gradient(90deg,#2545d3,#5b3fc4);min-width:3px}
    .fi-fun-row.paid .fi-fun-track i{background:linear-gradient(90deg,#f5b915,#127a52)}
    .fi-fun-track span{position:absolute;left:10px;top:0;bottom:0;display:flex;align-items:center;gap:8px;font:800 13px var(--font-body,sans-serif);color:#fff;white-space:nowrap;text-shadow:0 1px 2px rgba(15,27,77,.35)}
    .fi-fun-track span.out{color:var(--tvc-ink,#0f1b4d);text-shadow:none}
    .fi-fun-track em{font-style:normal;font-weight:700;font-size:11.5px;padding:2px 7px;border-radius:999px;background:rgba(255,255,255,.22)}
    .fi-fun-track span.out em{background:#fff;box-shadow:inset 0 0 0 1px var(--tvc-line,#e4e2f0)}
    .fi-fun-track em.low{background:#fde4e1;color:#b42318}
    .fi-day-bars{display:flex;align-items:flex-end;gap:2px;height:90px;padding:6px 0 0;border-bottom:1px solid var(--tvc-line,#e4e2f0)}
    .fi-day-bars div{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%;min-width:0}
    .fi-day-bars i{display:block;width:100%;border-radius:3px 3px 0 0;background:linear-gradient(180deg,#5b3fc4,#2545d3);min-height:1px}
    .fi-day-bars b{display:block;width:100%;background:#f5b915;border-radius:3px 3px 0 0;min-height:0}
    .fi-day-axis{display:flex;justify-content:space-between;font-size:11px;font-weight:700;color:var(--tvc-muted,#5b6178);margin-top:4px}
    .fi-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;font-weight:700;color:var(--tvc-muted,#5b6178);margin:6px 0 0}
    .fi-legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
    @media (max-width:600px){.fi-body{padding:16px}.fi-head{padding:16px}.fi-kpi b{font-size:20px}.fi-fun-row{grid-template-columns:minmax(0,1fr);gap:4px}}`;

    async function api(body) {
        const r = await fetch('/api/payments', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const out = await r.json().catch(() => ({}));
        if (!r.ok || !out.success) throw new Error(out.error || 'That did not work. Please try again.');
        return out;
    }
    const say = (id, t, good) => { const el = document.getElementById(id); if (el) { el.textContent = t; el.className = 'fi-msg ' + (good ? 'good' : 'bad'); } };
    const itemName = (item) => item === 'suite' ? 'Full Suite' : item.startsWith('topic:') ? ((topics.find((t) => 'topic:' + t.key === item) || {}).name || item.slice(6))
        : ((lessons.find((l) => 'lesson:' + l.slug === item) || {}).title || item.slice(7));

    function overview() {
        const s = data.summary, months = Object.keys(s.byMonth).filter((m) => /^\d{4}-\d\d$/.test(m)).sort().slice(-6);
        const max = Math.max(1, ...months.map((m) => s.byMonth[m].PHP));
        const pend = data.ledger.filter((p) => p.status === 'Submitted');
        return `<div class="fi-kpis">
            <div class="fi-kpi hero"><span>Total revenue</span><b>${both(s.all)}</b></div>
            <div class="fi-kpi"><span>This month</span><b>${both(s.month)}</b></div>
            <div class="fi-kpi"><span>Today</span><b>${both(s.today)}</b></div>
            <div class="fi-kpi warn"><span>Waiting to verify (${s.pending})</span><b>${both(s.pendingAmount)}</b></div>
            <div class="fi-kpi"><span>Refunded</span><b>${both(s.refunded)}</b></div>
            <div class="fi-kpi"><span>Paid unlocks</span><b>${s.verifiedCount}</b></div>
          </div>
          <div class="fi-kpis">
            <div class="fi-kpi"><span>Full Suite sales</span><b>${both(s.byKind.suite)}</b></div>
            <div class="fi-kpi"><span>Suite sales</span><b>${both(s.byKind.topic)}</b></div>
          </div>
          ${months.length ? `<div class="fi-h">Peso revenue by month</div><div class="fi-bars">${months.map((m) => `<div class="fi-bar"><span>${money(s.byMonth[m].PHP, 'PHP')}</span><i style="height:${Math.round(s.byMonth[m].PHP / max * 100)}%"></i></div>`).join('')}</div>
            <div class="fi-axis">${months.map((m) => `<span>${new Date(m + '-01T00:00:00').toLocaleString([], { month: 'short', year: '2-digit' })}</span>`).join('')}</div>` : ''}
          <div class="fi-h">Waiting to verify (${pend.length})</div>
          ${pend.length ? ledgerTable(pend) : '<p class="fi-note">Nothing waiting. When a subscriber pays, check the reference in your GCash, bank, Wise or PayPal app, then Verify it here.</p>'}`;
    }

    function ledgerTable(rows) {
        return `<div class="fi-scroll"><table class="fi-table"><thead><tr><th>#</th><th>Date</th><th>Subscriber</th><th>For</th><th style="text-align:right">Amount</th><th>Method</th><th>Reference</th><th>Status</th><th></th></tr></thead><tbody>
          ${rows.map((p) => `<tr><td class="fi-muted">${p.id}</td><td>${when(p.submitted_at)}</td><td>${nameOf(p.username)}${p.payer_name ? `<br><span class="fi-muted">paid as ${esc(p.payer_name)}</span>` : ''}</td>
            <td>${esc(itemName(p.item))}</td><td class="n">${money(p.amount, p.currency)}</td><td>${esc(p.method || '')}</td><td class="fi-ref">${esc(p.reference || '')}</td>
            <td><span class="fi-pill ${esc(p.status)}">${esc(p.status)}</span>${p.note ? `<br><span class="fi-muted">${esc(p.note)}</span>` : ''}</td>
            <td class="act">${p.status === 'Submitted' ? `<button class="fi-btn ok" onclick="fiAct('VERIFY',${p.id})">Verify</button> <button class="fi-btn no" onclick="fiAct('REJECT',${p.id})">Reject</button>`
                : p.status === 'Verified' ? `<button class="fi-btn ghost" onclick="fiAct('REFUND',${p.id})">Refund</button>`
                : p.status === 'Rejected' ? `<button class="fi-btn ghost" onclick="fiAct('VERIFY',${p.id})">Verify anyway</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div>`;
    }

    function ledger() {
        const q = search.toLowerCase();
        const rows = data.ledger.filter((p) => (filter === 'All' || p.status === filter) && (!q || [p.username, p.reference, p.payer_name, itemName(p.item)].some((v) => String(v || '').toLowerCase().includes(q))));
        return `<div class="fi-bar-row"><select onchange="fiFilter(this.value)">${['All', 'Submitted', 'Verified', 'Rejected', 'Refunded'].map((f) => `<option${f === filter ? ' selected' : ''}>${f}</option>`).join('')}</select>
            <input type="search" placeholder="Search subscriber, reference, item" value="${esc(search)}" oninput="fiSearch(this.value)" style="flex:1 1 220px">
            <button class="fi-btn gold" onclick="fiCsv()">Export CSV</button></div>
          ${rows.length ? ledgerTable(rows) : '<p class="fi-note">No payments here.</p>'}
          <div class="fi-h">Record a payment taken another way</div>
          <p class="fi-note">Cash, or a payment sent outside the checkout: it counts in the financials and unlocks the Suite at once.</p>
          <div class="fi-form">
            <label>Subscriber<input id="fi-r-user" list="fi-users" placeholder="username"></label>
            <label>For<select id="fi-r-item">${itemOptions()}</select></label>
            <label>Currency<select id="fi-r-cur"><option>PHP</option><option>USD</option></select></label>
            <label>Amount<input id="fi-r-amt" inputmode="decimal" placeholder="1500"></label>
            <label>Method<select id="fi-r-method"><option>GCash</option><option>Bank transfer</option><option>Wise</option><option>PayPal</option><option>Cash</option><option>Other</option></select></label>
            <label>Reference <span class="fi-muted">(optional)</span><input id="fi-r-ref"></label>
            <label>Note <span class="fi-muted">(optional)</span><input id="fi-r-note"></label>
            <button class="fi-btn" onclick="fiRecord()">Record payment</button>
          </div><div class="fi-msg" id="fi-r-msg"></div>
          <datalist id="fi-users">${users().filter((u) => u.userType !== 'Admin').map((u) => `<option value="${esc(u.username)}">${esc(u.fullName || '')}</option>`).join('')}</datalist>`;
    }

    function itemOptions() {
        return `<option value="suite">Full Suite (everything)</option><optgroup label="Suites">${topics.map((t) => `<option value="topic:${esc(t.key)}">${esc(t.name)}</option>`).join('')}</optgroup>`;
    }

    function priceRow(item, name) {
        const p = data.prices[item] || {}, id = 'fp-' + item.replace(/[^a-z0-9]/gi, '_');
        const v = (m) => m ? (m / 100).toFixed(m % 100 ? 2 : 0) : '';
        return `<tr><td>${esc(name)}</td><td><input class="fi-price" id="${id}-php" inputmode="decimal" placeholder="₱" value="${v(p.php)}"></td>
          <td><input class="fi-price" id="${id}-phpwas" inputmode="decimal" placeholder="₱" value="${v(p.phpWas)}" aria-label="Original peso price"></td>
          <td><input class="fi-price" id="${id}-usd" inputmode="decimal" placeholder="$" value="${v(p.usd)}"></td>
          <td><input class="fi-price" id="${id}-usdwas" inputmode="decimal" placeholder="$" value="${v(p.usdWas)}" aria-label="Original dollar price"></td>
          <td class="act"><button class="fi-btn" onclick="fiPrice('${esc(item)}','${id}')">Save</button></td></tr>`;
    }
    function prices() {
        const head = '<thead><tr><th>Item</th><th>Pesos (₱)</th><th>Original ₱</th><th>Dollars ($)</th><th>Original $</th><th></th></tr></thead>';
        const nLessons = (key) => lessons.filter((l) => l.track === key).length;
        return `<p class="fi-note">Payment is per Suite: one price opens every lesson (day) in it and its program. Leave a price blank to not sell it in that currency. Fill in an <b>original</b> price to show a discount: subscribers see it struck through (<s>₱499</s> ₱299). Pesos are paid by GCash or bank transfer, dollars by Wise or PayPal.</p>
          <div class="fi-scroll"><table class="fi-table">${head}<tbody>${priceRow('suite', '♛ Full Suite (everything)')}</tbody></table></div>
          <div class="fi-h">Suites</div><div class="fi-scroll"><table class="fi-table">${head}<tbody>${topics.map((t) => priceRow('topic:' + t.key, t.name + (nLessons(t.key) ? ` · ${nLessons(t.key)} lessons` : ''))).join('')}</tbody></table></div>
          <div class="fi-msg" id="fi-p-msg"></div>`;
    }

    const WAYS = [['gcash', 'GCash', '₱ pesos', ['name', 'number', 'qr']], ['bank', 'Bank account', '₱ pesos', ['bank', 'name', 'number', 'qr']],
        ['wise', 'Wise', '$ dollars', ['name', 'email', 'link', 'qr']], ['paypal', 'PayPal', '$ dollars', ['name', 'email', 'link', 'qr']]];
    const FIELD = { bank: ['Bank', 'BDO, BPI, UnionBank…'], name: ['Account name (private: never shown)', ''], number: ['Account number', ''], email: ['Email', ''], link: ['Payment link', 'https://…'] };
    function settings() {
        const m = data.settings.methods || {};
        return `<p class="fi-note">The ways subscribers pay. They never see your account name or email: every account shows as paid to the <b>payee name</b> below, with the number masked (e.g. 0917 ••• •567). Only you see the full details here.</p>
          <p class="fi-note" style="margin:0 0 12px">${data.settings.online ? '🌐 <b>Pay online (PayMongo) is on</b>: subscribers can pay with GCash, Maya, a card or GrabPay on the website, and the Suite unlocks by itself. Those payments appear in the ledger as Verified.' : '🌐 Pay online (PayMongo) is off. Add the <code>PAYMONGO_SECRET_KEY</code> secret in Cloudflare to turn it on (SETUP.md).'}</p>
          <div class="fi-form"><label>Payee name (what subscribers see)<input id="fi-s-payee" value="${esc(data.settings.payeeName || '')}" maxlength="80" placeholder="TVC Learning Suite"></label></div>
          <div class="fi-ways">${WAYS.map(([k, title, cur, fields]) => { const v = m[k] || {}; return `<div class="fi-way"><div class="fi-way-h"><b>${title}</b><span>${cur}</span>${v.ready ? '<i>On</i>' : '<i class="off">Off</i>'}</div>
            ${fields.filter((f) => f !== 'qr').map((f) => `<label>${FIELD[f][0]}${k === 'gcash' && f === 'number' ? ' (09XX XXX XXXX)' : ''}<input data-w="${k}" data-f="${f}" value="${esc(v[f] || '')}" placeholder="${esc(FIELD[f][1])}"${f === 'number' ? ' inputmode="numeric"' : ''}></label>`).join('')}
            <div class="fi-qr">${v.qr ? `<img id="fi-qr-${k}" src="${esc(v.qr)}" alt="${title} QR">` : `<img id="fi-qr-${k}" alt="" style="display:none">`}
              <div><label class="fi-file">QR code<input type="file" data-qr="${k}" accept="image/png,image/jpeg,image/webp"></label>${v.qr ? `<button type="button" class="fi-btn ghost" onclick="fiClearQr('${k}')">Remove QR</button>` : ''}</div></div></div>`; }).join('')}</div>
          <p class="fi-note" style="margin-top:12px">GCash QR: Profile → My QR Codes → Download. Bank: your app's QR Ph / InstaPay receive QR. PayPal: a paypal.me link fills in the amount by itself.</p>
          <div class="fi-form"><label>Note shown at checkout<input id="fi-s-note" value="${esc(data.settings.paymentsNote)}" maxlength="300" placeholder="We verify payments within the day."></label></div>
          <p style="margin-top:16px"><button class="fi-btn gold" onclick="fiSettings()">Save payment details</button></p><div class="fi-msg" id="fi-s-msg"></div>`;
    }

    // 🎁 the launch promo and referrals (functions/api/promo.js, rules in functions/_promo.js)
    function promoTab() {
        if (!promo) return '<p class="fi-note">Loading…</p>';
        const l = promo.launch || {}, a = promo.admin || { claims: [], referrals: [], rewards: [] };
        const ends = l.endsAt ? when(l.endsAt.replace('T', ' ').slice(0, 19)) : '';
        const byRef = {}; a.referrals.forEach((r) => { const x = byRef[r.referrer] = byRef[r.referrer] || { joined: 0, paid: 0 }; x.joined++; if (r.paid_at) x.paid++; });
        const top = Object.entries(byRef).sort((x, y) => y[1].paid - x[1].paid || y[1].joined - x[1].joined).slice(0, 50);
        const rwOf = (u) => a.rewards.filter((r) => r.username === u).map((r) => (r.kind === 'free' ? 'Free' : '50%') + (r.used_at ? ' ✓used' : ' ready')).join(', ');
        return `<div class="fi-kpis">
            <div class="fi-kpi ${l.on ? 'hero' : ''}"><span>Launch promo</span><b>${l.on ? 'On' : l.started ? 'Ended' : 'Off'}</b>${l.on ? `<small class="fi-muted">ends ${ends}</small>` : ''}</div>
            <div class="fi-kpi"><span>Free slots claimed</span><b>${l.claimed || 0} <small>/ ${l.slots || 50}</small></b></div>
            <div class="fi-kpi"><span>Referred members</span><b>${a.referrals.length} <small>· ${a.referrals.filter((r) => r.paid_at).length} paid</small></b></div>
            <div class="fi-kpi"><span>Rewards earned</span><b>${a.rewards.length} <small>· ${a.rewards.filter((r) => r.used_at).length} used</small></b></div></div>
          <p class="fi-note">🚀 <b>Launch:</b> the VA Foundational Suite is free for the first ${l.slots || 50} trainees who claim it within ${l.days || 5} days of switching it on (whichever comes first). The landing page shows a banner while it runs.<br>🔒 <b>Referrals</b> unlock only for paying clients: a trainee gets a referral link after their first confirmed payment (free Suites don't count), and a friend counts only when their own payment is confirmed.<br>
            🤝 <b>Referrals:</b> every trainee has a link on their Suites page. A friend who joins with it gets 50% off their first Suite. For the referrer: 2 paying referrals = 50% off their next Suite, 5 = their next Suite free, then every 5 more = another free Suite. Free Suites show in the ledger as ₱0 "Promo" lines.</p>
          <div class="fi-form">${l.on ? `<p><button class="fi-btn ghost" onclick="fiPromo('STOP')">Stop the launch promo now</button></p>`
            : `<label>Free slots<input id="fi-pr-slots" type="number" min="1" max="10000" value="${esc(l.slots || 50)}"></label><label>Days<input id="fi-pr-days" type="number" min="1" max="365" value="${esc(l.days || 5)}"></label>
               <p><button class="fi-btn gold" onclick="fiPromo('START')">🚀 Start the launch promo now</button></p>`}</div><div class="fi-msg" id="fi-pr-msg"></div>
          <div class="fi-h">Free slots claimed (${a.claims.length})</div>
          <div class="fi-scroll"><table class="fi-table"><thead><tr><th>Trainee</th><th>Claimed</th></tr></thead><tbody>${a.claims.map((c) => `<tr><td>${nameOf(c.username)}</td><td>${when(c.claimed_at)}</td></tr>`).join('') || '<tr><td colspan="2" class="fi-muted">None yet.</td></tr>'}</tbody></table></div>
          <div class="fi-h">Top referrers</div>
          <div class="fi-scroll"><table class="fi-table"><thead><tr><th>Referrer</th><th>Joined</th><th>Paying</th><th>Rewards</th></tr></thead><tbody>${top.map(([u, x]) => `<tr><td>${nameOf(u)}</td><td>${x.joined}</td><td><b>${x.paid}</b></td><td>${esc(rwOf(u))}</td></tr>`).join('') || '<tr><td colspan="4" class="fi-muted">No referrals yet.</td></tr>'}</tbody></table></div>`;
    }
    async function loadPromo() {
        try { const d = await (await fetch('/api/promo?view=admin', { credentials: 'include', cache: 'no-store' })).json(); promo = d && d.success ? d : null; } catch (e) { promo = null; }
        if (tab === 'promo') render();
    }
    window.fiPromo = async (action) => {
        const body = { action };
        if (action === 'START') { body.slots = document.getElementById('fi-pr-slots').value; body.days = document.getElementById('fi-pr-days').value;
            if (!confirm(`Start the launch promo now? The VA Foundational Suite becomes free for the first ${body.slots} trainees to claim it in the next ${body.days} days.`)) return; }
        else if (!confirm('Stop the launch promo now? No more free slots can be claimed (the ones claimed stay unlocked).')) return;
        try { const r = await fetch('/api/promo', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const out = await r.json().catch(() => ({})); if (!r.ok || !out.success) throw new Error(out.error || 'That did not work.');
            await loadPromo(); say('fi-pr-msg', action === 'START' ? 'The launch promo is on.' : 'The launch promo is off.', true); }
        catch (e) { say('fi-pr-msg', e.message); }
    };

    // 📈 the sales funnel (functions/api/funnel.js): anonymous visits by step, from the first click to a confirmed payment
    function funnelTab() {
        const range = `<div class="fi-range" role="group" aria-label="Range">${[7, 30, 90].map((d) => `<button type="button" aria-pressed="${d === funnelDays}" onclick="fiFunnelDays(${d})">${d} days</button>`).join('')}</div>`;
        if (!funnel) return range + '<p class="fi-note">Loading…</p>';
        if (funnel.error) return range + `<p class="fi-msg bad">${esc(funnel.error)}</p>`;
        const f = funnel, by = Object.fromEntries(f.steps.map((s) => [s.step, s])), top = Math.max(1, ...f.steps.map((s) => s.count));
        const entries = f.visitors || 0;
        const rate = (n, of) => of > 0 ? (Math.round(n / of * 1000) / 10) + '%' : '—';
        const pctTag = (p) => p == null ? '' : `<em class="${p < 20 ? 'low' : ''}" title="${p}% of the step before">${p}%</em>`;
        const bars = f.steps.map((s) => { const w = Math.round(s.count / top * 100);
            return `<div class="fi-fun-row ${s.step === 'paid' ? 'paid' : ''}"><div class="fi-fun-lab">${esc(s.label)}${s.step === 'paid' ? '<small>from the ledger</small>' : ''}</div>
              <div class="fi-fun-track" title="${esc(s.label)}: ${s.count}"><i style="width:${w}%"></i><span class="${w < 45 ? 'out' : ''}" style="${w < 45 ? `left:calc(${w}% + 10px)` : ''}">${s.count.toLocaleString()}${pctTag(s.pct)}</span></div></div>`; }).join('');
        const dmax = Math.max(1, ...f.daily.map((d) => (d.landing || 0) + (d.start || 0)));
        const daily = f.daily.map((d) => { const v = (d.landing || 0) + (d.start || 0), r = d.registered || 0;
            return `<div title="${esc(d.day)}: ${v} visitors, ${r} registered"><b style="height:${Math.round(r / dmax * 100)}%"></b><i style="height:${Math.round(Math.max(0, v - r) / dmax * 100)}%"></i></div>`; }).join('');
        const fmtDay = (s) => new Date(s + 'T00:00:00').toLocaleDateString([], { month: 'short', day: 'numeric' });
        return range + `<div class="fi-kpis">
            <div class="fi-kpi hero"><span>Visitors (landing + quiz)</span><b>${entries.toLocaleString()}</b></div>
            <div class="fi-kpi"><span>Registered</span><b>${by.registered.count} <small>· ${rate(by.registered.count, entries)}</small></b></div>
            <div class="fi-kpi"><span>Payments submitted</span><b>${by.payment_submitted.count}</b></div>
            <div class="fi-kpi"><span>Confirmed payments</span><b>${f.paid.count} <small>· ${money(f.paid.php, 'PHP')}</small></b></div>
            <div class="fi-kpi"><span>Visitor → paid</span><b>${f.overall == null ? '—' : f.overall + '%'}</b></div>
            <div class="fi-kpi"><span>Free launch Suites claimed</span><b>${(f.extra && f.extra.free_claimed) || 0}</b></div></div>
          <div class="fi-h">The funnel, last ${f.days} days <span class="fi-muted">· count, and % of the step before</span></div>
          <div class="fi-fun">${bars}</div>
          <p class="fi-note">Each browser counts once per step (an anonymous id, no names or emails). People can enter at the landing page or straight at the quiz (/start.html), so the quiz can be larger than the landing page. Confirmed payments are counted from the ledger (Verified, with money in them), not from browsers.</p>
          <div class="fi-h">Top sources</div>
          <div class="fi-scroll"><table class="fi-table"><thead><tr><th>Source</th><th style="text-align:right">Visitors</th><th style="text-align:right">Registered</th><th style="text-align:right">Checkouts</th><th style="text-align:right">Payments</th><th style="text-align:right">Visitor → registered</th></tr></thead><tbody>
            ${f.sources.map((s) => `<tr><td><b>${esc(s.src)}</b></td><td class="n">${s.visitors}</td><td class="n">${s.registered}</td><td class="n">${s.checkouts}</td><td class="n">${s.submitted}</td><td class="n">${rate(s.registered, s.visitors)}</td></tr>`).join('') || '<tr><td colspan="6" class="fi-muted">No visits yet. Share /start.html in your ads with ?utm_source=facebook (or tiktok, instagram…) to see each one here.</td></tr>'}</tbody></table></div>
          <div class="fi-h">Per day</div>
          <div class="fi-day-bars" role="img" aria-label="Visitors and registrations per day">${daily}</div>
          <div class="fi-day-axis"><span>${f.daily.length ? fmtDay(f.daily[0].day) : ''}</span><span>${f.daily.length ? fmtDay(f.daily[f.daily.length - 1].day) : ''}</span></div>
          <div class="fi-legend"><span><i style="background:#2545d3"></i>Visitors</span><span><i style="background:#f5b915"></i>Registered</span></div>
          <p class="fi-note" style="margin-top:14px">Ad link: <b>${esc(location.origin)}/start.html?utm_source=facebook</b> · a member's referral link keeps working on it too (?ref=CODE).</p>`;
    }
    async function loadFunnel() {
        try { const d = await (await fetch('/api/funnel?view=admin&days=' + funnelDays, { credentials: 'include', cache: 'no-store' })).json(); funnel = d && d.success ? d : { error: (d && d.error) || 'Could not load the funnel.' }; }
        catch (e) { funnel = { error: 'Could not load the funnel.' }; }
        if (tab === 'funnel') render();
    }
    window.fiFunnelDays = (d) => { funnelDays = d; funnel = null; render(); loadFunnel(); };

    function render() {
        const box = document.getElementById('finance-panel');
        if (!box) return;
        if (!data) { box.innerHTML = ''; return; }
        const tabs = [['overview', 'Overview'], ['ledger', 'Ledger'], ['prices', 'Suite prices'], ['settings', 'Payment methods'], ['promo', '🎁 Promo'], ['funnel', '📈 Funnel']];
        box.innerHTML = `<div class="fi-wrap"><div class="fi-head"><div><h3>Financials</h3><p>GCash, bank, Wise and PayPal payments, verified by you. Master Account only.</p></div>
            <div class="fi-tabs">${tabs.map(([k, n]) => `<button type="button" aria-pressed="${k === tab}" onclick="fiTab('${k}')">${n}${k === 'overview' && data.summary.pending ? ` (${data.summary.pending})` : ''}</button>`).join('')}</div></div>
          <div class="fi-body">${{ overview, ledger, prices, settings, promo: promoTab, funnel: funnelTab }[tab]()}</div></div>`;
        document.querySelectorAll('#finance-panel input[data-qr]').forEach((f) => f.onchange = () => readQr(f.dataset.qr, f.files[0]));
    }

    const pendingQr = {};
    function readQr(way, file) {
        if (!file) return;
        const img = new Image(), url = URL.createObjectURL(file);
        img.onload = () => {
            const side = Math.min(640, Math.max(img.width, img.height)), k = side / Math.max(img.width, img.height);
            const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
            const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
            let out = c.toDataURL('image/png'); if (out.length > 380000) out = c.toDataURL('image/jpeg', 0.9);
            pendingQr[way] = out; const pv = document.getElementById('fi-qr-' + way); pv.src = out; pv.style.display = '';
            URL.revokeObjectURL(url); say('fi-s-msg', 'QR ready: press Save payment details.', true);
        };
        img.onerror = () => say('fi-s-msg', 'That file is not an image.');
        img.src = url;
    }

    async function load() {
        const box = document.getElementById('finance-panel');
        if (!box) return;
        try {
            const [r, t, idx] = await Promise.all([
                fetch('/api/payments?view=ledger', { credentials: 'include', cache: 'no-store' }).then((x) => x.json()),
                topics.length ? null : fetch('/api/topics', { credentials: 'include', cache: 'no-store' }).then((x) => x.json()).catch(() => null),
                lessons.length ? null : fetch('/decks/data/index.json', { credentials: 'include' }).then((x) => x.json()).catch(() => [])
            ]);
            if (!r || !r.success) { data = null; box.innerHTML = ''; return; }   // not the Master Account: nothing to show
            if (t && t.success) topics = (t.topics || []).filter((x) => !['FLASH CARDS', 'HANDOUTS'].includes(x.key));
            if (idx) lessons = (Array.isArray(idx) ? idx : []).slice().sort((a, b) => String(a.title).localeCompare(String(b.title), undefined, { numeric: true }));
            data = r; render(); loadPromo();
        } catch (e) { box.innerHTML = '<p class="fi-msg bad">' + esc(e.message) + '</p>'; }
    }

    window.fiTab = (k) => { tab = k; render(); if (k === 'funnel') loadFunnel(); };
    window.fiFilter = (v) => { filter = v; render(); };
    window.fiSearch = (v) => { search = v; render(); const el = document.querySelector('.fi-bar-row input[type=search]'); if (el) { el.focus(); el.setSelectionRange(v.length, v.length); } };
    window.fiAct = async (action, id) => {
        const p = data.ledger.find((x) => x.id === id) || {};
        const what = `${money(p.amount, p.currency)} from ${p.username} (${p.reference || 'no reference'})`;
        let note = '';
        if (action === 'VERIFY' && !confirm(`Verify ${what}?\n\nCheck the reference in your GCash, bank, Wise or PayPal app first. This unlocks ${itemName(p.item)} for them.`)) return;
        if (action === 'REJECT') { note = prompt(`Reject ${what}? Why (shown in the ledger)`, 'No matching payment found'); if (note === null) return; }
        if (action === 'REFUND') { note = prompt(`Refund ${what}? This locks ${itemName(p.item)} again. Note:`, 'Refunded'); if (note === null) return; }
        try { await api({ action, id, note }); await load(); if (typeof window.loadUnlocks === 'function') window.loadUnlocks(); }
        catch (e) { alert(e.message); }
    };
    window.fiRecord = async () => {
        const v = (id) => document.getElementById(id).value;
        try {
            await api({ action: 'RECORD', username: v('fi-r-user').trim(), item: v('fi-r-item'), currency: v('fi-r-cur'), amount: v('fi-r-amt'), method: v('fi-r-method'), reference: v('fi-r-ref'), note: v('fi-r-note') });
            await load(); say('fi-r-msg', 'Payment recorded and unlocked.', true);
        } catch (e) { say('fi-r-msg', e.message); }
    };
    window.fiPrice = async (item, id) => {
        try { const val = (k) => document.getElementById(id + '-' + k).value;
            const r = await api({ action: 'SET_PRICE', item, php: val('php'), usd: val('usd'), phpWas: val('phpwas'), usdWas: val('usdwas') });
            data.prices[item] = { php: r.php, usd: r.usd, phpWas: r.phpWas, usdWas: r.usdWas }; say('fi-p-msg', itemName(item) + ': price saved.', true); }
        catch (e) { say('fi-p-msg', e.message); }
    };
    window.fiSettings = async () => {
        const body = { action: 'SET_SETTINGS', payeeName: document.getElementById('fi-s-payee').value, paymentsNote: document.getElementById('fi-s-note').value };
        WAYS.forEach(([k]) => { body[k] = {}; if (pendingQr[k] !== undefined) body[k].qr = pendingQr[k]; });
        document.querySelectorAll('#finance-panel input[data-w]').forEach((i) => { body[i.dataset.w][i.dataset.f] = i.value; });
        try { const r = await api(body); data.settings = r.settings; WAYS.forEach(([k]) => delete pendingQr[k]); render(); say('fi-s-msg', 'Payment details saved.', true); }
        catch (e) { say('fi-s-msg', e.message); }
    };
    window.fiClearQr = (k) => { pendingQr[k] = ''; const pv = document.getElementById('fi-qr-' + k); if (pv) pv.style.display = 'none'; say('fi-s-msg', 'QR removed: press Save payment details.', true); };
    window.fiCsv = () => {
        const cols = ['id', 'submitted_at', 'decided_at', 'username', 'payer_name', 'item', 'item_label', 'currency', 'amount', 'method', 'reference', 'status', 'note', 'decided_by'];
        const cell = (v) => { const t = String(v == null ? '' : v); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? '"' + (/^[=+\-@]/.test(t) ? "'" : '') + t.replace(/"/g, '""') + '"' : t; };
        const lines = [cols.join(',')].concat(data.ledger.map((p) => cols.map((c) => cell(c === 'amount' ? (p.amount / 100).toFixed(2) : p[c])).join(',')));
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
        a.download = 'virtual-circle-payments-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };

    function boot() {
        if (!document.getElementById('finance-panel')) return;
        const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
        const orig = window.loadProgramAccess;
        if (typeof orig === 'function') window.loadProgramAccess = async function () { const r = await orig.apply(this, arguments); load(); return r; };
        window.loadFinancials = load;
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
