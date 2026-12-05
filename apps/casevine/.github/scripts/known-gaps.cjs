// The old known gaps, closed: the server code on SQLite, then the page in a browser with /api answered by the test.
//
// Checks:
//   - Lock / Unlock is gone: no /api/lock, no lock screen, confirm box or Lock button, and /api/state doesn't
//     report a lock; ⏸ Pause stays;
//   - 🧹 Clear old data is gone: no /api/db-cleanup, no Database Maintenance section or button in Access
//     Control, and no runDbCleanup; ⏸ Pause stays, and the vacuum endpoint and vacuum-d1.yml are still gone;
//   - Trainer Notes: the trainee's dashboard gets their trainer's note and name, and shows it read only (an Admin
//     still writes it);
//   - Saved Call Simulator calls: /api/drill-results?id= gives a call with its scorecard, review and
//     transcript (an Admin any, a trainee only their own), and 🎧 Saved calls → View shows them.
// Usage: node .github/scripts/known-gaps.cjs   (from the repository root; needs `npm i playwright`, Node 22.13+)
const { chromium } = require('playwright');
const { DatabaseSync } = require('node:sqlite');
const http = require('http'); const fs = require('fs'); const path = require('path'); const { pathToFileURL } = require('url');
const ROOT = process.cwd();
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((req, res) => {
    let f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (f.endsWith('/')) f += 'index.html';
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
function d1(db) {
    return { prepare(sql) {
        const make = (args) => ({ bind: (...a) => make(a),
            async run() { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
            async first() { const r = db.prepare(sql).get(...args); return r === undefined ? null : { ...r }; },
            async all() { return { results: db.prepare(sql).all(...args).map(r => ({ ...r })) }; } });
        return make([]);
    } };
}
const failures = []; const fail = (m) => failures.push(m);
const imp = (f) => import(pathToFileURL(path.join(ROOT, f)).href);

(async () => {
    // ---- files that are gone ----
    for (const f of ['functions/api/lock.js', 'functions/api/vacuum-db.js', 'functions/api/db-cleanup.js', '.github/workflows/vacuum-d1.yml']) if (fs.existsSync(path.join(ROOT, f))) fail(`${f} is still there`);

    const utils = await imp('functions/_utils.js');
    const dash = await imp('functions/api/trainee-dashboard.js');
    const drills = await imp('functions/api/drill-results.js');
    const state = await imp('functions/api/state.js');
    const sql = new DatabaseSync(':memory:');
    sql.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, first_name TEXT, mi TEXT, last_name TEXT, suffix TEXT, email TEXT, user_type TEXT, batch_id TEXT, username TEXT UNIQUE, password TEXT, status TEXT, training_start_date TEXT, created_at TEXT DEFAULT (datetime('now')));
        CREATE TABLE heartbeats (username TEXT PRIMARY KEY, full_name TEXT, batch_id TEXT, user_type TEXT, current_case TEXT, last_seen TEXT);
        CREATE TABLE activity_log (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_username TEXT, actor_batch TEXT, action TEXT, details TEXT, created_at TEXT DEFAULT (datetime('now')));
        CREATE TABLE site_state (id INTEGER PRIMARY KEY, paused INTEGER, locked INTEGER, locked_by_batch TEXT);
        CREATE TABLE cases (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT, batch_id TEXT, case_id TEXT, client_name TEXT, phase TEXT, med_total TEXT, reason TEXT, updated_at TEXT);
        CREATE TABLE case_id_counter (id INTEGER PRIMARY KEY, value INTEGER NOT NULL); INSERT INTO case_id_counter (id, value) VALUES (1, 0);
        INSERT INTO site_state VALUES (1, 0, 1, 'B300926');
        CREATE TABLE announcements (id INTEGER PRIMARY KEY, text TEXT);
        CREATE TABLE alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT, bg_color TEXT, image TEXT, duration_seconds INTEGER, start_at TEXT, stopped INTEGER DEFAULT 0);
        CREATE TABLE pings (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT, target TEXT, by TEXT, fired_at TEXT);
        CREATE TABLE live_screen (username TEXT PRIMARY KEY, screen_id TEXT, enc TEXT, data TEXT, view_json TEXT, too_big INTEGER DEFAULT 0, screen_at TEXT, seen_at TEXT, old_page_at TEXT);
        CREATE TABLE live_view (username TEXT PRIMARY KEY, where_json TEXT, trail_json TEXT, snapshot_json TEXT, snapshot_at TEXT, watched_until INTEGER DEFAULT 0, watched_by TEXT, updated_at TEXT);
        CREATE TABLE guest_login_rate (ip TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL);
        CREATE TABLE live_call_log (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, call_id TEXT, model TEXT, key_slot TEXT, failed INTEGER NOT NULL DEFAULT 0, ended_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
        CREATE TABLE case_reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, case_repository_id INTEGER, trainee_username TEXT, case_id TEXT, client_name TEXT, training_day INTEGER,
            automated_findings TEXT, changed_sections TEXT, ai_review TEXT, ai_review_status TEXT, ai_reviewed_at TEXT, trainer_comment TEXT, trainer_username TEXT, comment_updated_at TEXT, created_at TEXT DEFAULT (datetime('now')));`);
    const addUser = (first, last, type, username) => sql.prepare(`INSERT INTO users (first_name, last_name, user_type, batch_id, username, password, status) VALUES (?, ?, ?, 'B300926', ?, 'disabled:x', 'Approved')`).run(first, last, type, username);
    addUser('TVC', 'Admin', 'Admin', 'MASTERLEI'); addUser('Maria', 'Lopez', 'Admin', 'trainer-maria-lopez'); addUser('Tia', 'Trainee', 'Trainee', 'tia'); addUser('Bo', 'Other', 'Trainee', 'bo');
    const env = { DB: d1(sql), SESSION_SECRET: 'ci-secret', MASTER_ADMIN_PASSWORD: 'ci-master-pass', PORTAL_ONLY: 'off' };
    const tok = async (username, userType) => {
        sql.prepare(`INSERT OR REPLACE INTO heartbeats (username, user_type, last_seen) VALUES (?, ?, datetime('now'))`).run(username, userType);
        return 'tvc_session=' + await utils.createSessionToken({ username, userType, batchId: 'B300926', fullName: username }, env.SESSION_SECRET);
    };
    const cookies = { master: await tok('MASTERLEI', 'Admin'), maria: await tok('trainer-maria-lopez', 'Admin'), tia: await tok('tia', 'Trainee'), bo: await tok('bo', 'Trainee') };
    const req = (url, who, init = {}) => new Request('http://x' + url, { ...init, headers: { ...(init.headers || {}), Cookie: cookies[who] } });

    // ---- no lock in the site state ----
    const st = await (await state.onRequestGet({ request: req('/api/state', 'tia'), env })).json();
    if ('locked' in st || 'lockedBy' in st) fail(`/api/state still reports a lock: ${JSON.stringify(st)}`);
    // and a lock left set in the database (nothing can clear it any more) no longer refuses trainees anywhere
    for (const [path, method] of [['functions/api/cases.js', 'Get'], ['functions/api/cases.js', 'Post'], ['functions/api/case-id.js', 'Post']]) {
        const mod = await imp(path);
        const res = await mod['onRequest' + method]({ request: req('/api/x', 'tia', method === 'Post' ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' } : {}), env }).catch(e => ({ status: 500, json: async () => ({ error: e.message }) }));
        const body = await res.json().catch(() => ({}));
        if (res.status === 403 && /locked/i.test(body.error || '')) fail(`${path} (${method}) still refuses trainees because of the old site lock`);
    }

    // ---- 🧹 Clear old data is gone: nothing clears rows on demand any more ----
    const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
    sql.prepare('INSERT INTO pings (text, target, by, fired_at) VALUES (?, ?, ?, ?)').run('old', '__all__', 'A', ago(10));
    sql.prepare(`INSERT INTO heartbeats (username, user_type, last_seen) VALUES ('gone', 'Trainee', datetime('now', '-40 days'))`).run();
    sql.prepare(`INSERT INTO live_call_log (username, created_at) VALUES ('tia', datetime('now', '-100 days'))`).run();
    sql.prepare(`INSERT INTO alerts (text, start_at, stopped) VALUES ('old stopped', ?, 1)`).run(ago(40));
    const kept = (t) => sql.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
    if (!kept('pings') || !kept('live_call_log') || !kept('alerts')) fail('old rows went somewhere: nothing in the CMS should delete them now');
    if (!sql.prepare(`SELECT 1 FROM heartbeats WHERE username = 'gone'`).get()) fail('a stale online status was cleared, but nothing should clear it now');

    // ---- Trainer Notes: the trainee reads them ----
    sql.prepare(`INSERT INTO case_reviews (trainee_username, case_id, client_name, training_day, automated_findings, changed_sections, trainer_comment, trainer_username, comment_updated_at)
        VALUES ('tia', 'MVA-0005', 'Ann Saved', 2, '[]', '[]', 'Add the adjuster''s phone number next time.', 'trainer-maria-lopez', datetime('now'))`).run();
    const dt = await (await dash.onRequestGet({ request: req('/api/trainee-dashboard', 'tia'), env })).json();
    const e0 = (dt.entries || [])[0] || {};
    if (e0.trainerComment !== 'Add the adjuster\'s phone number next time.' || e0.trainerName !== 'Maria Lopez') fail(`the trainee doesn't get their trainer's note and name: ${JSON.stringify(e0)}`);
    r = await dash.onRequestGet({ request: req('/api/trainee-dashboard?username=tia', 'bo'), env });
    if (r.status !== 403) fail(`another trainee could read a trainee's dashboard (${r.status})`);

    // ---- saved Call Simulator calls ----
    const detail = { mock: 'MC-01', mode: 'practice', score: 82, points: 41, outOf: 50, secs: 95, find: true, items: [{ k: 'intro', s: 5, n: 'Firm and name given.' }, { k: 'auth', s: 3, n: 'No DOB.' }],
        review: { verdict: 'Friendly and clear.', strengths: ['Good greeting'], improve: ['Ask for the DOB'], betterLine: 'May I have your date of birth?' }, note: 'Callback at 3 pm', transcript: 'Caller: Hi, it\'s Maria Santos.\nReceptionist: Thank you for calling.' };
    r = await drills.onRequestPost({ request: req('/api/drill-results', 'tia', { method: 'POST', body: JSON.stringify({ mode: 'practice', program: 'reception', calls: 1, details: [detail], score: 82, findPct: 100, authPct: 60, actionPct: 80, avgSeconds: 95 }) }), env });
    if (r.status !== 200) fail(`a practice call couldn't be saved (${r.status})`);
    const callId = sql.prepare('SELECT id FROM front_desk_drills').get().id;
    const one = async (who) => { const x = await drills.onRequestGet({ request: req('/api/drill-results?id=' + callId, who), env }); return { status: x.status, data: await x.json() }; };
    let o = await one('tia');
    if (o.status !== 200 || !/Maria Santos/.test(o.data.result.details)) fail(`a trainee couldn't open their own saved call: ${o.status}`);
    o = await one('maria');
    if (o.status !== 200 || !/Thank you for calling/.test(o.data.result.details)) fail(`an Admin couldn't open a trainee's saved call: ${o.status}`);
    o = await one('bo');
    if (o.status !== 404) fail(`another trainee could open a trainee's saved call (${o.status})`);

    // ---- in the browser ----
    await new Promise(res => server.listen(0, res));
    const base = `http://localhost:${server.address().port}/`;
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    const open = async (session, isAdmin) => {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        page.on('pageerror', e => fail(`page error (${session.username}): ${e.message}`));
        page.on('dialog', d => d.accept());
        if (process.env.TAILWIND_JS) await page.route('https://cdn.tailwindcss.com/**', rt => rt.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(process.env.TAILWIND_JS) }));
        await page.route('**/api/**', async route => {
            const u = new URL(route.request().url());
            const j = (x) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
            if (u.pathname === '/api/state') return j({ paused: false, announcement: { text: 'CI' }, alert: { active: false }, ping: null, pings: [] });
            if (u.pathname === '/api/case-repository') return j({ success: true, cases: [] });
            if (u.pathname === '/api/live-call') return j({ success: false, error: 'not set up' });   // (live voice isn't what's tested here)
            if (u.pathname === '/api/trainee-dashboard') return j({ success: true, username: 'tia', entries: [Object.assign({ findings: [], changedSections: [], createdAt: new Date().toISOString() }, { id: 1, caseId: 'MVA-0005', clientName: 'Ann Saved', trainingDay: 2, trainerComment: e0.trainerComment, trainerName: e0.trainerName, commentUpdatedAt: new Date().toISOString() })] });
            if (u.pathname === '/api/drill-results' && u.searchParams.get('id')) return j({ success: true, result: { id: callId, username: 'tia', full_name: 'Tia Trainee', mode: 'practice', score: 82, created_at: '2026-10-03 10:00:00', details: JSON.stringify([detail]) } });
            if (u.pathname === '/api/drill-results') return j({ success: true, isAdmin, results: [{ id: callId, username: 'tia', full_name: 'Tia Trainee', batch_id: 'B300926', mode: 'practice', calls: 1, score: 82, find_pct: 100, auth_pct: 60, action_pct: 80, avg_seconds: 95, created_at: '2026-10-03 10:00:00' }] });
            return j({ success: true });
        });
        await page.addInitScript((s) => { if (window.top === window) sessionStorage.setItem('TVC_SESSION_V1', JSON.stringify(s)); }, session);
        await page.goto(base, { waitUntil: 'load' });
        await page.waitForFunction(() => typeof openTraineeDashboard === 'function' && typeof openFrontDeskDrill === 'function', null, { timeout: 15000 });
        await page.waitForTimeout(800);
        return page;
    };
    // the Master Account: no lock anywhere, and no clear-old-data button either
    const m = await open({ username: 'MASTERLEI', fullName: 'Virtual Circle Admin', batchId: 'B300926', userType: 'Admin' }, true);
    const ui = await m.evaluate(() => { openAdminDashboard();
        return { overlay: !!document.getElementById('lock-overlay'), confirm: !!document.getElementById('lock-confirm-modal'), fns: typeof openLockConfirm + typeof attemptUnlock + typeof confirmLock,
            tabs: [...document.querySelectorAll('.mc-tab')].map(t => t.textContent.trim().replace(/\s*\(.*$/, '')).join('|'),
            cleanup: !!document.getElementById('db-cleanup-btn') || !!document.getElementById('db-maintenance-section') || typeof runDbCleanup !== 'undefined' }; });
    // Master Control is Registrations and Monitoring only (Overview, Users, Case Logs, Broadcast & Ping and Access Control were removed)
    if (ui.overlay || ui.confirm || ui.fns !== 'undefinedundefinedundefined') fail(`Lock / Unlock is still on the page: ${JSON.stringify(ui)}`);
    if (ui.tabs !== 'Registrations|Monitoring' || ui.cleanup) fail(`Master Control should be Registrations and Monitoring only: ${JSON.stringify(ui)}`);
    // Admin: the saved calls list and a call opened
    await m.evaluate(() => { exitMasterControl && exitMasterControl(); openFrontDeskDrill(); fddResults(); }); await m.waitForTimeout(800);   // 📊 Results and saved calls, under the call lines
    const listA = await m.evaluate(() => { const p = document.getElementById('fdd-panel'); return { saved: /Saved calls/.test(p.textContent), name: /Tia Trainee/.test(p.textContent), view: p.querySelectorAll('.fdd-view').length }; });
    if (!listA.saved || !listA.name || listA.view !== 1) fail(`an Admin's Call Simulator has no saved calls list: ${JSON.stringify(listA)}`);
    else { await m.click('#fdd-panel .fdd-view'); await m.waitForTimeout(600); }
    const call = await m.evaluate(() => { const p = document.getElementById('fdd-panel'); const t = p.textContent;
        return { title: /Saved call/.test(t), score: /82\/100/.test(t), transcript: /Thank you for calling/.test(t) && /Maria Santos/.test(t), rubric: p.querySelectorAll('.fdd-rub tr').length, review: /Friendly and clear/.test(t) && /Ask for the DOB/.test(t), note: /Callback at 3 pm/.test(t) }; });
    if (!call.title || !call.score || !call.transcript || call.rubric !== 2 || !call.review || !call.note) fail(`View didn't show the saved call: ${JSON.stringify(call)}`);
    await m.evaluate(() => fddSavedBack()); await m.waitForTimeout(300);
    if (!(await m.evaluate(() => /Saved calls/.test(document.getElementById('fdd-panel').textContent)))) fail('← Back didn\'t return to the results');
    await m.close();
    // a trainee: their own saved calls, and their trainer's note read only
    const t = await open({ username: 'tia', fullName: 'Tia Trainee', batchId: 'B300926', userType: 'Trainee' }, false);
    await t.evaluate(() => { openFrontDeskDrill(); fddResults(); }); await t.waitForTimeout(800);
    const listT = await t.evaluate(() => { const p = document.getElementById('fdd-panel'); return { saved: /Saved calls/.test(p.textContent), view: p.querySelectorAll('.fdd-view').length }; });
    if (!listT.saved || listT.view !== 1) fail(`a trainee's Call Simulator has no saved calls: ${JSON.stringify(listT)}`);
    await t.evaluate(() => { fddClose(); openTraineeDashboard(); }); await t.waitForTimeout(800);
    const note = await t.evaluate(() => { const box = document.getElementById('trainee-dashboard-page'); const t2 = box.textContent;
        return { note: /Note from your trainer/.test(t2) && /adjuster's phone number/.test(t2), by: /Maria Lopez/.test(t2), textarea: box.querySelectorAll('textarea').length, save: /Save Note/.test(t2) }; });
    if (!note.note || !note.by || note.textarea || note.save) fail(`the trainee's dashboard doesn't show the trainer's note read only: ${JSON.stringify(note)}`);
    await t.close();
    await browser.close(); server.close();

    if (failures.length) { console.error('FAILED:\n - ' + failures.join('\n - ')); process.exit(1); }
    console.log('Known gaps test passed (no Lock / Unlock; no 🧹 Clear old data; Trainer Notes for trainees; saved Call Simulator calls).');
})().catch(e => { console.error(e); process.exit(1); });
