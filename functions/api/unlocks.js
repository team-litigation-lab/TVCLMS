import { json, requireSession, logActivity, isMaster } from '../_utils.js';
import { ensurePaywallTables, lessonExists, cleanPaymentUrl } from '../_paywall.js';

// 💳 /api/unlocks: Full Suite unlocks and an admin's free single-lesson previews (_paywall.js). Payment is per Suite: a
// subscriber never buys a single lesson (day). Suites themselves stay in /api/topics; payments in /api/payments.
//
// GET  (signed in)  → { suite: {status, paymentUrl}, lessons: {slug: status}, lessonLinks: {slug: url} }
//      (an admin also gets requests: [{kind, username, slug, status, requested_at}] and suiteMembers)
// POST { action }:
//   REQUEST_SUITE                       a trainee who has paid for the Full Suite asks for it (Pending)
//   DECIDE_LESSON {username, slug, status: Approved|Denied|Revoked}       any admin (a free preview: payment is per Suite)
//   DECIDE_SUITE {username, status: Approved|Denied|Revoked}              the Master Account only
//   GRANT_SUITE {username}              give a person the Full Suite directly    the Master Account only
//   SET_SUITE_LINK {paymentUrl}                                           the Master Account only
const STATUSES = ['Approved', 'Denied', 'Revoked'];
const noCache = { 'Cache-Control': 'no-store' };

export async function onRequestGet({ request, env }) {
    const auth = await requireSession(request, env);
    if (!auth.ok) return auth.response;
    const db = env.TRAINING_DB, me = auth.session;
    try {
        await ensurePaywallTables(db);
        const [links, mySuite, myLessons] = await Promise.all([
            db.prepare(`SELECT item, payment_url FROM paywall_links`).all(),
            db.prepare(`SELECT status FROM suite_access WHERE trainee_username = ?`).bind(me.username).first(),
            db.prepare(`SELECT lesson_slug, status FROM trainee_lesson_access WHERE trainee_username = ?`).bind(me.username).all()
        ]);
        const lessonLinks = {}; let suiteUrl = '';
        for (const r of links.results || []) {
            if (r.item === 'suite') suiteUrl = r.payment_url || '';
            else if (r.item.startsWith('lesson:')) lessonLinks[r.item.slice(7)] = r.payment_url || '';
        }
        const lessons = {};
        for (const r of myLessons.results || []) lessons[r.lesson_slug] = r.status;
        const out = { success: true, admin: me.userType === 'Admin', master: isMaster(me),
            suite: { status: me.userType === 'Admin' ? 'Approved' : (mySuite ? mySuite.status : ''), paymentUrl: suiteUrl }, lessons, lessonLinks };
        if (me.userType === 'Admin') {
            const [lr, sr] = await Promise.all([
                db.prepare(`SELECT trainee_username, lesson_slug, status, requested_at, decided_at, decided_by FROM trainee_lesson_access ORDER BY requested_at DESC`).all(),
                db.prepare(`SELECT trainee_username, status, requested_at, decided_at, decided_by FROM suite_access ORDER BY requested_at DESC`).all()
            ]);
            out.requests = [
                ...(sr.results || []).filter(r => r.status === 'Pending').map(r => ({ kind: 'suite', username: r.trainee_username, status: r.status, requested_at: r.requested_at })),
                ...(lr.results || []).filter(r => r.status === 'Pending').map(r => ({ kind: 'lesson', username: r.trainee_username, slug: r.lesson_slug, status: r.status, requested_at: r.requested_at }))
            ];
            out.suiteMembers = (sr.results || []).filter(r => r.status !== 'Pending');
            out.lessonGrants = (lr.results || []).filter(r => r.status !== 'Pending');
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
    const slug = String(body.slug || '').toLowerCase();
    const username = String(body.username || '').trim();
    const log = (what, details) => logActivity(env.TRAINING_DB, me.username, me.batchId, what, details);
    const userExists = async (u) => !!(await env.DB.prepare(`SELECT 1 AS ok FROM users WHERE username = ?`).bind(u).first());
    try {
        await ensurePaywallTables(db);

        if (action === 'REQUEST_SUITE') {
            if (me.userType !== 'Trainee') return json({ success: false, error: 'Only subscribers can ask for an unlock.' }, 403);
            await db.prepare(`INSERT INTO suite_access (trainee_username, status, requested_at) VALUES (?, 'Pending', datetime('now'))
                ON CONFLICT(trainee_username) DO UPDATE SET status = CASE WHEN status IN ('Denied','Revoked') THEN 'Pending' ELSE status END,
                requested_at = CASE WHEN status IN ('Denied','Revoked') THEN datetime('now') ELSE requested_at END`).bind(me.username).run();
            await log('SUITE_UNLOCK_REQUESTED', {});
            const row = await db.prepare(`SELECT status FROM suite_access WHERE trainee_username = ?`).bind(me.username).first();
            return json({ success: true, status: row && row.status });
        }

        if (me.userType !== 'Admin') return json({ success: false, error: 'Only admins can do that.' }, 403);

        if (action === 'DECIDE_LESSON') {
            if (!lessonExists(slug)) return json({ success: false, error: 'Unknown lesson.' }, 404);
            if (!STATUSES.includes(body.status)) return json({ success: false, error: 'Status must be Approved, Denied or Revoked.' }, 400);
            if (!username || !(await userExists(username))) return json({ success: false, error: 'Unknown subscriber.' }, 404);
            await db.prepare(`INSERT INTO trainee_lesson_access (trainee_username, lesson_slug, status, requested_at, decided_at, decided_by) VALUES (?, ?, ?, datetime('now'), datetime('now'), ?)
                ON CONFLICT(trainee_username, lesson_slug) DO UPDATE SET status = excluded.status, decided_at = excluded.decided_at, decided_by = excluded.decided_by`)
                .bind(username, slug, body.status, me.username).run();
            await log('LESSON_UNLOCK_' + body.status.toUpperCase(), { username, slug });
            return json({ success: true });
        }
        // 👑 The Full Suite is the Master Account's to give.
        if (!['DECIDE_SUITE', 'GRANT_SUITE', 'SET_SUITE_LINK'].includes(action)) return json({ success: false, error: 'Unknown action.' }, 400);
        if (!isMaster(me)) return json({ success: false, error: 'Only the Master Account can manage the Full Suite.' }, 403);
        if (action === 'SET_SUITE_LINK') {
            const url = cleanPaymentUrl(body.paymentUrl);
            if (url === null) return json({ success: false, error: 'The payment link must be a full https:// address.' }, 400);
            await setLink(db, 'suite', url, me.username);
            await log('SUITE_PAYMENT_LINK_SET', { paymentUrl: url });
            return json({ success: true, paymentUrl: url });
        }
        const status = action === 'GRANT_SUITE' ? 'Approved' : body.status;
        if (!STATUSES.includes(status)) return json({ success: false, error: 'Status must be Approved, Denied or Revoked.' }, 400);
        if (!username || !(await userExists(username))) return json({ success: false, error: 'Unknown subscriber.' }, 404);
        await db.prepare(`INSERT INTO suite_access (trainee_username, status, requested_at, decided_at, decided_by) VALUES (?, ?, datetime('now'), datetime('now'), ?)
            ON CONFLICT(trainee_username) DO UPDATE SET status = excluded.status, decided_at = excluded.decided_at, decided_by = excluded.decided_by`)
            .bind(username, status, me.username).run();
        await log('SUITE_' + status.toUpperCase(), { username });
        return json({ success: true });
    } catch (e) { return json({ success: false, error: e.message }, 500); }
}

async function setLink(db, item, url, by) {
    if (!url) return db.prepare(`DELETE FROM paywall_links WHERE item = ?`).bind(item).run();
    return db.prepare(`INSERT INTO paywall_links (item, payment_url, updated_by, updated_at) VALUES (?, ?, ?, datetime('now'))
        ON CONFLICT(item) DO UPDATE SET payment_url = excluded.payment_url, updated_by = excluded.updated_by, updated_at = excluded.updated_at`).bind(item, url, by).run();
}
