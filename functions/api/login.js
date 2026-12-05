import { googleRequired, verifyGoogleCredential, json, logActivity, verifyPassword, isLegacyPlaintext, upgradePasswordHash, createSessionToken, sessionCookie, upsertSessionHeartbeat, buildFullName, MASTER_USERNAME, verifyMasterCredentials, normalizePassword, loginBlocked, loginFailed, needsNewPassword, findUserByUsername, AMBIGUOUS_USERNAME_MESSAGE, SESSION_MAX_SECONDS } from '../_utils.js';

// An approved account made without a password (the trainers' accounts): whatever was typed in the password box,
// the sign-in page asks them to choose their password (portal.js -> POST /api/set-password).
function choosePassword(user) {
    if (user.status !== 'Approved') return json({ success: false, error: 'This account is not active. Please contact an administrator.' }, 403);
    return json({ success: false, code: 'SET_PASSWORD', error: 'Welcome! Choose a password for your account to finish setting it up.' }, 409);
}

export async function onRequestPost({ request, env }) {
    const db = env.DB;
    let body;
    try {
        body = await request.json();
    } catch (e) {
        return json({ success: false, error: 'Invalid request body.' }, 400);
    }

    const { portalMode } = body;
    if (portalMode !== 'Trainee' && portalMode !== 'Admin') {
        return json({ success: false, error: 'Invalid portal selection.' }, 400);
    }
    // 🔐 a @legalsupporthelp.com Google account first (the rule is on with GOOGLE_CLIENT_ID, _utils.js), before any password is
    // looked at: someone on a personal Google account / Chrome profile is told to switch, whatever the username and password
    let gEmail = '';
    if (googleRequired(env)) {
        const g = await verifyGoogleCredential(env, body.googleCredential);
        if (!g.ok) return json({ success: false, code: g.code, error: g.error, email: g.email || '' }, 403);
        gEmail = g.email;
    }

    let user;
    let dbUserType;
    // Wrong passwords are counted per username and connection (see _utils.js): after 10 in 10 minutes, wait.
    const attempted = String(body.username || '');
    if (await loginBlocked(db, request, attempted)) {
        return json({ success: false, error: 'Too many wrong passwords. Wait 10 minutes and try again, or ask your trainer.', code: 'TOO_MANY_TRIES' }, 429);
    }
    const wrong = async () => { await loginFailed(db, request, attempted); return json({ success: false, error: 'Incorrect username or password.' }, 401); };

    if (portalMode === 'Trainee') {
        // Trainees sign in here once, with their username and password, and open each
        // training program from Virtual Circle Academy Index (/api/launch hands them over).
        // A name alone isn't enough: it can be guessed, and two trainees can share one.
        const { username, password } = body;
        // (an empty password is let through to the lookup: an account still waiting for its first password has none to type)
        if (!username) {
            return json({ success: false, error: 'Please enter both username and password.' }, 400);
        }
        // The master account is an administrator: with the right password, say where to sign in instead of "incorrect".
        if (username === MASTER_USERNAME) {
            if (verifyMasterCredentials(env, username, password)) {
                return json({ success: false, error: 'This is an administrator account. Please use the Admin Login.', code: 'WRONG_PORTAL' }, 403);
            }
            return await wrong();
        }
        const found = await findUserByUsername(db, username);
        if (found.ambiguous) { await loginFailed(db, request, attempted); return json({ success: false, code: 'AMBIGUOUS_USERNAME', error: AMBIGUOUS_USERNAME_MESSAGE }, 409); }
        user = found.user;
        if (user && needsNewPassword(user.password) && (user.user_type || 'Trainee') === 'Trainee') return choosePassword(user);
        if (!password) return json({ success: false, error: 'Please enter both username and password.' }, 400);
        if (!user || !(await verifyPassword(password, user.password))) {
            return await wrong();
        }
        if (isLegacyPlaintext(user.password)) {
            await upgradePasswordHash(db, user.id, password);
        }
        dbUserType = user.user_type || user.userType || 'Trainee';
        if (dbUserType !== 'Trainee') {
            return json({
                success: false,
                error: 'This is an administrator account. Please use the Admin Login.',
                code: 'WRONG_PORTAL'
            }, 403);
        }
    } else {
        // Admin Portal — unchanged: real username + password required,
        // including the Master Account's own credential path.
        const { username, password } = body;
        if (!username) {
            return json({ success: false, error: 'Please enter both username and password.' }, 400);
        }

        if (username === MASTER_USERNAME) {
            // No secret on this site: say so, instead of "incorrect" (no password could ever work until it is set).
            if (!normalizePassword(env.MASTER_ADMIN_PASSWORD)) {
                return json({ success: false, code: 'MASTER_NOT_SET', error: "The master admin password isn't set up on this site yet. In Cloudflare, add MASTER_ADMIN_PASSWORD (Settings → Variables and Secrets) and redeploy." }, 503);
            }
            if (!password || !verifyMasterCredentials(env, username, password)) {
                return await wrong();
            }
            user = { id: 'MASTER', username: MASTER_USERNAME, batch_id: 'MASTER-ADMIN', status: 'Approved' };
            dbUserType = 'Admin';
        } else {
            const found = await findUserByUsername(db, username);
            if (found.ambiguous) { await loginFailed(db, request, attempted); return json({ success: false, code: 'AMBIGUOUS_USERNAME', error: AMBIGUOUS_USERNAME_MESSAGE }, 409); }
            user = found.user;
            if (user && needsNewPassword(user.password) && user.user_type === 'Admin') return choosePassword(user);
            if (!password) return json({ success: false, error: 'Please enter both username and password.' }, 400);
            if (!user || !(await verifyPassword(password, user.password))) {
                return await wrong();
            }
            if (isLegacyPlaintext(user.password)) {
                await upgradePasswordHash(db, user.id, password);
            }

            dbUserType = user.user_type || user.userType || 'Trainee';
            if (dbUserType !== 'Admin') {
                return json({
                    success: false,
                    error: 'Wrong Portal: this account is not authorized to log in through the Admin Portal.',
                    code: 'WRONG_PORTAL'
                }, 403);
            }
        }
    }

    // Enforce account status restrictions (master account is always Approved)
    if (user.status === 'Pending') {
        return json({ success: false, error: 'Your registration is still pending admin approval.' }, 403);
    }
    if (user.status === 'Rejected') {
        return json({ success: false, error: 'This registration was rejected. Please contact an administrator.' }, 403);
    }
    if (user.status === 'Revoked' || user.status === 'Suspended') {
        return json({ success: false, error: 'Your access has been revoked or suspended by an administrator.' }, 403);
    }

    await logActivity(db, user.username, user.batch_id, 'login', gEmail ? 'google ' + gEmail : null);
    const fullNameOut = user.id === 'MASTER' ? 'System Administrator' : buildFullName(user);

    // Seed heartbeat so immediate subsequent requests pass the grace window
    await upsertSessionHeartbeat(db, {
        username: user.username,
        fullName: fullNameOut,
        batchId: user.batch_id,
        userType: dbUserType
    });

    const token = await createSessionToken(
        {
            sub: user.id,
            username: user.username,
            batchId: user.batch_id,
            userType: dbUserType,
            fullName: fullNameOut,
            ...(gEmail ? { gEmail } : {})
        },
        env.SESSION_SECRET
    );

    const { password: _pw, ...safeUser } = user;
    return json(
        { success: true, user: { ...safeUser, fullName: fullNameOut, userType: dbUserType } },
        200,
        { 'Set-Cookie': sessionCookie(token, SESSION_MAX_SECONDS) }
    );
}
