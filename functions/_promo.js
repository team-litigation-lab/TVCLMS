// 🎁 The launch promo and the referral ecosystem (shared by functions/api/payments.js, paymongo.js and promo.js).
//
//   🚀 Launch: when the Master Account switches it on (Finance → Promo), the first PROMO_SLOTS trainees (default 50) to claim it
//      within PROMO_DAYS (default 5) get the VA Foundations Suite free. It ends after the days or the slots, whichever is first.
//   🤝 Referrals: a trainee's referral link (/?ref=CODE) unlocks only once they have a confirmed payment (a paid Suite the Master
//      Account verified, or paid online; a free launch or reward Suite doesn't count). Until then they have no link and earn nothing. Someone who joins through it gets 50% off their first Suite
//      (a single Suite or the Full Suite). When they pay, it counts for the one who referred them:
//        2 paying referrals → 50% off their next Suite;  5 → their next Suite free;  then every 5 more → another free Suite.
//      Rewards are for a single Suite (not the Full Suite). One offer per purchase: the best one applies (free > 50%).
//
// Tables (TRAINING_DB, made on first use): promo_claims, referral_codes, referrals, referral_rewards; payments.promo (which offer a
// payment used: 'friend' | 'reward:<id>' | 'launch'); paymongo_checkouts.promo. Settings in payment_settings: promo_start (ISO time,
// '' = off), promo_slots, promo_days.
export const LAUNCH_ITEM = 'topic:VA FOUNDATIONS';
export const FRIEND_PCT = 50;
export const HALF_AT = 2, FREE_AT = 5;
const DEF_SLOTS = 50, DEF_DAYS = 5;

let ok = false;
export async function ensurePromoTables(db) {
    if (ok) return;
    for (const q of [
        `CREATE TABLE IF NOT EXISTS promo_claims (username TEXT PRIMARY KEY, item TEXT NOT NULL, claimed_at TEXT DEFAULT (datetime('now')))`,
        `CREATE TABLE IF NOT EXISTS referral_codes (username TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, created_at TEXT DEFAULT (datetime('now')))`,
        `CREATE TABLE IF NOT EXISTS referrals (referred TEXT PRIMARY KEY, referrer TEXT NOT NULL, joined_at TEXT DEFAULT (datetime('now')), paid_at TEXT, payment_id INTEGER)`,
        `CREATE INDEX IF NOT EXISTS referrals_by ON referrals (referrer)`,
        `CREATE TABLE IF NOT EXISTS referral_rewards (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, kind TEXT NOT NULL, reason TEXT NOT NULL,
            earned_at TEXT DEFAULT (datetime('now')), used_at TEXT, used_payment_id INTEGER, used_item TEXT, UNIQUE (username, reason))`
    ]) await db.prepare(q).run();
    for (const [t, c] of [['payments', 'promo'], ['paymongo_checkouts', 'promo']]) {
        try { await db.prepare(`ALTER TABLE ${t} ADD COLUMN ${c} TEXT`).run(); } catch (e) { /* already there, or the table isn't made yet */ }
    }
    ok = true;
}

const setting = async (db, key) => { const r = await db.prepare(`SELECT value FROM payment_settings WHERE key = ?`).bind(key).first(); return r ? r.value || '' : ''; };

// 🚀 the launch window: on, when it ends, how many slots are left
export async function launchState(db) {
    const start = await setting(db, 'promo_start');
    const slots = Math.max(0, parseInt(await setting(db, 'promo_slots'), 10) || DEF_SLOTS);
    const days = Math.max(1, parseInt(await setting(db, 'promo_days'), 10) || DEF_DAYS);
    const t = Date.parse(start), endsAt = Number.isFinite(t) ? new Date(t + days * 86400000).toISOString() : null;
    const c = await db.prepare(`SELECT COUNT(*) AS n FROM promo_claims WHERE item = ?`).bind(LAUNCH_ITEM).first();
    const claimed = (c && c.n) || 0, left = Math.max(0, slots - claimed);
    const on = !!endsAt && Date.now() < Date.parse(endsAt) && left > 0;
    return { on, started: !!endsAt, startAt: endsAt ? start : null, endsAt, slots, days, claimed, left, item: LAUNCH_ITEM };
}

// 🔒 a paying client: at least one confirmed payment with money in it (free Promo Suites don't count)
export async function isPaying(db, username) {
    return !!(await db.prepare(`SELECT 1 FROM payments WHERE username = ? AND status = 'Verified' AND amount > 0 AND method <> 'Promo' LIMIT 1`).bind(username).first());
}

// 🤝 my referral code (made the first time it is asked for): 6 letters and digits, no look-alikes
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export async function codeOf(db, username) {
    const r = await db.prepare(`SELECT code FROM referral_codes WHERE username = ?`).bind(username).first();
    if (r) return r.code;
    for (let i = 0; i < 8; i++) {
        const b = crypto.getRandomValues(new Uint8Array(6)), code = Array.from(b, (x) => ALPHA[x % ALPHA.length]).join('');
        try { await db.prepare(`INSERT INTO referral_codes (username, code) VALUES (?, ?)`).bind(username, code).run(); return code; } catch (e) { /* taken: try another */ }
    }
    throw new Error('Could not make a referral code. Try again.');
}
export const cleanCode = (v) => { const s = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-Z0-9]{6}$/.test(s) ? s : ''; };

// The offer a trainee has on an item right now (null = none): { kind: 'launch' | 'reward' | 'friend', pct, rewardId?, label }.
// `prior`: whether they have a payment already (a friend's 50% is for their first Suite only).
export async function offerFor(db, username, item, launch) {
    const topic = String(item || '').startsWith('topic:');
    if (item === LAUNCH_ITEM && launch && launch.on) {
        const mine = await db.prepare(`SELECT 1 FROM promo_claims WHERE username = ?`).bind(username).first();
        if (!mine) return { kind: 'launch', pct: 100, label: 'Launch promo: free' };
    }
    if (topic) {
        // a reward not used yet, and not already on a payment waiting to be confirmed
        const rw = await db.prepare(`SELECT id, kind FROM referral_rewards r WHERE username = ? AND used_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.username = r.username AND p.status = 'Submitted' AND p.promo = 'reward:' || r.id)
            ORDER BY CASE kind WHEN 'free' THEN 0 ELSE 1 END, id LIMIT 1`).bind(username).first();
        if (rw) return { kind: 'reward', pct: rw.kind === 'free' ? 100 : 50, rewardId: rw.id, label: rw.kind === 'free' ? 'Referral reward: free' : 'Referral reward: 50% off' };
    }
    const ref = await db.prepare(`SELECT referrer FROM referrals WHERE referred = ? AND paid_at IS NULL`).bind(username).first();
    if (ref) {
        const paid = await db.prepare(`SELECT 1 FROM payments WHERE username = ? AND (status = 'Verified' AND amount > 0 OR status = 'Submitted' AND promo = 'friend')`).bind(username).first();
        if (!paid) return { kind: 'friend', pct: FRIEND_PCT, label: 'Referral: 50% off your first Suite' };
    }
    return null;
}
export const promoTag = (o) => !o ? null : o.kind === 'reward' ? 'reward:' + o.rewardId : o.kind;
// an amount after the offer (whole centavos / cents)
export const applyPct = (minor, pct) => minor ? Math.round(minor * (100 - (pct || 0)) / 100) : minor;

// The prices one trainee sees and pays: each item's price after their best offer; the list price shows struck through.
export async function personalPrices(db, username, prices) {
    const launch = await launchState(db), out = {};
    for (const [item, p] of Object.entries(prices || {})) {
        const o = await offerFor(db, username, item, launch);
        if (!o) { out[item] = p; continue; }
        out[item] = { ...p, php: applyPct(p.php, o.pct), usd: applyPct(p.usd, o.pct), phpWas: p.phpWas || p.php, usdWas: p.usdWas || p.usd,
            promo: { kind: o.kind, pct: o.pct, label: o.label }, free: o.pct >= 100 };
    }
    // the launch Suite is free during the launch even with no price set
    if (!out[LAUNCH_ITEM] && launch.on) { const o = await offerFor(db, username, LAUNCH_ITEM, launch); if (o) out[LAUNCH_ITEM] = { php: 0, usd: 0, promo: { kind: o.kind, pct: 100, label: o.label }, free: true }; }
    return out;
}

// A payment was verified (by the Master Account, or paid online): use its reward, count the referral, award the referrer.
export async function onPaid(db, payment) {
    await ensurePromoTables(db);
    const tag = String(payment.promo || '');
    if (tag.startsWith('reward:')) await db.prepare(`UPDATE referral_rewards SET used_at = datetime('now'), used_payment_id = ?, used_item = ? WHERE id = ? AND used_at IS NULL`)
        .bind(payment.id || null, payment.item, Number(tag.slice(7)) || 0).run();
    if (!(payment.amount > 0)) return;   // only paying clients count
    await award(db, payment.username);   // their own link is unlocked now: anything their paying referrals earned comes due
    const ref = await db.prepare(`SELECT referrer FROM referrals WHERE referred = ? AND paid_at IS NULL`).bind(payment.username).first();
    if (!ref) return;
    await db.prepare(`UPDATE referrals SET paid_at = datetime('now'), payment_id = ? WHERE referred = ? AND paid_at IS NULL`).bind(payment.id || null, payment.username).run();
    await award(db, ref.referrer);
}
// the rewards a referrer has earned for their paying referrals (each milestone once; only while the referrer is a paying client)
export async function award(db, referrer) {
    if (!(await isPaying(db, referrer))) return 0;
    const c = await db.prepare(`SELECT COUNT(*) AS n FROM referrals WHERE referrer = ? AND paid_at IS NOT NULL`).bind(referrer).first(), n = (c && c.n) || 0;
    const due = [];
    if (n >= HALF_AT) due.push(['half', 'paid:' + HALF_AT]);
    for (let m = FREE_AT; m <= n; m += FREE_AT) due.push(['free', 'paid:' + m]);
    for (const [kind, reason] of due) await db.prepare(`INSERT OR IGNORE INTO referral_rewards (username, kind, reason) VALUES (?, ?, ?)`).bind(referrer, kind, reason).run();
    return n;
}
// A verified payment refunded: it no longer counts as a paying referral (rewards already earned stay), and a reward it used comes back.
export async function onRefund(db, payment) {
    await ensurePromoTables(db);
    await db.prepare(`UPDATE referrals SET paid_at = NULL, payment_id = NULL WHERE payment_id = ?`).bind(payment.id).run();
    const tag = String(payment.promo || '');
    if (tag.startsWith('reward:')) await db.prepare(`UPDATE referral_rewards SET used_at = NULL, used_payment_id = NULL, used_item = NULL WHERE id = ? AND used_payment_id = ?`).bind(Number(tag.slice(7)) || 0, payment.id).run();
}

// next milestone for a referrer: how many more paying referrals until the next reward
export function nextMilestone(n) {
    if (n < HALF_AT) return { at: HALF_AT, reward: '50% off your next Suite', more: HALF_AT - n };
    const at = Math.ceil((n + 1) / FREE_AT) * FREE_AT;
    return { at, reward: 'your next Suite free', more: at - n };
}
