// 🎓 Certificates (functions/api/certificates.js): every passed Suite gets one certificate, with a public code anyone can check.
// Checks: nothing passed, no certificate; passing a Suite issues one (once, however often it is asked for); each Suite gets
// its own; the public check needs no sign-in and shows only name, Suite, date and code; a bad or unknown code is refused;
// a trainee can't list another's; an admin can; only the Master Account corrects a printed name; a suspended Suite keeps it.
// Run: node --no-warnings .github/scripts/certificates.mjs   (from the repository root)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cert-'));
const put = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, text); return pathToFileURL(p).href; };
const utilsUrl = put('_utils.mjs', fs.readFileSync('functions/_utils.js', 'utf8'));
const api = await import(put('certificates.mjs', fs.readFileSync('functions/api/certificates.js', 'utf8').replace("'../_utils.js'", `'${utilsUrl}'`)));
const u = await import(utilsUrl);

const sql = new DatabaseSync(':memory:');
sql.exec(`CREATE TABLE users (id TEXT, username TEXT, status TEXT, user_type TEXT, first_name TEXT, mi TEXT, last_name TEXT, suffix TEXT);
CREATE TABLE heartbeats (username TEXT PRIMARY KEY, full_name TEXT, batch_id TEXT, user_type TEXT, current_case TEXT, last_seen TEXT);
CREATE TABLE site_state (id INTEGER PRIMARY KEY, locked INTEGER, locked_by_batch TEXT, paused INTEGER);
CREATE TABLE activity_log (actor_username TEXT, actor_batch TEXT, action TEXT, details TEXT);
CREATE TABLE topics (key TEXT PRIMARY KEY, name TEXT, sort_order INTEGER DEFAULT 0, payment_url TEXT);
CREATE TABLE trainee_topic_access (trainee_username TEXT, topic_key TEXT, status TEXT, requested_at TEXT, decided_at TEXT, decided_by TEXT, PRIMARY KEY (trainee_username, topic_key));
INSERT INTO users VALUES ('1','ann','Approved','Trainee','Ann','B','Cruz',NULL), ('2','bob','Approved','Trainee','Bob',NULL,'Reyes','Jr.'), ('3','boss','Approved','Admin','Boss',NULL,'Lee',NULL);
INSERT INTO topics VALUES ('CM TRAINING','Case Management Suite',1,NULL), ('PD','Property Damage Suite',2,NULL);`);
const stmt = (q) => { let a = []; const o = { bind: (...x) => { a = x; return o; }, run: async () => { const r = sql.prepare(q).run(...a); return { meta: { changes: r.changes } }; }, first: async () => sql.prepare(q).get(...a) || null, all: async () => ({ results: sql.prepare(q).all(...a) }) }; return o; };
const env = { DB: { prepare: stmt }, TRAINING_DB: { prepare: stmt }, SESSION_SECRET: 'test-secret' };

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };
const S = (username, userType) => ({ username, userType, batchId: 'B1' });
const ann = S('ann', 'Trainee'), bob = S('bob', 'Trainee'), boss = S('boss', 'Admin'), master = S(u.MASTER_USERNAME, 'Admin');
for (const s of [ann, bob, boss, master]) await u.upsertSessionHeartbeat(env.DB, { username: s.username, fullName: s.username, batchId: 'B1', userType: s.userType });

const call = async (who, method, query = '', body) => {
    const headers = { Origin: 'https://portal.example', 'Content-Type': 'application/json' };
    if (who) headers.Cookie = 'tvc_session=' + await u.createSessionToken({ ...who, fullName: who.username }, env.SESSION_SECRET);
    const request = new Request('https://portal.example/api/certificates' + query, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const res = await (method === 'GET' ? api.onRequestGet : api.onRequestPost)({ request, env });
    return { status: res.status, body: await res.json() };
};

let r = await call(ann, 'GET');
check(r.status === 200 && r.body.certificates.length === 0, 'nothing passed: no certificate');
sql.exec(`INSERT INTO trainee_topic_access VALUES ('ann','CM TRAINING','Approved',NULL,NULL,'boss')`);
r = await call(ann, 'GET');
check(r.body.certificates.length === 0, 'an open (Approved) Suite is not a completed one');

sql.exec(`UPDATE trainee_topic_access SET status = 'Passed', decided_at = '2026-12-01 09:30:00' WHERE trainee_username = 'ann'`);
r = await call(ann, 'GET');
const c = r.body.certificates[0];
check(r.body.certificates.length === 1 && c.suite === 'Case Management Suite' && c.name === 'Ann B. Cruz', 'passing a Suite issues its certificate, in the trainee\'s full name');
check(/^TVC-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(c.code) && c.issuedAt === '2026-12-01 09:30:00', 'it has a readable code and the date the Suite was passed');
r = await call(ann, 'GET');
check(r.body.certificates.length === 1 && r.body.certificates[0].code === c.code, 'asking again does not issue a second one');

r = await call(null, 'GET', '?code=' + c.code.toLowerCase());
check(r.status === 200 && r.body.certificate.name === 'Ann B. Cruz' && r.body.certificate.suite === 'Case Management Suite', 'anyone can check a certificate by its code, without signing in');
check(Object.keys(r.body.certificate).sort().join() === 'code,issuedAt,name,suite,suiteKey', 'the public check shows nothing but the certificate itself');
r = await call(null, 'GET', '?code=TVC-AAAA-AAAA');
check(r.status === 404, 'an unknown code is not found');
r = await call(null, 'GET', '?code=hello');
check(r.status === 400, 'something that is not a code is refused');
r = await call(null, 'GET');
check(r.status === 401, 'listing certificates needs a sign-in');

sql.exec(`INSERT INTO trainee_topic_access VALUES ('ann','PD','Passed',NULL,'2026-12-03 10:00:00','boss')`);
r = await call(ann, 'GET');
check(r.body.certificates.length === 2 && new Set(r.body.certificates.map(x => x.code)).size === 2, 'every passed Suite gets its own certificate');

r = await call(bob, 'GET', '?username=ann');
check(r.status === 403, 'a trainee cannot list another trainee\'s certificates');
r = await call(boss, 'GET', '?username=ann');
check(r.status === 200 && r.body.certificates.length === 2, 'an admin can');

r = await call(boss, 'POST', '', { action: 'REISSUE', code: c.code, name: 'Ann Cruz' });
check(r.status === 403, 'an ordinary admin cannot change a certificate');
r = await call(master, 'POST', '', { action: 'REISSUE', code: c.code, name: 'Ann Belle Cruz' });
r = await call(null, 'GET', '?code=' + c.code);
check(r.body.certificate.name === 'Ann Belle Cruz', 'the Master Account corrects the printed name');

sql.exec(`UPDATE trainee_topic_access SET status = 'Suspended-Passed' WHERE trainee_username = 'ann' AND topic_key = 'CM TRAINING'`);
r = await call(null, 'GET', '?code=' + c.code);
check(r.status === 200, 'a Suite suspended after passing keeps its certificate');

const page = fs.readFileSync('certificate.html', 'utf8');
check(/\/api\/certificates\?code=/.test(page) && /@page \{ size: A4 landscape/.test(page), 'the certificate page checks the code and prints on one landscape page');
const mw = fs.readFileSync('functions/_middleware.js', 'utf8');
check(!/certificate/i.test(mw), 'the certificate page is public (not behind the sign-in)');

console.log(failed ? `\n${failed} check(s) failed` : '\nCertificates test passed (one certificate per passed Suite, public code check, admin and Master controls).');
process.exit(failed ? 1 : 0);
