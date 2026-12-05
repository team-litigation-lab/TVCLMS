import { requireSession, b64url, isMaster, buildFullName, courseUrl } from '../_utils.js';
import { suiteUnlocked } from '../_paywall.js';

// Opens a training program for the signed-in trainee or administrator, with no second sign-in there.
//
// GET /api/launch?program=<topic key>   (they must be logged in on this portal)
//
// The program trusts a short-lived ticket this function signs with PORTAL_SSO_SECRET (the same
// secret is set on the program's Worker). The ticket says who the trainee is, from their portal
// account: first name, last name and batch. It is good for 5 minutes, and only for the program
// it was made for: p (its audience) names the program's topic key, or the tool's id, and every program refuses a ticket
// whose p isn't its own topic key. Each program takes a ticket once, so a copied link is no use later.
//
//   ticket = base64url(JSON {first, last, b, u, full, p, exp, j}) + "." + base64url(HMAC-SHA256("portal-sso:" + secret, that text))
//
// u: the trainee's Portal account id (users.id): it stays the same when their name or Batch ID is corrected, so a course can
// find their record after a change (Case Management's uid index). j: random, so no two tickets are alike.
//
// full: the trainee's whole name as registered (with a middle initial and suffix), for display only: a program's trainee ID
// stays first + last + batch. Deploy order: the Portal first (programs that don't check p yet ignore it), then the programs
// (they refuse a ticket whose p is another program's; one with no p is still taken during the rollout); see
// reports/platform-qa/2026-11-19-portal.md "Fixes applied".
//
// Only programs whose site accepts tickets are listed. The others still open directly, until they
// get js/portal-gate.js and the Worker endpoints too (see the Foundational-Training repo).
export const SSO_PROGRAMS = {
    'STANDARD TRAINING': 'https://foundational-training.COURSE_DOMAIN/',
    'EA  PA TRAINING-OUTSOURCED MANP': 'https://ea-pa-training.COURSE_DOMAIN/',
    'CM TRAINING': 'https://case-management-training.COURSE_DOMAIN/',
    'PROPERTY DAMAGE': 'https://propertydamageclaimstraining.COURSE_DOMAIN/',
    'MEDSUM AND DEMAND': 'https://medsumanddemandtraining.COURSE_DOMAIN/',
    'LIEN NEGOTIATION': 'https://liennegotiatortraining.COURSE_DOMAIN/',
    'SETTLEMENTS CLOSING': 'https://closingspecialisttraining.COURSE_DOMAIN/',
    'HEALTH SUBRO': 'https://healthsubrotraining.COURSE_DOMAIN/',
    'LIEN VERIFICATION': 'https://lienverificationtraining.COURSE_DOMAIN/',
    // (a static five-day course: it opens from here once an admin approves access, and keeps its progress in the browser for now)
    'IMMIGRATION LAW': 'https://immigrationlawtraining.COURSE_DOMAIN/'
};
// Shared tools that aren't programs: any signed-in, approved person opens them (no program access to request).
// ringchannel is RING CIRCLE (the ringchannel repo), the VOIP phone for trainer-led mock calls and the home of the
// 📞 Call Simulator (to=calls). It has no sign-in of its own:
// a trainee's ticket opens their phone, and an administrator's opens the console as a trainer (ADMIN_TICKET_TOOLS). It checks
// tickets at its /api/auth/portal (with PORTAL_SSO_SECRET, or here at /api/verify-ticket), and each one works only once there.
export const SSO_TOOLS = {
    cms: 'https://tvc-casevine.COURSE_DOMAIN/',
    kb: 'https://tvc-vault.COURSE_DOMAIN/',
    ringchannel: 'https://tvc-ringcircle.COURSE_DOMAIN/'
};
// Administrators sign in once, here on the Portal, with their own admin account. Every training program and the
// tools listed here open signed in as that trainer from a ticket { r: 'a', n: their name }, which each accepts only once
// (the Master Account's ticket has no name: it opens as the Master Account there). No platform asks for a password again.
export const ADMIN_TICKET_TOOLS = ['ringchannel', 'cms', 'kb'];
const TICKET_TTL_MS = 5 * 60 * 1000;
// Where inside a program or tool a link lands (?to=): a program's own Live Roleplay, the CMS Front Desk Drill, the CMS's
// RING CIRCLE's 💬 Client Messaging (to=messages, messagesQuery) and its 💬 Automated Messaging (to=automessages,
// autoMessagesQuery: the texting simulator, where the firm's automation texts a client and the trainee answers), or the
// Call Simulator (to=calls: every platform's Call Simulator opens on RING CIRCLE's 🎧 Practice, on the line the link
// names, callsQuery), or RING CIRCLE's 🎧 Practice (to=aicall: an AI caller rings the trainee) or console (to=console: a
// trainer sends AI callers).
// Only these are allowed, and each only on its own tool, so a link can't send anyone anywhere else.
// cmkb: the Knowledge Base's Case Management collection, where the Case Management Training course's handouts are (its
// 📚 Knowledge Base link).
// blueprint: a program's (or a tool's) own Blueprint, the only way in: the No Blueprint rule keeps every Blueprint
// button and link out of the programs and tools, and the Main Portal's 🧭 Blueprint menu links here instead.
const LANDINGS = { roleplay: { hash: '#/crisisroleplay' }, drill: { query: '&drill=1', tool: 'cms' }, messages: { tool: 'ringchannel' }, calls: { hash: '#/practice', tool: 'ringchannel' },
    aicall: { hash: '#/practice', tool: 'ringchannel' }, console: { hash: '#/console', tool: 'ringchannel' }, automessages: { tool: 'ringchannel' },
    cmkb: { hash: '#/c/case-management', tool: 'kb' }, blueprint: { hash: '#/blueprint', also: ['kb', 'cms', 'ringchannel'] } };
function landing(to, isTool, params, tool) {
    const l = Object.prototype.hasOwnProperty.call(LANDINGS, to) ? LANDINGS[to] : null;
    if (!l || (l.tool && (!isTool || l.tool !== tool)) || (!l.tool && isTool && !(l.also || []).includes(tool))) return { query: '', hash: '' };
    if (to === 'calls') { const q = callsQuery(params); return { query: q ? '&' + q : '', hash: l.hash }; }
    if (to === 'messages') return { query: '&' + messagesQuery(params), hash: '' };
    if (to === 'automessages') return { query: '&' + autoMessagesQuery(params), hash: '' };
    return { query: l.query || '', hash: l.hash || '' };
}
/* 💬 Client Messaging on RING CIRCLE (to=messages): its conversations on the Training Library files, by program. What a link
   may say: ?program= reception | intake | cm | md | pd | ea (the tab it opens on), ?thread= a conversation's id (it starts
   it), ?mode=graded (graded). Anything else is dropped. */
const MESSAGE_PROGRAMS = ['reception', 'intake', 'cm', 'md', 'pd', 'ea'];
export function messagesQuery(params) {
    const q = new URLSearchParams({ messages: '1' });
    const program = String(params.get('program') || '').trim().toLowerCase();
    if (MESSAGE_PROGRAMS.includes(program)) q.set('program', program);
    const thread = String(params.get('thread') || '').trim().toLowerCase();
    if (/^[a-z]{2}_[a-z]{2,24}$/.test(thread)) q.set('thread', thread);
    if (String(params.get('mode') || '').toLowerCase() === 'graded') q.set('mode', 'graded');
    return q.toString();
}
/* 💬 Automated Messaging on RING CIRCLE (to=automessages): the texting simulator, where the firm's
   automation texts a client, the client texts back, and the trainee answers the thread. It is Ring
   Channel's, as the Call Simulator is, and it reads the same things a Client Messaging link says, so one
   card can send a trainee to either: ?thread= a thread's id (it opens at once), ?program= the course it
   counts in, ?mode=graded (graded: scored on the Client Messaging Metrics, and it counts in the course).
   Anything else is dropped. A graded thread comes back to /api/call-results with kind: 'message', filed
   as the Client Messaging simulator on its own line, 'Automated Messaging'. */
const AUTO_MESSAGE_PROGRAMS = ['FT', 'CM', 'PD', 'EA', 'MD'];
export function autoMessagesQuery(params) {
    const q = new URLSearchParams({ messaging: '1' });
    const thread = String(params.get('thread') || '').trim().toLowerCase();
    if (/^am_[a-z]{2,24}$/.test(thread)) q.set('thread', thread);
    const program = String(params.get('program') || '').trim().toUpperCase();
    if (AUTO_MESSAGE_PROGRAMS.includes(program)) q.set('program', program);
    if (params.get('mode') === 'graded' || params.get('graded') === '1') q.set('mode', 'graded');
    return q.toString();
}

/* The Call Simulator's line from a link (the Portal's /simulators/call.html and Simulators page, a course, a program).
   Every Call Simulator is RING CIRCLE's: the calls are taken on the training phone itself, graded on the line's
   Mock Calls Metrics, and each graded call goes back to the Portal's /api/call-results, so it counts in the trainee's
   course exactly as before. What a link may say:
     ?track=   reception | calendar | intake (RING CIRCLE's lines), or an older ?flow= (calendaring → calendar)
     ?line=    the line's name ("Reception Mock Calls"), for a line a track name doesn't cover: RING CIRCLE reads it
     ?program= FT, CM, PD or EA: the course the call counts in
     ?random=1 or ?mode=graded → &graded=1: a graded call rings at once, with a caller unknown until the debrief. */
const CALL_TRACKS = ['reception', 'calendar', 'intake'];
const FLOW_TRACKS = { calendaring: 'calendar', calendars: 'calendar' };
// The lines the courses name (Standard Training's three) are RING CIRCLE's own lines.
const lineTrack = (line) => /calendar/i.test(line) ? 'calendar' : /intake/i.test(line) ? 'intake' : /reception|front desk/i.test(line) ? 'reception' : '';
const CALL_PROGRAMS = ['FT', 'CM', 'PD', 'EA'];
export function callsQuery(params) {
    const q = new URLSearchParams();
    const flow = String(params.get('track') || params.get('flow') || '').trim().toLowerCase();
    const line = String(params.get('line') || '').trim();
    const track = CALL_TRACKS.includes(flow) ? flow : FLOW_TRACKS[flow] || (line.length <= 80 ? lineTrack(line) : '');
    if (track) q.set('track', track);
    else if (line && line.length <= 80 && !/^(all|core)$/i.test(line)) q.set('line', line);
    const program = String(params.get('program') || '').trim().toUpperCase();
    if (CALL_PROGRAMS.includes(program)) q.set('program', program);
    if (params.get('random') === '1' || params.get('mode') === 'graded') q.set('graded', '1');
    return q.toString();
}

// A trainee's ticket carries their name and batch. {r: 'a', n} is an administrator signed in here: every program (and Ring
// Channel) signs them in as a trainer, once per ticket. {r: 's'} is the Portal's own server-side tools only (Sign-in
// check, registration import): never given to a person.
// who.aud: the program's topic key (or the tool's id) the ticket is for, sent as p.
export async function makeTicket(secret, who, now = Date.now()) {
    const enc = new TextEncoder();
    const body = who.system ? { r: 's', exp: now + TICKET_TTL_MS } : who.admin ? Object.assign({ r: 'a', exp: now + TICKET_TTL_MS }, who.name ? { n: String(who.name).slice(0, 60) } : {}, who.uid ? { u: String(who.uid).slice(0, 80) } : {})
        : Object.assign({ first: who.first, last: who.last, b: who.batch }, who.uid ? { u: String(who.uid).slice(0, 80) } : {},
            who.full ? { full: String(who.full).replace(/\s+/g, ' ').trim().slice(0, 120) } : {}, { exp: now + TICKET_TTL_MS });
    if (who.aud) body.p = String(who.aud);
    // j: a few random characters, so two tickets made in the same millisecond are never the same ticket (each works once)
    body.j = b64url(crypto.getRandomValues(new Uint8Array(6)));
    const payload = b64url(enc.encode(JSON.stringify(body)));
    const key = await crypto.subtle.importKey('raw', enc.encode('portal-sso:' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return payload + '.' + b64url(await crypto.subtle.sign('HMAC', key, enc.encode(payload)));
}

const page = (status, title, msg, href = '/programs.html', label = '&larr; Back to Virtual Circle Training Hub') => new Response(
    `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${title}</title></head>` +
    `<body style="font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif;background:#0f1b4d;color:#fff;text-align:center;padding:60px 20px"><h1 style="font-size:20px">${title}</h1><p style="color:#cbd5e1">${msg}</p>` +
    `<p><a href="${href}" style="color:#ffd24d;font-weight:700">${label}</a></p></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=UTF-8', 'Cache-Control': 'no-store' } }
);

export async function onRequestGet(ctx) {
    // Never end in a blank Cloudflare error page (1101): say what failed, so it can be fixed.
    try {
        return await launch(ctx);
    } catch (e) {
        const detail = String((e && (e.message || e)) || 'unknown error').slice(0, 220);
        console.error('launch failed:', e && e.stack || e);
        return page(500, 'Couldn\'t open the program', 'Something went wrong on the Portal while opening it. Please send this to your administrator: ' +
            `<br><code style="display:inline-block;margin-top:8px;padding:6px 10px;background:#182a7a;border-radius:8px;color:#fde68a">${detail.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}</code>`);
    }
}

async function launch({ request, env }) {
    const params = new URL(request.url).searchParams;
    // RING CIRCLE's own links say tool=ringcircle: the same tool as ringchannel here.
    const tool = (params.get('tool') || '') === 'ringcircle' ? 'ringchannel' : (params.get('tool') || '');
    const program = params.get('program') || '';
    const isTool = Object.prototype.hasOwnProperty.call(SSO_TOOLS, tool);
    const target = isTool ? SSO_TOOLS[tool] : (Object.prototype.hasOwnProperty.call(SSO_PROGRAMS, program) ? SSO_PROGRAMS[program] : null);
    if (!target) return page(400, 'Unknown program', 'That program can\'t be opened this way.');
    const targetUrl = courseUrl(env, target);
    if (!targetUrl) return page(503, 'Not set up yet', 'This program isn\'t connected to the Portal yet. An administrator sets COURSE_DOMAIN in the Portal\'s settings.');

    const auth = await requireSession(request, env);
    if (!auth.ok) {
        // Say why, instead of silently sending people back to the login page (which looked like a loop).
        const info = await auth.response.json().catch(() => ({}));
        const why = {
            NOT_AUTHENTICATED: ['Please log in', 'The Portal doesn\'t see you as logged in on this browser. Log in again, then open the program from Virtual Circle Training Hub.'],
            SESSION_EXPIRED: ['Your Portal session timed out', 'The Portal stays signed in only while a Portal page is open and active. Log in again, then open the program from Virtual Circle Training Hub.'],
            ACCESS_REVOKED: ['Your account isn\'t approved', 'Your account has been revoked or isn\'t approved yet. Please tell your trainer.'],
            SITE_LOCKED: ['The Portal is locked', 'An administrator has locked the Portal for now. Please try again later.']
        }[info.code] || ['Please log in', 'The Portal couldn\'t confirm your session. Log in again, then open the program from Virtual Circle Training Hub.'];
        return page(401, why[0], why[1] + ` <span style="opacity:.6">(code: ${info.code || 'unknown'})</span>`, '/trainee-login.html', 'Go to Trainee Log In');
    }
    // Ignore any space or line break pasted around the secret (the programs do the same).
    const secret = String(env.PORTAL_SSO_SECRET || '').trim();
    if (!secret) return page(503, 'Not available yet', 'Single sign-in isn\'t set up yet. Please tell your trainer.');

    // Administrators signed in here with their own admin account: single sign-on, so no program asks again.
    if (auth.session.userType === 'Admin') {
        const to = landing(params.get('to') || '', isTool, params, tool);
        // Every training program and tool opens signed in as this trainer, from a ticket that works once.
        if (!isTool || ADMIN_TICKET_TOOLS.includes(tool)) {
            const name = isMaster(auth.session) ? '' : String(auth.session.fullName || auth.session.username || 'Trainer').trim();
            // (u: the admin's Portal account id, so a tool that keeps a session can re-check that very account later: the KB)
            const acct = isMaster(auth.session) ? null : await env.DB.prepare(`SELECT id FROM users WHERE username = ?`).bind(auth.session.username).first().catch(() => null);
            const ticket = await makeTicket(secret, { admin: true, name, uid: acct && acct.id != null ? String(acct.id) : '', aud: isTool ? tool : program });
            // An admin in the Portal's 👁 trainee view: the program opens in its own trainee view (it only hides; the
            // admin can switch back there), so what they see matches what a trainee sees
            const view = !isTool && params.get('view') === 'trainee' ? '&view=trainee' : '';
            return Response.redirect(`${targetUrl}?ticket=${ticket}${view}${to.query}${to.hash}`, 302);
        }
        return Response.redirect(`${targetUrl}?admin=1${to.query}${to.hash}`, 302);
    }
    if (auth.session.userType !== 'Trainee') return page(403, 'Not available', 'This account can\'t open programs.');

    const user = await env.DB.prepare(`SELECT id, first_name, last_name, batch_id, mi, suffix FROM users WHERE username = ?`).bind(auth.session.username).first();
    if (!user || !user.first_name || !user.last_name) return page(403, 'Account incomplete', 'Your account has no name on record. Please tell your trainer.');
    if (!user.batch_id && !isTool) return page(403, 'No batch yet', 'Your Batch ID is assigned when an administrator approves your registration. Please check back after that.');

    // Same rule the directory shows: the trainee needs approved (or passed) access to this program.
    // Program access lives in TRAINING_DB (with the topics), not in DB (accounts and sessions).
    const access = isTool ? { status: 'Approved' } : await env.TRAINING_DB.prepare(`SELECT status FROM trainee_topic_access WHERE trainee_username = ? AND topic_key = ?`).bind(auth.session.username, program).first();
    if (access && String(access.status).startsWith('Suspended')) {
        return page(403, 'Access suspended', 'An administrator has suspended your access to this program for now. Please talk to your trainer.');
    }
    if ((!access || (access.status !== 'Approved' && access.status !== 'Passed')) && !(await suiteUnlocked(env, auth.session).catch(() => false))) {
        return page(403, 'Access not approved', 'Request access to this program in Virtual Circle Training Hub first, and wait for an administrator to approve it.');
    }

    const ticket = await makeTicket(secret, { first: user.first_name.trim(), last: user.last_name.trim(), batch: String(user.batch_id || '').trim(),
        uid: user.id != null ? String(user.id) : '', full: buildFullName(user), aud: isTool ? tool : program });
    const to = landing(params.get('to') || '', isTool, params, tool);
    return Response.redirect(`${targetUrl}?ticket=${ticket}${to.query}${to.hash}`, 302);
}
