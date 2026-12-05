import { json, sameSecret } from '../_utils.js';

// The trainer-filled CALENDAR MANAGEMENT MOCK CALL scorecards are gone: the bootcamp is self-paced and trainers give
// feedback, not scorecards. What stays at this URL is the one read the Foundational Training's Worker still makes, server to
// server, with the shared gateway secret (the same X-Gateway-Key as /api/ai-gateway); no browser reaches it:
//
//   GET  /api/calsim-scorecard?activity=1&name=<full name>&batch=<the account's internal batch value>   → { success, username, activity }
//        (📝 the trainee's latest Standard Training - Calendaring Activity submission — the Attorney Calendar Management Activity on
//        the blank calendar, gcal_reviews track 'activity': { id, submittedAt, checkScore (the automated check, %), status
//        ('submitted' | 'final' | 'saved'), trainerScore (the trainer's, % — only once finalized), finalizedAt, finalizedBy }, or null)
//
//   Any other GET, and every POST (a scorecard sent from the Foundational Training's Graders), answer 410: no scorecard is read or
//   saved any more. Scorecards saved before stay in calsim_records as they were (nothing is deleted).
//
// The trainee is found by the batch value the course knows them by and their name (first and last, any case and spacing).
// Without AI_GATEWAY_SECRET on the Portal both answer 501.
const GONE = 'Trainer scorecards were removed: the course is self-paced and trainers give feedback instead.';
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const norm = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]+/g, ' ').trim();
const parse = (t) => { try { const d = JSON.parse(t); return d && typeof d === 'object' ? d : null; } catch (e) { return null; } };

function allowed(request, env) {
    const want = String(env.AI_GATEWAY_SECRET || '').trim();
    if (!want) return json({ success: false, error: 'No AI_GATEWAY_SECRET on the Portal yet.' }, 501);
    if (!sameSecret(String(request.headers.get('X-Gateway-Key') || '').trim(), want)) return json({ success: false, error: 'Not allowed.' }, 401);
    return null;
}
// the Portal account of a trainee: their batch, then their full name
async function findUser(env, name, batch) {
    const b = clean(batch, 40).toUpperCase().replace(/\s+/g, ''), n = norm(name);
    if (!b || !n) return '';
    const { results } = await env.DB.prepare(`SELECT username, first_name, last_name, batch_id FROM users WHERE UPPER(REPLACE(batch_id, ' ', '')) = ?`).bind(b).all();
    const hit = (results || []).find(u => norm([u.first_name, u.last_name].filter(Boolean).join(' ')) === n);
    return hit ? hit.username : '';
}

export async function onRequestGet({ request, env }) {
    const no = allowed(request, env); if (no) return no;
    const url = new URL(request.url), db = env.TRAINING_DB;
    if (url.searchParams.get('activity') == null) return json({ success: false, error: GONE }, 410);
    const username = await findUser(env, url.searchParams.get('name'), url.searchParams.get('batch'));
    {
        if (!username) return json({ success: true, username: '', activity: null });
        let row = null;
        try {
            row = await db.prepare(`SELECT id, submitted_at, check_score, status, trainer, finalized_at, finalized_by FROM gcal_reviews
                WHERE username = ? AND track = 'activity' ORDER BY submitted_at DESC, id DESC LIMIT 1`).bind(username).first();
        } catch (e) { row = null; }   // (no gcal_reviews table yet: nothing submitted)
        // (a calendar saved but never submitted has its automated check too: the one a trainer's view ran — gcal_activity_checks — and the
        //  trainee's own last ✔ Check, saved with their calendar — gcal_drafts .result; the newest of those and the submitted one counts,
        //  and a trainer's finalized score always wins)
        let saved = null;
        try { const c = await db.prepare(`SELECT score, saved_at, checked_at, checked_by FROM gcal_activity_checks WHERE username = ?`).bind(username).first();
            if (c && c.score != null) saved = { at: c.checked_at || c.saved_at || '', checkScore: Number(c.score), by: c.checked_by || '' }; } catch (e) { /* no table yet */ }
        try { const d = await db.prepare(`SELECT data, updated_at FROM gcal_drafts WHERE username = ? AND track = 'activity'`).bind(username).first();
            const r = d && (parse(d.data) || {}).result;
            if (r && r.score != null && isFinite(Number(r.score)) && (!saved || String(r.at || d.updated_at) > String(saved.at))) saved = { at: r.at || d.updated_at || '', checkScore: Math.round(Number(r.score)), by: '' }; } catch (e) { /* no table yet */ }
        const t = row ? parse(row.trainer) || {} : {}, ts = t.score == null || t.score === '' || !isFinite(Number(t.score)) ? null : Math.max(0, Math.min(100, Math.round(Number(t.score))));
        const final = !!row && row.status === 'final';
        if (row && (final || !saved || String(row.submitted_at) >= String(saved.at)))
            return json({ success: true, username, activity: { id: row.id, submittedAt: row.submitted_at, checkScore: row.check_score == null ? null : Number(row.check_score),
                status: row.status, trainerScore: final ? ts : null, finalizedAt: final ? row.finalized_at : null, finalizedBy: final ? clean(row.finalized_by, 80) : null } });
        if (!saved) return json({ success: true, username, activity: null });
        return json({ success: true, username, activity: { id: null, submittedAt: saved.at, checkScore: Math.max(0, Math.min(100, saved.checkScore)), status: 'saved',
            trainerScore: null, finalizedAt: null, finalizedBy: null, checkedBy: clean(saved.by, 80) || null } });
    }
}

export async function onRequestPost({ request, env }) {
    const no = allowed(request, env); if (no) return no;
    return json({ success: false, error: GONE }, 410);
}
