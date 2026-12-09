// 💳 Subscriptions. Every lesson is locked until the subscriber has paid for it, at one of three levels:
//   • the Full Suite: every training and every lesson (granted only by the Master Account, in Master Control),
//   • a training: all of that training's lessons (trainee_topic_access Approved, or Passed once finished),
//   • a single lesson: that one lesson (trainee_lesson_access Approved).
// The subscriber pays through a payment link (the suite's, the training's topics.payment_url, or the lesson's own),
// presses "I've paid", and an admin approves it. The free tier is ONE lesson (a deck with "free": true, listed in
// DECK_FREE by decks/build-index.py), open to every signed-in subscriber; everything else is paid. Admins see all.
import { DECK_TRACKS, DECK_FREE } from './_deck-tracks.js';

export const FREE_TRACKS = [];   // no whole training is free any more: only the free lesson(s) below
export const FREE_LESSONS = DECK_FREE || [];
const OPEN = ['approved', 'passed'];
const open = (row) => !!row && OPEN.includes(String(row.status || '').toLowerCase());

// The paywall's own tables, made the first time they are needed (an existing database has none of them).
let tablesOk = false;
export async function ensurePaywallTables(db) {
    if (tablesOk) return;
    for (const q of [
        `CREATE TABLE IF NOT EXISTS suite_access (trainee_username TEXT PRIMARY KEY, status TEXT, requested_at TEXT, decided_at TEXT, decided_by TEXT)`,
        `CREATE TABLE IF NOT EXISTS trainee_lesson_access (trainee_username TEXT, lesson_slug TEXT, status TEXT, requested_at TEXT, decided_at TEXT, decided_by TEXT, PRIMARY KEY (trainee_username, lesson_slug))`,
        `CREATE TABLE IF NOT EXISTS paywall_links (item TEXT PRIMARY KEY, payment_url TEXT, updated_by TEXT, updated_at TEXT)`
    ]) await db.prepare(q).run();
    tablesOk = true;
}

export async function suiteUnlocked(env, session) {
    if (!session) return false;
    if (session.userType === 'Admin') return true;
    await ensurePaywallTables(env.TRAINING_DB);
    return open(await env.TRAINING_DB.prepare(`SELECT status FROM suite_access WHERE trainee_username = ?`).bind(session.username).first());
}

export async function trackUnlocked(env, session, track) {
    if (!session) return false;
    if (session.userType === 'Admin') return true;
    if (!track || FREE_TRACKS.includes(track)) return true;
    if (await suiteUnlocked(env, session)) return true;
    return open(await env.TRAINING_DB.prepare(`SELECT status FROM trainee_topic_access WHERE trainee_username = ? AND topic_key = ?`)
        .bind(session.username, track).first());
}

export async function lessonUnlocked(env, session, slug) {
    if (!session) return false;
    if (FREE_LESSONS.includes(slug)) return true;   // the free tier: open to every signed-in subscriber
    if (await trackUnlocked(env, session, lessonTrack(slug))) return true;
    return open(await env.TRAINING_DB.prepare(`SELECT status FROM trainee_lesson_access WHERE trainee_username = ? AND lesson_slug = ?`)
        .bind(session.username, slug).first());
}

// /decks/data/<slug>.json and /decks/pptx/<slug>.pptx are one lesson each: the slug names it ('' for anything else,
// e.g. the lesson list index.json, the player and its styles, which every signed-in subscriber may load).
export function lessonSlug(path) {
    const m = /^\/decks\/(?:data\/([a-z0-9-]+)\.json|pptx\/([a-z0-9-]+)\.pptx)$/i.exec(path);
    const slug = m ? (m[1] || m[2]).toLowerCase() : '';
    return slug && slug !== 'index' ? slug : '';
}
export const lessonTrack = (slug) => Object.prototype.hasOwnProperty.call(DECK_TRACKS, slug) ? DECK_TRACKS[slug] : '';
export const lessonExists = (slug) => Object.prototype.hasOwnProperty.call(DECK_TRACKS, slug);

// Only a plain https address (a Stripe Payment Link, PayPal, ...); '' clears it; null = not allowed.
export function cleanPaymentUrl(v) {
    const t = String(v == null ? '' : v).trim();
    if (!t) return '';
    try { const u = new URL(t); return u.protocol === 'https:' && t.length <= 500 ? u.href : null; } catch (e) { return null; }
}
