// 🌐 PayMongo's webhook: PayMongo calls this when a checkout is paid, so the Suite unlocks even if the subscriber closed
// the tab before coming back (functions/api/paymongo.js). No sign-in: the call is trusted only when its Paymongo-Signature
// matches PAYMONGO_WEBHOOK_SECRET, and only for a checkout this portal started. Set it up in SETUP.md (event:
// checkout_session.payment.paid, URL: https://<portal>/api/paymongo-webhook).
import { json } from '../_utils.js';
import { ensureCheckoutTable, paidPayment, recordPaid } from './paymongo.js';

async function hmacHex(secret, text) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
    return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}
function same(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
}

export async function onRequestPost({ request, env }) {
    if (!env.PAYMONGO_WEBHOOK_SECRET) return json({ success: false, error: 'Webhook not set up.' }, 503);
    const raw = await request.text();
    // Paymongo-Signature: t=<timestamp>,te=<test-mode signature>,li=<live-mode signature>
    const parts = Object.fromEntries(String(request.headers.get('Paymongo-Signature') || '').split(',').map((kv) => { const i = kv.indexOf('='); return [kv.slice(0, i).trim(), kv.slice(i + 1).trim()]; }));
    let event; try { event = JSON.parse(raw); } catch (e) { return json({ success: false, error: 'Bad request.' }, 400); }
    const ev = (event && event.data && event.data.attributes) || {};
    const want = ev.livemode ? parts.li : parts.te;
    if (!parts.t || !want || !same(await hmacHex(env.PAYMONGO_WEBHOOK_SECRET, parts.t + '.' + raw), want)) return json({ success: false, error: 'Bad signature.' }, 401);

    if (ev.type !== 'checkout_session.payment.paid') return json({ success: true, ignored: ev.type || '' });
    const session = ev.data || {};
    await ensureCheckoutTable(env.TRAINING_DB);
    const checkout = await env.TRAINING_DB.prepare(`SELECT * FROM paymongo_checkouts WHERE id = ?`).bind(String(session.id || '')).first();
    if (!checkout) return json({ success: true, ignored: 'not a checkout from this portal' });
    const payment = paidPayment(session);
    if (!payment) return json({ success: true, ignored: 'not paid' });
    const recorded = await recordPaid(env, checkout, payment);
    return json({ success: true, recorded });
}
