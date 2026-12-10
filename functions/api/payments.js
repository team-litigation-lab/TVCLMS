import { json, requireSession, logActivity, isMaster } from '../_utils.js';
import { ensurePaywallTables, cleanPaymentUrl } from '../_paywall.js';
import { ensurePromoTables, personalPrices, offerFor, launchState, promoTag, applyPct, onPaid, onRefund } from '../_promo.js';

// 💰 /api/payments: the platform's payments and financials. Payment is per Suite (never per lesson / day): a subscriber pays
// for one Suite or the Full Suite straight to the Master Account: GCash or bank transfer (QR) in pesos, Wise or PayPal in
// dollars, then submits the reference / transaction ID here. The Master Account checks it and presses Verify: the Suite
// unlocks at once and the payment counts in the financials. Subscribers never see the account holder's name or email: every
// account is shown as paid to the payee name (default 'TVC Learning Suite'), with its number masked.
//
// Items: 'suite' (the Full Suite: everything) and 'topic:<KEY>' (one Suite of lessons and its program).
// Amounts are whole centavos / cents. A payment is Submitted → Verified (unlocked) | Rejected; a Verified one can be Refunded
// (locked again). The Master Account can also record a payment taken another way (cash, bank) as Verified.
//
// GET                        → payment methods (masked for subscribers, in full for the Master Account), prices, own payments
//                              (a trainee's prices are their own: after their best 🎁 promo offer, functions/_promo.js; listPrices = before it)
// GET ?view=ledger  (Master) → + every payment and the summary (revenue by currency, today / this month / all time, by kind)
// POST { action }:
//   SUBMIT {item, method: GCash|Bank transfer|Wise|PayPal, reference, payerName}   a subscriber
//   VERIFY {id} | REJECT {id, note} | REFUND {id, note}          Master
//   RECORD {username, item, currency, amount, method, reference, note}   Master (an offline payment, Verified)
//   SET_PRICE {item, php, usd, phpWas, usdWas}  (pesos / dollars; '' clears; *Was = the original price, shown struck
//             through next to a discounted one; left out = unchanged)  Master
//   SET_SETTINGS {gcash: {name, number, qr}, bank: {bank, name, number, qr}, wise: {name, email, link, qr},
//                 paypal: {name, email, link, qr}, payeeName, paymentsNote}     Master
export const DEFAULT_PAYEE = 'TVC Learning Suite';
const CURRENCIES = ['PHP', 'USD'];
const METHODS = ['GCash', 'Bank transfer', 'Wise', 'PayPal', 'PayMongo', 'Cash', 'Promo', 'Other'];
// the ways a subscriber pays at checkout: the currency each takes and the fields it keeps
const PAY = {
    gcash: { method: 'GCash', currency: 'PHP', fields: ['name', 'number', 'qr'] },
    bank: { method: 'Bank transfer', currency: 'PHP', fields: ['bank', 'name', 'number', 'qr'] },
    wise: { method: 'Wise', currency: 'USD', fields: ['name', 'email', 'link', 'qr'] },
    paypal: { method: 'PayPal', currency: 'USD', fields: ['name', 'email', 'link', 'qr'] }
};
const keyOfMethod = (m) => Object.keys(PAY).find((k) => PAY[k].method === m);
const noCache = { 'Cache-Control': 'no-store' };
const QR_MAX = 400000;   // a GCash QR as a data: image, at most ~400 KB

let tablesOk = false;
export async function ensureTables(db) {
    await ensurePaywallTables(db);
    if (tablesOk) return;
    for (const q of [
        `CREATE TABLE IF NOT EXISTS payments (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, item TEXT NOT NULL, item_label TEXT, currency TEXT NOT NULL, amount INTEGER NOT NULL, method TEXT, reference TEXT, payer_name TEXT, status TEXT NOT NULL DEFAULT 'Submitted', note TEXT, submitted_at TEXT DEFAULT (datetime('now')), decided_at TEXT, decided_by TEXT)`,
        `CREATE INDEX IF NOT EXISTS payments_ref ON payments (reference)`,
        `CREATE TABLE IF NOT EXISTS prices (item TEXT PRIMARY KEY, php INTEGER, usd INTEGER, php_was INTEGER, usd_was INTEGER, updated_by TEXT, updated_at TEXT)`,
        `CREATE TABLE IF NOT EXISTS payment_settings (key TEXT PRIMARY KEY, value TEXT, updated_by TEXT, updated_at TEXT)`
    ]) await db.prepare(q).run();
    // (a prices table from before the original-price columns)
    for (const c of ['php_was', 'usd_was']) { try { await db.prepare(`ALTER TABLE prices ADD COLUMN ${c} INTEGER`).run(); } catch (e) { /* already there */ } }
    await ensurePromoTables(db);
    tablesOk = true;
}

// the item a payment is for: its kind, and its name for the ledger ('' = no such item)
export async function itemInfo(db, item) {
    const s = String(item || '');
    if (s === 'suite') return { kind: 'suite', label: 'Full Suite (everything)' };
    if (s.startsWith('topic:')) {
        const key = s.slice(6);
        const t = await db.prepare(`SELECT key, name FROM topics WHERE key = ?`).bind(key).first();
        return t ? { kind: 'topic', key, label: t.name || key } : null;
    }
    return null;
}

// unlock (or lock again) what a payment paid for
export async function setAccess(db, info, username, status, by) {
    if (info.kind === 'suite') return db.prepare(`INSERT INTO suite_access (trainee_username, status, requested_at, decided_at, decided_by) VALUES (?, ?, datetime('now'), datetime('now'), ?)
        ON CONFLICT(trainee_username) DO UPDATE SET status = excluded.status, decided_at = excluded.decided_at, decided_by = excluded.decided_by`).bind(username, status, by).run();
    // a Suite of lessons: its program access (the same row Program Access shows); never over a suspension or a completion
    const row = await db.prepare(`SELECT status FROM trainee_topic_access WHERE trainee_username = ? AND topic_key = ?`).bind(username, info.key).first();
    if (row && (String(row.status).startsWith('Suspended') || (row.status === 'Passed' && status === 'Approved'))) return;
    const st = status === 'Revoked' ? 'Denied' : status;
    return db.prepare(`INSERT INTO trainee_topic_access (trainee_username, topic_key, status, requested_at, decided_at, decided_by) VALUES (?, ?, ?, datetime('now'), datetime('now'), ?)
        ON CONFLICT(trainee_username, topic_key) DO UPDATE SET status = excluded.status, decided_at = excluded.decided_at, decided_by = excluded.decided_by`).bind(username, info.key, st, by).run();
}

// '' clears; null = not a price
function toMinor(v) {
    const t = String(v == null ? '' : v).replace(/[₱$,\s]/g, '');
    if (!t) return '';
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return null;
    return Math.round(parseFloat(t) * 100);
}
// a GCash reference is 13 digits (spaces allowed when typed); a bank, Wise or PayPal reference is 6–40 letters, digits and dashes
function cleanReference(method, v) {
    const t = String(v || '').trim();
    if (method === 'GCash') { const d = t.replace(/\s+/g, ''); return /^\d{13}$/.test(d) ? d : null; }
    const c = t.replace(/\s+/g, '');
    return /^[A-Za-z0-9#-]{6,40}$/.test(c) ? c.toUpperCase() : null;
}
// what a subscriber sees of an account number: GCash's own style, e.g. "0917 ••• •567"
export function maskNumber(v) {
    const d = String(v || '').replace(/\s+/g, '');
    if (!d) return '';
    if (d.length <= 4) return '•'.repeat(d.length);
    return d.slice(0, Math.min(4, d.length - 4)) + ' ••• •' + d.slice(-3);
}

async function settingsOf(db, full) {
    const { results } = await db.prepare(`SELECT key, value FROM payment_settings`).all();
    const m = Object.fromEntries((results || []).map((r) => [r.key, r.value || '']));
    const methods = {}, payeeName = m.payee_name || DEFAULT_PAYEE;
    for (const [k, def] of Object.entries(PAY)) {
        const v = Object.fromEntries(def.fields.map((f) => [f, m[k + '_' + f] || '']));
        const ready = !!(v.qr || v.link || v.number);
        if (full) { methods[k] = { ...v, method: def.method, currency: def.currency, ready }; continue; }
        if (!ready) continue;   // a subscriber sees only the ways set up: paid to the payee name, number masked, no email
        methods[k] = { method: def.method, currency: def.currency, qr: v.qr, link: v.link, bank: v.bank,
            name: payeeName, number: maskNumber(v.number) };
    }
    return { methods, payeeName, paymentsNote: m.payments_note || '' };
}
export async function pricesOf(db) {
    const { results } = await db.prepare(`SELECT * FROM prices`).all();
    // an original price shows only when it is above the price (a discount)
    const was = (now, before) => before && now && before > now ? before : null;
    return Object.fromEntries((results || []).map((r) => [r.item, { php: r.php, usd: r.usd, phpWas: was(r.php, r.php_was), usdWas: was(r.usd, r.usd_was) }]));
}

function summarize(rows) {
    const now = new Date(), today = now.toISOString().slice(0, 10), month = today.slice(0, 7);
    const zero = () => ({ PHP: 0, USD: 0 });
    const s = { all: zero(), month: zero(), today: zero(), refunded: zero(), pending: 0, pendingAmount: zero(), verifiedCount: 0, byKind: { suite: zero(), topic: zero() }, byMonth: {} };
    for (const p of rows) {
        const c = CURRENCIES.includes(p.currency) ? p.currency : 'PHP';
        if (p.status === 'Submitted') { s.pending++; s.pendingAmount[c] += p.amount; continue; }
        if (p.status === 'Refunded') { s.refunded[c] += p.amount; continue; }
        if (p.status !== 'Verified') continue;
        const day = String(p.decided_at || p.submitted_at || '').slice(0, 10);
        s.verifiedCount++; s.all[c] += p.amount;
        if (day.slice(0, 7) === month) s.month[c] += p.amount;
        if (day === today) s.today[c] += p.amount;
        const kind = p.item === 'suite' ? 'suite' : 'topic';
        s.byKind[kind][c] += p.amount;
        const m = day.slice(0, 7) || 'unknown';
        (s.byMonth[m] = s.byMonth[m] || zero())[c] += p.amount;
    }
    return s;
}

export async function onRequestGet({ request, env }) {
    const auth = await requireSession(request, env);
    if (!auth.ok) return auth.response;
    const db = env.TRAINING_DB, me = auth.session;
    try {
        await ensureTables(db);
        const [settings, prices, mine] = await Promise.all([settingsOf(db, isMaster(me)), pricesOf(db),
            db.prepare(`SELECT id, item, item_label, currency, amount, method, reference, status, note, submitted_at, decided_at FROM payments WHERE username = ? ORDER BY id DESC LIMIT 100`).bind(me.username).all()]);
        settings.online = !!env.PAYMONGO_SECRET_KEY;   // 🌐 pay on the website through PayMongo (functions/api/paymongo.js)
        const own = me.userType === 'Trainee' ? await personalPrices(db, me.username, prices) : prices;
        const out = { success: true, master: isMaster(me), settings, prices: own, listPrices: prices, mine: mine.results || [] };
        if (new URL(request.url).searchParams.get('view') === 'ledger') {
            if (!isMaster(me)) return json({ success: false, error: 'The financials are for the Master Account only.' }, 403, noCache);
            const { results } = await db.prepare(`SELECT * FROM payments ORDER BY id DESC LIMIT 5000`).all();
            out.ledger = results || [];
            out.summary = summarize(out.ledger);
        }
        return json(out, 200, noCache);
    } catch (e) { return json({ success: false, error: e.message }, 500, noCache); }
}

export async function onRequestPost({ request, env }) {
    const auth = await requireSession(request, env);
    if (!auth.ok) return auth.response;
    const db = env.TRAINING_DB, me = auth.session;
    let body; try { body = await request.json(); } catch (e) { return json({ success: false, error: 'Invalid request body.' }, 400); }
    const action = String(body.action || '');
    const log = (what, details) => logActivity(db, me.username, me.batchId, what, details);
    try {
        await ensureTables(db);

        if (action === 'SUBMIT') {
            if (me.userType !== 'Trainee') return json({ success: false, error: 'Only subscribers pay for Suites.' }, 403);
            const info = await itemInfo(db, body.item);
            if (!info) return json({ success: false, error: 'Payment is per Suite: choose a Suite or the Full Suite.' }, 404);
            const mk = keyOfMethod(body.method), ways = (await settingsOf(db, true)).methods;
            if (!mk || !ways[mk].ready) return json({ success: false, error: 'Choose one of the payment methods shown.' }, 400);
            const currency = PAY[mk].currency;
            const price = (await pricesOf(db))[body.item];
            const list = price && price[currency.toLowerCase()];
            if (!list) return json({ success: false, error: 'This Suite has no ' + (currency === 'PHP' ? 'peso' : 'dollar') + ' price yet. Please contact us.' }, 400);
            // 🎁 their best offer (functions/_promo.js); a free one is claimed on /api/promo, not paid for
            const offer = await offerFor(db, me.username, body.item, await launchState(db));
            if (offer && offer.pct >= 100) return json({ success: false, error: 'This Suite is free for you: claim it instead of paying.' }, 409);
            const amount = applyPct(list, offer ? offer.pct : 0), promo = promoTag(offer);
            const reference = cleanReference(PAY[mk].method, body.reference);
            if (!reference) return json({ success: false, error: mk === 'gcash' ? 'Type the 13-digit GCash reference number from your receipt.' : 'Type the reference or transaction ID from your receipt.' }, 400);
            const dup = await db.prepare(`SELECT id FROM payments WHERE reference = ? AND status != 'Rejected'`).bind(reference).first();
            if (dup) return json({ success: false, error: 'That reference number was already used. Check your receipt, or contact us.' }, 409);
            const open = await db.prepare(`SELECT id FROM payments WHERE username = ? AND item = ? AND status = 'Submitted'`).bind(me.username, body.item).first();
            if (open) return json({ success: false, error: 'Your payment for this Suite is already being confirmed.' }, 409);
            const payer = String(body.payerName || '').trim().slice(0, 80);
            const r = await db.prepare(`INSERT INTO payments (username, item, item_label, currency, amount, method, reference, payer_name, status, promo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?)`)
                .bind(me.username, body.item, info.label, currency, amount, PAY[mk].method, reference, payer, promo).run();
            await log('PAYMENT_SUBMITTED', { item: body.item, method: PAY[mk].method, currency, amount, reference, promo });
            return json({ success: true, id: r && r.meta && r.meta.last_row_id, status: 'Submitted' });
        }

        if (!isMaster(me)) return json({ success: false, error: 'Only the Master Account manages payments.' }, 403);

        if (action === 'VERIFY' || action === 'REJECT' || action === 'REFUND') {
            const p = await db.prepare(`SELECT * FROM payments WHERE id = ?`).bind(Number(body.id) || 0).first();
            if (!p) return json({ success: false, error: 'No such payment.' }, 404);
            const want = { VERIFY: ['Submitted', 'Rejected'], REJECT: ['Submitted'], REFUND: ['Verified'] }[action];
            if (!want.includes(p.status)) return json({ success: false, error: `A ${p.status} payment can't be ${action === 'VERIFY' ? 'verified' : action === 'REJECT' ? 'rejected' : 'refunded'}.` }, 409);
            const status = { VERIFY: 'Verified', REJECT: 'Rejected', REFUND: 'Refunded' }[action];
            const note = String(body.note || '').trim().slice(0, 300) || null;
            await db.prepare(`UPDATE payments SET status = ?, note = COALESCE(?, note), decided_at = datetime('now'), decided_by = ? WHERE id = ?`).bind(status, note, me.username, p.id).run();
            const info = await itemInfo(db, p.item);
            if (info && action === 'VERIFY') await setAccess(db, info, p.username, 'Approved', me.username);
            if (info && action === 'REFUND') await setAccess(db, info, p.username, 'Revoked', me.username);
            if (action === 'VERIFY') await onPaid(db, p);     // 🎁 its referral counts, its reward is used
            if (action === 'REFUND') await onRefund(db, p);
            await log('PAYMENT_' + status.toUpperCase(), { id: p.id, username: p.username, item: p.item, currency: p.currency, amount: p.amount });
            return json({ success: true, status });
        }

        if (action === 'RECORD') {
            const username = String(body.username || '').trim();
            const user = await env.DB.prepare(`SELECT username FROM users WHERE username = ?`).bind(username).first();
            if (!user) return json({ success: false, error: 'Unknown subscriber.' }, 404);
            const info = await itemInfo(db, body.item);
            if (!info) return json({ success: false, error: 'Unknown item.' }, 404);
            const currency = String(body.currency || '').toUpperCase();
            if (!CURRENCIES.includes(currency)) return json({ success: false, error: 'Choose pesos or dollars.' }, 400);
            const amount = toMinor(body.amount);
            if (!amount) return json({ success: false, error: 'Type the amount paid.' }, 400);
            const method = METHODS.includes(body.method) ? body.method : 'Other';
            const reference = String(body.reference || '').trim().slice(0, 60) || null;
            if (reference && await db.prepare(`SELECT id FROM payments WHERE reference = ? AND status != 'Rejected'`).bind(reference).first())
                return json({ success: false, error: 'That reference number was already used.' }, 409);
            const ins = await db.prepare(`INSERT INTO payments (username, item, item_label, currency, amount, method, reference, status, note, decided_at, decided_by) VALUES (?, ?, ?, ?, ?, ?, ?, 'Verified', ?, datetime('now'), ?)`)
                .bind(username, body.item, info.label, currency, amount, method, reference, String(body.note || '').trim().slice(0, 300) || null, me.username).run();
            await setAccess(db, info, username, 'Approved', me.username);
            await onPaid(db, { id: ins && ins.meta && ins.meta.last_row_id, username, item: body.item, amount, promo: null });   // a referred client paying offline counts too
            await log('PAYMENT_RECORDED', { username, item: body.item, currency, amount, method });
            return json({ success: true });
        }

        if (action === 'SET_PRICE') {
            if (!(await itemInfo(db, body.item))) return json({ success: false, error: 'Unknown item.' }, 404);
            const php = toMinor(body.php), usd = toMinor(body.usd);
            const old = (await db.prepare(`SELECT php_was, usd_was FROM prices WHERE item = ?`).bind(body.item).first()) || {};
            const phpWas = body.phpWas === undefined ? (old.php_was || '') : toMinor(body.phpWas), usdWas = body.usdWas === undefined ? (old.usd_was || '') : toMinor(body.usdWas);
            if (php === null || usd === null || phpWas === null || usdWas === null) return json({ success: false, error: 'A price is a number, like 1500 or 29.99.' }, 400);
            if (php === '' && usd === '') await db.prepare(`DELETE FROM prices WHERE item = ?`).bind(body.item).run();
            else await db.prepare(`INSERT INTO prices (item, php, usd, php_was, usd_was, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
                ON CONFLICT(item) DO UPDATE SET php = excluded.php, usd = excluded.usd, php_was = excluded.php_was, usd_was = excluded.usd_was, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
                .bind(body.item, php || null, usd || null, phpWas || null, usdWas || null, me.username).run();
            await log('PRICE_SET', { item: body.item, php, usd, phpWas, usdWas });
            const p = (await pricesOf(db))[body.item] || { php: null, usd: null, phpWas: null, usdWas: null };
            return json({ success: true, ...p });
        }

        if (action === 'SET_SETTINGS') {
            const rows = [];
            for (const [k, def] of Object.entries(PAY)) {
                const v = body[k];
                if (!v || typeof v !== 'object') continue;
                for (const f of def.fields) {
                    if (v[f] === undefined) continue;
                    let val = String(v[f] == null ? '' : v[f]).trim();
                    if (f === 'name' || f === 'bank') val = val.slice(0, 80);
                    if (f === 'number') {
                        val = val.replace(/[\s-]/g, '');
                        if (val && k === 'gcash' && !/^(\+?63|0)9\d{9}$/.test(val)) return json({ success: false, error: 'A GCash number looks like 09XX XXX XXXX.' }, 400);
                        if (val && k === 'bank' && !/^\d{6,20}$/.test(val)) return json({ success: false, error: 'A bank account number is 6 to 20 digits.' }, 400);
                    }
                    if (f === 'email' && val && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val)) return json({ success: false, error: 'That email address does not look right.' }, 400);
                    if (f === 'link') { val = cleanPaymentUrl(val); if (val === null) return json({ success: false, error: 'A payment link must be a full https:// address.' }, 400); }
                    if (f === 'qr' && val && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(val) || val.length > QR_MAX)) return json({ success: false, error: 'A QR must be a PNG, JPG or WebP image under 300 KB.' }, 400);
                    rows.push([k + '_' + f, val]);
                }
            }
            if (body.payeeName !== undefined) rows.push(['payee_name', String(body.payeeName || '').trim().replace(/\s+/g, ' ').slice(0, 80)]);
            if (body.paymentsNote !== undefined) rows.push(['payments_note', String(body.paymentsNote || '').trim().slice(0, 300)]);
            for (const [key, val] of rows) await db.prepare(`INSERT INTO payment_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, datetime('now'))
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`).bind(key, val, me.username).run();
            await log('PAYMENT_SETTINGS_SET', { changed: rows.map(([k]) => k) });
            return json({ success: true, settings: await settingsOf(db, true) });
        }

        return json({ success: false, error: 'Unknown action.' }, 400);
    } catch (e) { return json({ success: false, error: e.message }, 500); }
}
