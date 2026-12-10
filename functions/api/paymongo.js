// 🌐 Pay on the website (PayMongo Checkout): GCash, Maya, cards and GrabPay, in pesos. The subscriber pays on PayMongo's
// secure page, which shows only the business name on the PayMongo account (e.g. TVC Learning Suite). The Suite unlocks by
// itself as soon as the payment is paid: no reference to type, nothing for the Master Account to verify. The payment lands
// in the Financials ledger as Verified (method "PayMongo · GCash" etc., reference = PayMongo's payment id).
//
// Two ways a payment is recorded (whichever comes first; a payment is never counted twice):
//   1. the subscriber comes back to /paid.html, which asks POST { action: 'CONFIRM' }: the portal asks PayMongo itself;
//   2. PayMongo's webhook, /api/paymongo-webhook (functions/api/paymongo-webhook.js), for someone who closes the tab.
//
//   POST /api/paymongo { action: 'START', item }   a subscriber → { success, url } (open it: PayMongo's checkout page)
//   POST /api/paymongo { action: 'CONFIRM' }       a subscriber → { success, paid: [labels], waiting: n }
//
// Secrets (Cloudflare → Workers & Pages → tvclms → Settings → Variables and Secrets):
//   PAYMONGO_SECRET_KEY      sk_test_… while testing, sk_live_… when live (PayMongo dashboard → Developers → API keys)
//   PAYMONGO_WEBHOOK_SECRET  whsk_… (the webhook's secret key, see SETUP.md)
//   PAYMONGO_METHODS         optional variable: the ways to pay, default gcash,paymaya,card,grab_pay
// Without PAYMONGO_SECRET_KEY the online option is hidden and checkout works as before (QR + reference).
import { json, requireSession, logActivity } from '../_utils.js';
import { ensureTables, itemInfo, setAccess, pricesOf } from './payments.js';
import { offerFor, launchState, promoTag, applyPct, onPaid } from '../_promo.js';

export const PAYMONGO_API = 'https://api.paymongo.com/v1';
const SOURCE = { gcash: 'GCash', paymaya: 'Maya', card: 'Card', grab_pay: 'GrabPay', qrph: 'QR Ph', dob: 'Online banking', billease: 'BillEase' };

export async function ensureCheckoutTable(db) {
    await db.prepare(`CREATE TABLE IF NOT EXISTS paymongo_checkouts (id TEXT PRIMARY KEY, username TEXT NOT NULL, item TEXT NOT NULL,
        amount INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'Open', created_at TEXT DEFAULT (datetime('now')), paid_at TEXT, promo TEXT)`).run();
    try { await db.prepare(`ALTER TABLE paymongo_checkouts ADD COLUMN promo TEXT`).run(); } catch (e) { /* already there */ }
}

export async function paymongo(env, method, path, body) {
    const res = await fetch(PAYMONGO_API + path, {
        method, headers: { Authorization: 'Basic ' + btoa(env.PAYMONGO_SECRET_KEY + ':'), 'Content-Type': 'application/json', Accept: 'application/json' },
        body: body ? JSON.stringify(body) : undefined
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
        const e = (out.errors && out.errors[0]) || {};
        throw new Error('PayMongo: ' + (e.detail || e.code || res.status));
    }
    return out;
}

// the paid payment of a checkout session, or null
export function paidPayment(session) {
    const pays = (session && session.attributes && session.attributes.payments) || [];
    return pays.find((p) => p && p.attributes && p.attributes.status === 'paid') || null;
}

// Record a paid checkout once: a Verified payment, and the Suite unlocked. Returns true if this call recorded it.
export async function recordPaid(env, checkout, payment) {
    const db = env.TRAINING_DB;
    await ensureTables(db);
    await ensureCheckoutTable(db);
    const info = await itemInfo(db, checkout.item);
    const a = payment.attributes || {};
    const source = (a.source && a.source.type) || (a.payment_method_used) || '';
    const method = 'PayMongo' + (SOURCE[source] ? ' · ' + SOURCE[source] : '');
    const amount = Number(a.amount) || checkout.amount;
    // one statement, so a webhook and a return visit at the same moment can't both count it
    const r = await db.prepare(`INSERT INTO payments (username, item, item_label, currency, amount, method, reference, status, note, decided_at, decided_by, promo)
        SELECT ?, ?, ?, 'PHP', ?, ?, ?, 'Verified', ?, datetime('now'), 'PayMongo', ? WHERE NOT EXISTS (SELECT 1 FROM payments WHERE reference = ?)`)
        .bind(checkout.username, checkout.item, info ? info.label : checkout.item, amount, method, payment.id, 'Paid online (' + checkout.id + ')', checkout.promo || null, payment.id).run();
    await db.prepare(`UPDATE paymongo_checkouts SET status = 'Paid', paid_at = COALESCE(paid_at, datetime('now')) WHERE id = ?`).bind(checkout.id).run();
    if (!(r && r.meta && r.meta.changes)) return false;
    if (info) await setAccess(db, info, checkout.username, 'Approved', 'PayMongo');
    await onPaid(db, { id: r.meta.last_row_id, username: checkout.username, item: checkout.item, amount, promo: checkout.promo });   // 🎁 functions/_promo.js
    await logActivity(db, checkout.username, null, 'PAYMENT_PAID_ONLINE', { item: checkout.item, amount, method, reference: payment.id });
    return true;
}

export async function onRequestPost({ request, env }) {
    const auth = await requireSession(request, env);
    if (!auth.ok) return auth.response;
    const me = auth.session, db = env.TRAINING_DB;
    if (!env.PAYMONGO_SECRET_KEY) return json({ success: false, error: 'Online payment is not set up yet. Please use GCash or bank transfer.' }, 503);
    let body; try { body = await request.json(); } catch (e) { return json({ success: false, error: 'Bad request.' }, 400); }
    try {
        await ensureTables(db);
        await ensureCheckoutTable(db);

        if (body.action === 'START') {
            if (me.userType !== 'Trainee') return json({ success: false, error: 'Only subscribers pay for Suites.' }, 403);
            const info = await itemInfo(db, body.item);
            if (!info) return json({ success: false, error: 'Payment is per Suite: choose a Suite or the Full Suite.' }, 404);
            const price = (await pricesOf(db))[body.item];
            if (!(price && price.php)) return json({ success: false, error: 'This Suite has no peso price yet. Please contact us.' }, 400);
            // 🎁 their best offer (functions/_promo.js); a free one is claimed on /api/promo, not paid for
            const offer = await offerFor(db, me.username, body.item, await launchState(db));
            if (offer && offer.pct >= 100) return json({ success: false, error: 'This Suite is free for you: claim it instead of paying.' }, 409);
            const amount = applyPct(price.php, offer ? offer.pct : 0), promo = promoTag(offer);
            if (amount < 2000) return json({ success: false, error: 'Online payment needs a price of at least ₱20.' }, 400);
            const origin = new URL(request.url).origin;
            const methods = String(env.PAYMONGO_METHODS || 'gcash,paymaya,card,grab_pay').split(',').map((s) => s.trim()).filter(Boolean);
            const out = await paymongo(env, 'POST', '/checkout_sessions', { data: { attributes: {
                line_items: [{ currency: 'PHP', amount, name: info.label, quantity: 1 }],
                payment_method_types: methods,
                description: 'The Virtual Circle VA Bootcamp: ' + info.label,
                send_email_receipt: false, show_description: true, show_line_items: true,
                success_url: origin + '/paid.html', cancel_url: origin + '/programs.html',
                metadata: { username: me.username, item: body.item }
            } } });
            const id = out && out.data && out.data.id, url = out && out.data && out.data.attributes && out.data.attributes.checkout_url;
            if (!id || !url) throw new Error('PayMongo did not return a checkout page.');
            await db.prepare(`INSERT INTO paymongo_checkouts (id, username, item, amount, promo) VALUES (?, ?, ?, ?, ?)`).bind(id, me.username, body.item, amount, promo).run();
            await logActivity(db, me.username, me.batchId, 'PAYMENT_CHECKOUT_STARTED', { item: body.item, amount, checkout: id });
            return json({ success: true, url });
        }

        if (body.action === 'CONFIRM') {
            const { results } = await db.prepare(`SELECT * FROM paymongo_checkouts WHERE username = ? AND status = 'Open' AND created_at > datetime('now', '-2 days') ORDER BY created_at DESC LIMIT 5`).bind(me.username).all();
            const paid = []; let waiting = 0;
            for (const c of results || []) {
                const s = await paymongo(env, 'GET', '/checkout_sessions/' + encodeURIComponent(c.id));
                const p = paidPayment(s && s.data);
                if (!p) { waiting++; continue; }
                await recordPaid(env, c, p);
                const info = await itemInfo(db, c.item);
                paid.push(info ? info.label : c.item);
            }
            return json({ success: true, paid, waiting });
        }

        return json({ success: false, error: 'Unknown action.' }, 400);
    } catch (e) { return json({ success: false, error: e.message }, 502); }
}
