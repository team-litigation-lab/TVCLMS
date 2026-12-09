// 💳 Lesson locks at three levels (functions/_paywall.js, functions/api/unlocks.js): a single lesson, a whole training, or the
// Full Suite. Checks: a lesson is locked with nothing paid; a single approved lesson opens only that lesson; an approved training
// opens all its lessons; an approved Full Suite opens every lesson and every training; a Pending request opens nothing; a free
// training is open; admins see all. Only the Master Account manages the Full Suite and its payment link; any admin decides single
// lessons and sets their links; a trainee can only ask; payment links must be https.
// Run: node --no-warnings .github/scripts/unlocks.mjs   (from the repository root)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ul-'));
const put = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, text); return pathToFileURL(p).href; };
const utilsUrl = put('_utils.mjs', fs.readFileSync('functions/_utils.js', 'utf8'));
const dtUrl = put('_deck-tracks.mjs', fs.readFileSync('functions/_deck-tracks.js', 'utf8'));
const pwUrl = put('_paywall.mjs', fs.readFileSync('functions/_paywall.js', 'utf8').replace("'./_deck-tracks.js'", `'${dtUrl}'`));
const pw = await import(pwUrl);
const api = await import(put('unlocks.mjs', fs.readFileSync('functions/api/unlocks.js', 'utf8').replace("'../_utils.js'", `'${utilsUrl}'`).replace("'../_paywall.js'", `'${pwUrl}'`)));
const u = await import(utilsUrl);
const { DECK_TRACKS } = await import(dtUrl);

const sql = new DatabaseSync(':memory:');
sql.exec(`CREATE TABLE users (id TEXT, username TEXT, status TEXT, user_type TEXT);
CREATE TABLE heartbeats (username TEXT PRIMARY KEY, full_name TEXT, batch_id TEXT, user_type TEXT, current_case TEXT, last_seen TEXT);
CREATE TABLE site_state (id INTEGER PRIMARY KEY, locked INTEGER, locked_by_batch TEXT, paused INTEGER);
CREATE TABLE activity_log (actor_username TEXT, actor_batch TEXT, action TEXT, details TEXT);
CREATE TABLE trainee_topic_access (trainee_username TEXT, topic_key TEXT, status TEXT, requested_at TEXT, decided_at TEXT, decided_by TEXT, PRIMARY KEY (trainee_username, topic_key));
INSERT INTO users VALUES ('1','ann','Approved','Trainee'), ('2','bob','Approved','Trainee'), ('3','boss','Approved','Admin');`);
const stmt = (q) => { let a = []; const o = { bind: (...x) => { a = x; return o; }, run: async () => { const r = sql.prepare(q).run(...a); return { meta: { changes: r.changes } }; }, first: async () => sql.prepare(q).get(...a) || null, all: async () => ({ results: sql.prepare(q).all(...a) }) }; return o; };
const env = { DB: { prepare: stmt }, TRAINING_DB: { prepare: stmt }, SESSION_SECRET: 'test-secret' };

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };
const S = (username, userType) => ({ username, userType, batchId: 'B1' });
const ann = S('ann', 'Trainee'), bob = S('bob', 'Trainee'), boss = S('boss', 'Admin'), master = S(u.MASTER_USERNAME, 'Admin');
for (const s of [ann, bob, boss, master]) await u.upsertSessionHeartbeat(env.DB, { username: s.username, fullName: s.username, batchId: 'B1', userType: s.userType });

const call = async (who, method, body) => {
    const cookie = 'tvc_session=' + await u.createSessionToken({ ...who, fullName: who.username }, env.SESSION_SECRET);
    const request = new Request('https://portal.example/api/unlocks', { method, headers: { Cookie: cookie, Origin: 'https://portal.example', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const res = await (method === 'GET' ? api.onRequestGet : api.onRequestPost)({ request, env });
    return { status: res.status, body: await res.json() };
};

const slugsOf = (track) => Object.keys(DECK_TRACKS).filter(s => DECK_TRACKS[s] === track);
const cm = slugsOf('CM TRAINING'), ea = slugsOf('EA  PA TRAINING-OUTSOURCED MANP'), free = pw.FREE_LESSONS;
check(cm.length > 1 && ea.length > 0 && free.length === 1, 'the lesson list has paid trainings and exactly one free lesson to test with');
check(!(await pw.lessonUnlocked(env, ann, slugsOf('FREE UPSKILL PROGRAMS').find(s => !free.includes(s)))), 'the free tier is one lesson: the rest of its Suite is paid');

check(!(await pw.lessonUnlocked(env, ann, cm[0])), 'with nothing paid a lesson is locked');
check(await pw.lessonUnlocked(env, ann, free[0]), 'the free lesson is open');
check(await pw.lessonUnlocked(env, boss, cm[0]), 'an admin reads every lesson');

// a single lesson: never bought (payment is per Suite), only given by an admin as a free preview
let r = await call(ann, 'POST', { action: 'REQUEST_LESSON', slug: cm[0] });
check(r.status === 403, 'a subscriber cannot buy or ask for a single lesson');
r = await call(bob, 'POST', { action: 'DECIDE_LESSON', username: 'ann', slug: cm[0], status: 'Approved' });
check(r.status === 403, 'a trainee cannot unlock a lesson');
r = await call(boss, 'POST', { action: 'DECIDE_LESSON', username: 'ann', slug: cm[0], status: 'Approved' });
check(r.status === 200, 'an admin gives a free lesson preview');
check(await pw.lessonUnlocked(env, ann, cm[0]), 'the preview lesson opens');
check(!(await pw.lessonUnlocked(env, ann, cm[1])), 'the Suite\'s other lessons stay locked');
check(!(await pw.trackUnlocked(env, ann, 'CM TRAINING')), 'a preview does not open the Suite');
r = await call(ann, 'GET');
check(r.body.lessons[cm[0]] === 'Approved', 'the trainee sees their preview lesson');
r = await call(boss, 'POST', { action: 'DECIDE_LESSON', username: 'ann', slug: cm[0], status: 'Revoked' });
check(r.status === 200 && !(await pw.lessonUnlocked(env, ann, cm[0])), 'a revoked preview locks again');
r = await call(boss, 'POST', { action: 'DECIDE_LESSON', username: 'ann', slug: 'no-such-lesson', status: 'Approved' });
check(r.status === 404, 'an unknown lesson is refused');

// a whole training
sql.exec(`INSERT INTO trainee_topic_access VALUES ('ann','CM TRAINING','Approved',NULL,NULL,'boss')`);
check(cm.every(s => true) && (await Promise.all(cm.map(s => pw.lessonUnlocked(env, ann, s)))).every(Boolean), 'an approved training opens all its lessons');
check(!(await pw.lessonUnlocked(env, ann, ea[0])), 'another training stays locked');

// the Full Suite
r = await call(bob, 'POST', { action: 'REQUEST_SUITE' });
check(r.status === 200 && r.body.status === 'Pending', 'a trainee asks for the Full Suite (Pending)');
check(!(await pw.suiteUnlocked(env, bob)), 'a Pending Full Suite opens nothing');
r = await call(boss, 'POST', { action: 'DECIDE_SUITE', username: 'bob', status: 'Approved' });
check(r.status === 403, 'an ordinary admin cannot approve the Full Suite');
r = await call(boss, 'POST', { action: 'SET_SUITE_LINK', paymentUrl: 'https://pay.example/suite' });
check(r.status === 403, 'an ordinary admin cannot set the Full Suite link');
r = await call(master, 'POST', { action: 'DECIDE_SUITE', username: 'bob', status: 'Approved' });
check(r.status === 200, 'the Master Account approves the Full Suite');
const all = Object.keys(DECK_TRACKS);
check((await Promise.all(all.map(s => pw.lessonUnlocked(env, bob, s)))).every(Boolean), `the Full Suite opens every lesson (${all.length})`);
check(await pw.trackUnlocked(env, bob, 'EA  PA TRAINING-OUTSOURCED MANP'), 'the Full Suite opens every training (program entry)');
r = await call(master, 'POST', { action: 'DECIDE_SUITE', username: 'bob', status: 'Revoked' });
check(r.status === 200 && !(await pw.lessonUnlocked(env, bob, cm[0])), 'a revoked Full Suite locks everything again');
r = await call(master, 'POST', { action: 'GRANT_SUITE', username: 'ann' });
check(r.status === 200 && await pw.lessonUnlocked(env, ann, ea[0]), 'the Master Account gives the Full Suite directly');
r = await call(master, 'POST', { action: 'GRANT_SUITE', username: 'nobody' });
check(r.status === 404, 'an unknown subscriber is refused');

// payment links
r = await call(master, 'POST', { action: 'SET_SUITE_LINK', paymentUrl: 'http://pay.example/suite' });
check(r.status === 400, 'a payment link must be https');
r = await call(master, 'POST', { action: 'SET_SUITE_LINK', paymentUrl: 'https://pay.example/suite' });
check(r.status === 200, 'the Master Account sets the Full Suite link');
r = await call(boss, 'POST', { action: 'SET_LESSON_LINK', slug: cm[1], paymentUrl: 'https://pay.example/lesson' });
check(r.status === 400, 'a single lesson has no payment link (payment is per Suite)');
r = await call(bob, 'GET');
check(r.body.suite.paymentUrl === 'https://pay.example/suite' && !r.body.requests, 'a trainee sees the Full Suite link, not anyone\'s requests');

console.log(failed ? `\n${failed} failed` : '\nUnlocks test passed (single lesson, whole training, Full Suite; who may grant each; https payment links).');
process.exit(failed ? 1 : 0);
