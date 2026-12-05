// Single sign-on from the Virtual Circle Training Portal (the same signed ticket the training programs use).
// The CMS checks a ticket one of two ways:
//   - with PORTAL_SSO_SECRET set here: it checks the signature itself (below);
//   - without it: it sends the ticket back to the Portal (/api/verify-ticket) and trusts only the Portal's answer.
//     The Portal holds the secret, so nothing has to be copied to the CMS for sign-in to be Portal-only.
//   ticket = base64url(JSON {first,last,b,exp}) + "." + base64url(HMAC-SHA256(key "portal-sso:" + PORTAL_SSO_SECRET, payload))
//   an administrator's ticket is {r:"a", n: their name on the Portal, exp}: it signs them in as that trainer
// Everyone signs in on the Portal; the CMS does not sign anyone in by a typed name or a username alone once
// PORTAL_SSO_SECRET (and the admin password) are set. Until then it behaves as before, so nothing breaks mid-setup.
import { portalBase } from './_site.js';
const MAX_AHEAD_MS = 10 * 60 * 1000;
const enc = new TextEncoder();

export const portalSecret = (env) => String(env.PORTAL_SSO_SECRET || '').trim();
export const adminPasswordsSet = (env) => !!String(env.MASTER_ADMIN_PASSWORD || '').trim();   // true/false only: it's sent to the browser (api/portal-login.js), so never the password itself
// Portal-only needs only the admin password to be set (the same condition the training programs use for their lock-in).
// PORTAL_ONLY=off is the way back to the old sign-ins (the CMS's own tests use it); leave it unset in production.
export const portalOnly = (env) => adminPasswordsSet(env) && String(env.PORTAL_ONLY || '').trim().toLowerCase() !== 'off';
// The Portal's ticket check: PORTAL_VERIFY_URL if set, else PORTAL_URL + /api/verify-ticket (functions/_site.js). Nothing is built in:
// with neither set (and no PORTAL_SSO_SECRET), a ticket can't be checked and is refused as 'unreachable'.

function b64url(bytes) {
    let s = '';
    new Uint8Array(bytes).forEach(b => { s += String.fromCharCode(b); });
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function same(a, b) {
    if (a.length !== b.length) return false;
    let d = 0;
    for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
}

// Returns { system:true } | { admin:true } | { first, last, batch } | null; `why.r` says why a ticket was refused.
export async function readPortalTicket(env, ticket, why = {}) {
    const secret = portalSecret(env);
    if (!secret) return readViaPortal(env, ticket, why);
    const parts = String(ticket || '').split('.');
    if (parts.length !== 2) { why.r = 'format'; return null; }
    const key = await crypto.subtle.importKey('raw', enc.encode('portal-sso:' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const good = b64url(await crypto.subtle.sign('HMAC', key, enc.encode(parts[0])));
    if (!same(good, parts[1])) { why.r = 'signature'; return null; }
    let t;
    try { t = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(parts[0].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))); } catch (e) { why.r = 'format'; return null; }
    const exp = Number(t && t.exp);
    if (!exp || Date.now() > exp || exp - Date.now() > MAX_AHEAD_MS) { why.r = 'expired'; return null; }
    if (t.r === 's') return { system: true };   // the Portal's own server-side tools: never signs a person in
    if (t.r === 'a') return { admin: true, name: String(t.n || '').trim().slice(0, 60) };
    const first = String(t.first || '').trim(), last = String(t.last || '').trim(), batch = String(t.b || '').trim();
    if (!first || !last) { why.r = 'format'; return null; }
    return { first, last, batch };
}

// An administrator's ticket signs them in once: its signature is noted for 10 minutes (longer than a ticket lives), and the
// same ticket again is refused, so a link copied out of the address bar can't sign anyone in a second time.
export async function useTicketOnce(db, ticket) {
    const key = String(ticket || '').split('.').pop().slice(0, 43);
    if (!key) return false;
    await db.prepare(`CREATE TABLE IF NOT EXISTS sso_used (sig TEXT PRIMARY KEY, at INTEGER NOT NULL)`).run();
    await db.prepare(`DELETE FROM sso_used WHERE at < ?`).bind(Date.now() - 10 * 60 * 1000).run();
    try { await db.prepare(`INSERT INTO sso_used (sig, at) VALUES (?, ?)`).bind(key, Date.now()).run(); } catch (e) { return false; }
    return true;
}

// No secret here: the Portal checks the ticket and says who it vouches for.
async function readViaPortal(env, ticket, why) {
    let res, out;
    try {
        const verifyUrl = String(env.PORTAL_VERIFY_URL || '').trim() || (portalBase(env) ? portalBase(env) + '/api/verify-ticket' : '');
        if (!verifyUrl) { why.r = 'unreachable'; return null; }
        res = await fetch(verifyUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket: String(ticket || '') }) });
        out = await res.json();
    } catch (e) { why.r = 'unreachable'; return null; }
    if (!out || !out.ok) { why.r = (out && out.code) || 'format'; return null; }
    if (out.system) return { system: true };
    if (out.admin) return { admin: true, name: String(out.name || '').trim().slice(0, 60) };
    const first = String(out.first || '').trim(), last = String(out.last || '').trim(), batch = String(out.batch || '').trim();
    if (!first || !last) { why.r = 'format'; return null; }
    return { first, last, batch };
}
