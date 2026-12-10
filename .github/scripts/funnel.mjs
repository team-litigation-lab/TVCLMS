// 📈 The sales funnel (functions/api/funnel.js, funnel.js on the pages, start.html, the Financials' 📈 Funnel tab).
// Checks: a signed-out browser's step is accepted; an unknown step, a bad id, an oversized body or another site's post is
// refused; the same browser counts once per step; the table keeps no personal columns and a long or odd source is cut down;
// the admin view is the Master Account's only and does the step-to-step math; "paid" comes from the ledger (Verified with
// money in it, never a free Promo line, a Submitted or a Refunded one) and never from a browser; the offers view is public
// and lists the real Suites and prices; the pages fire their steps.
// Run: node --no-warnings .github/scripts/funnel.mjs   (from the repository root)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'funnel-'));
const put = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, text); return pathToFileURL(p).href; };
const utilsUrl = put('_utils.mjs', fs.readFileSync('functions/_utils.js', 'utf8'));
const fn = await import(put('funnel-api.mjs', fs.readFileSync('functions/api/funnel.js', 'utf8').replace("'../_utils.js'", `'${utilsUrl}'`)));
const u = await import(utilsUrl);

const sql = new DatabaseSync(':memory:');
sql.exec(`CREATE TABLE users (id TEXT, username TEXT, status TEXT, user_type TEXT);
CREATE TABLE heartbeats (username TEXT PRIMARY KEY, full_name TEXT, batch_id TEXT, user_type TEXT, current_case TEXT, last_seen TEXT);
CREATE TABLE site_state (id INTEGER PRIMARY KEY, locked INTEGER, locked_by_batch TEXT, paused INTEGER);
CREATE TABLE topics (key TEXT PRIMARY KEY, name TEXT, sort_order INTEGER, payment_url TEXT);
CREATE TABLE prices (item TEXT PRIMARY KEY, php INTEGER, usd INTEGER, php_was INTEGER, usd_was INTEGER, updated_by TEXT, updated_at TEXT);
CREATE TABLE payments (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, item TEXT NOT NULL, item_label TEXT, currency TEXT NOT NULL, amount INTEGER NOT NULL, method TEXT, reference TEXT, payer_name TEXT, status TEXT NOT NULL DEFAULT 'Submitted', note TEXT, submitted_at TEXT DEFAULT (datetime('now')), decided_at TEXT, decided_by TEXT, promo TEXT);
INSERT INTO topics VALUES ('VA FOUNDATIONS','VA Foundational Suite',0,NULL), ('CM TRAINING','Case Management Suite',4,NULL), ('FLASH CARDS','Flash Cards',0,NULL), ('HANDOUTS','Handouts',19,NULL);
INSERT INTO prices (item, php, php_was) VALUES ('topic:CM TRAINING', 29900, 49900), ('suite', 299900, 499900);
INSERT INTO users VALUES ('1','ann','Approved','Trainee'), ('2','boss','Approved','Admin');`);
const stmt = (q) => { let a = []; const o = { bind: (...x) => { a = x; return o; }, run: async () => { const r = sql.prepare(q).run(...a); return { meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; }, first: async () => sql.prepare(q).get(...a) || null, all: async () => ({ results: sql.prepare(q).all(...a) }) }; return o; };
const env = { DB: { prepare: stmt }, TRAINING_DB: { prepare: stmt }, SESSION_SECRET: 'test-secret' };

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };
const master = { username: u.MASTER_USERNAME, userType: 'Admin', batchId: 'B1' }, ann = { username: 'ann', userType: 'Trainee', batchId: 'B1' }, boss = { username: 'boss', userType: 'Admin', batchId: 'B1' };
for (const s of [master, ann, boss]) await u.upsertSessionHeartbeat(env.DB, { username: s.username, fullName: s.username, batchId: 'B1', userType: s.userType });
const call = async (who, method, body, query = '', headers = {}) => {
    const h = { Origin: 'https://portal.example', 'Content-Type': 'application/json', ...headers };
    if (who) h.Cookie = 'tvc_session=' + await u.createSessionToken({ ...who, fullName: who.username }, env.SESSION_SECRET);
    const request = new Request('https://portal.example/api/funnel' + query, { method, headers: h, body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const res = await (method === 'GET' ? fn.onRequestGet : fn.onRequestPost)({ request, env });
    return { status: res.status, body: await res.json() };
};
const post = (step, sid, src) => call(null, 'POST', { step, sid, src });
const rows = () => sql.prepare(`SELECT * FROM funnel_events`).all();
const sid = (n) => 'browser' + String(n).padStart(8, '0');

// ---------- POST: anonymous steps ----------
let r = await post('landing', sid(1), 'facebook');
check(r.status === 200 && r.body.success, 'a signed-out browser records a step (no sign-in needed)');
check(rows().length === 1 && rows()[0].src === 'facebook' && /^\d{4}-\d\d-\d\d$/.test(rows()[0].day), '… one row: id, step, source and the day');
r = await post('landing', sid(1), 'facebook'); await post('landing', sid(1), 'tiktok');
check(r.status === 200 && rows().length === 1, 'the same browser on the same step counts once (reloads and a new source too)');
r = await post('hacked', sid(1), 'x');
check(r.status === 400 && rows().length === 1, 'an unknown step is refused');
r = await post('paid', sid(1), 'x');
check(r.status === 400, '"paid" cannot be posted by a browser (it comes from the ledger)');
r = await post('start', 'short', 'x');
check(r.status === 400, 'an id that is too short is refused');
r = await post('start', "x'; DROP TABLE funnel_events;--", 'x');
check(r.status === 400 && rows().length === 1, 'an id with odd characters is refused');
r = await call(null, 'POST', JSON.stringify({ step: 'start', sid: sid(2), src: 'a'.repeat(1000) }));
check(r.status === 413, 'an oversized body is refused');
r = await call(null, 'POST', 'not json');
check(r.status === 400, 'a body that is not JSON is refused');
r = await call(null, 'POST', { step: 'start', sid: sid(2), src: 'x' }, '', { Origin: 'https://evil.example' });
check(r.status === 403, 'another site cannot post into the funnel');
r = await call(null, 'POST', { step: 'start', sid: sid(2), src: 'Big <b>Ad</b> Campaign!!! with a very long name that keeps going on' }, '', { 'Content-Type': 'text/plain' });
const s2 = sql.prepare(`SELECT src FROM funnel_events WHERE sid = ?`).get(sid(2));
check(r.status === 200 && s2 && /^[a-z0-9._-]{1,40}$/.test(s2.src) && !/[<>]/.test(s2.src), 'a source is cut to 40 safe characters (a text/plain beacon works too): ' + (s2 && s2.src));
await post('start', sid(3), '');
check(sql.prepare(`SELECT src FROM funnel_events WHERE sid = ?`).get(sid(3)).src === 'direct', 'no source = "direct"');
const cols = sql.prepare(`PRAGMA table_info(funnel_events)`).all().map((c) => c.name);
check(cols.join() === 'sid,step,src,day,created_at' && !cols.some((c) => /name|email|user|ip|agent|phone/i.test(c)), 'no personal columns: ' + cols.join(', '));

// ---------- the admin view ----------
sql.exec(`DELETE FROM funnel_events`);
// 10 browsers land, 6 of them (+4 from ads) take the quiz, 8 finish it, 5 open registration, 4 register, 3 reach the Suites,
// 2 open checkout, 1 submits a payment
const add = (step, from, to, src = 'facebook') => { for (let i = from; i < to; i++) sql.prepare(`INSERT INTO funnel_events (sid, step, src, day) VALUES (?, ?, ?, date('now'))`).run(sid(i), step, src); };
add('landing', 0, 10, 'direct'); add('start', 4, 14); add('quiz_done', 4, 12); add('register_view', 4, 9); add('registered', 4, 8); add('programs_view', 4, 7);
add('checkout_open', 4, 6); add('payment_submitted', 4, 5); add('free_claimed', 6, 7);
sql.prepare(`INSERT INTO funnel_events (sid, step, src, day) VALUES ('oldbrowser0001', 'landing', 'direct', date('now', '-40 days'))`).run();
// the ledger: 2 confirmed paid, 1 confirmed but free (Promo), 1 waiting, 1 refunded, 1 confirmed long ago
sql.exec(`INSERT INTO payments (username, item, currency, amount, method, status, decided_at) VALUES
 ('ann', 'topic:CM TRAINING', 'PHP', 29900, 'GCash', 'Verified', datetime('now')),
 ('bob', 'suite', 'PHP', 299900, 'PayMongo', 'Verified', datetime('now')),
 ('cat', 'topic:VA FOUNDATIONS', 'PHP', 0, 'Promo', 'Verified', datetime('now')),
 ('dan', 'topic:CM TRAINING', 'PHP', 29900, 'GCash', 'Submitted', NULL),
 ('eve', 'topic:CM TRAINING', 'PHP', 29900, 'GCash', 'Refunded', datetime('now')),
 ('fay', 'topic:CM TRAINING', 'PHP', 29900, 'GCash', 'Verified', datetime('now', '-60 days'))`);
r = await call(null, 'GET', null, '?view=admin');
check(r.status === 401, 'signed out: no admin view');
r = await call(ann, 'GET', null, '?view=admin');
check(r.status === 403, 'a trainee cannot see the funnel');
r = await call(boss, 'GET', null, '?view=admin');
check(r.status === 403, 'another admin cannot see it either (Master Account only)');
r = await call(master, 'GET', null, '?view=admin');
check(r.status === 200 && r.body.days === 30, 'the Master Account sees it (30 days by default)');
const st = Object.fromEntries(r.body.steps.map((s) => [s.step, s]));
check(r.body.steps.map((s) => s.step).join() === 'landing,start,quiz_done,register_view,registered,programs_view,checkout_open,payment_submitted,paid', 'the steps in funnel order, ending with paid');
check(st.landing.count === 10 && st.start.count === 10 && st.quiz_done.count === 8 && st.registered.count === 4 && st.payment_submitted.count === 1, 'counts per step (a 40-day-old visit is outside the 30 days)');
check(st.landing.pct === null && st.quiz_done.pct === 80 && st.register_view.pct === 62.5 && st.registered.pct === 80 && st.programs_view.pct === 75 && st.checkout_open.pct === 66.7 && st.payment_submitted.pct === 50,
    'conversion: % of the step before, one decimal (8/10 = 80, 5/8 = 62.5, 2/3 = 66.7)');
check(st.paid.count === 2 && r.body.paid.payers === 2 && r.body.paid.php === 329800, 'paid = confirmed payments with money in them from the ledger (not Promo, Submitted, Refunded, or older than the range)');
check(r.body.visitors === 14, 'visitors: browsers in at the landing page or the quiz, counted once (10 + 10 with 6 in both = 14)');
check(st.paid.pct === 200 && r.body.overall === 14.3, 'paid vs. submitted, and visitor → paid overall (2 / 14 = 14.3%)');
check(r.body.extra.free_claimed === 1, 'free launch claims are counted beside the chain');
const fb = r.body.sources.find((s) => s.src === 'facebook'), dir = r.body.sources.find((s) => s.src === 'direct');
check(fb && fb.visitors === 10 && fb.registered === 4 && fb.submitted === 1 && dir && dir.visitors === 10 && dir.registered === 0, 'top sources: visitors, registered and payments per source');
check(r.body.daily.length === 30 && r.body.daily[29].landing === 10 && r.body.daily[29].start === 10, 'per-day counts, one entry a day, today last');
r = await call(master, 'GET', null, '?view=admin&days=90');
check(r.body.days === 90 && r.body.steps[0].count === 11 && r.body.paid.count === 3 && r.body.daily.length === 90, '90 days takes in the older visit and the older payment');
r = await call(master, 'GET', null, '?view=admin&days=99999');
check(r.body.days === 366, 'the range is capped');
check(JSON.stringify(r.body).indexOf('"ann"') < 0 && JSON.stringify(r.body).indexOf(sid(4)) < 0, 'the admin view names no trainee and no browser id');

// ---------- the public offers view ----------
r = await call(null, 'GET', null, '?view=offers');
check(r.status === 200 && r.body.suites.map((s) => s.key).join() === 'VA FOUNDATIONS,CM TRAINING', 'public offers: the Suites (not Flash Cards / Handouts), in order');
const cm = r.body.suites.find((s) => s.key === 'CM TRAINING');
check(cm.php === 29900 && cm.phpWas === 49900 && cm.item === 'topic:CM TRAINING' && r.body.full.php === 299900 && r.body.full.phpWas === 499900, '… with their list prices and the Full Suite');
check(!('ledger' in r.body) && !('steps' in r.body), '… and nothing else');

// ---------- the pages ----------
const has = (f, t) => fs.readFileSync(f, 'utf8').includes(t);
check(has('index.html', 'data-step="landing"') && has('index.html', 'href="/start.html"'), 'the landing page counts "landing" and links the quiz');
check(has('start.html', 'data-step="start"') && has('start.html', "track('quiz_done')") && has('start.html', '/api/funnel?view=offers') && has('start.html', '/api/promo?public=1') && has('start.html', '/promo.js'), 'start.html: start, quiz_done, the real Suites and the launch promo');
check(has('start.html', '/manifest.webmanifest') && has('start.html', '/pwa.js') && has('start.html', 'apple-touch-icon'), 'start.html has the app head tags');
check(has('registration.html', 'data-step="register_view"') && has('portal.js', "VCFunnel.track('registered')"), 'registration: register_view, and registered after a trainee\'s registration goes through');
check(has('programs.html', '/funnel.js') && has('programs.html', "VCFunnel.track('programs_view')"), 'the Suites page counts programs_view');
check(has('checkout.js', "track('checkout_open')") && has('checkout.js', "track('payment_submitted')") && has('checkout.js', "track('free_claimed')"), 'checkout counts checkout_open, payment_submitted and free_claimed');
check(has('finance-admin.js', "['funnel', '📈 Funnel']") && has('finance-admin.js', '/api/funnel?view=admin'), 'Financials has the 📈 Funnel tab');
const js = fs.readFileSync('funnel.js', 'utf8');
check(!/email|username|fullName/i.test(js.replace(/^\s*\/\/.*$/gm, '')), 'funnel.js sends no personal details');

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll funnel checks passed.');
process.exit(failed ? 1 : 0);
