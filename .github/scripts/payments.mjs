// 💰 Payments and financials (functions/api/payments.js): payment is per Suite (never per lesson); a subscriber pays by GCash,
// bank transfer, Wise or PayPal and sees the accounts masked only; then submits the reference for a priced Suite; the Master
// Account verifies it (the item unlocks), rejects it, or refunds it (locked again); offline payments are recorded as Verified;
// prices and the GCash details are the Master Account's to set; the ledger and summary are the Master Account's only.
// Run: node --no-warnings .github/scripts/payments.mjs   (from the repository root)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pay-'));
const put = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, text); return pathToFileURL(p).href; };
const utilsUrl = put('_utils.mjs', fs.readFileSync('functions/_utils.js', 'utf8'));
const dtUrl = put('_deck-tracks.mjs', fs.readFileSync('functions/_deck-tracks.js', 'utf8'));
const pwUrl = put('_paywall.mjs', fs.readFileSync('functions/_paywall.js', 'utf8').replace("'./_deck-tracks.js'", `'${dtUrl}'`));
const promoUrl = put('_promo.mjs', fs.readFileSync('functions/_promo.js', 'utf8'));
const pw = await import(pwUrl);
const api = await import(put('payments.mjs', fs.readFileSync('functions/api/payments.js', 'utf8').replace("'../_utils.js'", `'${utilsUrl}'`).replace("'../_paywall.js'", `'${pwUrl}'`).replace("'../_promo.js'", `'${promoUrl}'`)));
const u = await import(utilsUrl);
const { DECK_TRACKS } = await import(dtUrl);

const sql = new DatabaseSync(':memory:');
sql.exec(`CREATE TABLE users (id TEXT, username TEXT, status TEXT, user_type TEXT);
CREATE TABLE heartbeats (username TEXT PRIMARY KEY, full_name TEXT, batch_id TEXT, user_type TEXT, current_case TEXT, last_seen TEXT);
CREATE TABLE site_state (id INTEGER PRIMARY KEY, locked INTEGER, locked_by_batch TEXT, paused INTEGER);
CREATE TABLE activity_log (actor_username TEXT, actor_batch TEXT, action TEXT, details TEXT);
CREATE TABLE topics (key TEXT PRIMARY KEY, name TEXT, sort_order INTEGER, payment_url TEXT);
CREATE TABLE trainee_topic_access (trainee_username TEXT, topic_key TEXT, status TEXT, requested_at TEXT, decided_at TEXT, decided_by TEXT, PRIMARY KEY (trainee_username, topic_key));
INSERT INTO topics VALUES ('CM TRAINING','Case Management Suite',4,NULL), ('EA  PA TRAINING-OUTSOURCED MANP','EA / PA Suite',2,NULL);
INSERT INTO users VALUES ('1','ann','Approved','Trainee'), ('2','bob','Approved','Trainee'), ('3','boss','Approved','Admin');`);
const stmt = (q) => { let a = []; const o = { bind: (...x) => { a = x; return o; }, run: async () => { const r = sql.prepare(q).run(...a); return { meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; }, first: async () => sql.prepare(q).get(...a) || null, all: async () => ({ results: sql.prepare(q).all(...a) }) }; return o; };
const env = { DB: { prepare: stmt }, TRAINING_DB: { prepare: stmt }, SESSION_SECRET: 'test-secret' };

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };
const S = (username, userType) => ({ username, userType, batchId: 'B1' });
const ann = S('ann', 'Trainee'), bob = S('bob', 'Trainee'), boss = S('boss', 'Admin'), master = S(u.MASTER_USERNAME, 'Admin');
for (const s of [ann, bob, boss, master]) await u.upsertSessionHeartbeat(env.DB, { username: s.username, fullName: s.username, batchId: 'B1', userType: s.userType });
const call = async (who, method, body, qs = '') => {
    const cookie = 'tvc_session=' + await u.createSessionToken({ ...who, fullName: who.username }, env.SESSION_SECRET);
    const request = new Request('https://portal.example/api/payments' + qs, { method, headers: { Cookie: cookie, Origin: 'https://portal.example', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const res = await (method === 'GET' ? api.onRequestGet : api.onRequestPost)({ request, env });
    return { status: res.status, body: await res.json() };
};
const cm = Object.keys(DECK_TRACKS).filter(s => DECK_TRACKS[s] === 'CM TRAINING');

// settings and prices: the Master Account's
let r = await call(boss, 'POST', { action: 'SET_PRICE', item: 'suite', php: '9999', usd: '199' });
check(r.status === 403, 'an ordinary admin cannot set prices');
r = await call(master, 'POST', { action: 'SET_PRICE', item: 'suite', php: '9,999', usd: '199.50' });
check(r.status === 200 && r.body.php === 999900 && r.body.usd === 19950, 'the Master Account prices the Full Suite (₱9,999 / $199.50)');
await call(master, 'POST', { action: 'SET_PRICE', item: 'topic:CM TRAINING', php: '2500', usd: '49' });
r = await call(master, 'POST', { action: 'SET_PRICE', item: 'lesson:' + cm[0], php: '600' });
check(r.status === 404, 'a single lesson (day) cannot be priced: payment is per Suite');
r = await call(master, 'POST', { action: 'SET_PRICE', item: 'suite', php: 'abc' });
check(r.status === 400, 'a price must be a number');
const QR = 'data:image/png;base64,iVBORw0KGgo=';
r = await call(master, 'POST', { action: 'SET_SETTINGS', gcash: { name: 'Leila Founder', number: '0917 123 4567', qr: QR }, bank: { bank: 'BDO', name: 'Leila Founder', number: '001234567890', qr: QR },
    wise: { name: 'Leila Founder', email: 'leila@wise.example', link: 'https://wise.com/pay/me/leilaf' }, paypal: { email: 'leila@pp.example', link: 'https://paypal.me/leilaf' } });
check(r.status === 200 && r.body.settings.methods.gcash.number === '09171234567' && r.body.settings.methods.bank.number === '001234567890', 'the Master Account sets GCash, bank, Wise and PayPal (and sees them in full)');
r = await call(master, 'POST', { action: 'SET_SETTINGS', gcash: { number: '12345' } });
check(r.status === 400, 'a wrong GCash number is refused');
r = await call(master, 'POST', { action: 'SET_SETTINGS', paypal: { link: 'http://paypal.me/x' } });
check(r.status === 400, 'a payment link must be https');
r = await call(ann, 'GET');
const m = r.body.settings.methods;
check(Object.keys(m).join() === 'gcash,bank,wise,paypal', 'a subscriber sees the four ways to pay');
check(m.gcash.number === '0917 ••• •567' && m.bank.number === '0012 ••• •890', `account numbers are masked (${m.gcash.number}, ${m.bank.number})`);
check(Object.values(m).every((x) => x.name === 'TVC Learning Suite') && r.body.settings.payeeName === 'TVC Learning Suite', 'every account shows as paid to TVC Learning Suite');
check(Object.values(m).every((x) => !('email' in x)), 'no account email reaches a subscriber');
check(!JSON.stringify(r.body).includes('1234567') && !/leila@|Leila|L\*+ F\./.test(JSON.stringify(r.body)), 'the owner\'s name, email and full number never reach a subscriber');
r = await call(master, 'POST', { action: 'SET_SETTINGS', payeeName: '  TVC   Learning Hub ' });
check(r.status === 200 && r.body.settings.payeeName === 'TVC Learning Hub' && r.body.settings.methods.gcash.name === 'Leila Founder', 'the Master Account renames the payee and still sees the real account name');
r = await call(ann, 'GET');
check(r.body.settings.methods.gcash.name === 'TVC Learning Hub', 'subscribers see the new payee name');
r = await call(master, 'POST', { action: 'SET_SETTINGS', payeeName: '' });
r = await call(ann, 'GET');
check(r.body.settings.methods.paypal.name === 'TVC Learning Suite', 'a blank payee name falls back to TVC Learning Suite');
check(r.body.prices.suite.php === 999900 && !r.body.ledger, 'a subscriber sees prices, not the ledger');
r = await call(master, 'POST', { action: 'SET_PRICE', item: 'topic:CM TRAINING', php: '299', phpWas: '499', usd: '49' });
check(r.status === 200 && r.body.php === 29900 && r.body.phpWas === 49900 && r.body.usdWas === null, 'the Master Account sets a discount: ₱299, was ₱499');
r = await call(ann, 'GET');
check(r.body.prices['topic:CM TRAINING'].phpWas === 49900 && r.body.prices['topic:CM TRAINING'].php === 29900, 'subscribers see the original price next to the discounted one');
r = await call(master, 'POST', { action: 'SET_PRICE', item: 'topic:CM TRAINING', php: '299', usd: '49' });
check(r.body.phpWas === 49900, 'saving without an original price keeps it');
r = await call(master, 'POST', { action: 'SET_PRICE', item: 'topic:CM TRAINING', php: '599', usd: '49' });
check(r.body.phpWas === null, 'an original price below the price is not shown as a discount');
r = await call(master, 'POST', { action: 'SET_PRICE', item: 'topic:CM TRAINING', php: '2500', phpWas: '', usd: '49' });
check(r.body.php === 250000 && r.body.phpWas === null, 'clearing the original price ends the discount');
r = await call(ann, 'GET', null, '?view=ledger');
check(r.status === 403, 'a subscriber cannot open the ledger');
r = await call(boss, 'GET', null, '?view=ledger');
check(r.status === 403, 'an ordinary admin cannot open the ledger');

// a subscriber pays
r = await call(ann, 'POST', { action: 'SUBMIT', item: 'lesson:' + cm[0], method: 'GCash', reference: '1009876543210' });
check(r.status === 404, 'a single lesson cannot be bought');
r = await call(ann, 'POST', { action: 'SUBMIT', item: 'topic:CM TRAINING', method: 'Venmo', reference: '1009876543210' });
check(r.status === 400, 'only the payment methods set up are taken');
r = await call(ann, 'POST', { action: 'SUBMIT', item: 'topic:CM TRAINING', method: 'GCash', reference: '12345' });
check(r.status === 400, 'a GCash reference must be 13 digits');
r = await call(ann, 'POST', { action: 'SUBMIT', item: 'topic:EA  PA TRAINING-OUTSOURCED MANP', method: 'GCash', reference: '1009876543219' });
check(r.status === 400, 'a Suite with no price cannot be paid');
r = await call(ann, 'POST', { action: 'SUBMIT', item: 'topic:CM TRAINING', method: 'GCash', reference: '1009 876 543 210', payerName: 'Ann' });
check(r.status === 200 && r.body.status === 'Submitted', 'a subscriber submits a GCash payment for a Suite');
const topicGcash = r.body.id;
check(!(await pw.trackUnlocked(env, ann, 'CM TRAINING')), 'a submitted payment does not unlock anything yet');
r = await call(ann, 'POST', { action: 'SUBMIT', item: 'topic:CM TRAINING', method: 'Bank transfer', reference: 'BDO-998877' });
check(r.status === 409, 'a second payment for the same Suite while one is being confirmed is refused');
r = await call(bob, 'POST', { action: 'SUBMIT', item: 'suite', method: 'GCash', reference: '1009876543210' });
check(r.status === 409, 'a reference number cannot be used twice');
r = await call(bob, 'POST', { action: 'SUBMIT', item: 'suite', method: 'PayPal', reference: 'pp-7788aa' });
check(r.status === 200, 'a subscriber pays the Full Suite in dollars by PayPal');
const suitePay = r.body.id;
r = await call(boss, 'POST', { action: 'VERIFY', id: topicGcash });
check(r.status === 403, 'an ordinary admin cannot verify a payment');

// the Master Account verifies, rejects, refunds
r = await call(master, 'POST', { action: 'VERIFY', id: topicGcash });
check(r.status === 200 && (await Promise.all(cm.map(s => pw.lessonUnlocked(env, ann, s)))).every(Boolean), 'a verified payment opens the whole Suite at once');
check(!(await pw.trackUnlocked(env, ann, 'EA  PA TRAINING-OUTSOURCED MANP')), 'only that Suite');
r = await call(master, 'POST', { action: 'VERIFY', id: topicGcash });
check(r.status === 409, 'a payment cannot be verified twice');
r = await call(master, 'POST', { action: 'REJECT', id: suitePay, note: 'no such transfer' });
check(r.status === 200 && !(await pw.suiteUnlocked(env, bob)), 'a rejected payment unlocks nothing');
r = await call(bob, 'POST', { action: 'SUBMIT', item: 'suite', method: 'Wise', reference: 'PP-7788AA' });
check(r.status === 200, 'after a rejection the subscriber can submit again (the rejected reference is free again)');
r = await call(master, 'POST', { action: 'VERIFY', id: r.body.id });
check(r.status === 200 && await pw.suiteUnlocked(env, bob) && await pw.lessonUnlocked(env, bob, cm[2]), 'a verified Full Suite payment opens everything');
r = await call(master, 'POST', { action: 'REFUND', id: topicGcash, note: 'refund asked' });
check(r.status === 200 && !(await pw.trackUnlocked(env, ann, 'CM TRAINING')) && !(await pw.lessonUnlocked(env, ann, cm[0])), 'a refund locks the Suite again');

// an offline payment
r = await call(master, 'POST', { action: 'RECORD', username: 'bob', item: 'topic:EA  PA TRAINING-OUTSOURCED MANP', currency: 'PHP', amount: '1,500', method: 'Cash', note: 'paid at the office' });
check(r.status === 200, 'the Master Account records a cash payment');

// the ledger and summary
r = await call(master, 'GET', null, '?view=ledger');
const s = r.body.summary;
check(r.status === 200 && r.body.ledger.length === 4, 'the ledger lists every payment, the rejected one too (4)');
check(s.all.PHP === 150000 && s.all.USD === 19950, `revenue: ₱${s.all.PHP / 100} and $${s.all.USD / 100} verified`);
check(s.refunded.PHP === 250000, 'refunds are counted apart (₱2,500)');
check(s.today.PHP === s.all.PHP && s.month.USD === 19950, 'today and this month');
check(s.byKind.suite.USD === 19950 && s.byKind.topic.PHP === 150000, 'revenue by kind: Suite and Full Suite');
check(s.pending === 0, 'nothing pending');
r = await call(ann, 'GET');
check(r.body.mine.length === 1 && r.body.mine[0].status === 'Refunded', 'a subscriber sees their own payments');

console.log(failed ? `\n${failed} failed` : '\nPayments test passed (GCash checkout, Master verification, refunds, offline payments, ledger and summary).');
process.exit(failed ? 1 : 0);
