import { json, nextBatchId, logActivity, requireSession } from '../_utils.js';
// Handles the two reversible registration-review outcomes: Approved and
// Rejected. Permanent revocation of an already-approved user is a
// different, irreversible operation (deletes the account entirely) and is
// handled by its own endpoint — see revoke-user.js — which also enforces
// who is allowed to revoke whom (any Admin may revoke a Trainee or another
// Admin, never their own account; the Master Account can never be revoked).
export async function onRequestPost({ request, env }) {
    const auth = await requireSession(request, env, { adminOnly: true });
    if (!auth.ok) return auth.response;
    const { session } = auth;
    const db = env.DB;
    let body;
    try { body = await request.json(); } catch (e) { return json({ success: false, error: 'Invalid request body.' }, 400); }
    const { userId, newStatus } = body;
    if (!userId || !['Approved', 'Rejected'].includes(newStatus)) {
        return json({ success: false, error: 'Invalid status update request.' }, 400);
    }
    const user = await db.prepare(`SELECT * FROM users WHERE id = ?`).bind(userId).first();
    if (!user) return json({ success: false, error: 'User not found.' }, 404);
    // Any trainer (adminOnly above) or the Master Account may approve or reject any pending registration,
    // a trainee's or another Admin / Trainer's.
    // The course is self-paced and no page shows a batch any more, but the batch_id value stays: the sibling
    // programs' SSO ticket (b) and older records still key on it. It is filled here, never typed: B + MMDDYY of
    // the trainee's start of training, which is their sign-up date (register.js), or today when none is stored.
    // A trainer gets none — approving an Admin / Trainer leaves it empty.
    let batchId = user.batch_id;
    if (newStatus === 'Approved' && !batchId && user.user_type !== 'Admin') {
        batchId = await nextBatchId(db, user.user_type, user.training_start_date);
    }
    await db.prepare(
        `UPDATE users SET status = ?, batch_id = ? WHERE id = ?`
    ).bind(newStatus, batchId, userId).run();
    await logActivity(db, session.username, session.batchId, 'update-status', { userId, newStatus, batchId });
    return json({ success: true, batchId: newStatus === 'Approved' ? batchId : undefined });
}
