// 🌐 Pay on the website (functions/api/paymongo.js, functions/api/paymongo-webhook.js), with PayMongo itself faked.
// Checks: off without the key; a subscriber starts a PayMongo checkout for a priced Suite (right amount, PHP, our return
// pages); coming back before paying unlocks nothing; once paid, coming back records a Verified payment and unlocks the
// Suite, once; the webhook needs a valid signature (test vs live), ignores checkouts it didn't start, and never counts a
// payment twice; admins can't start one; the checkout screen and the Financials tab offer it.
// Run: node --no-warnings .github/scripts/paymongo.mjs   (from the repository root)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-'));
const put = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, text); return pathToFileURL(p).href; };
const utilsUrl = put('_utils.mjs', fs.readFileSync('functions/_utils.js', 'utf8'));
const dtUrl = put('_deck-tracks.mjs', fs.readFileSync('functions/_deck-tracks.js', 'utf8'));
const pwUrl = put('_paywall.mjs', fs.readFileSync('functions/_paywall.js', 'utf8').replace("'./_deck-tracks.js'", `'${dtUrl}'`));
const promoUrl = put('_promo.mjs', fs.readFileSync('functions/_promo.js', 'utf8'));
const payUrl = put('payments.mjs', fs.readFileSync('functions/api/payments.js', 'utf8').replace("'../_utils.js'", `'${utilsUrl}'`).replace("'../_paywall.js'", `'${pwUrl}'`).replace("'../_promo.js'", `'${promoUrl}'`));
const pmUrl = put('paymongo.mjs', fs.readFileSync('functions/api/paymongo.js', 'utf8').replace("'../_utils.js'", `'${utilsUrl}'`).replace("'./payments.js'", `'${payUrl}'`).replace("'../_promo.js'", `'${promoUrl}'`));
const hookUrl = put('paymongo-webhook.mjs', fs.readFileSync('functions/api/paymongo-webhook.js', 'utf8').replace("'../_utils.js'", `'${utilsUrl}'`).replace("'./paymongo.js'", `'${pmUrl}'`));
const pay = await import(payUrl), pm = await import(pmUrl), hook = await import(hookUrl), u = await import(utilsUrl);

const sql = new DatabaseSync(':memory:');
sql.exec(`CREATE TABLE users (id TEXT, username TEXT, status TEXT, user_type TEXT);
CREATE TABLE heartbeats (username TEXT PRIMARY KEY, full_name TEXT, batch_id TEXT, user_type TEXT, current_case TEXT, last_seen TEXT);
CREATE TABLE site_state (id INTEGER PRIMARY KEY, locked INTEGER, locked_by_batch TEXT, paused INTEGER);
CREATE TABLE activity_log (actor_username TEXT, actor_batch TEXT, action TEXT, details TEXT);
CREATE TABLE topics (key TEXT PRIMARY KEY, name TEXT, sort_order INTEGER, payment_url TEXT);
CREATE TABLE trainee_topic_access (trainee_username TEXT, topic_key TEXT, status TEXT, requested_at TEXT, decided_at TEXT, decided_by TEXT, PRIMARY KEY (trainee_username, topic_key));
CREATE TABLE suite_access (trainee_username TEXT PRIMARY KEY, status TEXT, requested_at TEXT, decided_at TEXT, decided_by TEXT);
INSERT INTO topics VALUES ('CM TRAINING','Case Management Suite',4,NULL);
INSERT INTO users VALUES ('1','ann','Approved','Trainee'), ('2','bob','Approved','Trainee'), ('3','boss','Approved','Admin');`);
const stmt = (q) => { let a = []; const o = { bind: (...x) => { a = x; return o; }, run: async () => { const r = sql.prepare(q).run(...a); return { meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; }, first: async () => sql.prepare(q).get(...a) || null, all: async () => ({ results: sql.prepare(q).all(...a) }) }; return o; };
const env = { DB: { prepare: stmt }, TRAINING_DB: { prepare: stmt }, SESSION_SECRET: 'test-secret' };

// a fake PayMongo
const sessions = {}; let lastCreate = null, lastAuth = '', n = 0;
globalThis.fetch = async (url, init = {}) => {
    const u2 = new URL(url); lastAuth = (init.headers || {}).Authorization || '';
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (!u2.href.startsWith(pm.PAYMONGO_API)) return reply(404, {});
    if (init.method === 'POST' && u2.pathname === '/v1/checkout_sessions') {
        lastCreate = JSON.parse(init.body);
        const id = 'cs_test_' + (++n);
        sessions[id] = { id, type: 'checkout_session', attributes: { ...lastCreate.data.attributes, checkout_url: 'https://checkout.paymongo.com/' + id, payments: [] } };
        return reply(200, { data: sessions[id] });
    }
    const m = /^\/v1\/checkout_sessions\/(.+)$/.exec(u2.pathname);
    if (init.method === 'GET' && m && sessions[m[1]]) return reply(200, { data: sessions[m[1]] });
    return reply(404, { errors: [{ code: 'resource_not_found', detail: 'No such checkout session.' }] });
};
const markPaid = (id, source = 'gcash') => { const s = sessions[id]; s.attributes.payments = [{ id: 'pay_' + id, type: 'payment', attributes: { amount: s.attributes.line_items[0].amount, currency: 'PHP', status: 'paid', source: { type: source } } }]; };

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };
const S = (username, userType) => ({ username, userType, batchId: 'B1' });
const ann = S('ann', 'Trainee'), bob = S('bob', 'Trainee'), boss = S('boss', 'Admin'), master = S(u.MASTER_USERNAME, 'Admin');
for (const s of [ann, bob, boss, master]) await u.upsertSessionHeartbeat(env.DB, { username: s.username, fullName: s.username, batchId: 'B1', userType: s.userType });
const call = async (mod, file, who, method, body) => {
    const headers = { Origin: 'https://portal.example', 'Content-Type': 'application/json' };
    if (who) headers.Cookie = 'tvc_session=' + await u.createSessionToken({ ...who, fullName: who.username }, env.SESSION_SECRET);
    const request = new Request('https://portal.example/api/' + file, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const res = await (method === 'GET' ? mod.onRequestGet : mod.onRequestPost)({ request, env });
    return { status: res.status, body: await res.json() };
};
const access = (who, key) => (sql.prepare(`SELECT status FROM trainee_topic_access WHERE trainee_username = ? AND topic_key = ?`).get(who, key) || {}).status;
const payments = () => sql.prepare(`SELECT * FROM payments ORDER BY id`).all();

await call(pay, 'payments', master, 'POST', { action: 'SET_PRICE', item: 'topic:CM TRAINING', php: '2,500' });
await call(pay, 'payments', master, 'POST', { action: 'SET_PRICE', item: 'suite', php: '9,999' });

let r = await call(pay, 'payments', ann, 'GET');
check(r.body.settings.online === false, 'without the PayMongo key, Pay online is off');
r = await call(pm, 'paymongo', ann, 'POST', { action: 'START', item: 'topic:CM TRAINING' });
check(r.status === 503, 'and starting one is refused');

env.PAYMONGO_SECRET_KEY = 'sk_test_abc';
r = await call(pay, 'payments', ann, 'GET');
check(r.body.settings.online === true, 'with the key, Pay online is on');
r = await call(pm, 'paymongo', boss, 'POST', { action: 'START', item: 'topic:CM TRAINING' });
check(r.status === 403, 'an admin does not pay');
r = await call(pm, 'paymongo', ann, 'POST', { action: 'START', item: 'topic:NOPE' });
check(r.status === 404, 'an unknown Suite is refused');

r = await call(pm, 'paymongo', ann, 'POST', { action: 'START', item: 'topic:CM TRAINING' });
const a = lastCreate.data.attributes;
check(r.status === 200 && r.body.url === 'https://checkout.paymongo.com/cs_test_1', 'a subscriber gets a PayMongo checkout page');
check(lastAuth === 'Basic ' + Buffer.from('sk_test_abc:').toString('base64'), 'the portal signs in to PayMongo with the secret key');
check(a.line_items[0].amount === 250000 && a.line_items[0].currency === 'PHP' && a.line_items[0].name === 'Case Management Suite', 'for the Suite\'s peso price (₱2,500)');
check(a.success_url === 'https://portal.example/paid.html' && a.cancel_url === 'https://portal.example/programs.html', 'and comes back to this portal');
check(a.payment_method_types.join() === 'gcash,paymaya,card,grab_pay', 'with GCash, Maya, cards and GrabPay');
check(!JSON.stringify(a).includes('Leila'), 'and no personal name');

r = await call(pm, 'paymongo', ann, 'POST', { action: 'CONFIRM' });
check(r.body.paid.length === 0 && r.body.waiting === 1 && !access('ann', 'CM TRAINING') && payments().length === 0, 'coming back before paying unlocks nothing');

markPaid('cs_test_1');
r = await call(pm, 'paymongo', bob, 'POST', { action: 'CONFIRM' });
check(r.body.paid.length === 0 && !access('ann', 'CM TRAINING'), 'someone else coming back does not record ann\'s payment');
r = await call(pm, 'paymongo', ann, 'POST', { action: 'CONFIRM' });
let p = payments();
check(r.body.paid[0] === 'Case Management Suite' && access('ann', 'CM TRAINING') === 'Approved', 'once paid, coming back unlocks the Suite');
check(p.length === 1 && p[0].status === 'Verified' && p[0].amount === 250000 && p[0].method === 'PayMongo · GCash' && p[0].reference === 'pay_cs_test_1', 'and records a Verified PayMongo payment in the ledger');
r = await call(pm, 'paymongo', ann, 'POST', { action: 'CONFIRM' });
check(payments().length === 1 && r.body.waiting === 0, 'coming back again does not count it twice');

// the webhook
const sign = (secret, t, raw) => crypto.createHmac('sha256', secret).update(t + '.' + raw).digest('hex');
const hookCall = async (event, sigFor) => {
    const raw = JSON.stringify(event), t = '1700000000';
    const request = new Request('https://portal.example/api/paymongo-webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Paymongo-Signature': sigFor(raw, t) }, body: raw });
    const res = await hook.onRequestPost({ request, env });
    return { status: res.status, body: await res.json() };
};
const ev = (id, live = false) => ({ data: { id: 'evt_' + id, type: 'event', attributes: { type: 'checkout_session.payment.paid', livemode: live, data: sessions[id] } } });
r = await hookCall(ev('cs_test_1'), () => 't=1700000000,te=x,li=');
check(r.status === 503, 'the webhook is off until its secret is set');
env.PAYMONGO_WEBHOOK_SECRET = 'whsk_test';

await call(pm, 'paymongo', bob, 'POST', { action: 'START', item: 'suite' });
markPaid('cs_test_2', 'card');
r = await hookCall(ev('cs_test_2'), (raw, t) => `t=${t},te=${sign('wrong', t, raw)},li=`);
check(r.status === 401 && !sql.prepare(`SELECT 1 FROM suite_access WHERE trainee_username='bob'`).get(), 'a webhook call with a bad signature is refused');
r = await hookCall(ev('cs_test_2', true), (raw, t) => `t=${t},te=${sign('whsk_test', t, raw)},li=`);
check(r.status === 401, 'a live event must carry the live signature');
r = await hookCall(ev('cs_test_2'), (raw, t) => `t=${t},te=${sign('whsk_test', t, raw)},li=`);
check(r.status === 200 && r.body.recorded === true && (sql.prepare(`SELECT status FROM suite_access WHERE trainee_username='bob'`).get() || {}).status === 'Approved', 'a signed webhook unlocks the Full Suite');
check(payments().some((x) => x.username === 'bob' && x.method === 'PayMongo · Card' && x.status === 'Verified' && x.amount === 999900), 'and records the card payment');
r = await hookCall(ev('cs_test_2'), (raw, t) => `t=${t},te=${sign('whsk_test', t, raw)},li=`);
check(r.body.recorded === false && payments().length === 2, 'a repeated webhook is not counted twice');
r = await call(pm, 'paymongo', bob, 'POST', { action: 'CONFIRM' });
check(payments().length === 2, 'nor when the subscriber also comes back');
sessions.cs_other = { id: 'cs_other', type: 'checkout_session', attributes: { line_items: [{ amount: 100 }], payments: [] } }; markPaid('cs_other');
r = await hookCall(ev('cs_other'), (raw, t) => `t=${t},te=${sign('whsk_test', t, raw)},li=`);
check(r.status === 200 && r.body.ignored && payments().length === 2, 'a checkout this portal did not start is ignored');

r = await call(pay, 'payments', master, 'GET', null);
const led = await (async () => { const request = new Request('https://portal.example/api/payments?view=ledger', { headers: { Cookie: 'tvc_session=' + await u.createSessionToken({ ...master, fullName: 'm' }, env.SESSION_SECRET) } }); return (await pay.onRequestGet({ request, env })).json(); })();
check(led.summary.all.PHP === 250000 + 999900, 'online payments count in the Financials revenue');

const co = fs.readFileSync('checkout.js', 'utf8'), fin = fs.readFileSync('finance-admin.js', 'utf8'), paid = fs.readFileSync('paid.html', 'utf8');
check(/'online'/.test(co) && /\/api\/paymongo/.test(co) && /action: 'START'/.test(co), 'checkout offers Pay online');
check(/action: 'CONFIRM'/.test(paid), 'the return page confirms the payment');
check(/PAYMONGO_SECRET_KEY/.test(fin), 'Financials says whether Pay online is on');
check(!/paid\.html/.test(fs.readFileSync('functions/_middleware.js', 'utf8')), 'the return page is not behind a sign-in redirect');

console.log(failed ? `\n${failed} check(s) failed` : '\nPayMongo test passed (online checkout, automatic unlock, signed webhook, no double counting).');
process.exit(failed ? 1 : 0);
