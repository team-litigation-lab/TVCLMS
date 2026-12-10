// The trainee's own My Feedback section (simulators/my-evaluations.html): calendars in progress (saved drafts, with a way back into
// the simulator), and the automatic AI feedback on each calendar sent: readable (and downloadable as a PDF) as soon as the AI has written
// it, with no trainer step; one still being written says so; one the AI couldn't write can be tried again from here.
// A trainer opening it is pointed to Trainee Evaluations; a signed-out visitor is asked to sign in.
// Usage: node .github/scripts/my-evaluations.cjs   (from the repository root; needs `npm i playwright`)
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = process.cwd();
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const failures = []; const fail = (m) => failures.push(m);
let role = 'trainee';   // trainee | admin | out
// automatic feedback: the AI review is ready though no trainer has finalized it (status stays 'submitted')
const ready = { id: 7, username: 'ci', name: 'Ci Trainee', batch: 'B1', track: 'cm', submittedAt: '2026-10-06T12:00:00.000Z', checkScore: 64, status: 'submitted', aiStatus: 'done',
    ai: { summary: 'Most appointments are right.', correct: ['Booked the deposition prep on Monday'], improve: ['Add Google Meet to the adjuster call'], missed: ['No reminder on the consult'] },
    trainer: { notes: '', points: [], score: null }, calendar: { automatedCheck: { results: [] } } };
const writing = { id: 8, username: 'ci', name: 'Ci Trainee', batch: 'B1', track: 'standard', submittedAt: '2026-10-06T15:00:00.000Z', checkScore: 40, status: 'submitted', aiStatus: 'pending', ai: null };
const failed = { id: 9, username: 'ci', name: 'Ci Trainee', batch: 'B1', track: 'ea', submittedAt: '2026-10-06T16:00:00.000Z', checkScore: 55, status: 'submitted', aiStatus: 'error', ai: { error: 'The AI review took too long. Try again.' } };
const posts = [];
const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (o, code) => { res.writeHead(code || 200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (u.pathname === '/api/me') return role === 'out' ? send({ success: false }, 401) : send({ success: true, user: role === 'admin' ? { username: 'boss', fullName: 'Trainer Bo', userType: 'Admin' } : { username: 'ci', fullName: 'Ci Trainee', userType: 'Trainee', batchId: 'B1' } });
    if (u.pathname === '/api/gcal-reviews') {
        if (role === 'out') return send({ success: false, error: 'Not authenticated.' }, 401);
        if (u.searchParams.get('draft') != null) { const t = u.searchParams.get('draft'); return send({ success: true, track: t, data: t === 'cm' ? { v: 1, events: [{ id: 'a' }, { id: 'b' }], savedAt: Date.now() } : null, updatedAt: t === 'cm' ? '2026-10-06T13:00:00.000Z' : null }); }
        if (req.method === 'POST') { let b = ''; req.on('data', c => { b += c; }); req.on('end', () => { const j = JSON.parse(b || '{}'); posts.push(j); if (j.action === 'retry' && j.id === 9) failed.aiStatus = 'pending'; send({ success: true }); }); return; }
        return send({ success: true, reviews: [failed, writing, ready] });
    }
    if (u.pathname.startsWith('/api/')) return send({ success: false, error: 'offline test' });
    const f = path.join(ROOT, decodeURIComponent(u.pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
(async () => {
    await new Promise(r => server.listen(0, r));
    const base = `http://localhost:${server.address().port}`;
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    const open = async (width) => {
        const page = await browser.newPage({ viewport: { width: width || 1200, height: 900 } });
        page.on('pageerror', e => fail('page error: ' + e.message)); page.on('dialog', x => x.dismiss());
        await page.goto(base + '/simulators/my-evaluations.html', { waitUntil: 'load' }); await page.waitForTimeout(1300);
        return page;
    };
    const body = (p) => p.evaluate(() => (document.getElementById('app') || {}).innerText || '');
    role = 'trainee';
    let page = await open(); let t = await body(page);
    if (!/calendars in progress/i.test(t) || !/Draft saved/.test(t) || !/Continue my calendar/.test(t)) fail('the trainee does not see their saved draft: ' + t.slice(0, 200));
    const hrefs = await page.$$eval('.me-track a', a => a.map(x => x.getAttribute('href')));
    if (!hrefs.includes('/simulators/gcal.html?track=cm') || !hrefs.includes('/simulators/gcal.html') || !hrefs.includes('/simulators/gcal.html?track=ea')) fail('the way back into each simulator is missing: ' + JSON.stringify(hrefs));
    if (!/My AI feedback/.test(t) || !/AI feedback ready/.test(t) || !/AI feedback being written/.test(t) || !/AI feedback couldn.t be written/.test(t) || !/New/.test(t)) fail('the calendars sent and their AI feedback status are not listed: ' + t.slice(0, 400));
    if (/Waiting for review|Final report sent|ubmitted for evaluation/.test(t)) fail('the page still speaks of a review step: ' + t.slice(0, 400));
    if (!/sent for AI feedback/.test(t)) fail('the simulator cards do not count the calendars sent for AI feedback');
    if (/Most appointments are right/.test(t)) fail('a report that is not opened shows its feedback in the list');
    if ((await page.$$('[data-a="open"]')).length !== 1) fail('only the calendar whose AI feedback is written should have View feedback');
    if (!(await page.$('[data-a="open"][data-id="7"]')) || !/View feedback/.test(await page.textContent('[data-a="open"][data-id="7"]'))) fail('the ready AI feedback (not finalized by anyone) cannot be opened');
    if (!(await page.$('[data-a="redo"][data-id="9"]'))) fail('a calendar whose AI feedback could not be written has no Try again');
    await page.click('[data-a="open"]'); await page.waitForTimeout(300); t = await body(page);
    if (!/AI feedback · /.test(t) || !/Most appointments are right/.test(t) || !/Add Google Meet/.test(t) || !/No reminder on the consult/.test(t) || !/automatic feedback/.test(t)) fail('the AI feedback is not showing: ' + t.slice(0, 300));
    if (/reviewer/i.test(t)) fail('the AI feedback report still has a reviewer section: ' + t.slice(0, 300));
    if (!/All my feedback/.test(t)) fail('no way back to all my feedback');
    if (!(await page.$('[data-a="pdf"]'))) fail('no PDF download on the AI feedback');
    await page.click('[data-a="back"]'); await page.waitForTimeout(200); t = await body(page);
    if (/New\b/.test(t.replace(/Not started/g, ''))) fail('a report that was read is still marked New');
    // Try again: the trainee runs the AI feedback again on their own calendar, and it shows as being written
    await page.click('[data-a="redo"][data-id="9"]'); await page.waitForTimeout(700); t = await body(page);
    if (!posts.some(p => p.action === 'retry' && p.id === 9)) fail('Try again does not ask the server to run the AI feedback again: ' + JSON.stringify(posts));
    if (await page.$('[data-a="redo"]') || (t.match(/AI feedback being written/g) || []).length !== 2) fail('after Try again the calendar does not show its AI feedback being written: ' + t.slice(0, 400));
    await page.close();
    // on a phone: no sideways scroll
    page = await open(390);
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)) fail('My Feedback scrolls sideways on a phone');
    await page.close();
    role = 'admin'; page = await open(); t = await body(page);
    if (!/Trainee Evaluations/.test(t) || /Continue my calendar/.test(t)) fail('a trainer should be pointed to Trainee Evaluations: ' + t.slice(0, 160));
    await page.close();
    role = 'out'; page = await open(); t = await body(page);
    if (!/Sign in/.test(t)) fail('a signed-out visitor is not asked to sign in: ' + t.slice(0, 160));
    await page.close();
    await browser.close(); server.close();
    if (failures.length) { console.error('FAILED:\n- ' + failures.join('\n- ')); process.exit(1); }
    console.log('My Feedback test passed (drafts with a way back in; AI feedback ready without a trainer, being written, and tried again after an error; the report and PDF; trainer and signed-out views; phone width).');
})();
