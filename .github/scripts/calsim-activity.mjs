// What is left of /api/calsim-scorecard (functions/api/calsim-scorecard.js) on SQLite: the trainer scorecards were removed, so a
// scorecard read or save answers 410; the one read the Foundational Training's Worker still makes (?activity=1: the trainee's latest
// Calendaring Activity, its automated check and the trainer's finalized score) works as before, behind the shared gateway secret.
// Run: node --no-warnings .github/scripts/calsim-activity.mjs   (from the repository root)
import { DatabaseSync } from 'node:sqlite';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'css-'));
const JSON_FN = "const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{'Content-Type':'application/json'}});";
fs.writeFileSync(path.join(tmp, 'calsim-scorecard.mjs'), fs.readFileSync('functions/api/calsim-scorecard.js', 'utf8')
    .replace("import { json, sameSecret } from '../_utils.js';", JSON_FN + "const sameSecret=(a,b)=>a===b;"));
const m = await import(pathToFileURL(path.join(tmp, 'calsim-scorecard.mjs')).href);
const sql = new DatabaseSync(':memory:');
const mk = (q) => { let a = []; const o = { bind: (...x) => { a = x; return o; }, run: async () => sql.prepare(q).run(...a), first: async () => sql.prepare(q).get(...a) || null, all: async () => ({ results: sql.prepare(q).all(...a) }) }; return o; };
const db = { prepare: mk };
sql.exec(`CREATE TABLE users(username,first_name,last_name,batch_id,status)`);
sql.prepare(`INSERT INTO users VALUES('abesh','Abesh Dawn','Jamon','B103026','Approved')`).run();
sql.prepare(`INSERT INTO users VALUES('other','Abesh Dawn','Jamon','B090126','Approved')`).run();
const env = { TRAINING_DB: db, DB: db, AI_GATEWAY_SECRET: 'gw-secret' };
const call = async (meth, body, qs = '', key = 'gw-secret') => { const r = await (meth === 'GET' ? m.onRequestGet : m.onRequestPost)({ request: new Request('https://p/api/calsim-scorecard' + qs, { method: meth, headers: key ? { 'X-Gateway-Key': key } : {}, body: body ? JSON.stringify(body) : undefined }), env }); return { st: r.status, j: await r.json() }; };
const fails = []; const ck = (o, t) => { console.log((o ? 'PASS ' : 'FAIL ') + t); if (!o) fails.push(t); };
const rows = [5, 4, 4, 3, 4, 5, 4].map(v => ({ score: v }));
let r = await call('GET', null, '?name=Abesh+Dawn+Jamon&batch=B103026', 'wrong'); ck(r.st === 401, 'a caller without the secret is refused');
r = await call('GET', null, '?name=Abesh+Dawn+Jamon&batch=B103026', ''); ck(r.st === 401, 'a caller with no key is refused');
r = await call('GET', null, '?name=Abesh+Dawn+Jamon&batch=B103026'); ck(r.st === 410 && !r.j.cards, 'reading scorecards: 410, they were removed');
r = await call('POST', { name: 'Abesh Dawn Jamon', batch: 'B103026', rows, by: 'Coach Tess' }); ck(r.st === 410, 'a scorecard sent from the Foundational Training: 410, nothing saved');
ck(!sql.prepare(`SELECT name FROM sqlite_master WHERE name = 'calsim_records'`).get(), 'and nothing was written');
r = await call('POST', { name: 'Abesh Dawn Jamon', batch: 'B103026', rows }, '', 'wrong'); ck(r.st === 401, 'a save without the secret is still refused first');
r = await call('GET', null, '?activity=1&name=Nobody&batch=B103026'); ck(r.st === 200 && r.j.username === '' && r.j.activity === null, 'the activity read for no Portal account: nothing');
// 📝 the Standard Training - Calendaring Activity (Day 5's Attorney Calendar Management Activity), for its scoresheet on Graders
r = await call('GET', null, '?activity=1&name=Abesh+Dawn+Jamon&batch=B103026'); ck(r.st === 200 && r.j.username === 'abesh' && r.j.activity === null, 'the Calendaring Activity: nothing submitted yet (no table) is null');
// (saved, never submitted: the trainee's own last check, kept with their calendar; then a trainer's view's newer check)
sql.exec(`CREATE TABLE gcal_drafts (username TEXT, track TEXT, data TEXT, updated_at TEXT)`);
sql.prepare(`INSERT INTO gcal_drafts VALUES ('abesh','activity',?, '2026-11-03T09:00:00Z')`).run(JSON.stringify({ v: 1, events: [], result: { score: 35, at: '2026-11-03T09:00:00Z' } }));
r = await call('GET', null, '?activity=1&name=Abesh+Dawn+Jamon&batch=B103026'); ck(r.j.activity && r.j.activity.checkScore === 35 && r.j.activity.status === 'saved', 'a calendar saved but not submitted: its last automated check');
sql.exec(`CREATE TABLE gcal_activity_checks (username TEXT PRIMARY KEY, score INTEGER, met INTEGER, total INTEGER, right_n INTEGER, entries INTEGER, saved_at TEXT, checked_at TEXT, checked_by TEXT)`);
sql.prepare(`INSERT INTO gcal_activity_checks VALUES ('abesh', 41, 90, 220, 2, 20, '2026-11-03T09:00:00Z', '2026-11-03T12:00:00Z', 'Coach Tess')`).run();
r = await call('GET', null, '?activity=1&name=Abesh+Dawn+Jamon&batch=B103026'); ck(r.j.activity.checkScore === 41 && r.j.activity.checkedBy === 'Coach Tess', 'a trainer\'s view\'s newer check is the one shared');
sql.exec(`CREATE TABLE gcal_reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT, name TEXT, batch TEXT, track TEXT, submitted_at TEXT, calendar TEXT, check_score INTEGER, ai_status TEXT, ai TEXT, trainer TEXT, status TEXT, finalized_at TEXT, finalized_by TEXT, updated_at TEXT)`);
sql.prepare(`INSERT INTO gcal_reviews (username, track, submitted_at, calendar, check_score, trainer, status, updated_at) VALUES ('abesh','standard','2026-11-05T10:00:00Z','{}',99,'{"score":99}','final','x')`).run();
sql.prepare(`INSERT INTO gcal_reviews (username, track, submitted_at, calendar, check_score, trainer, status, updated_at) VALUES ('abesh','activity','2026-11-04T10:00:00Z','{}',60,'{"score":70}','final','x')`).run();
sql.prepare(`INSERT INTO gcal_reviews (username, track, submitted_at, calendar, check_score, trainer, status, updated_at) VALUES ('abesh','activity','2026-11-06T10:00:00Z','{}',84,'{"score":90}','submitted','x')`).run();
r = await call('GET', null, '?activity=1&name=Abesh+Dawn+Jamon&batch=B103026');
ck(r.j.activity && r.j.activity.checkScore === 84 && r.j.activity.status === 'submitted' && r.j.activity.trainerScore === null, 'the latest activity submission, its automated check; a trainer score not finalized yet is not shared');
sql.prepare(`UPDATE gcal_reviews SET status='final', finalized_at='2026-11-07T01:00:00Z', finalized_by='Coach Tess' WHERE track='activity' AND check_score=84`).run();
r = await call('GET', null, '?activity=1&name=Abesh+Dawn+Jamon&batch=B103026');
ck(r.j.activity.trainerScore === 90 && r.j.activity.finalizedBy === 'Coach Tess', 'once finalized, the trainer\'s score too (the activity track only, not the Standard Training one)');
r = await call('GET', null, '?activity=1&name=Abesh+Dawn+Jamon&batch=B103026', 'wrong'); ck(r.st === 401, 'the activity read needs the secret too');
r = await call('GET', null, '?activity=1&name=abesh%20dawn%20%20JAMON&batch=b103026'); ck(r.j.username === 'abesh', 'the trainee found by their internal batch value and full name, any case and spacing');
delete env.AI_GATEWAY_SECRET; r = await call('GET', null, '?activity=1&name=Abesh+Dawn+Jamon&batch=B103026'); ck(r.st === 501, 'without the secret on the Portal: 501');
r = await call('POST', { rows }); ck(r.st === 501, 'and a save: 501');
if (fails.length) { console.log(`\n${fails.length} failed`); process.exit(1); }
console.log('\nCalendaring Activity read (shared) test passed.');
