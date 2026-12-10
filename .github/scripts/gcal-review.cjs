// The trainer's review inside the Google Calendar look (simulators/gcal.js ?review=, calsim.html's list of submissions) of the submissions
// made with 📤 Submit to my trainer (kept in the trainee's /api/calsim record): a trainer opens one read only, scores it and comments,
// the trainee sees the feedback, and the trainer's list shows it. And 👁 View (from 👥 Your trainees' calendars on Trainee
// Evaluations; the Calendaring Sims page only points there): a trainer opens a trainee's calendar as they last saved it
// (gcal.html?trainee=), read only, with the automated check. The trainer-filled scorecards were removed: no scorecard, no pass/fail.
// Usage: node .github/scripts/gcal-review.cjs   (from the repository root; needs `npm i playwright`)
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = process.cwd();
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const failures = []; const fail = (m) => failures.push(m);
const posted = [];
let rec = null, role = 'trainee', excl = null;
// a trainee's calendar as saved to their account (gcal_drafts): one booking on the Attorney's Calendar, Standard Training
const DRAFT = { v: 1, today: '2026-10-06', view: 'week', anchor: '2026-10-06', mini: '2026-10', side: false, panel: 'requests', hidden: {}, set: { dur: 30, weekends: false, tz2: false }, reqs: [], result: null, savedAt: 1791300000000, ex: {}, sx: {},
    events: [{ id: 'ev1', cal: 'attorney', title: 'Client Consultation Meeting – Maria Santos', date: '2026-10-07', start: '10:00', end: '10:30', allDay: false, tz: 'America/New_York', repeat: 'none', location: '', meet: 'https://meet.google.com/abc-defg-hij',
        desc: 'Name: Maria Santos<br>CB Number: (555) 010-4411', guests: [], notifs: [{ m: 'email', v: 1, u: 'days' }], busy: true }] };
const ME = () => role === 'admin' ? { username: 'boss', name: 'Trainer', batch: '', admin: true } : { username: 'ci', name: 'Ci Trainee', batch: 'B1', admin: false };
const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); const chunks = [];
    req.on('data', c => chunks.push(c)); req.on('end', () => {
        const send = (o, code) => { res.writeHead(code || 200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
        if (u.pathname === '/api/calsim') {
            const me = ME();
            if (req.method === 'POST') {
                const b = JSON.parse(Buffer.concat(chunks).toString());
                if (b.scorecard) { posted.push(b.scorecard); return send({ success: false, error: 'Trainer scorecards were removed.' }, 410); }
                if (b.exclude) { if (role !== 'admin') return send({ success: false, error: 'Admin access required.' }, 403); excl = b.exclude; rec = rec || {}; rec.excluded = rec.excluded || {}; if (b.exclude.ids.length) rec.excluded[b.exclude.track] = b.exclude.ids; else delete rec.excluded[b.exclude.track]; return send({ success: true, excluded: b.exclude.ids }); }
                if (b.review) { if (role !== 'admin') return send({ success: false, error: 'Admin access required.' }, 403); rec.reviews = rec.reviews || {}; rec.reviews[b.review.key] = { score: Math.round(b.review.score), comment: b.review.comment, tasks: b.review.tasks, by: 'Trainer', at: new Date().toISOString() }; return send({ success: true, data: rec }); }
                if (role === 'admin') return send({ success: true, preview: true });
                rec = Object.assign({}, b.data, { reviews: (rec && rec.reviews) || {} }); return send({ success: true, reviews: rec.reviews });
            }
            if (u.searchParams.get('all') === '1') return send({ success: true, me, rows: rec ? [{ username: 'ci', name: 'Ci Trainee', batch: 'B1', data: rec }] : [] });
            if (u.searchParams.get('user')) return send({ success: true, me, data: rec, person: { name: 'Ci Trainee', batch: 'B1' } });
            return send({ success: true, me, data: role === 'admin' ? null : rec });
        }
        if (u.pathname === '/api/gcal-reviews' && req.method === 'GET' && (u.searchParams.get('drafts') || u.searchParams.get('user'))) {
            if (role !== 'admin') return send({ success: false, error: 'Admin access required.' }, 403);
            if (u.searchParams.get('drafts')) return send({ success: true, drafts: [{ username: 'ci', track: 'standard', updatedAt: '2026-10-06 13:30:00', name: 'Ci Trainee', batch: 'B1' }, { username: 'zed', track: 'cm', updatedAt: '2026-10-05 09:00:00', name: 'Zed Other', batch: 'B2' }] });
            return send({ success: true, track: u.searchParams.get('draft'), data: u.searchParams.get('user') === 'ci' && u.searchParams.get('draft') === 'standard' ? DRAFT : null, updatedAt: '2026-10-06 13:30:00', person: { name: 'Ci Trainee', batch: 'B1' } });
        }
        if (u.pathname.startsWith('/api/')) return send({ success: false, error: 'offline test' });
        let f = path.join(ROOT, decodeURIComponent(u.pathname));
        if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
    });
});
(async () => {
    await new Promise(r => server.listen(0, r));
    const base = `http://localhost:${server.address().port}`;
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    const open = async (url) => {
        const page = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
        await page.addInitScript(() => { try { localStorage.setItem('TVC_SIM_WHO', JSON.stringify({ name: 'Ci Trainee', batch: 'B1', skipped: false })); } catch (e) { /* none */ } });
        page.on('pageerror', e => fail(`${url}: page error: ${e.message}`)); page.on('dialog', x => x.dismiss());
        await page.goto(base + url, { waitUntil: 'load' }); await page.waitForTimeout(1000);
        return page;
    };
    const panelText = (p) => p.evaluate(() => (document.querySelector('#gc-panel') || {}).innerText || '');
    // the scores are in a section of their own, not in the side panel (a trainer's below the calendar)
    const scoresText = (p) => p.evaluate(() => (document.querySelector('#gc-scores') || {}).innerText || '');
    const below = (p) => p.evaluate(() => { const g = document.getElementById('gc'), s = document.getElementById('gc-scores'); return !!(g && s && s.getBoundingClientRect().top >= g.getBoundingClientRect().bottom - 1 && s.offsetHeight > 40); });
    // a trainee's own scores: a card in the calendar's left sidebar, under Other calendars (a trainer's views: below the calendar)
    const inSide = (p) => p.evaluate(() => { const side = document.getElementById('gc-side'), s = document.getElementById('gc-scores'); return !!(side && s && s.parentNode === side && s.previousElementSibling === side.querySelector('.cals') && s.offsetHeight > 40); });
    // 1. a submission made with 📤 Submit to my trainer (before 🤖 Get AI feedback, functions/api/gcal-reviews.js, took its place):
    //    kept in the trainee's /api/calsim record; the trainee sees it, and the page's one send button is 🤖 Get AI feedback (automatic feedback only)
    rec = { v: 2, drafts: {}, autos: [], submissions: [], reviews: {}, external: [], gsubs: [{ track: 'cm', at: '2026-10-06T12:00:00.000Z',
        result: { score: 40, right: 1, penalty: 0, extra: [], at: '2026-10-06T12:00:00.000Z', results: [{ head: 'Book – Ci Client', when: 'Wed, Oct 7 · 2 – 2:30pm', pts: 5, max: 10, items: [{ ok: true, t: 'On the Attorney’s Calendar.' }, { ok: false, t: 'Add an email notification 1 day before.' }] }] },
        snap: { events: [], ex: {}, sx: {}, reqs: [], today: '2026-10-06', rows: [] } }] };
    const sub = rec.gsubs[0];
    role = 'trainee';
    let page = await open('/simulators/gcal.html?track=cm');
    if (!/Submitted/.test(await scoresText(page)) || /Submitted ·/.test(await panelText(page)) || !(await inSide(page))) fail('the trainee does not see their earlier submission in the scores in the sidebar: ' + (await scoresText(page)).slice(0, 160));
    if (await page.$('[data-a="gsubmit"]') || !(await page.$('#gc-rail [data-a="submit-eval"]'))) fail('the one send button should be 🤖 Get AI feedback');
    { const bt = await page.textContent('#gc-rail [data-a="submit-eval"]').catch(() => '');
        if (!/Get AI feedback/.test(bt) || /Submit for evaluation/.test(bt)) fail('the button should read 🤖 Get AI feedback: ' + bt);
        if (/Submit for evaluation|Waiting for review/.test(await page.evaluate(() => document.body.innerText))) fail('the trainee\'s page still speaks of submitting for evaluation or waiting for review'); }
    await page.close();
    // 2. a trainer opens it, read only, and gives feedback
    role = 'admin';
    page = await open('/simulators/gcal.html?track=cm&review=' + encodeURIComponent('ci|' + sub.at));
    let t = await scoresText(page);
    if (!/Review/i.test(t) || !/Ci Trainee/.test(t) || !/Your feedback/i.test(t) || /Your feedback/i.test(await panelText(page)) || !(await below(page))) fail('the review is not showing below the calendar: ' + t.slice(0, 160));
    await page.fill('#rv-score', '77'); await page.fill('#rv-comment', 'Good start: check the buffers.'); await page.fill('#rv-t0', 'Needs the case number.');
    await page.click('[data-a="rv-save"]'); await page.waitForTimeout(700);
    const rv = rec.reviews && rec.reviews['g:cm|' + sub.at];
    if (!rv || rv.score !== 77 || !/buffers/.test(rv.comment) || !rv.tasks || rv.tasks.r0 !== 'Needs the case number.') fail('the feedback was not saved: ' + JSON.stringify(rv));
    if (await page.evaluate(() => Object.keys(localStorage).some(k => k.indexOf('tvc_gcal') === 0))) fail('review mode wrote to the trainer’s own practice calendar');
    await page.close();
    // 3. the trainee sees the feedback
    role = 'trainee';
    page = await open('/simulators/gcal.html?track=cm');
    t = await scoresText(page);
    if (!/77\/100/.test(t) || !/Good start/.test(t) || !/Needs the case number/.test(t)) fail('the trainee does not see the trainer’s feedback in their scores: ' + t.slice(0, 200));
    await page.close();
    // 4. the trainer's list of submissions
    role = 'admin';
    page = await open('/simulators/calsim.html?view=scores&track=litigation');
    const list = await page.evaluate(() => (document.getElementById('gs-list') || {}).innerText || '');
    const href = await page.$$eval('#gs-list a', a => a.map(x => x.getAttribute('href')));
    if (!/Ci Trainee/.test(list) || !/77\/100/.test(list)) fail('the trainer’s list does not show the submission: ' + list.slice(0, 160));
    if (!href.some(h => /track=cm/.test(h) && /review=ci%7C/.test(h))) fail('the list has no link to review it: ' + JSON.stringify(href));
    await page.close();
    // 5. the Calendaring Sims page: the tracks (Standard Training's two calendars, Litigation Week, Executive Week). The Calendar Management Mock Calls aren't on it any more: they are part of
    //    the Foundational Training's Calendaring Practice Lab, in the course.
    page = await open('/simulators/calsim.html?name=Ci%20Trainee&batch=B300926');
    const cs = await page.evaluate(() => { const r = document.getElementById('cs-root');
        return { h: r.querySelector('h1').textContent.trim(), cards: [...r.querySelectorAll('.card h3')].map(h => h.textContent.trim()),
            calls: r.querySelectorAll('.cs-calls').length, also: /Conflicts week/.test(r.textContent) }; });
    // (Standard Training has two cards: its Mock Calls calendar and the blank one for the offline Calendaring Activity)
    if (cs.h !== '📅 Calendaring Sims' || cs.cards.join('|') !== '🎓 Standard Training - Mock Calls|📝 Standard Training - Calendaring Activity|⚖️ Litigation Week|🏢 Executive Week' || cs.calls || /Calendar Management Mock Calls/.test(cs.cards.join(' ')) || cs.also) fail('the Calendaring Sims page should be the tracks, without the Calendar Management Mock Calls: ' + JSON.stringify(cs));
    if (await page.$('.cs-review')) fail('an Admin\'s page shows a trainee\'s automated review');
    await page.close();
    // 6. a trainee's page: each track's 🤖 automated calendar review (the last Check my calendar in this browser) and what they
    //    sent with its automated review (automatic feedback only: no trainer's score on the card)
    role = 'trainee';
    page = await open('/simulators/calsim.html');
    await page.evaluate(() => localStorage.setItem('tvc_gcal:ci trainee', JSON.stringify({ v: 1, reqs: [], result: { score: 90, right: 4, results: [{}, {}, {}, {}, {}], at: '2026-10-06T13:00:00.000Z' } })));
    await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(800);
    const rev = await page.$$eval('#cs-root .cs-review', els => els.map(e => e.innerText.replace(/\s+/g, ' ').trim()));
    // (the cards: Standard Training's two calendars, the mock calls' and the blank Calendaring Activity, then Litigation Week and Executive Week)
    if (rev.length !== 4 || !/Automated review: 90% · 4 of 5 right · 2026-10-06/.test(rev[0]) || !/^🤖 No automated review yet\.$/.test(rev[1]) || !/📤 Sent · automated review 40%$/.test(rev[2]) || /review 77\/100|waiting for review/i.test(rev[2]) || !/No automated review yet/.test(rev[3])) fail('the trainee\'s cards should show each track\'s automated review: ' + JSON.stringify(rev));
    await page.close();
    // 7. 👥 Your trainees' calendars are on Trainee Evaluations (trainees-on-evaluations.cjs), not on the Calendaring Sims page:
    // a trainer's page has no table there, only a line pointing to Trainee Evaluations
    role = 'admin';
    page = await open('/simulators/calsim.html');
    await page.waitForSelector('#cs-evals', { timeout: 5000 }).catch(() => fail('the trainer\'s Calendaring Sims page did not load'));
    const tl = await page.evaluate(() => ({ table: !!document.querySelector('.cs-ttable, #cs-trainees'), heads: [...document.querySelectorAll('#cs-root h2')].map(h => h.textContent.trim()),
        note: [...document.querySelectorAll('#cs-root p a[href="/simulators/gcal-review.html"]')].map(a => a.closest('p').innerText.replace(/\s+/g, ' ').trim()) }));
    if (tl.table || tl.heads.some(h => /trainees/i.test(h))) fail('the Calendaring Sims page still has the trainees\' calendars table: ' + JSON.stringify(tl));
    if (tl.note.length !== 1 || !/Your trainees’ calendars, to view and give feedback on, are under 📋 Trainee Evaluations/.test(tl.note[0])) fail('the trainer\'s page doesn\'t point to Trainee Evaluations for the trainees\' calendars: ' + JSON.stringify(tl.note));
    await page.close();
    // the trainee's calendar, read only, with the automated check (the trainer-filled scorecards were removed: feedback goes through Trainee Evaluations)
    page = await open('/simulators/gcal.html?trainee=ci');
    await page.waitForFunction(() => /Check · Ci Trainee/.test((document.querySelector('#gc-scores') || {}).innerText || ''), null, { timeout: 6000 }).catch(() => fail('the trainee\'s calendar did not open with the check'));
    t = await scoresText(page);
    const side = await panelText(page);
    if (!/Check · Ci Trainee/.test(t) || /B1/.test(t) || !/read only/.test(t) || !/Their calendar, checked \(automated\)/i.test(t) || !/Maria Santos/.test(t) || side.trim() || !(await below(page))) fail('the trainee\'s calendar is missing who it is (and no batch), the check or their appointment, the side panel is open (Standard Training has none), or the scores aren\'t below the calendar: ' + t.slice(0, 600) + ' | side: ' + side.slice(0, 300));
    if (!/Trainee Evaluations/.test(t) || await page.$('#tv-card, .csc-form, [data-a="tv-save"], #tv-pick') || /scorecard|Passed|Failed/i.test(t)) fail('the trainer\'s view should point to Trainee Evaluations for feedback and have no scorecard or pass/fail: ' + t.slice(0, 400));
    await page.click('[data-a="nav"][data-d="1"]').catch(() => {});
    const evs = await page.evaluate(() => [...document.querySelectorAll('.ev')].map(e => e.textContent));
    if (!evs.some(x => /Maria Santos/.test(x))) fail('the trainee\'s booking isn\'t on the calendar: ' + JSON.stringify(evs.slice(0, 5)));
    // 👁 the trainee's event, opened: every field it holds, set or not (time, time zones, color, calendar, location, guests, notifications, notes)
    await page.click('.ev:has-text("Maria Santos")').catch(() => {}); await page.waitForSelector('.gc-pop', { timeout: 3000 }).catch(() => {});
    { const pop = await page.textContent('.gc-pop').catch(() => '');
        if (!/What the trainee entered/.test(pop) || !/Event time zone:/.test(pop) || !/Color:/.test(pop) || !/Guests:/.test(pop) || !/Notifications:/.test(pop) || !/Location:/.test(pop)) fail('the trainee\'s event card doesn\'t show everything they entered: ' + pop.slice(0, 400));
        await page.click('.gc-pop [data-a="pop-x"]').catch(() => {}); }
    // 📋 everything they entered, below the calendar: every field of each of their events, and 👁 Show opens it on the calendar
    { const tx = await page.textContent('#tv-entered').catch(() => '');
        if (!/Everything they entered \(1 event\)/.test(tx) || !/Maria Santos/.test(tx) || !/Eastern Time/.test(tx) || !/1 day before, as email/.test(tx) || !/Google Meet/.test(tx)) fail('the trainer\'s list of everything the trainee entered is missing or incomplete: ' + tx.slice(0, 400));
        await page.click('#tv-entered [data-a="tv-show"]').catch(() => fail('no 👁 Show on the list')); await page.waitForTimeout(300);
        if (!/Maria Santos/.test(await page.textContent('.gc-pop').catch(() => ''))) fail('👁 Show didn\'t open the event on the calendar');
        await page.click('.gc-pop [data-a="pop-x"]').catch(() => {}); }
    // 👥 the trainee dropdown: this track's trainees by name (no batch, no scores)
    const ppl = await page.$$eval('#tv-trainee option', os => os.map(o => o.value + '=' + o.textContent.trim()));
    if (ppl.length !== 2 || ppl[1] !== 'ci=Ci Trainee' || ppl.some(x => /zed/.test(x))) fail('the trainee dropdown isn\'t this track\'s trainees by name: ' + JSON.stringify(ppl));
    // the trainer on the simulator itself picks a trainee from the dropdown and gets their calendar
    {
        const p2 = await open('/simulators/gcal.html');
        await p2.waitForSelector('#tv-trainee', { timeout: 6000 }).catch(() => fail('the trainer\'s simulator has no trainee dropdown'));
        await Promise.all([p2.waitForURL(/trainee=ci/, { timeout: 6000 }).catch(() => fail('choosing a trainee didn\'t open their calendar')), p2.selectOption('#tv-trainee', 'ci')]);
        await p2.close();
    }
    // a trainer takes an appointment out of the review (a sample or test appointment), the score is worked out again, and it can be put back
    await page.click('#gc-scores [data-a="tv-skip"]'); await page.waitForTimeout(500);
    let st = await scoresText(page);
    if (!excl || excl.user !== 'ci' || excl.track !== 'standard' || excl.ids.length !== 1) fail('the removal was not saved for the trainee: ' + JSON.stringify(excl));
    if (!/Removed from this review \(1\)/.test(st) || await page.$('#gc-scores [data-a="tv-skip"]')) fail('the removed appointment is still in the check: ' + st.slice(-400));
    await page.click('#gc-scores [data-a="tv-unskip"]'); await page.waitForTimeout(500);
    if (!excl || excl.ids.length !== 0 || !(await page.$('#gc-scores [data-a="tv-skip"]'))) fail('putting it back did not work: ' + JSON.stringify(excl));
    await page.close();
    // an old scorecard left in the trainee's record is not shown anywhere (no scorecard, no pass/fail), and nothing scorecard-related is posted
    rec.scorecards = { standard: [{ title: 'CALENDAR MANAGEMENT MOCK CALL', rows: [], average: 2, pct: 40, status: 'Failed', by: 'Trainer', at: '2026-10-06T14:00:00.000Z' }] };
    role = 'trainee';
    page = await open('/simulators/calsim.html');
    { const mine = await page.$$eval('#cs-root .cs-review', els => els.map(e => e.innerText.replace(/\s+/g, ' ').trim()));
        if (mine.some(x => /scorecard|Passed|Failed/i.test(x)) || await page.$('.cs-scorecard')) fail('the trainee\'s card still shows a scorecard or pass/fail: ' + JSON.stringify(mine)); }
    if (await page.$('.cs-ttable, #cs-root a[href="/simulators/gcal-review.html"]')) fail('a trainee sees the trainees\' calendars list or the way to Trainee Evaluations');
    await page.close();
    page = await open('/simulators/gcal.html');
    { const t2 = await scoresText(page);
        if (/scorecard|Mock Call|Passed|Failed/i.test(t2) || await page.locator('#gc-scores .csc-one').count() || !(await inSide(page))) fail('the trainee\'s scores in the sidebar still show a scorecard or pass/fail: ' + t2.slice(0, 300)); }
    await page.close();
    if (posted.length) fail('a scorecard was posted: ' + JSON.stringify(posted));
    // a trainee can't open someone's calendar
    page = await open('/simulators/gcal.html?trainee=zed');
    if (!/for admins|Admin access/i.test(await page.textContent('#app'))) fail('a trainee opened another trainee\'s calendar');
    await page.close();
    await browser.close(); server.close();
    if (failures.length) { console.error('Google Calendar submit and review test FAILED:\n- ' + failures.join('\n- ')); process.exit(1); }
    console.log('Google Calendar submit and review test passed (submit keeps the calendar and check; the trainer opens it read only and gives feedback; the trainee sees it; the trainer’s list links to it; the Calendaring Sims page (three tracks, no mock calls), pointing trainers to Trainee Evaluations for the trainees’ calendars; a trainee’s calendar, read only, with the automated check; no scorecard or pass/fail anywhere).');
})();
