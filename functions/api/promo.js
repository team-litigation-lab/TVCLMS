// 🎁 /api/promo: the launch promo and referrals (the rules are in functions/_promo.js).
//
// GET  ?public=1   (no sign-in)  → { launch: { on, endsAt, left, slots } }   for the landing page's banner
// GET              a trainee      → { launch, me: { locked (no confirmed payment yet: no code or link), code, link path, referredBy, paidReferrals, joinedReferrals, next, rewards[], claimed } }
// GET ?view=admin  Master         → + claims, referrals (with who paid), rewards
// POST { action }:
//   JOIN  { code }        a trainee who came through a referral link (before their first paid Suite; not their own code; the link's
//                         owner must be a paying client)
//   CLAIM { item }        a trainee: take a Suite that is free for them (a launch slot, or a free referral reward)
//   START { slots, days } / STOP     Master: switch the launch promo on (the window counts from now) or off
import { json, requireSession, logActivity, isMaster } from '../_utils.js';
import { ensureTables, itemInfo, setAccess } from './payments.js';
import { ensurePromoTables, launchState, isPaying, codeOf, cleanCode, offerFor, nextMilestone, LAUNCH_ITEM, HALF_AT, FREE_AT, FRIEND_PCT } from '../_promo.js';

const noCache = { 'Cache-Control': 'no-store' };
const pub = (l) => ({ on: l.on, endsAt: l.endsAt, left: l.left, slots: l.slots, days: l.days });

async function mine(db, username) {
    const paying = await isPaying(db, username);
    const [code, ref, paid, joined, rewards, claim] = await Promise.all([
        paying ? codeOf(db, username) : null,
        db.prepare(`SELECT referrer, paid_at FROM referrals WHERE referred = ?`).bind(username).first(),
        db.prepare(`SELECT COUNT(*) AS n FROM referrals WHERE referrer = ? AND paid_at IS NOT NULL`).bind(username).first(),
        db.prepare(`SELECT COUNT(*) AS n FROM referrals WHERE referrer = ?`).bind(username).first(),
        db.prepare(`SELECT id, kind, reason, earned_at, used_at, used_item FROM referral_rewards WHERE username = ? ORDER BY id`).bind(username).all(),
        db.prepare(`SELECT item, claimed_at FROM promo_claims WHERE username = ?`).bind(username).first()
    ]);
    const n = (paid && paid.n) || 0;
    return { locked: !paying, code, path: code ? '/?ref=' + code : null, referred: !!ref, friendUsed: !!(ref && ref.paid_at), paidReferrals: n, joinedReferrals: (joined && joined.n) || 0,
        next: nextMilestone(n), rewards: rewards.results || [], claimed: claim || null, rules: { halfAt: HALF_AT, freeAt: FREE_AT, friendPct: FRIEND_PCT } };
}

export async function onRequestGet({ request, env }) {
    const db = env.TRAINING_DB, q = new URL(request.url).searchParams;
    try {
        await ensureTables(db);
        const launch = await launchState(db);
        if (q.get('public') === '1') return json({ success: true, launch: pub(launch) }, 200, noCache);
        const auth = await requireSession(request, env);
        if (!auth.ok) return auth.response;
        const me = auth.session, out = { success: true, launch: pub(launch) };
        if (me.userType === 'Trainee') out.me = await mine(db, me.username);
        if (q.get('view') === 'admin') {
            if (!isMaster(me)) return json({ success: false, error: 'For the Master Account only.' }, 403, noCache);
            const [claims, refs, rw] = await Promise.all([
                db.prepare(`SELECT * FROM promo_claims ORDER BY claimed_at DESC LIMIT 500`).all(),
                db.prepare(`SELECT * FROM referrals ORDER BY joined_at DESC LIMIT 1000`).all(),
                db.prepare(`SELECT * FROM referral_rewards ORDER BY id DESC LIMIT 1000`).all()]);
            out.launch = launch;
            out.admin = { claims: claims.results || [], referrals: refs.results || [], rewards: rw.results || [] };
        }
        return json(out, 200, noCache);
    } catch (e) { return json({ success: false, error: e.message }, 500, noCache); }
}

export async function onRequestPost({ request, env }) {
    const auth = await requireSession(request, env);
    if (!auth.ok) return auth.response;
    const db = env.TRAINING_DB, me = auth.session;
    let body; try { body = await request.json(); } catch (e) { return json({ success: false, error: 'Invalid request body.' }, 400); }
    const log = (what, details) => logActivity(db, me.username, me.batchId, what, details);
    try {
        await ensureTables(db);
        await ensurePromoTables(db);

        if (body.action === 'JOIN') {
            if (me.userType !== 'Trainee') return json({ success: false, error: 'Only trainees join through a referral.' }, 403);
            const code = cleanCode(body.code);
            const owner = code && await db.prepare(`SELECT username FROM referral_codes WHERE code = ?`).bind(code).first();
            if (!owner || !(await isPaying(db, owner.username))) return json({ success: false, error: 'That referral link is not valid.' }, 404);
            if (owner.username === me.username) return json({ success: false, error: 'That is your own referral link.' }, 409);
            if (await db.prepare(`SELECT 1 FROM referrals WHERE referred = ?`).bind(me.username).first()) return json({ success: true, already: true });
            if (await db.prepare(`SELECT 1 FROM payments WHERE username = ? AND status = 'Verified' AND amount > 0`).bind(me.username).first())
                return json({ success: false, error: 'Referral links are for new members, before their first paid Suite.' }, 409);
            // no referral loops: someone you referred can't refer you
            if (await db.prepare(`SELECT 1 FROM referrals WHERE referred = ? AND referrer = ?`).bind(owner.username, me.username).first())
                return json({ success: false, error: 'You referred this member, so their link can\'t be used for you.' }, 409);
            await db.prepare(`INSERT OR IGNORE INTO referrals (referred, referrer) VALUES (?, ?)`).bind(me.username, owner.username).run();
            await log('REFERRAL_JOINED', { code });
            return json({ success: true });
        }

        if (body.action === 'CLAIM') {
            if (me.userType !== 'Trainee') return json({ success: false, error: 'Only trainees claim Suites.' }, 403);
            const item = String(body.item || ''), info = await itemInfo(db, item);
            if (!info) return json({ success: false, error: 'Choose a Suite.' }, 404);
            const launch = await launchState(db), offer = await offerFor(db, me.username, item, launch);
            if (!offer || offer.pct < 100) return json({ success: false, error: launch.started && item === LAUNCH_ITEM && !launch.on ? 'The launch promo has ended: all free slots are taken.' : 'This Suite is not free for you.' }, 409);
            if (offer.kind === 'launch') {
                // one statement: a slot is taken only while slots are left (two people at the same moment can't both get the last one)
                const r = await db.prepare(`INSERT INTO promo_claims (username, item) SELECT ?, ? WHERE (SELECT COUNT(*) FROM promo_claims WHERE item = ?) < ?
                    AND NOT EXISTS (SELECT 1 FROM promo_claims WHERE username = ?)`).bind(me.username, item, item, launch.slots, me.username).run();
                if (!(r && r.meta && r.meta.changes)) return json({ success: false, error: 'Sorry, the last free slot was just taken.' }, 409);
            } else {
                const r = await db.prepare(`UPDATE referral_rewards SET used_at = datetime('now'), used_item = ? WHERE id = ? AND username = ? AND used_at IS NULL`).bind(item, offer.rewardId, me.username).run();
                if (!(r && r.meta && r.meta.changes)) return json({ success: false, error: 'That reward was already used.' }, 409);
            }
            // a ₱0 line in the ledger, so the Financials show every free Suite and why
            const ins = await db.prepare(`INSERT INTO payments (username, item, item_label, currency, amount, method, status, note, decided_at, decided_by, promo) VALUES (?, ?, ?, 'PHP', 0, 'Promo', 'Verified', ?, datetime('now'), 'Promo', ?)`)
                .bind(me.username, item, info.label, offer.kind === 'launch' ? 'Launch promo: free slot' : 'Referral reward: free Suite', offer.kind === 'launch' ? 'launch' : 'reward:' + offer.rewardId).run();
            if (offer.kind === 'reward') await db.prepare(`UPDATE referral_rewards SET used_payment_id = ? WHERE id = ?`).bind(ins.meta.last_row_id, offer.rewardId).run();
            await setAccess(db, info, me.username, 'Approved', 'Promo');
            await log('PROMO_CLAIMED', { item, kind: offer.kind });
            return json({ success: true, item, label: info.label });
        }

        if (!isMaster(me)) return json({ success: false, error: 'For the Master Account only.' }, 403);
        if (body.action === 'START' || body.action === 'STOP') {
            const rows = [['promo_start', body.action === 'START' ? new Date().toISOString() : '']];
            if (body.action === 'START') {
                const slots = parseInt(body.slots, 10), days = parseInt(body.days, 10);
                if (body.slots != null && !(slots >= 1 && slots <= 10000)) return json({ success: false, error: 'Slots is a number from 1 to 10000.' }, 400);
                if (body.days != null && !(days >= 1 && days <= 365)) return json({ success: false, error: 'Days is a number from 1 to 365.' }, 400);
                if (body.slots != null) rows.push(['promo_slots', String(slots)]);
                if (body.days != null) rows.push(['promo_days', String(days)]);
            }
            for (const [key, val] of rows) await db.prepare(`INSERT INTO payment_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, datetime('now'))
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`).bind(key, val, me.username).run();
            await log('PROMO_' + body.action, { slots: body.slots, days: body.days });
            return json({ success: true, launch: await launchState(db) });
        }
        return json({ success: false, error: 'Unknown action.' }, 400);
    } catch (e) { return json({ success: false, error: e.message }, 500); }
}
