// Shared helpers for Virtual Circle Case Management System Cloudflare Pages Functions.

export function json(data, status = 200, extraHeaders = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json', ...extraHeaders }
    });
}

/* =====================================================================
   BASE64URL HELPERS
   ===================================================================== */
function toBase64Url(bytes) {
    let str = '';
    bytes.forEach(b => { str += String.fromCharCode(b); });
    return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64Url(str) {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) str += '=';
    const bin = atob(str);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}
function constantTimeEqual(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
}
/** Constant-time comparison of two secret STRINGS (never ===, which leaks length/prefix timing).
 *  An empty string matches nothing — a missing header can never equal an unset secret.
 *  The one shared copy: ai-gateway, call-results, email-inbound and attendance-feed all use it. */
export function sameSecret(a, b) {
    const enc = new TextEncoder();
    const x = enc.encode(String(a || '')), y = enc.encode(String(b || ''));
    return x.length > 0 && constantTimeEqual(x, y);
}

/* =====================================================================
   SESSION TOKENS
   Signed (HMAC-SHA256), not encrypted — payload is base64url-visible to
   the client but cannot be forged or altered without env.SESSION_SECRET,
   which only the server holds. This replaces trusting whatever the
   client claims about who's logged in.

   REQUIRES an env.SESSION_SECRET to be set:
     wrangler pages secret put SESSION_SECRET
   (or via the Cloudflare Pages dashboard -> Settings -> Environment
   variables, as an encrypted secret, NOT a plain variable).
   ===================================================================== */
async function getHmacKey(secret) {
    if (!secret) throw new Error('SESSION_SECRET is not configured.');
    const enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function createSessionToken(payload, secret, ttlSeconds = SESSION_MAX_SECONDS /* 30 days: the 8-hour idle rule ends a session first */) {
    const body = { ...payload, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + ttlSeconds };
    const encodedBody = toBase64Url(new TextEncoder().encode(JSON.stringify(body)));
    const key = await getHmacKey(secret);
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encodedBody));
    return `${encodedBody}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifySessionToken(token, secret) {
    if (!token || typeof token !== 'string' || !token.includes('.')) return null;
    const [encodedBody, encodedSig] = token.split('.');
    if (!encodedBody || !encodedSig) return null;
    try {
        const key = await getHmacKey(secret);
        const expectedSig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encodedBody)));
        const providedSig = fromBase64Url(encodedSig);
        if (!constantTimeEqual(expectedSig, providedSig)) return null;
        const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(encodedBody)));
        if (!payload.exp || Math.floor(Date.now() / 1000) > payload.exp) return null;
        return payload;
    } catch (e) {
        return null;
    }
}

export function getCookie(request, name) {
    const header = request.headers.get('Cookie') || '';
    const match = header.split(';').map(c => c.trim()).find(c => c.startsWith(name + '='));
    return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}
// SameSite=None, not Lax, because a course opens a simulator in a frame beside the lesson
// (Case Management's ⧉ Side by side), and that frame is cross-site: the course is on
// …workers.dev, the simulator here on …pages.dev. A Lax cookie is not sent in a cross-site
// frame at all, so the ticket signed the trainee in, the browser dropped the cookie, and the
// frame showed the sign-in page — measured in Chromium: Lax never comes back in the frame,
// None does, while both work in a new tab.
//
// SameSite=None costs the browser's built-in CSRF protection, so requireSession() below now
// refuses an unsafe method from any origin but this site's. That is a stricter rule than Lax
// was, not a looser one: Lax still allowed top-level cross-site GETs to carry the session.
//
// Partitioned (CHIPS) keeps the cookie in a jar per top-level site: the session a frame gets
// from its ticket is the frame's own, and cannot be read by another site that frames us.
// Browsers that do not know the attribute ignore it and keep SameSite=None.
const SESSION_ATTRS = 'HttpOnly; Secure; SameSite=None; Partitioned; Path=/';
export function sessionCookie(token, maxAgeSeconds) {
    return `tvc_session=${token}; ${SESSION_ATTRS}; Max-Age=${maxAgeSeconds}`;
}
export function clearSessionCookie() {
    return `tvc_session=; ${SESSION_ATTRS}; Max-Age=0`;
}

// The origins allowed to make a state-changing call with the session cookie. Every page that
// does so — including a simulator running inside a course's frame — is served from this site,
// so its fetch carries this site's origin; a course or the CMS talks to us with a signed
// ticket, never with this cookie. So the only origin allowed is this site's own (whatever address it is served from).
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
// A browser always sends Origin on a cross-site POST, so an unknown origin is refused. A call
// with no Origin at all is not a browser (the attendance Google Apps Script, uptime checks,
// the test harness); those endpoints carry their own key, so a missing header is let through
// rather than breaking them.
export function originAllowed(request) {
    if (SAFE_METHODS.has(request.method)) return true;
    const origin = request.headers.get('Origin');
    if (!origin) return true;
    try { return origin === new URL(request.url).origin; } catch (e) { return false; }
}

/**
 * The client beats every 30 s (app.js HEARTBEAT_INTERVAL_MS) and once more when a tab comes back into view. The window
 * must outlast realistic browser behaviour, not just the nominal interval: a backgrounded tab's timers are throttled to
 * once a minute or less, so one throttled beat plus network jitter crossed the old 90 s (exactly 3x the interval) and a
 * trainee who had only switched tabs read as signed out (SESSION_EXPIRED, e.g. on /api/launch from an idle tab).
 * 150 s is 5x the interval: two throttled beats can be late without ending the session, and a closed or crashed tab still
 * reads as gone within a few minutes. (Code inventory 2026-10-16 #8.)
 */
export const HEARTBEAT_GRACE_SECONDS = 150;

/**
 * 🔓 How long a sign-in lasts with nobody using it: 8 hours. Closing the tab or the browser no longer signs anyone out;
 * a session ends after 8 hours with no heartbeat from any of its pages (an open Portal page beats every 30 s), on Log out,
 * or when access is revoked. HEARTBEAT_GRACE_SECONDS above is only for who reads as Online now.
 * SESSION_MAX_SECONDS is the signed token's (and the cookie's) own lifetime: long, so the 8-hour rule is the one that applies.
 */
export const SESSION_IDLE_SECONDS = 8 * 60 * 60;
export const SESSION_MAX_SECONDS = 30 * 24 * 60 * 60;

/**
 * 🔁 The same session in a fresh SESSION_MAX_SECONDS cookie, once its token is more than a day old ('' when it isn't): a
 * sign-in from before the 8-hour rule carried a 12-hour cookie that nothing renewed, so it ran out in the middle of someone's
 * work. A heartbeat and a page load hand it back renewed; the 8-hour idle rule (isSessionHeartbeatAlive) is still what ends it.
 */
export async function renewedSessionCookie(env, session) {
    if (!session || !session.exp) return '';
    if (Number(session.exp) - Math.floor(Date.now() / 1000) >= SESSION_MAX_SECONDS - 24 * 3600) return '';
    const { iat, exp, ...keep } = session;
    return sessionCookie(await createSessionToken(keep, env.SESSION_SECRET), SESSION_MAX_SECONDS);
}

/**
 * True when the user's heartbeats row was touched within SESSION_IDLE_SECONDS (8 hours of no activity ends a session).
 * Sessions without a recent heartbeat are expired even if the signed cookie
 * has not reached its Max-Age yet (tab/browser close, idle timeout, etc.).
 */
export async function isSessionHeartbeatAlive(db, username) {
    const row = await db.prepare(
        `SELECT 1 AS ok FROM heartbeats
         WHERE username = ?
         AND datetime(last_seen) >= datetime('now', ?)`
    ).bind(username, `-${SESSION_IDLE_SECONDS} seconds`).first();
    return !!row;
}

export async function upsertSessionHeartbeat(db, { username, fullName, batchId, userType, currentCase = null }) {
    await db.prepare(
        `INSERT INTO heartbeats (username, full_name, batch_id, user_type, current_case, last_seen)
         VALUES (?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(username) DO UPDATE SET
           full_name = excluded.full_name, batch_id = excluded.batch_id,
           user_type = excluded.user_type, current_case = excluded.current_case,
           last_seen = excluded.last_seen`
    ).bind(username, fullName || username, batchId || null, userType || null, currentCase).run();
}

/* 🔐 ONLY @example.com GOOGLE ACCOUNTS. With GOOGLE_CLIENT_ID set (Pages → Settings → Variables and Secrets: the
   Client ID of a Google OAuth "Web application" client whose Authorized JavaScript origins list this site), signing in on
   the Portal takes a Google sign-in as well as the username and password, and only an account of GOOGLE_ALLOWED_DOMAIN
   (example.com when unset) gets through: the Google account a person's Chrome profile is signed in to is what the
   page offers, so someone on a personal profile is told to switch to their @example.com one. The verified address
   rides in the session (gEmail), and every Portal page and API (requireSession, functions/_middleware.js, /api/me) refuses a
   session without one, so every program and tool, which open only from the Portal's /api/launch, are behind it too.
   Without GOOGLE_CLIENT_ID nothing changes (the sign-in is as before): set it once the Google client exists. */
// Where the training programs and shared tools live: COURSE_DOMAIN (Settings → Variables), e.g. "your-subdomain.workers.dev".
// Each address below is written as https://<name>.COURSE_DOMAIN/; with COURSE_DOMAIN unset none of them opens ('').
export const courseUrl = (env, url) => {
    const d = String((env && env.COURSE_DOMAIN) || '').trim().replace(/^https?:\/\//i, '').replace(/^\.+|\/+$/g, '');
    return url && d && /^[a-z0-9.-]+$/i.test(d) ? String(url).replace('COURSE_DOMAIN', d) : '';
};
export const googleDomain = (env) => String((env && env.GOOGLE_ALLOWED_DOMAIN) || 'example.com').trim().toLowerCase().replace(/^@/, '');
export const googleRequired = (env) => !!String((env && env.GOOGLE_CLIENT_ID) || '').trim();
export const emailInDomain = (env, email) => { const e = String(email || '').trim().toLowerCase(); return /^[^\s@]+@[^\s@]+$/.test(e) && e.endsWith('@' + googleDomain(env)); };
// a session is good for this rule: the rule is off, or the session carries a verified address of the domain
export const sessionGoogleOk = (env, session) => !googleRequired(env) || (!!session && emailInDomain(env, session.gEmail));
export const googleWrongAccountMessage = (env, email) => `${email ? `You're signed in to Google as ${email}, which isn't` : "That isn't"} a @${googleDomain(env)} account. Virtual Circle training opens only from your @${googleDomain(env)} account: switch to your @${googleDomain(env)} Chrome profile (or sign in to Google with your @${googleDomain(env)} account) and try again.`;
export const googleNeededMessage = (env) => `Sign in with your @${googleDomain(env)} Google account to continue. If this Chrome profile is a personal one, switch to your @${googleDomain(env)} profile first.`;
// The Google ID token the sign-in page got (Google Identity Services), checked with Google: issued for this site's client,
// not expired, its address verified and of the domain (its hd, the Workspace domain, too). { ok, email } or { ok: false, code, error }.
export async function verifyGoogleCredential(env, credential) {
    const clientId = String(env.GOOGLE_CLIENT_ID || '').trim(), tok = String(credential || '').trim();
    if (!tok) return { ok: false, code: 'GOOGLE_REQUIRED', error: googleNeededMessage(env) };
    let j;
    try {
        const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(tok));
        if (!r.ok) return { ok: false, code: 'GOOGLE_INVALID', error: 'Your Google sign-in has expired or could not be read. Sign in with Google again.' };
        j = await r.json();
    } catch (e) { return { ok: false, code: 'GOOGLE_UNAVAILABLE', error: "Google didn't answer. Try again in a moment." }; }
    const email = String(j.email || '').trim().toLowerCase();
    if (j.aud !== clientId || !['accounts.google.com', 'https://accounts.google.com'].includes(j.iss) || !(Number(j.exp) * 1000 > Date.now()))
        return { ok: false, code: 'GOOGLE_INVALID', error: 'Your Google sign-in has expired or could not be read. Sign in with Google again.' };
    if (String(j.email_verified) !== 'true' || !emailInDomain(env, email) || String(j.hd || '').trim().toLowerCase() !== googleDomain(env))
        return { ok: false, code: 'GOOGLE_WRONG_ACCOUNT', email, error: googleWrongAccountMessage(env, email) };
    return { ok: true, email };
}

/**
 * Verifies the caller's session cookie. Use this at the top of any
 * endpoint that returns or mutates real data — never trust a
 * username/batchId/userType sent in the request body or query string.
 */
export async function requireSession(request, env, { adminOnly = false } = {}) {
    // CSRF: with SameSite=None the browser will attach this cookie to a cross-site request, so
    // the origin is checked here instead — at the one gate every endpoint that touches real
    // data already goes through.
    if (!originAllowed(request)) {
        return { ok: false, response: json({ success: false, error: 'Request blocked: wrong origin.', code: 'BAD_ORIGIN' }, 403) };
    }
    const token = getCookie(request, 'tvc_session');
    const payload = await verifySessionToken(token, env.SESSION_SECRET);
    if (!payload) {
        return { ok: false, response: json({ success: false, error: 'Not authenticated.', code: 'NOT_AUTHENTICATED' }, 401) };
    }
    // 🔐 only a session signed in with a @example.com Google account (when the rule is on: GOOGLE_CLIENT_ID)
    if (!sessionGoogleOk(env, payload)) {
        return { ok: false, response: json({ success: false, error: googleNeededMessage(env), code: 'GOOGLE_REQUIRED' }, 401) };
    }
    // A site-wide Lock blocks all API access, even for an otherwise-valid
    // session — checked before the heartbeat check below so a heartbeat
    // re-seeded by a login attempted mid-lockout can't slip past it. Only
    // site-state.js's UNLOCK action can clear this, and it bypasses
    // requireSession entirely (see that file) since a locked-out admin has
    // no valid session left to check.
    const state = await getSiteState(env.DB);
    if (state.locked) {
        return { ok: false, response: json({ success: false, error: 'This page has been locked by an administrator.', code: 'SITE_LOCKED' }, 423) };
    }
    const alive = await isSessionHeartbeatAlive(env.DB, payload.username);
    if (!alive) {
        return { ok: false, response: json({ success: false, error: 'Session expired.', code: 'SESSION_EXPIRED' }, 401) };
    }
    // The Master Account logs in normally (login.js) but has no users row by
    // design, so the revocation check below would 401 every one of its calls
    // — and with it site-state.js's LOCK, which only a Master session may
    // reach. Skip it for Master, as me.js and _middleware.js already do.
    if (payload.username !== MASTER_USERNAME) {
        const liveUser = await env.DB.prepare(`SELECT status FROM users WHERE username = ?`).bind(payload.username).first();
        if (!liveUser || liveUser.status !== 'Approved') {
            return { ok: false, response: json({ success: false, error: 'Your access has been revoked.', code: 'ACCESS_REVOKED' }, 401) };
        }
    }
    if (adminOnly && payload.userType !== 'Admin') {
        return { ok: false, response: json({ success: false, error: 'Admin access required.' }, 403) };
    }
    return { ok: true, session: payload };
}

export async function getSiteState(db) {
    const row = await db.prepare(`SELECT locked, locked_by_batch, paused FROM site_state WHERE id = 1`).first();
    return {
        locked: !!(row && row.locked),
        lockedBy: row ? row.locked_by_batch : null,
        paused: !!(row && row.paused)
    };
}

/* =====================================================================
   MASTER ACCOUNT
   ===================================================================== */
export const MASTER_USERNAME = 'MASTERLEI';

/** True if this session belongs to the one, un-revokable Master Account. */
export function isMaster(session) {
    return !!session && session.username === MASTER_USERNAME;
}

/**
 * Verifies Master Account credentials. The Master Account logs in normally
 * through the Admin Portal (login.js builds its session without a users
 * row), and these credentials are re-confirmed for Lock (a "sudo"-style
 * extra step) and checked directly for Unlock, which runs without a
 * session. Checked against env.MASTER_ADMIN_PASSWORD (a Cloudflare Pages
 * secret), never against the users table — the Master Account has no row
 * there, which is why requireSession, heartbeat.js, me.js and
 * _middleware.js all skip the users-table status check for it.
 */
export function verifyMasterCredentials(env, username, password) {
    if (username !== MASTER_USERNAME) return false;
    const want = normalizePassword(env.MASTER_ADMIN_PASSWORD);
    if (!want) {
        console.error('MASTER_ADMIN_PASSWORD is not configured — refusing master credential check.');
        return false;
    }
    const given = normalizePassword(password);
    return !!given && constantTimeEqual(new TextEncoder().encode(given), new TextEncoder().encode(want));
}

/**
 * The admin password is compared as a person types it, on every Virtual Circle platform: without spaces or line breaks around it, quotes
 * pasted around the whole password, invisible characters (zero-width spaces, soft hyphens) or curly quotes and long dashes. A
 * secret pasted into Cloudflare with any of these works from a saved (autofilled) password but could never be typed.
 */
export function normalizePassword(v) {
    const t = String(v == null ? '' : v).normalize('NFKC').replace(/[\u00AD\u180E\u200B-\u200F\u2028-\u202F\u205F-\u206F\uFEFF]/g, '')
        .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'").replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"').replace(/[\u2010-\u2015\u2212]/g, '-').trim();
    const q = t.match(/^(["'`])([\s\S]*)\1$/);
    return q ? q[2].trim() : t;
}

/**
 * Builds a person's display name from their users-table row fields.
 */
export function buildFullName(user) {
    if (!user) return '';
    return [user.first_name, user.mi ? user.mi.replace(/\.$/, '') + '.' : '', user.last_name].filter(Boolean).join(' ')
        + (user.suffix ? ', ' + user.suffix : '');
}

/* =====================================================================
   PASSWORD HASHING (PBKDF2-SHA256 via Web Crypto)
   ===================================================================== */
async function pbkdf2(password, saltBytes, iterations) {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' }, keyMaterial, 256);
    return new Uint8Array(bits);
}

export async function hashPassword(password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iterations = 100000;
    const hashBytes = await pbkdf2(password, salt, iterations);
    return `pbkdf2:${iterations}:${toBase64Url(salt)}:${toBase64Url(hashBytes)}`;
}

export async function verifyPassword(password, stored) {
    if (!stored || needsNewPassword(stored)) return false;   // the no-password-yet marker is never a password
    if (!stored.startsWith('pbkdf2:')) {
        return stored === password;
    }
    const parts = stored.split(':');
    if (parts.length !== 4) return false;
    const [, iterStr, saltB64, hashB64] = parts;
    const iterations = parseInt(iterStr, 10);
    const salt = fromBase64Url(saltB64);
    const expected = fromBase64Url(hashB64);
    const actual = await pbkdf2(password, salt, iterations);
    return constantTimeEqual(actual, expected);
}

export function isLegacyPlaintext(stored) {
    return !!stored && !stored.startsWith('pbkdf2:') && !needsNewPassword(stored);
}

/**
 * An account made with no password yet (the trainers' accounts) holds this marker in its password column, which
 * can't be NULL. Signing in with the username asks them to choose a password (api/login.js -> SET_PASSWORD,
 * api/set-password.js). Never compared as a password: login checks for it before verifyPassword.
 */
export const SET_PASSWORD_MARK = 'set-password:';
export function needsNewPassword(stored) {
    return typeof stored === 'string' && stored.startsWith(SET_PASSWORD_MARK);
}

export async function upgradePasswordHash(db, userId, plainPassword) {
    try {
        const newHash = await hashPassword(plainPassword);
        await db.prepare(`UPDATE users SET password = ? WHERE id = ?`).bind(newHash, userId).run();
    } catch (e) {
        console.error('password upgrade failed', e);
    }
}

/* =====================================================================
   SIGN-IN THROTTLE
   Ten wrong passwords for one username from one connection in 10 minutes, then a wait. Per username AND connection,
   so a whole office signing in from one address is never held up by one person's typos.
   ===================================================================== */
const LOGIN_FAIL_LIMIT = 10;
const loginKey = (request, username) => String(username || '').toLowerCase().slice(0, 80) + '|' + (request.headers.get('CF-Connecting-IP') || 'local');
const loginBucket = () => Math.floor(Date.now() / 600000);
async function ensureLoginTable(db) {
    await db.prepare(`CREATE TABLE IF NOT EXISTS login_failures (k TEXT NOT NULL, bucket INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (k, bucket))`).run();
}
export async function loginBlocked(db, request, username) {
    try {
        await ensureLoginTable(db);
        const row = await db.prepare(`SELECT COALESCE(SUM(hits), 0) AS n FROM login_failures WHERE k = ? AND bucket >= ?`).bind(loginKey(request, username), loginBucket() - 1).first();
        return !!(row && row.n >= LOGIN_FAIL_LIMIT);
    } catch (e) {
        return false;   // never lock people out because the counter failed
    }
}
export async function loginFailed(db, request, username) {
    try {
        await ensureLoginTable(db);
        const b = loginBucket();
        await db.prepare(`INSERT INTO login_failures (k, bucket, hits) VALUES (?, ?, 1) ON CONFLICT(k, bucket) DO UPDATE SET hits = hits + 1`).bind(loginKey(request, username), b).run();
        if (Math.random() < 0.05) await db.prepare(`DELETE FROM login_failures WHERE bucket < ?`).bind(b - 2).run();
    } catch (e) { /* best effort */ }
}

/* =====================================================================
   BATCH ID / CREDENTIAL HELPERS
   ===================================================================== */
// The bootcamp is self-paced: no page shows, asks for or filters by a batch any more. batch_id is kept as internal
// plumbing (the SSO ticket's b, the programs' records, the drive folders), filled on approval by nextBatchId from
// the trainee's sign-up date (register.js stores it as training_start_date), so it is stable and nobody types it.
// History: a new account's Batch ID: B + MMDDYY of the batch's start date (an Admin's: the day the account was made), e.g.
// B100526 for 5 October 2026. It's the batch's, shared by everyone in it: there's no trainee number any more (Batch
// IDs given out before as B<DDMMYYYY>-TVC<TYPE>-<NNN> keep it in storage, since the programs know those trainees by
// it; the pages show them without it, app.js batchLabel). db is no longer needed (the batch_id_counter table that
// numbered them isn't used), kept for the callers.
// What's typed or stored for a Batch ID, in its one form: B + the date the batch started as MMDDYY. Any
// capitals, spaces or dashes, the B left off, a four-digit year, or the older long forms B09102026 and
// B09102026-TVCTRAINEE-001 all read as that one form, and a Batch ID given out before as B + DDMMYY reads
// the same as before. '' when it isn't a real date. The same rule on every Virtual Circle platform (canonicalBatch in
// the CMS's functions/_utils.js, and in each course's index.html and worker.js).
const batchRealDay = (mm, dd, yy) => { const d = new Date(Date.UTC(2000 + yy, mm - 1, dd)); return mm >= 1 && mm <= 12 && dd >= 1 && d.getUTCMonth() === mm - 1; };
export function canonicalBatch(raw) {
    const v = String(raw || '').toUpperCase().replace(/[\s\-]/g, '');
    const m = /^B?(\d{2})(\d{2})(\d{4}|\d{2})(?:TVC[A-Z]*\d+)?$/.exec(v);
    if (!m) return '';
    const yy = m[3].slice(-2);
    if (!batchRealDay(+m[1], +m[2], +yy) && !batchRealDay(+m[2], +m[1], +yy)) return '';
    return `B${m[1]}${m[2]}${yy}`;
}

export async function nextBatchId(db, userType, referenceDate) {
    const d = referenceDate ? new Date(referenceDate) : new Date();
    const when = isNaN(d) ? new Date() : d;
    const p = (n) => String(n).padStart(2, '0');
    return `B${p(when.getUTCMonth() + 1)}${p(when.getUTCDate())}${String(when.getUTCFullYear()).slice(-2)}`;
}

/* =====================================================================
   PERMANENT REVOCATION / TOMBSTONE
   ===================================================================== */
export async function tombstoneUser(db, user, deletedByUsername) {
    const fullName = [user.first_name, user.mi, user.last_name].filter(Boolean).join(' ');
    await db.prepare(
        `INSERT INTO deleted_users (username, user_type, batch_id, email, full_name, deleted_by, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`
    ).bind(user.username, user.user_type, user.batch_id || null, user.email || null, fullName, deletedByUsername || null).run();
}

// (any capitalisation: a retired jsmith can't come back as JSmith)
export async function isUsernameTombstoned(db, username) {
    const row = await db.prepare(`SELECT 1 AS ok FROM deleted_users WHERE lower(username) = lower(?) LIMIT 1`).bind(username).first();
    return !!row;
}

/* Usernames are matched without regard to capitals (the users table's own collation isn't relied on, and isn't changed):
   the account whose username is exactly what was typed, else the one account that matches it in any capitalisation.
   Two accounts that differ only in capitals (made before this rule) and neither typed exactly: { ambiguous: true }, and the
   sign-in is refused with AMBIGUOUS_USERNAME_MESSAGE rather than guessing between them. */
export const AMBIGUOUS_USERNAME_MESSAGE = 'More than one account has this username with different capital letters. Type it exactly as it was registered (capitals included), or ask your trainer to tell the accounts apart.';
export async function findUserByUsername(db, username) {
    const name = String(username == null ? '' : username);
    if (!name) return { user: null };
    const exact = await db.prepare(`SELECT * FROM users WHERE username = ?`).bind(name).first();
    if (exact) return { user: exact };
    const { results } = await db.prepare(`SELECT * FROM users WHERE lower(username) = lower(?) LIMIT 2`).bind(name).all();
    const rows = results || [];
    return rows.length > 1 ? { user: null, ambiguous: true } : { user: rows[0] || null };
}
// Is a username (any capitalisation) taken by another account than exceptId?
export async function usernameTaken(db, username, exceptId = null) {
    const row = exceptId == null
        ? await db.prepare(`SELECT id FROM users WHERE lower(username) = lower(?) LIMIT 1`).bind(username).first()
        : await db.prepare(`SELECT id FROM users WHERE lower(username) = lower(?) AND id != ? LIMIT 1`).bind(username, exceptId).first();
    return !!row;
}

/* =====================================================================
   ACTIVITY LOGGING
   ===================================================================== */

/**
 * Existing general activity logger — writes to whichever DB is passed.
 * Used by login.js, register.js, and admin access controls (writes to env.DB).
 */
export async function logActivity(db, actorUsername, actorBatch, action, details) {
    try {
        await db.prepare(
            `INSERT INTO activity_log (actor_username, actor_batch, action, details) VALUES (?, ?, ?, ?)`
        ).bind(actorUsername || null, actorBatch || null, action, details ? JSON.stringify(details) : null).run();
    } catch (e) {
        console.error('activity log failed', e);
    }
}

/**
 * AI-Assisted Review (Gemini) — generates trainee-facing commentary + a
 * Key to Correction, and admin-facing commentary + insights + a grading
 * suggestion, for a single submission. Called two ways: automatically
 * right after a trainee submits (see submissions.js, fired via
 * context.waitUntil so it doesn't add latency to their submit response),
 * and on-demand from functions/api/ai-review.js when an admin wants to
 * regenerate it.
 *
 * Uses env.GEMINI_API_KEY1 if set (grading's own key, so it doesn't compete with the
 * simulators, which use GEMINI_API_KEY), otherwise env.GEMINI_API_KEY.
 * Requires one of them (a Cloudflare Pages secret) to do anything —
 * silently no-ops without it, so the rest of the app works normally even
 * before that's configured.
 *
 * Model name is deliberately read from env.GEMINI_MODEL with a fallback,
 * not hardcoded bare — Google has deprecated/retired Gemini model IDs
 * several times within a single year (2.0 Flash retired, 2.5 Flash pulled
 * ahead of its own posted deprecation date), so this needs to be
 * update-able without a code change if the default one below stops
 * working. Check https://ai.google.dev/gemini-api/docs/models for the
 * current list if this starts failing.
 */
export async function generateAiReview(env, { submissionId, activityTitle, questions, answers, notes }) {
    // Grading's own key first; if it's rate-limited (429) or rejected, the main key takes the request.
    // Claude (ANTHROPIC_API_KEY, functions/_ai-gateway.js callClaude) reviews first; the Gemini keys below only when it can't.
    const keys = [env.GEMINI_API_KEY1, env.GEMINI_API_KEY].filter((k, i, a) => k && a.indexOf(k) === i);
    const claude = !!String(env.ANTHROPIC_API_KEY || '').trim();
    if (!keys.length && !claude) {
        console.error('generateAiReview: neither ANTHROPIC_API_KEY nor GEMINI_API_KEY is configured — skipping.');
        return { ok: false, error: 'AI review is not configured yet (missing ANTHROPIC_API_KEY or GEMINI_API_KEY).' };
    }
    // Grading starts on the Flash models for quality (GEMINI_MODEL first if set), then Flash-Lite:
    // on the free tier each model has its own quota (Flash 20 a day, Flash-Lite about 500).
    const models = [env.GEMINI_MODEL, 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'].filter((v, i, a) => v && a.indexOf(v) === i);

    try {
        const answerByQ = new Map((answers || []).map(a => [a.questionId, a.response]));
        let questionBlock;
        if (Array.isArray(questions) && questions.length > 0) {
            questionBlock = questions.map((q, i) => {
                const given = answerByQ.get(q.id);
                const scenarioLine = q.scenario ? `Scenario: ${q.scenario}\n` : '';
                const answerKeyLine = q.type !== 'essay' ? `Correct answer: ${q.correctAnswer || ''}` : '(This is an open-ended/essay question — there is no single correct answer.)';
                return `Q${i + 1}: ${q.prompt}\n${scenarioLine}Trainee's answer: ${given !== undefined ? given : '(no response given)'}\n${answerKeyLine}`;
            }).join('\n\n');
        } else {
            questionBlock = `This activity has no structured questions — the trainee submitted the following free-form response:\n${notes || '(no response given)'}`;
        }

        const prompt = `You are an expert reviewer for a legal case-management trainee onboarding program at a legal support company. Review this trainee's submission for the activity "${activityTitle}".

${questionBlock}

Respond ONLY with a JSON object matching this exact shape, with no other text before or after it:
{
  "traineeCommentary": "A supportive, plain-language paragraph (3-5 sentences) written directly to the trainee about their overall performance — professional but encouraging.",
  "keyToCorrection": "For each question the trainee got wrong or left blank, briefly explain the correct answer and the reasoning behind it so they can learn from it. If everything was correct, briefly reinforce why their answers were right.",
  "adminCommentary": "A more technical, detailed assessment for the admin reviewer — what the trainee demonstrated, and where their understanding was weaker.",
  "insights": "Any pattern worth flagging — a recurring misunderstanding, a notable strength, or a suggestion for what this trainee might need extra support with.",
  "gradingSuggestion": "A short rationale for what score you'd suggest and why.",
  "suggestedScore": 0
}
"suggestedScore" must be a plain number from 0 to 100.`;

        let rawText = '', claudeError = '';
        if (claude) {
            // (loaded here, not imported at the top: the checks load this file on its own)
            const { callClaude } = await import('./_ai-gateway.js');
            const c = await callClaude(env, { messages: [{ role: 'user', text: prompt }], json: true, maxTokens: 3000, grading: true });
            if (c.ok) rawText = c.text;
            else { claudeError = c.error; console.error('generateAiReview: Claude failed, Gemini takes over:', c.status, c.error); }
        }
        if (!rawText && !keys.length) return { ok: false, error: 'AI review failed (Claude: ' + claudeError + ').' };

        let res = { ok: true }, errText = '', model = models[0];
        if (!rawText) keyLoop:
        for (const apiKey of keys) {
            let limited = false, badKey = false;
            for (model of models) {
                res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
                    body: JSON.stringify({
                        contents: [{ parts: [{ text: prompt }] }],
                        generationConfig: { responseMimeType: 'application/json' }
                    })
                });
                if (res.ok) break keyLoop;
                errText = await res.text().catch(() => '');
                if (res.status === 429) limited = true;
                if (res.status === 400 && /API key/i.test(errText)) { badKey = true; break; }
                if (![404, 429, 500, 503].includes(res.status)) break keyLoop;   // e.g. a bad request: another model or key won't help
            }
            if (!(limited || badKey)) break;   // only a limit or a bad key is worth the next key
        }

        if (!res.ok) {
            console.error('generateAiReview: Gemini API error', res.status, errText);
            return { ok: false, error: res.status === 429
                ? 'AI generation limit reached. Try again in a minute.'
                : `Gemini API error (${res.status}). The configured model may need updating — see https://ai.google.dev/gemini-api/docs/models.` };
        }

        const data = rawText ? null : await res.json();
        if (!rawText) rawText = data && data.candidates && data.candidates[0] && data.candidates[0].content &&
            data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
        if (!rawText) {
            console.error('generateAiReview: no usable content in Gemini response', JSON.stringify(data));
            return { ok: false, error: 'Gemini returned no usable content.' };
        }

        let parsed;
        try {
            parsed = JSON.parse(rawText);
        } catch (e) {
            console.error('generateAiReview: failed to parse Gemini JSON response', rawText);
            return { ok: false, error: 'Could not parse the AI response.' };
        }

        parsed.generatedAt = new Date().toISOString();

        await env.TRAINING_DB.prepare(`UPDATE submissions SET ai_review = ? WHERE id = ?`)
            .bind(JSON.stringify(parsed), submissionId).run();

        return { ok: true, review: parsed };
    } catch (err) {
        console.error('generateAiReview failed:', err);
        return { ok: false, error: err.message };
    }
}

// A JSON array stored as text (a question list, a trainee's answers): anything else reads as an empty list.
export function parseJsonList(raw) {
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

// base64url of bytes (tickets and signatures).
export function b64url(bytes) {
    return toBase64Url(new Uint8Array(bytes));
}

/* A grade, as a percentage. An all-objective submission graded before 2026-11-19 was stored in raw points (score = auto_score,
   ten one-point questions all right = 10); it reads as its percentage of the activity's points. Anything else (a grade a trainer
   gave, an activity with an essay, an activity since deleted) is as stored. The stored rows are not rewritten. */
export function gradeAsPercent(sub, questions) {
    if (!sub || sub.status !== 'Graded' || sub.score == null || sub.auto_score == null || Number(sub.score) !== Number(sub.auto_score)) return sub ? sub.score : null;
    if (!Array.isArray(questions) || !questions.length || questions.some(q => q && q.type === 'essay')) return sub.score;
    const total = questions.reduce((n, q) => n + ((q && q.points) || 1), 0);
    return total > 0 ? Math.round((100 * Number(sub.score)) / total) : sub.score;
}
