// 💳 Subscriptions: a training's lessons open only once it is unlocked for the subscriber. Unlocked means an admin has
// approved it (Approved, or Passed once finished) after the subscriber paid through the training's payment link
// (topics.payment_url, set by an admin on the Academy Index). Free trainings are open to every signed-in subscriber.
import { DECK_TRACKS } from './_deck-tracks.js';

export const FREE_TRACKS = ['FREE UPSKILL PROGRAMS'];
const OPEN = ['approved', 'passed'];

export async function trackUnlocked(env, session, track) {
    if (!session) return false;
    if (session.userType === 'Admin') return true;
    if (!track || FREE_TRACKS.includes(track)) return true;
    const row = await env.TRAINING_DB.prepare(`SELECT status FROM trainee_topic_access WHERE trainee_username = ? AND topic_key = ?`)
        .bind(session.username, track).first();
    return !!row && OPEN.includes(String(row.status || '').toLowerCase());
}

// /decks/data/<slug>.json and /decks/pptx/<slug>.pptx are one lesson each: the slug names it ('' for anything else,
// e.g. the lesson list index.json, the player and its styles, which every signed-in subscriber may load).
export function lessonSlug(path) {
    const m = /^\/decks\/(?:data\/([a-z0-9-]+)\.json|pptx\/([a-z0-9-]+)\.pptx)$/i.exec(path);
    const slug = m ? (m[1] || m[2]).toLowerCase() : '';
    return slug && slug !== 'index' ? slug : '';
}
export const lessonTrack = (slug) => Object.prototype.hasOwnProperty.call(DECK_TRACKS, slug) ? DECK_TRACKS[slug] : '';
