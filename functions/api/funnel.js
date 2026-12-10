// 📈 /api/funnel: the sales funnel, from the first click on an ad to a confirmed payment (the client is /funnel.js).
//
// Anonymous by design: a browser is a random id it makes itself (kept in its localStorage). No names, emails, usernames or
// IP addresses are stored: only the id, the step, a short source tag (utm_source, "ref", a referring site) and the day.
// One row per (id, step): a visitor counts once at each step, however often they reload.
//
// POST { step, sid, src }   (no sign-in) → { success }        step: one of STEPS (below)
// GET  ?view=offers         (no sign-in) → { suites: [{ item, key, name, php, phpWas }], full: { php, phpWas } | null }
//                                          the Suites and their list prices, for /start.html's quiz result
// GET  ?view=admin&days=30  Master       → { steps: [{ step, label, count, pct (of the step before) }], paid, sources, daily }
//
// "Paid" is never taken from a browser: it is the confirmed payments in the ledger (payments: status Verified, money in it)
// over the same days.
//
// Table (TRAINING_DB, made on first use): funnel_events (sid, step, src, day, created_at), PRIMARY KEY (sid, step).
import { json, requireSession, isMaster, originAllowed } from '../_utils.js';

// the funnel in order (the admin view's bars); free_claimed is counted too but sits beside the chain (a launch slot, no payment)
export const STEPS = ['landing', 'start', 'quiz_done', 'register_view', 'registered', 'programs_view', 'checkout_open', 'payment_submitted'];
export const EXTRA = ['free_claimed'];
const LABEL = { landing: 'Landing page', start: 'Quiz page', quiz_done: 'Quiz finished', register_view: 'Registration opened', registered: 'Registered',
    programs_view: 'Suites page (signed in)', checkout_open: 'Checkout opened', payment_submitted: 'Payment submitted', paid: 'Payment confirmed', free_claimed: 'Free launch Suite claimed' };
const MAX_BODY = 512;        // bytes: { step, sid, src } is far smaller
const DAY_CAP = 50000;       // rows a day at most (a flood stops being written, the page still answers success)
const noCache = { 'Cache-Control': 'no-store' };

let ok = false;
export async function ensureFunnelTables(db) {
    if (ok) return;
    await db.prepare(`CREATE TABLE IF NOT EXISTS funnel_events (sid TEXT NOT NULL, step TEXT NOT NULL, src TEXT NOT NULL DEFAULT 'direct',
        day TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (sid, step))`).run();
    await db.prepare(`CREATE INDEX IF NOT EXISTS funnel_by_day ON funnel_events (day, step)`).run();
    ok = true;
}

export const cleanSid = (v) => { const s = String(v || ''); return /^[A-Za-z0-9_-]{12,40}$/.test(s) ? s : ''; };
// a short tag: letters, digits and . _ - only, lower case, at most 40 characters ('' → direct)
export const cleanSrc = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'direct';
const today = () => new Date().toISOString().slice(0, 10);
const dayAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
export const pct = (n, of) => of > 0 ? Math.round((n / of) * 1000) / 10 : null;

export async function onRequestPost({ request, env }) {
    const db = env.TRAINING_DB;
    if (!originAllowed(request)) return json({ success: false, error: 'Wrong origin.' }, 403, noCache);   // (another site can't post into it)
    const len = parseInt(request.headers.get('Content-Length') || '0', 10);
    if (len > MAX_BODY) return json({ success: false, error: 'Too large.' }, 413, noCache);
    let body;
    try {
        const text = await request.text();   // (sendBeacon posts text/plain: read the text, whatever the type)
        if (text.length > MAX_BODY) return json({ success: false, error: 'Too large.' }, 413, noCache);
        body = JSON.parse(text);
    } catch (e) { return json({ success: false, error: 'Invalid request body.' }, 400, noCache); }
    if (!body || typeof body !== 'object') return json({ success: false, error: 'Invalid request body.' }, 400, noCache);
    const step = String(body.step || ''), sid = cleanSid(body.sid);
    if (!STEPS.includes(step) && !EXTRA.includes(step)) return json({ success: false, error: 'Unknown step.' }, 400, noCache);
    if (!sid) return json({ success: false, error: 'Invalid id.' }, 400, noCache);
    const src = cleanSrc(body.src), day = today();
    try {
        await ensureFunnelTables(db);
        await db.prepare(`INSERT OR IGNORE INTO funnel_events (sid, step, src, day) SELECT ?, ?, ?, ?
            WHERE (SELECT COUNT(*) FROM funnel_events WHERE day = ?) < ?`).bind(sid, step, src, day, day, DAY_CAP).run();
        return json({ success: true }, 200, noCache);
    } catch (e) { return json({ success: false, error: 'Not saved.' }, 500, noCache); }
}

// the Suites a visitor can buy (not the free programs and resources), with their list prices
const NOT_SUITES = ['FREE UPSKILL PROGRAMS', 'FLASH CARDS', 'HANDOUTS', 'TRAINING TOOLS AND RESOURCES', 'OTHER RESOURCES'];
async function offers(db) {
    let topics = [], prices = [];
    try { topics = (await db.prepare(`SELECT key, name, sort_order FROM topics ORDER BY sort_order, name`).all()).results || []; } catch (e) { /* no topics table */ }
    try { prices = (await db.prepare(`SELECT item, php, php_was FROM prices`).all()).results || []; } catch (e) { /* no prices yet */ }
    const p = Object.fromEntries(prices.map((r) => [r.item, { php: r.php || null, phpWas: r.php_was && r.php && r.php_was > r.php ? r.php_was : null }]));
    const suites = topics.filter((t) => !NOT_SUITES.includes(t.key)).map((t) => ({ item: 'topic:' + t.key, key: t.key, name: t.name,
        php: (p['topic:' + t.key] || {}).php || null, phpWas: (p['topic:' + t.key] || {}).phpWas || null }));
    return { suites, full: p.suite || null };
}

export async function onRequestGet({ request, env }) {
    const db = env.TRAINING_DB, q = new URL(request.url).searchParams;
    if (q.get('view') === 'offers') {
        try { return json({ success: true, ...(await offers(db)) }, 200, { 'Cache-Control': 'public, max-age=300' }); }
        catch (e) { return json({ success: true, suites: [], full: null }, 200, noCache); }
    }
    const auth = await requireSession(request, env);
    if (!auth.ok) return auth.response;
    if (q.get('view') !== 'admin') return json({ success: false, error: 'Unknown view.' }, 400, noCache);
    if (!isMaster(auth.session)) return json({ success: false, error: 'For the Master Account only.' }, 403, noCache);
    const days = Math.min(366, Math.max(1, parseInt(q.get('days'), 10) || 30)), from = dayAgo(days - 1);
    try {
        await ensureFunnelTables(db);
        const [counts, vis, srcs, daily] = await Promise.all([
            db.prepare(`SELECT step, COUNT(*) AS n FROM funnel_events WHERE day >= ? GROUP BY step`).bind(from).all(),
            // visitors: browsers that came in at the landing page or the quiz (or both: counted once)
            db.prepare(`SELECT COUNT(DISTINCT sid) AS n FROM funnel_events WHERE day >= ? AND step IN ('landing', 'start')`).bind(from).first(),
            db.prepare(`SELECT src, COUNT(DISTINCT sid) AS visitors, SUM(step = 'registered') AS registered, SUM(step = 'checkout_open') AS checkouts,
                SUM(step = 'payment_submitted') AS submitted FROM funnel_events WHERE day >= ? GROUP BY src ORDER BY visitors DESC, src LIMIT 20`).bind(from).all(),
            db.prepare(`SELECT day, step, COUNT(*) AS n FROM funnel_events WHERE day >= ? GROUP BY day, step ORDER BY day`).bind(from).all()]);
        // ✅ paid: confirmed payments with money in them, from the ledger (never from a browser)
        let paid = { count: 0, payers: 0, php: 0, usd: 0 };
        try {
            const r = await db.prepare(`SELECT COUNT(*) AS n, COUNT(DISTINCT username) AS payers, SUM(CASE WHEN currency = 'USD' THEN 0 ELSE amount END) AS php,
                SUM(CASE WHEN currency = 'USD' THEN amount ELSE 0 END) AS usd FROM payments
                WHERE status = 'Verified' AND amount > 0 AND method <> 'Promo' AND substr(COALESCE(decided_at, submitted_at), 1, 10) >= ?`).bind(from).first();
            if (r) paid = { count: r.n || 0, payers: r.payers || 0, php: r.php || 0, usd: r.usd || 0 };
        } catch (e) { /* no payments table yet */ }
        const n = Object.fromEntries((counts.results || []).map((r) => [r.step, r.n]));
        const chain = STEPS.map((s) => ({ step: s, label: LABEL[s], count: n[s] || 0 })).concat([{ step: 'paid', label: LABEL.paid, count: paid.count }]);
        chain.forEach((s, i) => { s.pct = i ? pct(s.count, chain[i - 1].count) : null; });
        const byDay = {};
        for (const r of daily.results || []) (byDay[r.day] = byDay[r.day] || {})[r.step] = r.n;
        const dayList = [];
        for (let i = days - 1; i >= 0; i--) { const d = dayAgo(i); dayList.push({ day: d, ...(byDay[d] || {}) }); }
        const visitors = (vis && vis.n) || 0;
        return json({ success: true, days, from, steps: chain, visitors, extra: { free_claimed: n.free_claimed || 0 }, paid,
            overall: pct(paid.count, visitors), sources: (srcs.results || []).map((r) => ({ src: r.src, visitors: r.visitors || 0, registered: r.registered || 0, checkouts: r.checkouts || 0, submitted: r.submitted || 0 })),
            daily: dayList }, 200, noCache);
    } catch (e) { return json({ success: false, error: e.message }, 500, noCache); }
}
