// 💳 Master Control → Program Access: Payments & Unlocks (functions/api/unlocks.js, functions/_paywall.js).
// Every lesson is locked until paid for, at one of three levels: a single lesson, a whole training (the trainee's program
// access, below on the same tab), or the Full Suite (everything). The Full Suite and its payment link are the Master
// Account's to manage; any admin decides single lessons and sets their payment links.
(function () {
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let lessons = [], data = null;
    // app.js's users list (a top-level let: shared by name, not on window)
    const users = () => { try { return typeof __usersCache !== 'undefined' && Array.isArray(__usersCache) ? __usersCache : []; } catch (e) { return []; } };
    const titleOf = (slug) => (lessons.find((l) => l.slug === slug) || {}).title || slug;
    const when = (v) => {
        if (!v) return '';
        const d = new Date(String(v).replace(' ', 'T') + (/[zZ]$/.test(String(v)) ? '' : 'Z'));
        return isNaN(d) ? esc(v) : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    };
    const nameOf = (u) => {
        const x = users().find((r) => r.username === u);
        return x && x.fullName ? esc(x.fullName) + ' <span class="ul-muted">' + esc(u) + '</span>' : esc(u);
    };

    const CSS = `
    #unlocks-panel{margin:0 0 26px}
    .ul-wrap{border:1px solid var(--tvc-line,#e4e2f0);border-radius:var(--r-lg,18px);background:#fff;box-shadow:var(--sh-sm,0 4px 18px rgba(15,27,77,.06));overflow:hidden}
    .ul-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:18px 22px;background:var(--tvc-grad-hero,linear-gradient(135deg,#0f1b4d,#2545d3));color:#fff}
    .ul-head h3{margin:0;font:800 20px/1.2 var(--font-display,'Outfit',sans-serif);letter-spacing:-.01em}
    .ul-head p{margin:4px 0 0;font-size:13px;opacity:.85}
    .ul-crown{display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:999px;background:var(--tvc-gold,#f5b915);color:#0f1b4d;font-weight:800;font-size:12px;letter-spacing:.04em;text-transform:uppercase}
    .ul-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;padding:20px 22px}
    .ul-card{border:1px solid var(--tvc-line,#e4e2f0);border-radius:var(--r-md,14px);padding:16px 18px;background:var(--tvc-cream,#fffcf0)}
    .ul-card.suite{background:linear-gradient(180deg,#fff6d6,#fffcf0);border-color:#f2d98a}
    .ul-card h4{margin:0 0 4px;font:800 16px/1.3 var(--font-display,'Outfit',sans-serif);color:var(--tvc-ink,#0f1b4d)}
    .ul-card p{margin:0 0 12px;font-size:13px;color:var(--tvc-muted,#5b6178);line-height:1.55}
    .ul-row{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}
    .ul-row input,.ul-row select{flex:1 1 180px;min-width:0;padding:10px 12px;border:1.5px solid var(--tvc-line,#e4e2f0);border-radius:10px;font:600 14px var(--font-body,'Plus Jakarta Sans',sans-serif);color:var(--tvc-ink,#0f1b4d);background:#fff}
    .ul-row input:focus,.ul-row select:focus{outline:none;border-color:var(--tvc-blue,#2545d3);box-shadow:var(--ring,0 0 0 3px rgba(37,69,211,.2))}
    .ul-btn{border:0;border-radius:10px;padding:10px 16px;font:800 13px var(--font-body,'Plus Jakarta Sans',sans-serif);cursor:pointer;background:var(--tvc-ink,#0f1b4d);color:#fff;white-space:nowrap}
    .ul-btn.gold{background:var(--tvc-gold,#f5b915);color:#0f1b4d}
    .ul-btn.ghost{background:#fff;color:var(--tvc-ink,#0f1b4d);border:1.5px solid var(--tvc-line,#e4e2f0)}
    .ul-btn.ok{background:#127a52}.ul-btn.no{background:#b42318}
    .ul-btn:disabled{opacity:.45;cursor:not-allowed}
    .ul-table{width:100%;border-collapse:collapse;font-size:14px}
    .ul-table th{text-align:left;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--tvc-muted,#5b6178);padding:8px 10px;border-bottom:1px solid var(--tvc-line,#e4e2f0)}
    .ul-table td{padding:10px;border-bottom:1px solid var(--tvc-line,#e4e2f0);color:var(--tvc-ink,#0f1b4d);vertical-align:middle}
    .ul-table td.act{text-align:right;white-space:nowrap}
    .ul-pill{display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:.03em}
    .ul-pill.suite{background:#0f1b4d;color:#f5b915}.ul-pill.lesson{background:#efeaff;color:#5b3fc4}
    .ul-pill.Approved{background:#dcf5e9;color:#127a52}.ul-pill.Revoked,.ul-pill.Denied{background:#fde4e1;color:#b42318}
    .ul-muted{color:var(--tvc-muted,#5b6178);font-size:12px;font-weight:600}
    .ul-section{padding:0 22px 20px}
    .ul-section h5{margin:6px 0 10px;font:800 14px var(--font-display,'Outfit',sans-serif);color:var(--tvc-ink,#0f1b4d);letter-spacing:.02em}
    .ul-scroll{overflow-x:auto}
    .ul-note{font-size:12px;color:var(--tvc-muted,#5b6178);margin-top:6px}
    .ul-msg{font-size:13px;font-weight:700;margin-top:6px;min-height:18px}
    .ul-msg.bad{color:#b42318}.ul-msg.good{color:#127a52}
    @media (max-width:600px){.ul-grid{padding:16px;grid-template-columns:1fr}.ul-section{padding:0 16px 16px}.ul-head{padding:16px}}
    `;

    function lessonOptions(selected) {
        const groups = {};
        lessons.forEach((l) => { (groups[l.course || l.track || 'Other'] = groups[l.course || l.track || 'Other'] || []).push(l); });
        return '<option value="">Choose a lesson…</option>' + Object.keys(groups).sort().map((g) =>
            `<optgroup label="${esc(g)}">${groups[g].map((l) => `<option value="${esc(l.slug)}"${l.slug === selected ? ' selected' : ''}>${esc(l.title)}</option>`).join('')}</optgroup>`).join('');
    }

    function render() {
        const box = document.getElementById('unlocks-panel');
        if (!box || !data) return;
        const master = !!data.master;
        const reqs = (data.requests || []).slice().sort((a, b) => String(a.requested_at || '').localeCompare(String(b.requested_at || '')));
        const members = (data.suiteMembers || []).filter((m) => m.status === 'Approved' || m.status === 'Revoked');
        const grants = (data.lessonGrants || []).filter((g) => g.status === 'Approved');
        const lock = master ? '' : ' disabled title="Only the Master Account manages the Full Suite"';
        box.innerHTML = `<div class="ul-wrap">
          <div class="ul-head"><div><h3>Payments &amp; Unlocks</h3><p>Every lesson stays locked until its Suite is paid for, or the Full Suite. Prices and payments are under Financials.</p></div>
            <span class="ul-crown">${master ? '♛ Master Account' : 'Admin'}</span></div>
          <div class="ul-grid">
            <div class="ul-card suite">
              <h4>Full Suite: everything unlocked</h4>
              <p>For subscribers who paid for the whole suite in full: every training, every lesson and every program.${master ? '' : ' Only the Master Account can give it or change its link.'}</p>
              <div class="ul-row"><input id="ul-suite-url" type="url" placeholder="https://… Full Suite payment link" value="${esc(data.suite.paymentUrl)}"${lock}><button class="ul-btn gold" onclick="ulSaveSuiteLink()"${lock}>Save link</button></div>
              <div class="ul-row"><input id="ul-suite-user" placeholder="Subscriber's username" list="ul-users"${lock}><button class="ul-btn" onclick="ulGrantSuite()"${lock}>Give Full Suite</button></div>
              <div class="ul-msg" id="ul-suite-msg"></div>
            </div>
            <div class="ul-card">
              <h4>Free lesson preview</h4>
              <p>Payment is per Suite. To let someone try one lesson (day) for free, unlock just that lesson for them.</p>
              <div class="ul-row"><select id="ul-lesson">${lessonOptions()}</select></div>
              <div class="ul-row"><input id="ul-lesson-user" placeholder="Subscriber's username" list="ul-users"><button class="ul-btn" onclick="ulGrantLesson()">Unlock preview</button></div>
              <div class="ul-msg" id="ul-lesson-msg"></div>
            </div>
          </div>
          <datalist id="ul-users">${users().filter((u) => u.userType !== 'Admin').map((u) => `<option value="${esc(u.username)}">${esc(u.fullName || '')}</option>`).join('')}</datalist>
          <div class="ul-section"><h5>Waiting for approval (${reqs.length})</h5>
            ${reqs.length ? `<div class="ul-scroll"><table class="ul-table"><thead><tr><th>Subscriber</th><th>Unlock</th><th>Asked</th><th style="text-align:right">Decision</th></tr></thead><tbody>${reqs.map((r) => {
                const suite = r.kind === 'suite', can = !suite || master;
                const args = suite ? `'suite','${esc(r.username)}',''` : `'lesson','${esc(r.username)}','${esc(r.slug)}'`;
                return `<tr><td>${nameOf(r.username)}</td><td>${suite ? '<span class="ul-pill suite">FULL SUITE</span>' : '<span class="ul-pill lesson">LESSON</span> ' + esc(titleOf(r.slug))}</td><td>${when(r.requested_at)}</td>
                  <td class="act">${can ? `<button class="ul-btn ok" onclick="ulDecide(${args},'Approved')">Approve</button> <button class="ul-btn no" onclick="ulDecide(${args},'Denied')">Deny</button>` : '<span class="ul-muted">Master Account approves</span>'}</td></tr>`;
            }).join('')}</tbody></table></div>` : '<p class="ul-note">Nothing waiting. A subscriber pays through the link, presses <b>I\'ve paid</b>, and the request shows up here.</p>'}
          </div>
          <div class="ul-section"><h5>Full Suite members (${members.filter((m) => m.status === 'Approved').length})</h5>
            ${members.length ? `<div class="ul-scroll"><table class="ul-table"><thead><tr><th>Subscriber</th><th>Status</th><th>Since</th><th style="text-align:right"></th></tr></thead><tbody>${members.map((m) => `<tr><td>${nameOf(m.trainee_username)}</td><td><span class="ul-pill ${esc(m.status)}">${esc(m.status)}</span></td><td>${when(m.decided_at)}</td>
              <td class="act">${master ? (m.status === 'Approved' ? `<button class="ul-btn ghost" onclick="ulDecide('suite','${esc(m.trainee_username)}','','Revoked')">Revoke</button>` : `<button class="ul-btn ghost" onclick="ulDecide('suite','${esc(m.trainee_username)}','','Approved')">Restore</button>`) : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="ul-note">No one has the Full Suite yet.</p>'}
          </div>
          <div class="ul-section"><h5>Free lesson previews (${grants.length})</h5>
            ${grants.length ? `<div class="ul-scroll"><table class="ul-table"><thead><tr><th>Subscriber</th><th>Lesson</th><th>Since</th><th style="text-align:right"></th></tr></thead><tbody>${grants.map((g) => `<tr><td>${nameOf(g.trainee_username)}</td><td>${esc(titleOf(g.lesson_slug))}</td><td>${when(g.decided_at)}</td>
              <td class="act"><button class="ul-btn ghost" onclick="ulDecide('lesson','${esc(g.trainee_username)}','${esc(g.lesson_slug)}','Revoked')">Revoke</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="ul-note">No free previews given.</p>'}
          </div>
        </div>`;
    }

    async function post(body) {
        const res = await fetch('/api/unlocks', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const out = await res.json().catch(() => ({}));
        if (!res.ok || !out.success) throw new Error(out.error || 'That did not work. Please try again.');
        return out;
    }
    const say = (id, text, good) => { const el = document.getElementById(id); if (el) { el.textContent = text; el.className = 'ul-msg ' + (good ? 'good' : 'bad'); } };

    async function load() {
        const box = document.getElementById('unlocks-panel');
        if (!box) return;
        try {
            const [r, idx] = await Promise.all([
                fetch('/api/unlocks', { credentials: 'include', cache: 'no-store' }).then((x) => x.json()),
                lessons.length ? Promise.resolve(lessons) : fetch('/decks/data/index.json', { credentials: 'include' }).then((x) => x.json()).catch(() => [])
            ]);
            if (!r || !r.success) throw new Error((r && r.error) || 'Could not load payments and unlocks.');
            lessons = Array.isArray(idx) ? idx : []; data = r; render();
        } catch (e) { box.innerHTML = '<p class="ul-msg bad">' + esc(e.message) + '</p>'; }
    }

    window.ulSaveSuiteLink = async () => {
        try { await post({ action: 'SET_SUITE_LINK', paymentUrl: document.getElementById('ul-suite-url').value }); await load(); say('ul-suite-msg', 'Full Suite link saved.', true); }
        catch (e) { say('ul-suite-msg', e.message); }
    };
    window.ulGrantSuite = async () => {
        const u = document.getElementById('ul-suite-user').value.trim();
        if (!u) return say('ul-suite-msg', 'Type the subscriber\'s username.');
        if (!confirm('Give ' + u + ' the Full Suite? Every training and lesson opens for them.')) return;
        try { await post({ action: 'GRANT_SUITE', username: u }); await load(); say('ul-suite-msg', u + ' now has the Full Suite.', true); }
        catch (e) { say('ul-suite-msg', e.message); }
    };
    window.ulGrantLesson = async () => {
        const slug = document.getElementById('ul-lesson').value, u = document.getElementById('ul-lesson-user').value.trim();
        if (!slug || !u) return say('ul-lesson-msg', 'Choose a lesson and type the subscriber\'s username.');
        try { await post({ action: 'DECIDE_LESSON', slug, username: u, status: 'Approved' }); await load(); say('ul-lesson-msg', titleOf(slug) + ': free preview for ' + u + '.', true); }
        catch (e) { say('ul-lesson-msg', e.message); }
    };
    window.ulDecide = async (kind, username, slug, status) => {
        if (status === 'Revoked' && !confirm('Lock it again for ' + username + '?')) return;
        try { await post(kind === 'suite' ? { action: 'DECIDE_SUITE', username, status } : { action: 'DECIDE_LESSON', username, slug, status }); await load(); }
        catch (e) { alert(e.message); }
    };

    function boot() {
        if (!document.getElementById('unlocks-panel')) return;
        const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
        // load with the Program Access tab (app.js loadProgramAccess), after the users list it names people from
        const orig = window.loadProgramAccess;
        if (typeof orig === 'function') window.loadProgramAccess = async function () { const r = await orig.apply(this, arguments); load(); return r; };
        window.loadUnlocks = load;
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
