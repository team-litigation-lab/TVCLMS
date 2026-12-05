// Shared helpers for CASEVINE Cloudflare Pages Functions.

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
// SameSite=None + Partitioned lets the CMS keep its session when it's opened
// inside the Virtual Circle CM course (an iframe on another site). Partitioned (CHIPS)
// keeps that embedded session separate per top-level site. Because the cookie
// is no longer SameSite-protected, functions/_middleware.js blocks cross-site
// state-changing API requests (CSRF). Clear with the same attributes.
export function sessionCookie(token, maxAgeSeconds) {
    return `tvc_session=${token}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${maxAgeSeconds}`;
}
export function clearSessionCookie() {
    return `tvc_session=; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=0`;
}

/** Client heartbeat interval is 30 s (45 s in a background tab). HEARTBEAT_GRACE_SECONDS is only how long a page
 *  reads as online (the heartbeat's graceSeconds, Monitoring's "Online now"); it no longer ends a sign-in. */
export const HEARTBEAT_GRACE_SECONDS = 120;

/**
 * How long a sign-in lasts with nobody using it: 8 hours. Closing the tab or the browser no longer signs anyone
 * out; a session ends after 8 hours with no heartbeat from any of its pages (an open CASEVINE page beats every
 * 30 s), on Log Out, or when the account is suspended or revoked (requireSession re-checks that every request).
 * SESSION_MAX_SECONDS is the signed token's (and the cookie's) own lifetime: long, so the 8-hour rule is the one
 * that applies.
 */
export const SESSION_IDLE_SECONDS = 8 * 60 * 60;
export const SESSION_MAX_SECONDS = 30 * 24 * 60 * 60;

/**
 * 🔁 The same session in a fresh SESSION_MAX_SECONDS cookie once its token is more than a day old ('' when it isn't): a sign-in
 * from before the 8-hour rule carried a 12-hour cookie that nothing renewed, so it ran out in the middle of someone's work. The
 * heartbeat hands it back renewed; the 8-hour idle rule (isSessionHeartbeatAlive) is still what ends a session.
 */
export async function renewedSessionCookie(env, session) {
    if (!session || !session.exp) return '';
    if (Number(session.exp) - Math.floor(Date.now() / 1000) >= SESSION_MAX_SECONDS - 24 * 3600) return '';
    const { iat, exp, ...keep } = session;
    return sessionCookie(await createSessionToken(keep, env.SESSION_SECRET), SESSION_MAX_SECONDS);
}

/**
 * True when the user's heartbeats row was touched within SESSION_IDLE_SECONDS (8 hours of no activity ends a
 * session) — even if the signed cookie has not reached its Max-Age yet.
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

/* =====================================================================
   WHICH ACCOUNT THE PAGE THINKS IT IS

   A browser holds ONE session cookie, but each tab keeps its own idea of who it
   is (sessionStorage). So a second trainee signing in on the same browser —
   another tab, a ticketed link from their course, a shared training-room
   computer — replaces that cookie under every page already open. Those pages go
   on working as the first trainee while every request they send authenticates
   as the second: their case saves (case_repository.owner_username), time
   entries, drill results, "online" row and mirrored screen were all filed under
   whoever signed in last, and reads came back as that account's data. That is
   what made 👁 Watch live show the wrong trainee, and it put one trainee's work
   in another's My cases.

   So every request from a CASEVINE page says which account it believes it is:
   X-TVC-As (app.js puts it on every /api/ request), or `as` in the JSON body of
   the heartbeat and the live screen, which already carry it. When that isn't the
   account the request authenticated as, nothing is read or written — 409
   SESSION_CHANGED — and the page signs itself out of that tab. The cookie is
   left alone: it belongs to the trainee who signed in last, who carries on.

   It is only ever used to REFUSE, so a page naming the wrong account can only
   lock itself out, never reach anyone else's data. A request that says nothing
   (a page open from before this, an <img src="/api/file?…">) is left alone.
   ===================================================================== */
export const AS_HEADER = 'X-TVC-As';
/** The account the page sending this request believes it is ('' when it doesn't say). */
export function claimedAccount(request, body) {
    const h = request && request.headers ? request.headers.get(AS_HEADER) : '';
    const v = (typeof h === 'string' && h.trim()) || (body && typeof body.as === 'string' ? body.as.trim() : '');
    return String(v || '').slice(0, 80);
}
/** True when the page says it is someone other than the account this request authenticated as. */
export const wrongAccount = (claimed, username) => !!claimed && claimed !== username;
export const sessionChangedResponse = () => json({
    success: false, code: 'SESSION_CHANGED',
    error: 'This browser is signed in as someone else now. Open CASEVINE again from your course to carry on.'
}, 409);

/**
 * Verifies the caller's session cookie. Use this at the top of any
 * endpoint that returns or mutates real data — never trust a
 * username/batchId/userType sent in the request body or query string.
 */
export async function requireSession(request, env, { adminOnly = false, skipHeartbeatCheck = false } = {}) {
    const token = getCookie(request, 'tvc_session');
    const payload = await verifySessionToken(token, env.SESSION_SECRET);
    if (!payload) {
        return { ok: false, response: json({ success: false, error: 'Not authenticated.', code: 'NOT_AUTHENTICATED' }, 401) };
    }
    // Every endpoint comes through here, so this is the one place the check belongs: a page that is no
    // longer the account it thinks it is neither reads nor writes. See the note above. Checked before
    // any database work, so a stale tab costs nothing. The heartbeat and the live screen check their
    // body's `as` as well, which arrives the same way.
    if (wrongAccount(claimedAccount(request), payload.username)) {
        return { ok: false, response: sessionChangedResponse() };
    }
    // /api/heartbeat's own POST handler is the one call site that passes
    // skipHeartbeatCheck: true. Its entire purpose is to refresh the
    // heartbeat row, so requiring an already-fresh heartbeat to get past
    // this check creates a deadlock — one late ping (redirect delay, a
    // throttled background tab, ordinary network jitter) trips
    // isSessionHeartbeatAlive, which locks the endpoint that's supposed to
    // fix that out for the rest of the token's lifetime. Every other
    // caller still goes through the freshness check as before.
    if (!skipHeartbeatCheck) {
        const alive = await isSessionHeartbeatAlive(env.DB, payload.username);
        if (!alive) {
            return { ok: false, response: json({ success: false, error: 'Session expired.', code: 'SESSION_EXPIRED' }, 401) };
        }
    }
    // Re-check the account's live status on every request, not just at
    // login. A signed session token + a live heartbeat alone would
    // otherwise keep working for the whole sign-in even after an admin suspends
    // (see suspend-user.js) or permanently revokes (see revoke-user.js)
    // the account — this is what makes both of those take effect against
    // an already-open session immediately instead of on next login.
    const liveUser = await env.DB.prepare(`SELECT status FROM users WHERE username = ?`).bind(payload.username).first();
    if (!liveUser || liveUser.status !== 'Approved') {
        return { ok: false, response: json({ success: false, error: 'Your access has been revoked.', code: 'ACCESS_REVOKED' }, 401) };
    }
    if (adminOnly && payload.userType !== 'Admin') {
        return { ok: false, response: json({ success: false, error: 'Admin access required.' }, 403) };
    }
    return { ok: true, session: payload };
}

/* =====================================================================
   FILES FROM THE DOCUMENTS BUCKET (upload.js stores, file.js serves)
   Files are served from this site, so one a browser would run (HTML, SVG,
   XML, scripts) would run as whoever opened it. Only these types open in
   the browser; anything else is sent as a download.
   ===================================================================== */
export const INLINE_FILE_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'text/plain']);
export function fileTypeIsInline(type) {
    return INLINE_FILE_TYPES.has(String(type || '').split(';')[0].trim().toLowerCase());
}

/* =====================================================================
   MASTER ACCOUNT
   There is exactly one Master Account, identified by username. It has two
   special properties enforced wherever revocation decisions are made
   (see revoke-user.js):
     1. It is the ONLY account allowed to revoke another Admin.
     2. It can never itself be revoked, by anyone, including itself.
   ===================================================================== */
export const MASTER_USERNAME = 'MASTERLEI';

/** True if this session belongs to the one, un-revokable Master Account. */
export function isMaster(session) {
    return !!session && session.username === MASTER_USERNAME;
}

/**
 * Builds a person's display name from their users-table row fields.
 * Shared so login.js, register.js, and case-repository.js can't drift out
 * of sync on how a name is assembled.
 */
export function buildFullName(user) {
    if (!user) return '';
    return [user.first_name, user.mi ? user.mi.replace(/\.$/, '') + '.' : '', user.last_name].filter(Boolean).join(' ')
        + (user.suffix ? ', ' + user.suffix : '');
}

/**
 * Shared permission check for the server-side Case Repository: only the
 * case's original owner or an Admin may modify/delete it. Everyone else
 * gets read-only access (and, for drafts, no access at all — see
 * case-repository.js).
 */
export function isOwnerOrAdmin(session, ownerUsername) {
    return !!session && (session.userType === 'Admin' || session.username === ownerUsername);
}

/* =====================================================================
   AUTOMATED CASE REVIEW (Phase 1 — rule-based only; AI-powered writing
   review is a later phase, layered on top of this same findings array
   rather than replacing it).

   Runs once per successful case save (see case-repository.js). Checks
   only fields with a dedicated, reliable column or explicit content key
   — deliberately does NOT try to parse the positional contenteditable
   array (fragile, DOM-order-dependent), so this stays robust as the case
   editor's markup evolves. `content` is the parsed case content object;
   `row` is the case_repository columns being saved (post-update values,
   not a fresh DB read).

   PHASE-AWARE: severity depends on where the case actually is in its
   lifecycle (see PHASE_STAGES below, grouping the #phase-selector
   options in index.html by stage). A missing Trial Date at Intake is normal, not
   a problem — the same gap once a case reaches Litigation is a real one.
   Litigation-specific fields are skipped entirely before that stage
   instead of being reported as findings at all, so the checklist stays
   relevant to what a trainee should actually be doing right now rather
   than penalizing them for steps that legitimately haven't come up yet.
   ===================================================================== */
// The case statuses (#phase-selector in index.html) grouped by stage. Cases saved
// before the firm's status list came in carry the old phase names, listed here too.
// The saved phase is the header's display text (upper case), so matching ignores case.
//   0 intake · 1 treating (and the drop statuses) · 2 demand · 3 settled / closing
//   4 litigation pending or under review · 5 in litigation
const PHASE_STAGES = [
    [0, ['Intake']],
    [1, ['Treating', 'Drop Review', 'Pending Drop', 'Dropped', 'Dropped Lien', 'Referral',
        'Investigation', 'Treatment', 'Dropped Case', 'Referred Out']],
    [2, ['Pending Demand', 'Demand Writing', 'BI Demanded', 'BI Settlement Negotiations', 'UM or UIM Demanded', 'UM or UIM Settlement Negotiations',
        'Demand Review', 'Bi Demand', 'BI Settlement Nego', 'UM Demand']],
    [3, ['BI Settled', 'UM or UIM Settled', 'Disbursement', 'Closed', 'Storage', 'Litigation Settled',
        'UM settlement', 'Lien Negotiations', 'Settled']],
    [4, ['Pending Litigation/ Lit', 'Litigation review']],
    [5, ['Litigation Initiated', 'Service', 'Pending Response', 'Litigation Discovery', 'Deposition', 'Mediation', 'Arbitration', 'Trial Prep', 'Trial', 'Pre-trial',
        'Litigation review – Litigation Initiated', 'Litigation review – Service', 'Litigation review – Pending Response', 'Litigation review – Litigation Discovery', 'Litigation review – Deposition', 'Litigation review – Trial',
        'Litigation', 'Discovery', 'Post Trial']],
];
const PHASE_STAGE = new Map(PHASE_STAGES.flatMap(([stage, names]) => names.map(n => [n.toLowerCase(), stage])));
export function phaseStage(phase) {
    return PHASE_STAGE.get(String(phase || '').trim().toLowerCase()) ?? 0; // unrecognized/blank phase treated as earliest
}

export function runAutomatedReview(content, row) {
    const findings = [];
    const push = (check, status, message) => findings.push({ check, status, message });
    const phase = row.phase || 'Intake';
    const stage = phaseStage(phase);
    const reachedDemand = stage >= 2;
    const reachedLitigation = stage >= 5;
    const pastEarlyStage = stage >= 1;

    const clientName = (row.client_name || '').trim();
    if (!clientName || clientName === 'Unnamed Client') {
        push('Client Name', 'fail', 'No client name has been entered.');
    } else {
        push('Client Name', 'pass', 'Client name is on file.');
    }

    // SOL is a hard deadline from day one, regardless of phase — never
    // downgraded or skipped.
    if (!(row.sol_bar || '').trim()) {
        push('SOL Deadline (Summary Bar)', 'fail', 'Statute of limitations date is missing — this is a critical deadline.');
    } else {
        push('SOL Deadline (Summary Bar)', 'pass', 'SOL deadline is recorded.');
    }

    if (!(row.date_of_loss || '').trim()) {
        push('Date of Loss', pastEarlyStage ? 'fail' : 'warning',
            pastEarlyStage
                ? `Date of loss is still missing at the ${phase} stage — this should be locked in by now.`
                : 'Date of loss has not been entered yet.');
    } else {
        push('Date of Loss', 'pass', 'Date of loss is recorded.');
    }

    const attorney = (content && content.attorney || '').trim();
    if (!attorney) {
        push('Attorney Assigned', reachedDemand ? 'fail' : 'warning',
            reachedDemand
                ? `No attorney has been assigned, and the case is already at ${phase}.`
                : 'No attorney has been assigned to this case.');
    } else {
        push('Attorney Assigned', 'pass', `Attorney assigned: ${attorney}.`);
    }

    const caseManager = (content && content.caseManager || '').trim();
    if (!caseManager) {
        push('Case Manager Assigned', reachedDemand ? 'fail' : 'warning',
            reachedDemand
                ? `No case manager has been assigned, and the case is already at ${phase}.`
                : 'No case manager has been assigned to this case.');
    } else {
        push('Case Manager Assigned', 'pass', `Case manager assigned: ${caseManager}.`);
    }

    // Litigation-specific dates: not relevant before the case goes to
    // litigation (pending or under review: warnings; in litigation: gaps),
    // so they're left off the checklist entirely rather than reported as a gap.
    if (stage >= 4) {
        const litigationFields = [
            ['sol_litigation', 'Statute (Litigation Tab)'],
            ['complaint_filed', 'Complaint Filed'],
            ['discovery_cutoff', 'Discovery Cut-off'],
            ['trial_date', 'Trial Date'],
        ];
        for (const [col, label] of litigationFields) {
            if (!(row[col] || '').trim()) {
                push(label, reachedLitigation ? 'fail' : 'warning',
                    reachedLitigation
                        ? `${label} is missing and the case is already in Litigation.`
                        : `${label} has not been entered yet.`);
            } else {
                push(label, 'pass', `${label} is recorded.`);
            }
        }
    }

    // Robust to exactly where in the saved content a document link lives —
    // searches the whole serialized blob rather than a specific position.
    const serialized = JSON.stringify(content || {});
    const hasDocs = serialized.includes('/api/file?key=');
    if (!hasDocs) {
        push('Documents Uploaded', reachedDemand ? 'fail' : 'warning',
            reachedDemand
                ? `No documents uploaded to Doc Hub, but the case is already at ${phase} — a demand package should have supporting documents by now.`
                : 'No documents have been uploaded to Doc Hub yet (e.g. a demand letter).');
    } else {
        push('Documents Uploaded', 'pass', 'At least one document has been uploaded to Doc Hub.');
    }

    return findings;
}


// Plain calendar days since the trainee's registration training_start_date
// (inclusive — the start date itself is Day 1). Deliberately NOT
// business-day-aware like the training simulation calendar — this is a
// simple elapsed-day counter, not a scheduling tool.
export function computeTrainingDay(trainingStartDate) {
    if (!trainingStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(trainingStartDate)) return null;
    const start = new Date(trainingStartDate + 'T00:00:00Z');
    const now = new Date();
    const todayUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const diffDays = Math.round((todayUTC - start) / 86400000);
    return diffDays + 1;
}

// The 12 named, structured sections every case's content.html carries (see
// buildCaseContentPayload() in app.js) — matched by the exact keys used
// there, so this must be updated if that object's keys ever change.
const SECTION_LABELS = {
    pass: 'Passengers', facs: 'Facilities', chrono: 'Treatment Chronology',
    fin: 'Finance', pipum: 'PIP/UM Insurance', bi: 'BI Insurance',
    docs: 'Doc Hub Documents', lit: 'Litigation', liens: 'Liens',
    notes: 'Notes', tasks: 'Tasks', police: 'Police Report Narrative',
};
// The explicit named fields captured outside content.html (see
// buildCaseContentPayload() in app.js — attorney/caseManager/date fields).
const NAMED_FIELD_LABELS = [
    ['attorney', 'Attorney'], ['caseManager', 'Case Manager'],
    ['dateOfLoss', 'Date of Loss'], ['solBar', 'SOL (Summary Bar)'],
    ['solLitigation', 'Statute (Litigation Tab)'], ['complaintFiled', 'Complaint Filed'],
    ['discoveryCutoff', 'Discovery Cut-off'], ['trialDate', 'Trial Date'],
];

// Compares the PREVIOUS saved content against the one just saved and
// returns which of the 20 tracked areas actually changed — this is what
// answers "what did the trainee actually update in this save" on the
// dashboard, as distinct from runAutomatedReview()'s static completeness
// checklist. oldContent is null for a brand-new case (everything present
// is reported as "added", nothing as "changed"). Compares trimmed values,
// so whitespace-only differences (e.g. re-saving without editing) don't
// falsely show up as a change.
export function detectChangedSections(oldContent, newContent) {
    const oldHtml = (oldContent && oldContent.html) || {};
    const newHtml = (newContent && newContent.html) || {};
    const changed = [];
    for (const [key, label] of Object.entries(SECTION_LABELS)) {
        const oldVal = (oldHtml[key] || '').trim();
        const newVal = (newHtml[key] || '').trim();
        if (oldVal !== newVal) changed.push({ key, label, wasEmpty: !oldVal, isEmpty: !newVal });
    }
    for (const [key, label] of NAMED_FIELD_LABELS) {
        const oldVal = ((oldContent && oldContent[key]) || '').trim();
        const newVal = ((newContent && newContent[key]) || '').trim();
        if (oldVal !== newVal) changed.push({ key, label, wasEmpty: !oldVal, isEmpty: !newVal });
    }
    return changed;
}


/* =====================================================================
   PASSWORD HASHING (PBKDF2-SHA256 via Web Crypto — no external deps
   needed, works in the Workers/Pages runtime).

   Stored format: pbkdf2:<iterations>:<saltB64url>:<hashB64url>

   isLegacyPlaintext()/upgradePasswordHash() exist so existing accounts
   (currently stored as plaintext) keep working and get transparently
   upgraded to a hash the next time that user logs in successfully —
   no manual DB migration required.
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
    if (!stored) return false;
    if (!stored.startsWith('pbkdf2:')) {
        // Legacy plaintext row.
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
    return !!stored && !stored.startsWith('pbkdf2:');
}

export async function upgradePasswordHash(db, userId, plainPassword) {
    try {
        const newHash = await hashPassword(plainPassword);
        await db.prepare(`UPDATE users SET password = ? WHERE id = ?`).bind(newHash, userId).run();
    } catch (e) {
        // Never let a migration failure break the login/lock flow.
        console.error('password upgrade failed', e);
    }
}

/* =====================================================================
   BATCH ID / CREDENTIAL HELPERS
   ===================================================================== */
// Batch ID format: B<MM><DD><YY>, e.g. B100526 for 5 October 2026: B and the date the batch
// started. (Batch IDs given out before October 2026 are B<DD><MM><YY>, e.g. B300926: they're
// kept as they are, so a batch keeps its ID.) Trainees type theirs at registration
// (register.js); an Admin can change it (update-batch.js). The CMS issues one itself only
// for a trainer's account (login.js, from the day it's made) and for a registration that
// has none when it's approved (update-status.js). Batch IDs are shared by a batch, so
// they aren't unique (the batch_id_counter table that numbered the old long form,
// B<DDMMYYYY>-TVC<TYPE>-<XXX>, a per-trainee number, isn't used any more).

// A Batch ID in its one form, B + six digits, from what's typed or stored: capitals,
// spaces and dashes don't matter, the B may be left off, a four-digit year is shortened,
// and the longer forms the CMS used before (B30092026, B30092026-TVCADMIN-003) lose the
// trainee number. The digits keep their order, so a Batch ID given out as B + DDMMYY
// reads the same as before. They must be a real date, as MMDDYY (or the older DDMMYY).
// null when it isn't a Batch ID.
const realDay = (mm, dd, yy) => { const d = new Date(Date.UTC(2000 + yy, mm - 1, dd)); return mm >= 1 && mm <= 12 && dd >= 1 && d.getUTCMonth() === mm - 1; };
export function canonicalBatch(raw) {
    const v = String(raw || '').toUpperCase().replace(/[\s\-]/g, '');
    const m = /^B?(\d{2})(\d{2})(\d{4}|\d{2})(?:TVC[A-Z]*\d+)?$/.exec(v);
    if (!m) return null;
    const a = +m[1], b = +m[2], yy = m[3].slice(-2);
    if (!realDay(a, b, +yy) && !realDay(b, a, +yy)) return null;
    return `B${m[1]}${m[2]}${yy}`;
}
// A Batch ID as a trainee types it at registration, or an Admin edits it (update-batch.js):
// '' when blank, null when it isn't valid, otherwise B + six digits (canonicalBatch).
export function cleanBatchId(raw) {
    if (!String(raw || '').trim()) return '';
    return canonicalBatch(raw);
}
// The same Batch ID whatever its form (signing in, name sign-in). Older values that
// aren't dates (e.g. a guest account's) compare as typed, ignoring capitals and spacing.
export const batchKey = (s) => (canonicalBatch(s) || String(s || '')).toLowerCase().replace(/[^a-z0-9]/g, '');

// B + MMDDYY for a date (today when none). db and userType are no longer needed, kept for the callers.
export async function nextBatchId(db, userType, referenceDate) {
    const d = referenceDate ? new Date(referenceDate) : new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `B${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${String(d.getUTCFullYear()).slice(-2)}`;
}

// Batch IDs saved in the old long forms, rewritten as B + six digits (the date as it was
// given, DDMMYY, without the trainee number): B30092026 and B30092026-TVCADMIN-003 become
// B300926, and B300926-TVCTRAINEE-004 becomes B300926. Runs at sign-in (login.js,
// portal-login.js), once per worker; after the first run there's nothing left to change.
let batchIdsShortened = false;
export async function shortenOldBatchIds(db) {
    if (batchIdsShortened) return;
    batchIdsShortened = true;
    const set = `batch_id = 'B' || substr(batch_id, 2, 4) || substr(batch_id, 8, 2)`;
    const where = `batch_id GLOB 'B[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]' OR batch_id GLOB 'B[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-TVC*'`;
    // (six digits followed by the trainee number: just the six digits)
    const set6 = `batch_id = substr(batch_id, 1, 7)`, where6 = `batch_id GLOB 'B[0-9][0-9][0-9][0-9][0-9][0-9]-TVC*'`;
    // One trip to the database for each table, both at once (D1 is far from some trainees: four trips one after another
    // added most of a second to the first sign-in on a fresh server)
    const both = (table) => typeof db.batch === 'function'
        ? db.batch([db.prepare(`UPDATE ${table} SET ${set} WHERE ${where}`), db.prepare(`UPDATE ${table} SET ${set6} WHERE ${where6}`)])
        : db.prepare(`UPDATE ${table} SET ${set} WHERE ${where}`).run().then(() => db.prepare(`UPDATE ${table} SET ${set6} WHERE ${where6}`).run());
    await Promise.all([
        both('users').catch(() => { batchIdsShortened = false; }),
        both('heartbeats').catch(() => { /* no heartbeats table yet */ })
    ]);
}

/* =====================================================================
   PERMANENT REVOCATION / TOMBSTONE
   "Permanent Revocation" deletes the live users row entirely (disabling
   login), while keeping that user's saved cases intact (cases are linked
   by username, not by a foreign key to this row — see cases.js). To make
   sure a brand-new registrant can never accidentally inherit a deleted
   user's old cases by re-using their username, every deleted username is
   recorded here and permanently blocked from re-registration (see
   isUsernameTombstoned(), used by register.js).

   Requires this table to exist (run once via wrangler d1 execute):
     CREATE TABLE IF NOT EXISTS deleted_users (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       username TEXT NOT NULL,
       user_type TEXT,
       batch_id TEXT,
       email TEXT,
       full_name TEXT,
       deleted_by TEXT,
       deleted_at TEXT NOT NULL
     );
   ===================================================================== */
export async function tombstoneUser(db, user, deletedByUsername) {
    const fullName = [user.first_name, user.mi, user.last_name].filter(Boolean).join(' ');
    await db.prepare(
        `INSERT INTO deleted_users (username, user_type, batch_id, email, full_name, deleted_by, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`
    ).bind(user.username, user.user_type, user.batch_id || null, user.email || null, fullName, deletedByUsername || null).run();
}

export async function isUsernameTombstoned(db, username) {
    const row = await db.prepare(`SELECT 1 AS ok FROM deleted_users WHERE username = ? LIMIT 1`).bind(username).first();
    return !!row;
}

/* =====================================================================
   CASE ID GENERATION (server-enforced, cross-device unique)
   Format: CV-<Year>-<TypeCode>-<XXXXXX>

   The XXXXXX sequence comes from a single-row counter table incremented
   with `UPDATE ... RETURNING`. This is one atomic SQL statement — D1
   executes each individual statement atomically even though it doesn't
   support multi-statement BEGIN/COMMIT transactions — so two Save Case
   requests arriving from different devices at the same moment can never
   receive the same number.

   Requires this table to exist (run once via wrangler d1 execute):
     CREATE TABLE IF NOT EXISTS case_id_counter (
       id INTEGER PRIMARY KEY CHECK (id = 1),
       value INTEGER NOT NULL DEFAULT 0
     );
     INSERT OR IGNORE INTO case_id_counter (id, value) VALUES (1, 0);
   ===================================================================== */
export async function nextCaseId(db, typeCode) {
    const row = await db.prepare(
        `UPDATE case_id_counter SET value = value + 1 WHERE id = 1 RETURNING value`
    ).first();
    if (!row || typeof row.value !== 'number') {
        throw new Error('case_id_counter is not set up — run the migration (see _utils.js nextCaseId comment) before issuing Case IDs.');
    }
    const year = new Date().getUTCFullYear();
    const safeType = (typeCode || 'CASE').toString().replace(/[^A-Za-z0-9]/g, '').toUpperCase().substring(0, 4) || 'CASE';
    const xxx = String(row.value).padStart(6, '0');
    return `CV-${year}-${safeType}-${xxx}`;
}

/* =====================================================================
   PRINT SEQUENCE GENERATION (server-enforced, cross-device unique)
   Tracks how many times a given case's PDF summary has been downloaded,
   as a real atomic per-case counter — mirrors nextCaseId()'s pattern, so
   two people downloading the same case from two different devices at the
   same moment can never receive the same sequence number. This replaces
   an earlier implementation that tracked downloadCount purely in
   client-side localStorage, which could not be kept unique across
   devices/users at all.

   Requires this table to exist (run once via wrangler d1 execute):
     CREATE TABLE IF NOT EXISTS print_sequence_counter (
       case_id TEXT PRIMARY KEY,
       value INTEGER NOT NULL DEFAULT 0
     );
   ===================================================================== */
export async function nextPrintSequence(db, caseId) {
    const row = await db.prepare(
        `INSERT INTO print_sequence_counter (case_id, value) VALUES (?, 1)
         ON CONFLICT(case_id) DO UPDATE SET value = value + 1
         RETURNING value`
    ).bind(caseId).first();
    if (!row || typeof row.value !== 'number') {
        throw new Error('print_sequence_counter is not set up — run the migration (see _utils.js nextPrintSequence comment) before issuing print sequences.');
    }
    return row.value;
}

export async function logActivity(db, actorUsername, actorBatch, action, details) {
    try {
        await db.prepare(
            `INSERT INTO activity_log (actor_username, actor_batch, action, details) VALUES (?, ?, ?, ?)`
        ).bind(actorUsername || null, actorBatch || null, action, details ? JSON.stringify(details) : null).run();
    } catch (e) {
        console.error('activity log failed', e);
    }
}
