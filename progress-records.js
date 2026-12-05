// Admin → Trainee Progress & Feedback (/progress.html).
// One tab per training program; each tab loads only that program
// (/api/program-progress?program=<id>) and lists its trainees batch by batch.
// A batch can be archived (hidden, its records kept in a snapshot) and
// reopened or restored from the "Archived batches" list.
const PROGRAM_ORDER = ['ft', 'eapa', 'cm', 'pd', 'md', 'ln', 'cs'];   // keep in step with PROGRAM_ORDER (and the label fallback) in attendance.html
const P = { data: null, cache: {}, snaps: {}, tab: 'people', program: (() => { try { return localStorage.getItem('pg-program') || 'ft'; } catch (e) { return 'ft'; } })(),
    status: 'active', batch: '', q: '', sort: 'recent', open: {}, closed: {}, archOpen: false,
    fb: { day: '', status: '', batch: '', q: '' } };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nameKey = (s) => String(s || '').split(' · ')[0].trim().toLowerCase().replace(/\s+/g, ' ');
// 🪪 One record per person is one name in one batch (the id every course keys its trainee by: name--batch, as
// functions/api/call-results.js courseTraineeId builds it), not one name: two trainees called Maria Santos in different
// batches are two people. The Portal's own results come keyed the same way (byId); byName is only for results with no
// Portal account behind them (a visitor's), as before. (Code inventory 2026-10-16 #5.)
const slugPart = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const personKey = (t) => { const s = slugPart(String(t.name || '').replace(/\s+/g, ' ').trim()).slice(0, 40), b = slugPart(t.batch).slice(0, 20); return s ? (b ? `${s}--${b}` : s) : ''; };
const byPerson = (m, key, name) => (m && m.byId && m.byId[key]) || (m && m.byName && m.byName[nameKey(name)]) || null;
// The row a course record belongs to: its person key (the server's, batch in its one form: t.personKey) when a Portal account has
// it; else the one account with that name (a batch changed on the Portal, a typed legacy batch), so one person is one row with
// their own results; else its own key.
function rowKey(t, d) {
    const k = t.personKey || personKey(t);
    const names = (d && d.accountNames) || {}, all = Object.values(names).flat();
    if (!k || all.includes(k)) return k;
    const same = names[nameKey(t.name)] || [];
    return same.length === 1 ? same[0] : k;
}
const avg = (xs) => { xs = xs.filter(v => v != null); return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null; };
const AREAS = [['platform', 'Platform & ease of use'], ['lessons', 'Lessons & content'], ['facilitator', 'Facilitator / trainer'], ['practice', 'Practice & roleplays'], ['assessment', 'Knowledge Checks & feedback']];
const STATUS_RANK = { Approved: 0, Pending: 1, Rejected: 2, Archived: 3 };

function ago(iso) {
    if (!iso) return '—';
    const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 2) return 'just now'; if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60); if (h < 24) return h + ' h ago';
    const d = Math.round(h / 24); return d < 60 ? d + ' d ago' : new Date(iso).toLocaleDateString();
}
const date = (iso) => iso ? new Date(iso).toLocaleDateString() : '—';
// The programs' shown names (as on Virtual Circle Training Hub's cards). The server's labels stay as they were: they name
// the Drive archive folders and the Attendance sheet's program column.
const TRACK_NAMES = { ft: 'Legal VA Foundational Suite', eapa: 'Executive/Personal Assistant Suite', cm: 'Case Management Suite', pd: 'Property Damage Claims Suite', md: 'Medsum & Demand Suite', ln: 'Lien Negotiator Suite', cs: 'Closing Specialist Suite' };
function progLabel(id) { if (TRACK_NAMES[id]) return TRACK_NAMES[id]; const p = (P.data.programs || []).find(x => x.id === id); return p ? p.label : id; }
function score(n) { if (n == null) return '<span class="pg-muted">—</span>'; const c = n >= 85 ? 'good' : n >= 70 ? 'mid' : 'low'; return `<span class="sim-score ${c}">${n}%</span>`; }
function rating(r) { return r ? `<span class="pg-rt ${esc(String(r).split(' ')[0])}">${esc(r)}</span>` : ''; }
function stars(n) { return '★'.repeat(n) + '☆'.repeat(5 - n); }
function starAvg(items) { return avg(items.flatMap(f => Object.values(f.ratings || {})).map(v => v * 20)); }

// ---------- one record per person ----------
function people() {
    const d = P.data, by = {};
    for (const t of d.trainees || []) {
        const k = rowKey(t, d) || (t.program + ':' + t.id);
        (by[k] = by[k] || { key: k, enrollments: [] }).enrollments.push(t);
    }
    const tfb = d.traineeFeedback || [];
    return Object.values(by).map(p => {
        const en = p.enrollments.sort((a, b) => (STATUS_RANK[a.status] - STATUS_RANK[b.status]) || String(b.lastActive || '').localeCompare(String(a.lastActive || '')));
        const ids = new Set(en.map(t => t.program + ':' + t.id));
        const nm = p.enrollments[0] && p.enrollments[0].name;
        const sent = tfb.filter(f => !f.anonymous && (ids.has(f.program + ':' + f.traineeId) || (!f.traineeId && nameKey(f.name) === nameKey(nm) && (!f.batch || p.enrollments.some(t => slugPart(t.batch) === slugPart(f.batch))))));
        const sim = byPerson(d.simulators, p.key, nm);
        const work = byPerson(d.portalWork, p.key, nm);
        const fbs = en.map(t => t.feedback || { sent: 0, drafts: 0, unread: 0, days: {} });
        const latest = en.flatMap(t => Object.values((t.feedback || {}).days || {}).filter(f => f.status === 'sent'))
            .sort((a, b) => String(b.sentAt || '').localeCompare(String(a.sentAt || '')))[0];
        const last = [...en.map(t => t.lastActive), sim && sim.last, work && work.last].filter(Boolean).sort().pop() || null;
        const daysDone = en.reduce((a, t) => a + t.daysDone, 0), daysTotal = en.reduce((a, t) => a + t.daysTotal, 0);
        return {
            key: p.key, name: String(en[0].name).replace(/\s+/g, ' ').trim(), enrollments: en, sent, sim, work, lastActive: last,
            batches: [...new Set(en.map(t => t.batch).filter(Boolean))],
            status: en[0].status, daysDone, daysTotal, done: daysTotal ? daysDone / daysTotal : 0,
            kcAvg: avg(en.map(t => t.kcAvg)), practiceAvg: avg(en.map(t => t.practiceAvg)), taskAvg: avg(en.map(t => t.taskAvg)),
            fbSent: fbs.reduce((a, f) => a + f.sent, 0), fbDrafts: fbs.reduce((a, f) => a + f.drafts, 0), fbUnread: fbs.reduce((a, f) => a + f.unread, 0),
            latestRating: latest ? latest.rating : null, theirStars: starAvg(sent)
        };
    });
}
// Every batch this program has (trainees' and feedback's), for the batch filters.
function batchesOfProgram() {
    const set = new Set();
    (P.data.trainees || []).forEach(t => set.add(t.batch || ''));
    (P.data.traineeFeedback || []).forEach(x => set.add(x.batch || ''));
    return [...set].sort((a, b) => String(b).localeCompare(String(a), undefined, { numeric: true }));
}
const batchOptions = (cur) => `<option value="">All batches</option>${batchesOfProgram().map(b => `<option value="${esc(b || '__none')}" ${cur === (b || '__none') ? 'selected' : ''}>${esc(batchName(b))}</option>`).join('')}`;
const inBatch = (want, b) => !want || (want === '__none' ? !b : b === want);
function rows() {
    const q = P.q.trim().toLowerCase();
    const list = people().filter(p => {
        const en = p.enrollments; if (!en.length) return false;
        if (en.every(t => t.status === 'Archived')) return false;          // shown under Archived batches
        if (!en.some(t => t.program === P.program && inBatch(P.batch, t.batch))) return false;
        if (P.status === 'active' && !en.some(t => t.status === 'Approved')) return false;
        if (P.status !== 'active' && P.status !== 'all' && !en.some(t => t.status === P.status)) return false;
        return !q || (p.name + ' ' + p.batches.join(' ')).toLowerCase().includes(q);
    });
    const by = {
        recent: (a, b) => String(b.lastActive || '').localeCompare(String(a.lastActive || '')),
        name: (a, b) => a.name.localeCompare(b.name),
        progress: (a, b) => b.done - a.done || (b.kcAvg || 0) - (a.kcAvg || 0),
        kc: (a, b) => (b.kcAvg ?? -1) - (a.kcAvg ?? -1),
        behind: (a, b) => a.done - b.done || String(a.lastActive || '').localeCompare(String(b.lastActive || '')),
        drafts: (a, b) => b.fbDrafts - a.fbDrafts || String(b.lastActive || '').localeCompare(String(a.lastActive || ''))
    };
    return list.sort(by[P.sort] || by.recent);
}

function cards() {
    const all = P.data.trainees || [], week = Date.now() - 7 * 864e5, tfb = P.data.traineeFeedback || [];
    return (P.data.programs || []).filter(p => p.id === P.program).map(p => {
        const ts = all.filter(t => t.program === p.id), act = ts.filter(t => t.status === 'Approved');
        const nBatches = new Set(act.map(t => t.batch || '')).size, nArch = archivedList().length;
        const done = act.length ? Math.round(act.reduce((a, t) => a + t.daysDone / t.daysTotal, 0) / act.length * 100) : null;
        const recent = act.filter(t => t.lastActive && new Date(t.lastActive).getTime() > week).length;
        const pending = ts.filter(t => t.status === 'Pending').length;
        const drafts = act.reduce((a, t) => a + ((t.feedback || {}).drafts || 0), 0);
        const sentFb = act.reduce((a, t) => a + ((t.feedback || {}).sent || 0), 0);
        const theirs = tfb.filter(f => f.program === p.id), st = starAvg(theirs);
        return `<div class="sim-card pg-card"><div class="k">${esc(TRACK_NAMES[p.id] || p.label)} · ${p.days} ${esc(p.unit || 'days')}</div><div class="v">${act.length}</div>
            <div class="s">${act.length === 1 ? 'approved trainee' : 'approved trainees'} in ${nBatches} batch${nBatches === 1 ? '' : 'es'} · ${recent} active this week${pending ? ` · <b>${pending} pending approval</b>` : ''}${nArch ? ` · ${nArch} archived batch${nArch === 1 ? '' : 'es'}` : ''}</div>
            <div class="s" style="margin-top:6px;">Avg completion ${done == null ? '—' : done + '%'} · Knowledge Checks ${avg(act.map(t => t.kcAvg)) == null ? '—' : avg(act.map(t => t.kcAvg)) + '%'}</div>
            <div class="s" style="margin-top:6px;">Trainer feedback: ${sentFb} sent${drafts ? ` · <b>${drafts} draft${drafts === 1 ? '' : 's'} to review</b>` : ''} · From trainees: ${theirs.length}${st != null ? ` (avg ${(st / 20).toFixed(1)}★)` : ''}</div>
            ${p.url ? `<div class="s" style="margin-top:6px;"><a href="${esc(p.url)}" target="_blank" rel="noopener">Open course admin ↗</a></div>` : ''}</div>`;
    }).join('');
}

function programTabs() {
    const progs = P.programs || PROGRAM_ORDER.map(id => ({ id, label: id }));
    return `<div class="pg-ptabs" role="tablist">${PROGRAM_ORDER.map(id => progs.find(p => p.id === id)).filter(Boolean).map(p =>
        `<button role="tab" class="${P.program === p.id ? 'on' : ''}" onclick="switchProgram('${p.id}')">${esc(TRACK_NAMES[p.id] || p.label)}</button>`).join('')}</div>`;
}
function switchProgram(id) {
    if (id === P.program) return;
    P.program = id; P.open = {}; P.archOpen = false; P.batch = ''; P.fb.batch = '';
    try { localStorage.setItem('pg-program', id); } catch (e) {}
    if (P.cache[id]) { P.data = P.cache[id]; render(); } else { P.data = null; load(); }
}
function render() {
    const app = document.getElementById('app'), d = P.data;
    const nFb = (d.traineeFeedback || []).length;
    app.innerHTML = `
        ${programTabs()}
        ${d.connected && !d.partial ? '' : `<div class="pg-note">${esc(d.note || 'Course data isn’t connected yet.')}</div>`}
        <div class="pg-cards">${cards()}</div>
        <div class="pg-tabs" role="tablist">
            <button role="tab" class="${P.tab === 'people' ? 'on' : ''}" onclick="P.tab='people';render()"><svg class="tvc-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/></svg>Trainees <span class="n">${people().filter(p => !p.enrollments.every(t => t.status === 'Archived')).length}</span></button>
            <button role="tab" class="${P.tab === 'feedback' ? 'on' : ''}" onclick="P.tab='feedback';render()"><svg class="tvc-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.6L3.5 20.5l1.4-4.6A8.5 8.5 0 1 1 21 11.5z"/></svg>Feedback from Trainees <span class="n">${nFb}</span></button>
            <button role="tab" class="${P.tab === 'scores' ? 'on' : ''}" onclick="P.tab='scores';render()"><svg class="tvc-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3.5 20.5h17"/><path d="M6.5 16.5v-5M11 16.5V7M15.5 16.5v-7M20 16.5V4"/></svg>Scores by module <span class="n">${moduleCount()}</span></button>
        </div>
        <div id="pane"></div>
        <p class="pg-muted" style="margin-top:10px;">Records are matched across programs, simulators and portal activities by the trainee’s name. Updated ${esc(d.generatedAt ? ago(d.generatedAt) : '—')}.</p>`;
    P.tab === 'feedback' ? renderFeedbackPane() : P.tab === 'scores' ? renderScoresPane() : renderPeoplePane();
}

function renderPeoplePane() {
    document.getElementById('pane').innerHTML = `
        <div class="pg-filters">
            <select onchange="P.status=this.value;render()" aria-label="Status">${[['active', 'Approved'], ['Pending', 'Pending approval'], ['all', 'All statuses']].map(([k, l]) => `<option value="${k}" ${P.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
            <select onchange="P.batch=this.value;render()" aria-label="Batch">${batchOptions(P.batch)}</select>
            <select onchange="P.sort=this.value;render()" aria-label="Sort">${[['recent', 'Last active'], ['behind', 'Furthest behind'], ['progress', 'Most progress'], ['kc', 'Knowledge Check avg'], ['drafts', 'Feedback drafts to review'], ['name', 'Name']].map(([k, l]) => `<option value="${k}" ${P.sort === k ? 'selected' : ''}>Sort: ${l}</option>`).join('')}</select>
            <input type="search" placeholder="Search Batch or Trainee Name" value="${esc(P.q)}" oninput="P.q=this.value;renderTable()">
            <button onclick="exportCsv()">⬇ CSV</button>
            <button onclick="load(true)">↻ Refresh</button>
        </div>
        <div id="tbl"></div>
        <div id="arch"></div>
        <p class="pg-muted" style="margin-top:10px;">Click a trainee for everything on record: each program’s days, the trainer’s feedback, the feedback they sent, simulators and portal activities.</p>`;
    renderTable();
}

// Preview deployments share the live course data, so archiving is off there (the API refuses too).
const PREVIEW = /\.pages\.dev$/.test(location.hostname) && location.hostname.split('.').length > 3;
const batchOf = (p) => (p.enrollments.find(t => t.status !== 'Archived') || p.enrollments[0]).batch || '';
const batchName = (b) => b ? `Batch ${b}` : 'No batch set';
function traineeRows(list) {
    return list.map(p => { const open = !!P.open[p.key];
        return `<tr class="row" onclick="toggle(${esc(JSON.stringify(p.key))})" aria-expanded="${open}"><td class="nm"><b>${esc(p.name)}</b></td>
            <td>${p.enrollments.map(t => `<span class="pg-prog ${esc(t.program)} ${esc(t.status)}" title="${esc(t.status)}">${t.daysDone}/${t.daysTotal} ${esc(t.unit || 'days')}</span>`).join('<br>')}</td>
            <td><span class="pg-bar"><i style="width:${Math.round(p.done * 100)}%"></i></span>${Math.round(p.done * 100)}%</td>
            <td>${score(p.kcAvg)}</td><td>${score(p.practiceAvg)}</td><td>${score(p.taskAvg)}</td>
            <td>${p.fbSent || p.fbDrafts ? `${rating(p.latestRating)} <span class="pg-muted">${p.fbSent} sent${p.fbDrafts ? ` · <b>${p.fbDrafts} draft${p.fbDrafts === 1 ? '' : 's'}</b>` : ''}</span>` : '<span class="pg-muted">—</span>'}</td>
            <td>${p.sent.length ? `${p.theirStars != null ? `<b style="color:#d97706">${(p.theirStars / 20).toFixed(1)}★</b> ` : ''}<span class="pg-muted">${p.sent.length}×</span>` : '<span class="pg-muted">—</span>'}</td>
            <td>${p.sim ? `${score(p.sim.avg)} <span class="pg-muted">${p.sim.runs}×</span>` : '<span class="pg-muted">—</span>'}</td>
            <td>${p.work ? `${score(p.work.avgScore)} <span class="pg-muted">${p.work.submitted}×</span>` : '<span class="pg-muted">—</span>'}</td>
            <td>${esc(ago(p.lastActive))}</td></tr>
            ${open ? `<tr class="pg-detail"><td colspan="11"><div class="pg-detail-in">${detail(p)}</div></td></tr>` : ''}`; }).join('');
}
const TABLE_HEAD = `<thead><tr><th>Trainee</th><th>Progress</th><th>Completion</th><th>Knowledge Checks</th><th>Practice</th><th>Random tasks</th><th>Trainer feedback</th><th>Their feedback</th><th>REALeX</th><th>Portal activities</th><th>Last active</th></tr></thead>`;
function renderTable() {
    const el = document.getElementById('tbl'); if (!el) return;
    const list = rows(), groups = {};
    list.forEach(p => { (groups[batchOf(p)] = groups[batchOf(p)] || []).push(p); });
    const keys = Object.keys(groups).sort((a, b) => (a === '') - (b === '') || b.localeCompare(a, undefined, { numeric: true }));
    // The latest batch is featured (open); older ones are folded until clicked.
    el.innerHTML = keys.length ? keys.map((b, i) => {
        const ps = groups[b], closed = P.closed[b] !== undefined ? !!P.closed[b] : (i > 0 && !P.q);
        const done = Math.round(ps.reduce((a, p) => a + p.done, 0) / ps.length * 100);
        const last = ps.map(p => p.lastActive).filter(Boolean).sort().pop();
        return `<section class="pg-batch${i === 0 ? ' latest' : ''}">
            <div class="pg-batch-hd" onclick="P.closed[${esc(JSON.stringify(b))}]=${!closed};renderTable()" aria-expanded="${!closed}">
                <span class="pg-caret">${closed ? '▸' : '▾'}</span><b class="pg-batch-pill">${esc(batchName(b))}</b>${i === 0 ? '<span class="pg-latest">Latest batch</span>' : ''}
                <span class="pg-muted">${ps.length} trainee${ps.length === 1 ? '' : 's'} · avg completion ${done}% · last active ${esc(ago(last))}</span>
                <a class="pg-att" href="/attendance.html" onclick="event.stopPropagation()" title="This batch's attendance logs"><svg class="tvc-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/></svg>Attendance logs →</a>
                ${b && !PREVIEW ? `<button class="pg-arch-btn" onclick="event.stopPropagation();archiveBatch(${esc(JSON.stringify(b))})">📦 Archive batch</button>` : ''}
            </div>
            ${closed ? '' : `<div class="sim-card" style="padding:0;"><div class="sim-table-wrap"><table class="sim-table pg-table">${TABLE_HEAD}<tbody>${traineeRows(ps)}</tbody></table></div></div>`}
        </section>`; }).join('') : `<div class="sim-card pg-muted">No trainees match these filters.</div>`;
    if (PREVIEW) el.insertAdjacentHTML('afterbegin', `<div class="pg-note">Preview deployment: archiving and restoring are turned off here because previews read the live course data.</div>`);
    renderArchived();
    fitDetails();
}

// ---------- archived batches ----------
function archivedList() {
    const d = P.data || {}, byBatch = {};
    (d.archivedBatches || []).forEach(a => { byBatch[a.batch] = { batch: a.batch, count: a.count, archivedAt: a.archivedAt, snapshot: true, driveUrl: a.driveUrl }; });
    // Batches archived in the course itself (no snapshot here): every trainee in them archived.
    const all = (d.trainees || []), batches = [...new Set(all.map(t => t.batch || ''))];
    batches.forEach(b => { const ts = all.filter(t => (t.batch || '') === b);
        if (b && ts.length && ts.every(t => t.status === 'Archived') && !byBatch[b]) byBatch[b] = { batch: b, count: ts.length, archivedAt: null, snapshot: false }; });
    return Object.values(byBatch).sort((a, b) => String(b.archivedAt || '').localeCompare(String(a.archivedAt || '')) || b.batch.localeCompare(a.batch, undefined, { numeric: true }));
}
function renderArchived() {
    const el = document.getElementById('arch'); if (!el) return;
    const list = archivedList();
    if (!list.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<details class="sim-card pg-archived" ${P.archOpen ? 'open' : ''} ontoggle="P.archOpen=this.open">
        <summary>📦 Archived batches <span class="n">${list.length}</span> <span class="pg-muted">— hidden from the lists above; their records are kept</span></summary>
        ${list.map(a => { const key = P.program + '|' + a.batch, snap = P.snaps[key];
            return `<div class="pg-arch-row">
                <div><b>${esc(batchName(a.batch))}</b> <span class="pg-muted">${a.count} trainee${a.count === 1 ? '' : 's'}${a.archivedAt ? ` · archived ${esc(date(a.archivedAt))}` : ' · archived in the course'}</span></div>
                <div class="pg-arch-acts">
                    ${a.snapshot ? `<button onclick="openSnapshot(${esc(JSON.stringify(a.batch))})">${snap && snap.show ? 'Hide' : 'Open'}</button>` : ''}
                    ${a.driveUrl ? `<a class="pg-drive" href="${esc(a.driveUrl)}" target="_blank" rel="noopener"><svg class="tvc-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 7.5A2 2 0 0 1 5 5.5h4l2 2h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>Google Drive ↗</a>`
                        : a.snapshot && P.data.driveConfigured && !PREVIEW ? `<button onclick="saveToDrive(${esc(JSON.stringify(a.batch))})"><svg class="tvc-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M7 19a4.5 4.5 0 0 1-.7-8.95A6 6 0 0 1 17.8 8.6 4.2 4.2 0 0 1 17.5 19z"/></svg>Save to Drive</button>` : ''}
                    ${PREVIEW ? '' : `<button onclick="restoreBatch(${esc(JSON.stringify(a.batch))})">↩ Restore</button>`}
                </div>
                ${snap && snap.show ? `<div class="pg-arch-snap">${snap.loading ? '<span class="pg-muted">Loading…</span>' : snap.error ? `<span class="sim-error">${esc(snap.error)}</span>`
                    : `<div class="sim-table-wrap"><table class="sim-table pg-table">${TABLE_HEAD}<tbody>${traineeRows(snapPeople(snap.trainees))}</tbody></table></div>`}</div>` : ''}
            </div>`; }).join('')}
    </details>`;
}
// Snapshot rows use the same person shape as live rows (their trainer feedback came with the snapshot).
function snapPeople(ts) {
    const saved = P.data; P.data = Object.assign({}, saved, { trainees: ts });
    try { return people().sort((a, b) => a.name.localeCompare(b.name)); } finally { P.data = saved; }
}
async function openSnapshot(batch) {
    const key = P.program + '|' + batch, cur = P.snaps[key];
    if (cur && cur.show) { cur.show = false; renderArchived(); return; }
    if (cur && cur.trainees) { cur.show = true; renderArchived(); return; }
    P.snaps[key] = { show: true, loading: true }; renderArchived();
    try {
        const res = await fetch(`/api/program-progress?program=${encodeURIComponent(P.program)}&archivedBatch=${encodeURIComponent(batch)}`, { credentials: 'include' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || `Couldn’t open the archive (${res.status}).`);
        P.snaps[key] = { show: true, trainees: data.trainees };
    } catch (e) { P.snaps[key] = { show: true, error: e.message }; }
    renderArchived();
}
async function batchAction(action, batch, confirmText) {
    if (!confirm(confirmText)) return;
    try {
        const res = await fetch('/api/program-progress', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, program: P.program, batch }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || `That didn’t work (${res.status}).`);
        delete P.snaps[P.program + '|' + batch];
        const drive = data.drive ? (data.drive.url ? ' Saved to Google Drive.' : ` Not saved to Google Drive: ${data.drive.error} (use “Save to Drive” to retry).`) : '';
        if (typeof showToast === 'function') showToast(`${batchName(batch)}: ${data.count} trainee${data.count === 1 ? '' : 's'} ${action === 'ARCHIVE_BATCH' ? 'archived' : 'restored'}.${drive}`, data.drive && data.drive.error ? 'error' : 'success');
        load(true);
    } catch (e) { alert(e.message); }
}
async function saveToDrive(batch) {
    try {
        const res = await fetch('/api/program-progress', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'SAVE_TO_DRIVE', program: P.program, batch }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || `That didn’t work (${res.status}).`);
        if (typeof showToast === 'function') showToast(`${batchName(batch)} saved to Google Drive.`, 'success');
        load(true);
    } catch (e) { alert(e.message); }
}
function archiveBatch(b) { batchAction('ARCHIVE_BATCH', b, `Archive ${batchName(b)} in ${progLabel(P.program)}? It moves to “Archived batches”, trainees in it are archived in the course too, and its records are kept${P.data.driveConfigured ? ' (and saved to Google Drive)' : ''}. You can open or restore it any time.`); }
function restoreBatch(b) { batchAction('RESTORE_BATCH', b, `Restore ${batchName(b)} in ${progLabel(P.program)}? Its trainees become active again, here and in the course.`); }

// The table scrolls sideways; keep the open trainee's detail in the visible part.
function fitDetails() {
    const wrap = document.getElementById('tbl'); if (!wrap) return;
    wrap.querySelectorAll('.pg-detail-in').forEach(el => { el.style.width = Math.max(260, wrap.clientWidth - 28) + 'px'; });
}
window.addEventListener('resize', fitDetails);

function dayFeedback(t) {
    const days = Object.entries((t.feedback || {}).days || {}).sort((a, b) => Number(a[0]) - Number(b[0]));
    if (!days.length) return '<div class="pg-muted">No trainer feedback yet.</div>';
    const ul = (xs) => xs && xs.length ? `<ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    return days.map(([d, f]) => `<details class="pg-fb"><summary><b>Day ${esc(d)}</b> ${rating(f.rating)}
            <span class="pg-muted">${f.status === 'sent' ? `Sent ${esc(date(f.sentAt))}${f.sentBy ? ' by ' + esc(f.sentBy) : ''} · ${f.readAt ? 'read ' + esc(date(f.readAt)) : 'not read yet'}` : '<b>Draft</b> — not sent to the trainee'}</span></summary>
        <div class="body">${f.summary ? `<p>${esc(f.summary)}</p>` : ''}
            ${f.strengths.length ? `<b>Strengths</b>${ul(f.strengths)}` : ''}${f.areasToBuild.length ? `<b>Areas to build</b>${ul(f.areasToBuild)}` : ''}${f.nextDayFocus.length ? `<b>Next focus</b>${ul(f.nextDayFocus)}` : ''}
            ${f.trainerNote ? `<div class="private"><svg class="tvc-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="4.5" y="10.5" width="15" height="10.5" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/></svg><b>Trainer note</b> (trainee doesn’t see this): ${esc(f.trainerNote)}</div>` : ''}</div></details>`).join('');
}
function tfbCard(f, withName) {
    const r = AREAS.filter(([k]) => f.ratings && f.ratings[k]);
    return `<div class="pg-tfb"><div class="hd">${withName ? `<b>${esc(f.name)}</b>${f.batch ? `<span class="pg-muted">${esc(f.batch)}</span>` : ''}` : ''}
            <span class="pg-prog ${esc(f.program)}">${esc(progLabel(f.program))}</span><span class="pg-muted">${f.dayId ? 'Day ' + f.dayId : 'Program overall'} · ${esc(date(f.at))}</span>
            <span class="pg-st ${f.status === 'new' ? 'Pending' : 'Approved'}">${esc(f.status)}</span></div>
        ${r.length ? `<div class="stars">${r.map(([k, l]) => `<span>${esc(l)} <b>${stars(f.ratings[k])}</b></span>`).join('')}</div>` : ''}
        ${f.good ? `<p><b>Worked well</b><br>${esc(f.good)}</p>` : ''}${f.improve ? `<p><b>Improve</b><br>${esc(f.improve)}</p>` : ''}${f.facilitator ? `<p><b>For the facilitator</b><br>${esc(f.facilitator)}</p>` : ''}</div>`;
}
function detail(p) {
    const d = P.data || {};
    const cal = (t) => { const c = (byPerson(d.calsim, p.key, p.name) || {})[t.program]; if (!c) return '';
        return `<h5><svg class="tvc-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>Calendaring Sims</h5>` + c.weeks.map(w => `<div class="pg-muted"><b>${esc(w.label)}</b> · 🤖 ${w.auto ?? '—'}${w.auto != null ? '%' : ''} · ${w.score != null ? '👤 ' + w.score + '/100' : 'to review'} · ${esc(date(w.at))}${w.comment ? '<br>' + esc(w.comment) : ''}</div>`).join(''); };
    const enr = p.enrollments.map(t => `<div class="pg-enr">
        <h4><span class="pg-prog ${esc(t.program)}">${esc(progLabel(t.program))}</span><span class="pg-st ${esc(t.status)}">${esc(t.status)}</span>
            <span class="pg-muted">${t.batch ? esc(t.batch) + ' · ' : ''}registered ${esc(date(t.registeredAt))} · last active ${esc(ago(t.lastActive))}</span></h4>
        <div class="pg-days">${Object.entries(t.days).map(([d, x]) => { const f = ((t.feedback || {}).days || {})[d];
            return `<div class="pg-day ${x.done ? 'done' : ''}"><b>Day ${d}</b>${x.done ? '✓ done' : 'not yet'}${x.score != null ? ` · KC ${x.score}%` : ''}${x.task != null ? `<br><span class="pg-muted">Task ${x.task}%</span>` : ''}${f ? `<br>${f.status === 'sent' ? rating(f.rating) : '<span class="pg-muted">feedback draft</span>'}` : ''}</div>`; }).join('')}</div>
        <span class="pg-muted">Knowledge Checks ${t.kcAvg ?? '—'}${t.kcAvg != null ? '%' : ''} · Practice ${t.practiceAvg ?? '—'}${t.practiceAvg != null ? '%' : ''} (${t.practiceDone} done, ${t.practiceRuns} run${t.practiceRuns === 1 ? '' : 's'}) · Roleplay ${t.roleplayAvg ?? '—'}${t.roleplayAvg != null ? `% (${t.roleplayRuns}×)` : ''}</span>
        ${cal(t)}<h5>Trainer feedback</h5>${dayFeedback(t)}
        ${p.sent.some(f => f.program === t.program) ? `<h5>Feedback they sent about ${esc(progLabel(t.program))}</h5>${p.sent.filter(f => f.program === t.program).map(f => tfbCard(f, false)).join('')}` : ''}
    </div>`).join('');
    const sim = p.sim ? `<div class="pg-enr"><h4><svg class="tvc-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.4-3.4a6 6 0 0 1-7.9 7.9l-6.6 6.6a2.1 2.1 0 0 1-3-3l6.6-6.6a6 6 0 0 1 7.9-7.9z"/></svg>Portal simulators</h4><span class="pg-muted">${p.sim.runs} run${p.sim.runs === 1 ? '' : 's'} · average ${p.sim.avg ?? '—'}${p.sim.avg != null ? '%' : ''} · last ${esc(ago(p.sim.last))}</span>
        <div class="pg-days">${Object.entries(p.sim.sims).map(([n, c]) => `<div class="pg-day"><b>${esc(n)}</b>${c}×</div>`).join('')}</div></div>` : '';
    const work = p.work ? `<div class="pg-enr"><h4><svg class="tvc-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>Portal activities</h4><span class="pg-muted">${p.work.submitted} submitted · ${p.work.graded} graded${p.work.avgScore != null ? ` · average ${p.work.avgScore}` : ''}</span>
        <ul class="pg-work">${p.work.items.map(w => `<li><b>${esc(w.title)}</b> <span class="pg-muted">${esc(w.status)}${w.score != null ? ' · score ' + w.score : ''} · ${esc(date(w.submittedAt))}</span>${w.feedback ? `<br>${esc(w.feedback)}` : ''}</li>`).join('')}</ul></div>` : '';
    return enr + sim + work;
}
function toggle(k) { P.open[k] = !P.open[k]; renderTable(); }

// ---------- feedback trainees sent ----------
function fbRows() {
    const f = P.fb, q = f.q.trim().toLowerCase();
    return (P.data.traineeFeedback || []).filter(x =>
        x.program === P.program &&
        (!f.day || (f.day === 'overall' ? !x.dayId : String(x.dayId) === f.day)) &&
        (!f.status || x.status === f.status) &&
        inBatch(f.batch, x.batch) &&
        (!q || [x.name, x.batch, x.good, x.improve, x.facilitator].join(' ').toLowerCase().includes(q)));
}
function renderFeedbackPane() {
    const d = P.data, f = P.fb, items = fbRows();
    const maxDays = ((d.programs || []).find(p => p.id === P.program) || {}).days || 0;
    const statuses = [...new Set((d.traineeFeedback || []).map(x => x.status))].sort();
    const areaRows = AREAS.map(([k, l]) => { const v = items.map(x => x.ratings && x.ratings[k]).filter(Boolean);
        return `<tr><td>${esc(l)}</td><td>${v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) + '★' : '—'} <span class="pg-muted">(${v.length})</span></td></tr>`; }).join('');
    document.getElementById('pane').innerHTML = `
        <div class="pg-filters">
            <select onchange="P.fb.day=this.value;render()" aria-label="Day"><option value="">All days</option><option value="overall" ${f.day === 'overall' ? 'selected' : ''}>Program overall</option>${Array.from({ length: maxDays }, (_, i) => `<option value="${i + 1}" ${f.day === String(i + 1) ? 'selected' : ''}>Day ${i + 1}</option>`).join('')}</select>
            <select onchange="P.fb.batch=this.value;render()" aria-label="Batch">${batchOptions(f.batch)}</select>
            <select onchange="P.fb.status=this.value;render()" aria-label="Status"><option value="">All statuses</option>${statuses.map(s => `<option ${f.status === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
            <input type="search" placeholder="Search names and comments…" value="${esc(f.q)}" oninput="P.fb.q=this.value;renderFeedbackList()">
            <button onclick="exportFeedbackCsv()">⬇ CSV</button>
        </div>
        <div class="pg-cards"><div class="sim-card pg-card"><div class="k">Average rating by area</div><table class="pg-areas">${areaRows}</table></div>
            <div class="sim-card pg-card"><div class="k">Responses</div><div class="v">${items.length}</div><div class="s">${items.filter(x => x.anonymous).length} anonymous · ${items.filter(x => x.status === 'new').length} not yet reviewed in the course</div></div></div>
        <div id="fblist"></div>
        <p class="pg-muted">Mark feedback as reviewed in each course’s Admin → Trainee Feedback.</p>`;
    renderFeedbackList();
}
function renderFeedbackList() {
    const el = document.getElementById('fblist'); if (!el) return;
    const items = fbRows();
    if (!items.length) { el.innerHTML = '<div class="sim-card pg-muted">No feedback matches these filters.</div>'; return; }
    // One section per batch (newest first), each with its response count and average stars, so batches are never mixed.
    const groups = {};
    items.forEach(x => { (groups[x.batch || ''] = groups[x.batch || ''] || []).push(x); });
    el.innerHTML = Object.keys(groups).sort((a, b) => String(b).localeCompare(String(a), undefined, { numeric: true })).map(b => {
        const g = groups[b], st = starAvg(g);
        return `<section class="pg-batch"><div class="pg-batch-hd"><b><svg class="tvc-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 7.5A2 2 0 0 1 5 5.5h4l2 2h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>${esc(batchName(b))}</b>
            <span class="pg-muted">${g.length} response${g.length === 1 ? '' : 's'}${st != null ? ` · avg ${(st / 20).toFixed(1)}★` : ''}</span></div>
            ${g.map(x => tfbCard(x, true)).join('')}</section>`;
    }).join('');
}

// ---------- scores by module ----------
// Every score this platform holds for a trainee, in one place, segregated per
// batch and per module. A "module" is one training day of the program — the
// unit the courses themselves score (dayProgress[<day>] in each course's KV,
// which /api/program-progress returns as days[<n>] = {done, score, task}).
// The columns past the modules are the scores that aren't day-shaped: the
// simulators (Email, Calendaring, Docket, Records, E-Filing, graded calls, by
// /api/sim-results) and the portal's own graded activities (submissions).
// Nothing here is a second source of truth — it is the same /api/program-progress
// payload the Trainees tab reads, pivoted module by module.
function moduleCount() {
    const p = (P.data && P.data.programs || []).find(x => x.id === P.program);
    return p ? p.days : 10;
}
// This program's enrollment for one person, with its per-module scores merged
// (a person can hold more than one record in the same program after a re-enrol:
// the later score for a module wins over an empty one).
function moduleRow(p) {
    const en = p.enrollments.filter(t => t.program === P.program);
    const n = moduleCount(), mods = [];
    for (let d = 1; d <= n; d++) {
        const cells = en.map(t => (t.days || {})[d] || (t.days || {})[String(d)]).filter(Boolean);
        mods.push({
            day: d,
            done: cells.some(c => c.done),
            score: avg(cells.map(c => c.score)),
            task: avg(cells.map(c => c.task))
        });
    }
    const scored = mods.filter(m => m.score != null);
    return { person: p, mods, modAvg: avg(mods.map(m => m.score)), modsScored: scored.length,
        modsDone: mods.filter(m => m.done).length, total: n };
}
function moduleRows() { return rows().map(moduleRow).filter(r => r.person.enrollments.some(t => t.program === P.program)); }

function renderScoresPane() {
    document.getElementById('pane').innerHTML = `
        <div class="pg-filters">
            <select onchange="P.status=this.value;render()" aria-label="Status">${[['active', 'Approved'], ['Pending', 'Pending approval'], ['all', 'All statuses']].map(([k, l]) => `<option value="${k}" ${P.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
            <select onchange="P.batch=this.value;render()" aria-label="Batch">${batchOptions(P.batch)}</select>
            <input type="search" placeholder="Search Batch or Trainee Name" value="${esc(P.q)}" oninput="P.q=this.value;renderScoresTable()">
            <button onclick="exportScoresCsv()">⬇ CSV (per batch, per module)</button>
            <button onclick="load(true)">↻ Refresh</button>
        </div>
        <div id="mxtbl"></div>
        <p class="pg-muted" style="margin-top:10px;">One module is one training day of ${esc(progLabel(P.program))}. A cell shows that module's Knowledge Check; a random task score for the same module sits under it. <b>Batch average</b> is the batch's average for that module, counting only the trainees who have a score for it. The last columns are the scores that don't belong to a single module: simulators and the portal's graded activities.</p>`;
    renderScoresTable();
}
const mxCell = (m) => m.score == null && m.task == null
    ? `<span class="pg-muted">${m.done ? '✓' : '—'}</span>`
    : `${m.score == null ? `<span class="pg-muted">—</span>` : score(m.score)}${m.task == null ? '' : `<div class="pg-muted" style="font-size:11px;">task ${m.task}%</div>`}`;
function renderScoresTable() {
    const el = document.getElementById('mxtbl'); if (!el) return;
    const list = moduleRows(), n = moduleCount(), groups = {};
    list.forEach(r => { (groups[batchOf(r.person)] = groups[batchOf(r.person)] || []).push(r); });
    const keys = Object.keys(groups).sort((a, b) => (a === '') - (b === '') || b.localeCompare(a, undefined, { numeric: true }));
    const head = `<thead><tr><th>Trainee</th>${Array.from({ length: n }, (_, i) => `<th title="Module ${i + 1} — day ${i + 1}">M${i + 1}</th>`).join('')}<th>Modules scored</th><th>Module avg</th><th>REALeX</th><th>Portal activities</th></tr></thead>`;
    el.innerHTML = keys.length ? keys.map((b, i) => {
        const rs = groups[b], closed = P.closed['mx:' + b] !== undefined ? !!P.closed['mx:' + b] : (i > 0 && !P.q);
        const batchAvg = Array.from({ length: n }, (_, k) => avg(rs.map(r => r.mods[k].score)));
        return `<section class="pg-batch${i === 0 ? ' latest' : ''}">
            <div class="pg-batch-hd" onclick="P.closed[${esc(JSON.stringify('mx:' + b))}]=${!closed};renderScoresTable()" aria-expanded="${!closed}">
                <span class="pg-caret">${closed ? '▸' : '▾'}</span><b class="pg-batch-pill">${esc(batchName(b))}</b>${i === 0 ? '<span class="pg-latest">Latest batch</span>' : ''}
                <span class="pg-muted">${rs.length} trainee${rs.length === 1 ? '' : 's'} · batch average ${avg(batchAvg) == null ? '—' : avg(batchAvg) + '%'} across ${batchAvg.filter(v => v != null).length} of ${n} modules</span>
            </div>
            ${closed ? '' : `<div class="sim-card" style="padding:0;"><div class="sim-table-wrap"><table class="sim-table pg-table">${head}<tbody>
                ${rs.map(r => `<tr><td class="nm"><b>${esc(r.person.name)}</b></td>
                    ${r.mods.map(m => `<td>${mxCell(m)}</td>`).join('')}
                    <td>${r.modsScored}/${r.total}</td><td>${score(r.modAvg)}</td>
                    <td>${r.person.sim ? `${score(r.person.sim.avg)} <span class="pg-muted">${r.person.sim.runs}×</span>` : '<span class="pg-muted">—</span>'}</td>
                    <td>${r.person.work ? `${score(r.person.work.avgScore)} <span class="pg-muted">${r.person.work.submitted}×</span>` : '<span class="pg-muted">—</span>'}</td></tr>`).join('')}
                <tr class="row"><td class="nm"><b>Batch average</b></td>${batchAvg.map(v => `<td>${score(v)}</td>`).join('')}
                    <td class="pg-muted">—</td><td>${score(avg(batchAvg))}</td>
                    <td>${score(avg(rs.map(r => r.person.sim && r.person.sim.avg)))}</td>
                    <td>${score(avg(rs.map(r => r.person.work && r.person.work.avgScore)))}</td></tr>
            </tbody></table></div></div>`}
        </section>`; }).join('') : `<div class="sim-card pg-muted">No trainees match these filters.</div>`;
}

// ---------- CSV ----------
function download(name, lines) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
}
// A cell a spreadsheet would read as a formula is prefixed with an apostrophe:
// trainee-supplied names reach these exports (program-progress.js), and Excel and
// Sheets execute =, +, -, @ and a leading tab/CR on open.
const csvq = (v) => { const s = String(v == null ? '' : v); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
function exportCsv() {
    const head = ['Name', 'Program', 'Batch', 'Status', 'Days done', 'Days total', 'Knowledge Check avg', 'Practice avg', 'Practice done', 'Random task avg', 'Roleplay avg',
        'Trainer feedback sent', 'Trainer feedback drafts', 'Latest trainer rating', 'Feedback they sent', 'Their avg stars', 'Sim runs', 'Sim avg', 'Portal activities', 'Portal avg', 'Last active', 'Registered'];
    const lines = [head.map(csvq).join(',')];
    rows().forEach(p => p.enrollments.filter(t => t.program === P.program).forEach(t => {
        const fb = t.feedback || {}, sent = p.sent.filter(f => f.program === t.program), st = starAvg(sent);
        const latest = Object.values(fb.days || {}).filter(f => f.status === 'sent').sort((a, b) => String(b.sentAt || '').localeCompare(String(a.sentAt || '')))[0];
        lines.push([p.name, progLabel(t.program), t.batch, t.status, t.daysDone, t.daysTotal, t.kcAvg, t.practiceAvg, t.practiceDone, t.taskAvg, t.roleplayAvg,
            fb.sent || 0, fb.drafts || 0, latest ? latest.rating : '', sent.length, st == null ? '' : (st / 20).toFixed(1),
            p.sim ? p.sim.runs : '', p.sim ? p.sim.avg : '', p.work ? p.work.submitted : '', p.work ? p.work.avgScore : '', t.lastActive, t.registeredAt].map(csvq).join(','));
    }));
    download(`trainee-progress-${P.program}`, lines);
}
// One line per trainee per module, so the sheet can be pivoted per batch and
// per module; the non-module scores (simulators, portal activities) repeat on
// each of that trainee's lines rather than getting a row of their own.
function exportScoresCsv() {
    const head = ['Program', 'Batch', 'Trainee', 'Status', 'Module', 'Knowledge Check %', 'Random task %', 'Module completed',
        'Modules scored', 'Modules completed', 'Module average %', 'Sim avg %', 'Sim runs', 'Portal activity avg %', 'Portal activities submitted'];
    const lines = [head.map(csvq).join(',')];
    moduleRows().forEach(r => {
        const p = r.person;
        r.mods.forEach(m => lines.push([progLabel(P.program), batchName(batchOf(p)), p.name, p.status, 'Module ' + m.day,
            m.score == null ? '' : m.score, m.task == null ? '' : m.task, m.done ? 'Yes' : 'No',
            r.modsScored, r.modsDone, r.modAvg == null ? '' : r.modAvg,
            p.sim && p.sim.avg != null ? p.sim.avg : '', p.sim ? p.sim.runs : '',
            p.work && p.work.avgScore != null ? p.work.avgScore : '', p.work ? p.work.submitted : ''].map(csvq).join(',')));
    });
    download(`scores-by-module-${P.program}`, lines);
}
function exportFeedbackCsv() {
    const head = ['Date', 'Program', 'Name', 'Batch', 'Day', ...AREAS.map(a => a[1]), 'Worked well', 'Improve', 'For facilitator', 'Status'];
    download('trainee-feedback', [head.map(csvq).join(',')].concat(fbRows().map(x =>
        [x.at, progLabel(x.program), x.name, x.batch, x.dayId || 'Overall', ...AREAS.map(([k]) => (x.ratings || {})[k] || ''), x.good, x.improve, x.facilitator, x.status].map(csvq).join(','))));
}

async function load(force) {
    const id = P.program;
    if (!P.data || force !== true) document.getElementById('app').innerHTML = programTabs() + `<div class="sim-card"><div class="sim-loading">Loading trainees…</div></div>`;
    try {
        const res = await fetch('/api/program-progress?program=' + encodeURIComponent(id), { credentials: 'include' });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401 || res.status === 403) { window.location.replace('/admin-login.html'); return; }
        if (!res.ok || !data.success) throw new Error(data.error || `Couldn’t load the records (${res.status}).`);
        if (!(data.programs || []).some(p => p.id === id)) {   // the requested program is gone: switch to the first live one and fetch it
            const first = data.programs && data.programs[0] && data.programs[0].id;
            P.programs = data.programs;
            if (first && first !== id) { P.program = first; load(); }
            return;
        }
        P.programs = data.programs; P.cache[id] = data;   // keyed by the program this request fetched, not the tab selected when the response lands
        if (P.program === id) { P.data = data; render(); }
    } catch (e) {
        document.getElementById('app').innerHTML = `<div class="sim-card"><div class="sim-error">${esc(e.message)}</div></div>`;
    }
}
document.addEventListener('DOMContentLoaded', () => load());
