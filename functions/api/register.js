import { json, logActivity, hashPassword, isUsernameTombstoned, MASTER_USERNAME, usernameTaken } from '../_utils.js';

// Eight characters or more, and whatever characters they want. The rule used to be letters and digits ONLY
// (and at least one of each), which quietly refused the password most people and every password manager
// reach for — anything with a symbol in it. The registration was simply never made, so the trainee did not
// appear in Master Control → Registrations and nothing could be approved: a new trainee got in only by
// editing their password down to letters and numbers. Keep this rule, portal.js's validateRegPassword and
// update-user.js's PASSWORD_RE the same.
const REG_PASSWORD_RE = /^[\s\S]{8,128}$/;

export async function onRequestPost({ request, env }) {
    const db = env.DB;
    let body;
    try { 
        body = await request.json(); 
    } catch (e) { 
        return json({ success: false, error: 'Invalid request body.' }, 400); 
    }

    const { 
        firstName, mi, lastName, suffix, email, 
        userType, username, password
    } = body;

    if (!firstName || !lastName || !email || !userType || !username || !password) {
        return json({ success: false, error: 'Please fill out all required fields.' }, 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return json({ success: false, error: 'Please enter a valid email address.' }, 400);
    }
    if (!['Admin', 'Trainee'].includes(userType)) {
        return json({ success: false, error: 'Invalid user type.' }, 400);
    }
    if (!REG_PASSWORD_RE.test(password)) {
        return json({
            success: false,
            error: 'Password must be at least 8 characters long (up to 128). Any characters are fine.'
        }, 400);
    }

    // Self-paced: a trainee's training starts the day they sign up. The form no longer asks for an Onboarding /
    // Orientation Day or a Batch ID; the sign-up date (UTC) is kept as the start of training, and approval makes the
    // account's internal batch value from it (update-status.js → nextBatchId), so it is stable and never typed. A
    // trainingStartDate still sent by an older page is ignored.
    const normalizedTrainingStartDate = userType === 'Trainee' ? new Date().toISOString().slice(0, 10) : null;

    // The Master Account has no users row, so the uniqueness check below would let its name through.
    if (String(username).trim().toLowerCase() === MASTER_USERNAME.toLowerCase()) {
        return json({ success: false, error: 'That username is reserved.' }, 409);
    }

    // (any capitalisation: JSmith is taken when jsmith is)
    if (await usernameTaken(db, username)) {
        return json({ success: false, error: 'That username is already taken.' }, 409);
    }

    // Block usernames belonging to permanently deleted/retired accounts
    if (await isUsernameTombstoned(db, username)) {
        return json({ success: false, error: 'That username has been permanently retired and cannot be used again.' }, 409);
    }

    const hashedPassword = await hashPassword(password);

    await db.prepare(
        `INSERT INTO users (
            first_name, mi, last_name, suffix,
            email, user_type, batch_id, username, password, status, training_start_date
         )
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, 'Pending', ?)`
    ).bind(
        firstName, mi || null, lastName, suffix || null,
        email, userType, username, hashedPassword, normalizedTrainingStartDate
    ).run();

    await logActivity(db, username, null, 'register', { userType });
    return json({ success: true });
}
