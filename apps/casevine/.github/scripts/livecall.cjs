// Live voice calls in the Front Desk Drill: the real token endpoint
// (functions/api/live-call.js, functions/_live.js) with Google's API answered by
// the test, and the drill in a browser with a fake microphone and a fake Gemini
// Live socket that plays the caller.
//
// Checks: no API key → "not set up" (the call runs as text); the token request
// locks in the right caller (the drill call's identity answers, a matching voice,
// transcripts on both sides) and a single use; calls spread over the keys (least
// busy first) and an ended call frees its key; a try Google refused moves to the
// other key, then the next model, then text; LIVE_CALLS_PER_KEY, LIVE_DAILY_MINUTES
// and LIVE_MAX_MINUTES; the Admin usage report; a rate-limited key hands over to
// the next; unknown calls and signed-out users are refused; the hourly cap; a Call Simulator line's call
// (call-packs.js) gets its own caller and a voice for its gender, is picked up by the other side when the trainee
// places it, and counts under its line in the shared AI budget. In the browser: the drill offers live voice,
// the phone rings and Answer connects; the microphone streams as PCM; the caller's
// voice plays and is transcribed; identifiers asked out loud are ticked; a tapped
// identifier is asked in writing; mute stops the microphone; the caller talking
// over is cut off; scoring hangs up and the result keeps the transcript; when live
// voice isn't set up the call falls back to text and the rest of the drill is text.
// A practice call (no script) on live voice: answered, transcribed, typed lines go to the
// caller; when the live line drops, the call goes on with the standard voice (/api/call-ai)
// with the transcript so far; Speakerphone; the debrief and the saved result; the next call tries live
// voice again, and ends at the time limit; and without live voice set up, the practice
// call runs on the standard voice from the start, and the next one doesn't try again.
// Usage: node .github/scripts/livecall.cjs   (from the repository root; needs `npm i playwright`, Node 22.13+)
const { chromium } = require('playwright');
const { DatabaseSync } = require('node:sqlite');
const http = require('http'); const fs = require('fs'); const path = require('path'); const { pathToFileURL } = require('url');
const ROOT = process.cwd();
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((req, res) => {
    let f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (f.endsWith('/')) f += 'index.html';
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
function d1(db) {
    return {
        prepare(sql) {
            const make = (args) => ({
                bind: (...a) => make(a),
                async run() { db.prepare(sql).run(...args); return { success: true }; },
                async first() { const r = db.prepare(sql).get(...args); return r === undefined ? null : { ...r }; },
                async all() { return { results: db.prepare(sql).all(...args).map(r => ({ ...r })) }; }
            });
            return make([]);
        }
    };
}
const failures = []; const fail = (m) => failures.push(m);

(async () => {
    /* ---------- the token endpoint ---------- */
    const utils = await import(pathToFileURL(path.join(ROOT, 'functions/_utils.js')).href);
    const live = await import(pathToFileURL(path.join(ROOT, 'functions/_live.js')).href);
    const api = await import(pathToFileURL(path.join(ROOT, 'functions/api/live-call.js')).href);
    const sql = new DatabaseSync(':memory:');
    sql.exec(`CREATE TABLE users (username TEXT PRIMARY KEY, user_type TEXT, status TEXT);
        CREATE TABLE heartbeats (username TEXT PRIMARY KEY, full_name TEXT, batch_id TEXT, user_type TEXT, current_case TEXT, last_seen TEXT);
        INSERT INTO users VALUES ('ci', 'Trainee', 'Approved'), ('boss', 'Admin', 'Approved');`);
    const env = { DB: d1(sql), SESSION_SECRET: 'ci-secret' };
    const token = await utils.createSessionToken({ username: 'ci', userType: 'Trainee', fullName: 'CI Trainee', batchId: 'B1' }, env.SESSION_SECRET);
    const bossToken = await utils.createSessionToken({ username: 'boss', userType: 'Admin', fullName: 'Trainer', batchId: 'B1' }, env.SESSION_SECRET);
    const beat = (u) => sql.prepare(`INSERT INTO heartbeats (username, last_seen) VALUES (?, datetime('now')) ON CONFLICT(username) DO UPDATE SET last_seen = datetime('now')`).run(u);
    const post = async (body, signedIn = true) => {
        beat('ci');
        const r = await api.onRequestPost({ request: new Request('http://x/api/live-call', { method: 'POST', headers: signedIn ? { cookie: `tvc_session=${token}` } : {}, body: JSON.stringify(body) }), env });
        return { status: r.status, data: await r.json() };
    };
    const usage = async (who) => {
        beat(who);
        const r = await api.onRequestGet({ request: new Request('http://x/api/live-call', { headers: { cookie: `tvc_session=${who === 'boss' ? bossToken : token}` } }), env });
        return { status: r.status, data: await r.json() };
    };
    const lastKey = () => (google[google.length - 1] || {}).key;
    const google = [];
    let googleReply = () => ({ status: 200, body: { name: 'auth_tokens/ci-token' } });
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        google.push({ url: String(url), key: init.headers['x-goog-api-key'], body: JSON.parse(init.body) });
        const r = googleReply(google[google.length - 1]);
        return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json' } });
    };

    let r = await post({ callId: 'D01' });
    if (r.status !== 503 || r.data.code !== 'NOT_CONFIGURED') fail(`without a key the endpoint should say live voice isn't set up (${r.status} ${JSON.stringify(r.data)})`);
    // any numbered key name counts (GEMINI_API_KEY13 is a real one)
    env.GEMINI_API_KEY13 = 'key-a';
    r = await post({ callId: 'D01' });
    if (r.status !== 200 || (google[google.length - 1] || {}).key !== 'key-a') fail(`a key set as GEMINI_API_KEY13 wasn't used (${r.status} ${JSON.stringify(r.data)})`);
    delete env.GEMINI_API_KEY13;
    env.GEMINI_API_KEY = 'key-a'; env.GEMINI_API_KEY1 = 'key-b';
    r = await post({ callId: 'D01' }, false);
    if (r.status !== 401) fail(`a signed-out request got ${r.status}`);
    r = await post({ callId: 'NOPE' });
    if (r.status !== 400) fail(`an unknown call got ${r.status}`);
    r = await post({ callId: 'D01' });
    const g = google[google.length - 1] || { body: {} };
    const setup = g.body.bidiGenerateContentSetup || {};
    const sys = ((setup.systemInstruction || {}).parts || [{}])[0].text || '';
    if (r.status !== 200 || r.data.token !== 'auth_tokens/ci-token' || r.data.model !== live.LIVE_MODELS[0] || !/BidiGenerateContentConstrained$/.test(r.data.url)) fail(`the token response is wrong: ${r.status} ${JSON.stringify(r.data)}`);
    if (!/\/v1beta\/auth_tokens$/.test(g.url) || !['key-a', 'key-b'].includes(g.key)) fail(`the token request went to ${g.url} with key ${g.key}`);
    if (g.body.uses !== 1 || !g.body.expireTime || !g.body.newSessionExpireTime) fail(`the token isn't single-use with expiry times: ${JSON.stringify({ uses: g.body.uses, e: g.body.expireTime, n: g.body.newSessionExpireTime })}`);
    if (setup.model !== 'models/' + live.LIVE_MODELS[0] || JSON.stringify(setup.generationConfig.responseModalities) !== '["AUDIO"]' || !setup.inputAudioTranscription || !setup.outputAudioTranscription) fail(`the locked setup is wrong: ${JSON.stringify(setup).slice(0, 300)}`);
    const voice = setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName;
    if (!['Kore', 'Aoede', 'Leda', 'Zephyr'].includes(voice)) fail(`Maria Santos got the voice ${voice}, not a female one`);
    for (const want of ['Maria Santos', '03/22/1988', '1187 Willow Bend Dr, Riverton', '4821', 'lost my appointment card', 'Never say you are an AI']) if (!sys.includes(want)) fail(`the caller's script for D01 is missing "${want}"`);
    const d06 = live.callerPrompt(live.drillCall('D06'));
    if (!/Your last 4 of your Social Security number|The last 4 of your Social Security number: you don't know it/.test(d06)) fail('a detail the caller doesn\'t have (D06 SSN) isn\'t marked as unknown');
    if (live.voiceFor(live.drillCall('D03')) === live.voiceFor(live.drillCall('D01')) || !['Puck', 'Charon', 'Fenrir', 'Orus'].includes(live.voiceFor(live.drillCall('D03')))) fail('James Wilson did not get a male voice');
    if (!live.callerPrompt(live.drillCall('D02')).includes('06/09/2026') && !live.callerPrompt(live.drillCall('D02')).includes('back in June')) fail('the date of the accident answer is missing from D02');
    // a Call Simulator line's call (call-packs.js): its own caller, who opens with their opening line; a voice for their gender;
    // a call the trainee places is picked up by them
    r = await post({ callId: 'ft_cal_depo' });
    const pg = google[google.length - 1] || { body: {} }, psetup = pg.body.bidiGenerateContentSetup || {};
    const psys = ((psetup.systemInstruction || {}).parts || [{}])[0].text || '';
    if (r.status !== 200 || !r.data.success) fail(`a line's call (ft_cal_depo) was refused: ${r.status} ${JSON.stringify(r.data)}`);
    for (const want of ['You are Karen Holt', 'Voss & Tate', '(555) 010-7991', 'move Ms. Garcia\'s deposition', 'Wait for the trainee to greet you', 'Never say you are an AI']) if (!psys.includes(want)) fail(`the line caller's live script for ft_cal_depo is missing "${want}"`);
    if (!['Kore', 'Aoede', 'Leda', 'Zephyr'].includes(psetup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName)) fail('Karen Holt (a line\'s caller, gender f) did not get a female voice');
    const out = live.liveSetup(live.packCall('ea_ex_friday'), 'm').systemInstruction.parts[0].text;
    if (!/you have just picked up/.test(out) || !out.includes('Thorne. Go') || !['Puck', 'Charon', 'Fenrir', 'Orus'].includes(live.voiceFor(live.packCall('ea_ex_friday')))) fail('a call the trainee places (ea_ex_friday) isn\'t picked up by Elias, in a male voice');
    if (live.liveModule(live.packCall('ft_cal_depo')) !== 'calendaring' || live.liveModule(live.packCall('ea_ex_friday')) !== 'ea-pa' || live.liveModule(live.drillCall('D01')) !== 'cms') fail('live calls don\'t count under their line in the shared AI budget');
    // spreading a class over the keys: each new call goes to the key with the fewest calls in progress
    sql.exec(`DELETE FROM live_call_log`);
    const a1 = (await post({ callId: 'D01' })).data, k1 = lastKey();
    const a2 = (await post({ callId: 'D02' })).data, k2 = lastKey();
    if (!a1.id || !a2.id || k1 === k2) fail(`two calls at once didn't go to different keys (${k1}, ${k2})`);
    if (a1.maxSeconds !== 480) fail(`calls should be limited to 8 minutes (${a1.maxSeconds})`);
    const exp = Date.parse(google[google.length - 1].body.expireTime) - Date.now();
    if (exp < 9 * 60000 || exp > 10.5 * 60000) fail(`the token should expire shortly after the 8-minute limit (${Math.round(exp / 1000)} s)`);
    await post({ end: a1.id });
    const a3 = (await post({ callId: 'D03' })).data;
    if (lastKey() !== k1) fail('after a call ended, the next call didn\'t go to the key it freed');
    // a try Google refused: the same model on the other key, then the next model, then text
    r = await post({ callId: 'D03', failed: [a3.id] });
    if (!r.data.success || r.data.model !== live.LIVE_MODELS[0] || lastKey() === k1) fail(`a refused try didn't move to the other key (${lastKey()} ${r.data.model})`);
    const ids = [a3.id, r.data.id];
    r = await post({ callId: 'D03', failed: ids });
    if (r.data.model !== live.LIVE_MODELS[1]) fail(`with both keys refused, the next try should use ${live.LIVE_MODELS[1]} (${r.data.model})`);
    for (let i = 0; i < 6 && r.data.success; i++) { ids.push(r.data.id); r = await post({ callId: 'D03', failed: ids }); }
    if (r.status !== 429 || r.data.code !== 'BUSY' || !/runs as text/.test(r.data.error)) fail(`with every line refused, the call should run as text (${r.status} ${JSON.stringify(r.data)})`);
    if (sql.prepare(`SELECT COUNT(*) AS n FROM live_call_log WHERE failed = 1`).get().n !== ids.length) fail('refused tries aren\'t marked as failed');
    // at most LIVE_CALLS_PER_KEY at once on each key
    sql.exec(`DELETE FROM live_call_log`);
    env.LIVE_CALLS_PER_KEY = '1';
    const p1 = await post({ callId: 'D01' }), p2 = await post({ callId: 'D01' }), p3 = await post({ callId: 'D01' });
    if (!p1.data.success || !p2.data.success || p3.status !== 429 || p3.data.code !== 'BUSY') fail(`LIVE_CALLS_PER_KEY=1 with 2 keys should allow 2 calls, then run as text (${p3.status} ${p3.data.code})`);
    await post({ end: p1.data.id });
    if (!(await post({ callId: 'D01' })).data.success) fail('a call that ended didn\'t free its line');
    delete env.LIVE_CALLS_PER_KEY;
    // LIVE_DAILY_MINUTES: the whole site's live minutes in 24 hours
    sql.exec(`DELETE FROM live_call_log; INSERT INTO live_call_log (username, call_id, model, key_slot, created_at, ended_at) VALUES ('x', 'D01', 'm', 'GEMINI_API_KEY', datetime('now', '-10 minutes'), datetime('now', '-6 minutes'))`);
    env.LIVE_DAILY_MINUTES = '5';
    if (!(await post({ callId: 'D01' })).data.success) fail('a call was refused while under the daily minutes cap');
    env.LIVE_DAILY_MINUTES = '3';
    r = await post({ callId: 'D01' });
    if (r.status !== 429 || r.data.code !== 'BUDGET') fail(`past LIVE_DAILY_MINUTES the call should run as text (${r.status} ${r.data.code})`);
    delete env.LIVE_DAILY_MINUTES;
    env.LIVE_MAX_MINUTES = '3';
    if ((await post({ callId: 'D01' })).data.maxSeconds !== 180) fail('LIVE_MAX_MINUTES isn\'t applied');
    env.LIVE_MAX_MINUTES = '10';
    const long = (await post({ callId: 'D01' })).data;
    if (long.maxSeconds !== 480) fail('LIVE_MAX_MINUTES made calls longer than 8 minutes');
    sql.prepare('DELETE FROM live_call_log WHERE id = ?').run(long.id);   // (not counted in the usage below)
    delete env.LIVE_MAX_MINUTES;
    // Admins see the usage; trainees don't
    if ((await usage('ci')).status !== 403) fail('a trainee can read the live-call usage');
    const u = (await usage('boss')).data;
    if (!u.success || u.activeNow !== 2 || u.last24h.calls !== 3 || u.last24h.minutes < 4 || u.keys.length !== 2 || !(u.last24h.estCost > 0)) fail(`the usage report is wrong: ${JSON.stringify(u)}`);
    let n = 0; googleReply = () => (++n === 1 ? { status: 429, body: { error: { message: 'Resource exhausted' } } } : { status: 200, body: { name: 'auth_tokens/second' } });
    const before = google.length;
    r = await post({ callId: 'D05' });
    const used = google.slice(before).map(x => x.key);
    if (r.data.token !== 'auth_tokens/second' || used.length !== 2 || used[0] === used[1]) fail(`a rate-limited key didn't hand over to the next (${JSON.stringify(used)} → ${JSON.stringify(r.data)})`);
    googleReply = () => ({ status: 400, body: { error: { message: 'User location is not supported for the API use.' } } });
    r = await post({ callId: 'D05' });
    if (r.status !== 502 || r.data.code !== 'REGION' || !/region/.test(r.data.error)) fail(`the region refusal isn't explained: ${JSON.stringify(r.data)}`);
    // with the EA-PA Worker's relay bound (GEMINI_RELAY), a refused region gets its token from the US instead
    const relayed = [];
    env.GEMINI_RELAY = { idFromName: (n) => n, get: (id, o) => ({ fetch: async (u, init) => { const b = JSON.parse(init.body); relayed.push({ hint: o && o.locationHint, url: b.url });
        return new Response(JSON.stringify({ name: 'auth_tokens/from-the-us' }), { status: 200, headers: { 'Content-Type': 'application/json' } }); } }) };
    r = await post({ callId: 'D05' });
    if (!r.data.success || r.data.token !== 'auth_tokens/from-the-us' || relayed.length !== 1 || relayed[0].hint !== 'wnam' || !/\/auth_tokens$/.test(relayed[0].url)) fail(`a refused region didn't get its live token through the relay: ${JSON.stringify({ r: r.data, relayed })}`);
    delete env.GEMINI_RELAY; (await import(pathToFileURL(path.join(ROOT, 'functions/_ai.js')).href))._resetRelay();
    googleReply = () => ({ status: 200, body: { name: 'auth_tokens/x' } });
    sql.exec(`DELETE FROM live_call_log`);
    sql.exec(`INSERT INTO live_call_log (username, call_id, model) SELECT 'ci', 'D01', 'm' FROM (WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c WHERE x < 60) SELECT x FROM c)`);
    r = await post({ callId: 'D01' });
    if (r.status !== 429 || r.data.code !== 'RATE_LIMIT') fail(`the hourly cap didn't apply (${r.status})`);
    globalThis.fetch = realFetch;

    /* ---------- the drill in a browser ---------- */
    await new Promise(res => server.listen(0, res));
    const base = `http://localhost:${server.address().port}/`;
    const browser = await chromium.launch(Object.assign({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] },
        process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}));
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', e => fail(`page error: ${e.message}`));
    page.on('dialog', d => d.accept());
    const drills = [], aiCalls = [], liveReqs = []; let liveMode = 'ok', liveId = 0, tokenAsks = 0;
    await page.route(/cdn\.tailwindcss\.com/, rt => rt.fulfill({ contentType: 'text/javascript', body: '' }));
    await page.route('**/api/**', async route => {
        const u = new URL(route.request().url()), m = route.request().method();
        const j = (o, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(o) });
        if (u.pathname === '/api/state') return j({ paused: false, locked: false, announcement: { text: 'CI' }, alert: { active: false }, ping: null });
        if (u.pathname === '/api/live-call') {
            const b = JSON.parse(route.request().postData() || '{}'); liveReqs.push(b);
            if (b.end) return j({ success: true });
            tokenAsks++;
            if (liveMode === 'off') return j({ success: false, code: 'NOT_CONFIGURED', error: 'Live voice calls aren\'t set up on this site yet (GEMINI_API_KEY). This call runs as text.' }, 503);
            // the first try of the first call is refused by "Google" (busy): the page asks again
            const busy = liveId === 0;
            return j({ success: true, id: ++liveId, token: busy ? 'auth_tokens/busy' : 'auth_tokens/ci', model: 'gemini-3.8-live', url: 'wss://live.test/ws', maxSeconds: liveMode === 'short' ? 2 : 360 });
        }
        if (u.pathname === '/api/drill-results' && m === 'POST') { drills.push(JSON.parse(route.request().postData())); return j({ success: true }); }
        if (u.pathname === '/api/drill-results') return j({ success: true, isAdmin: false, results: [] });
        if (u.pathname === '/api/case-repository') return j({ success: true, cases: [] });
        if (u.pathname === '/api/call-ai') {   // the practice call's standard voice and review
            const b = JSON.parse(route.request().postData()); aiCalls.push(b);
            if (b.purpose === 'review') return j({ success: true, text: JSON.stringify({ ratings: { service: 3, assertive: 3, listening: 3, comprehension: 3, details: 3, resolution: 3, transfer: null, clarity: 3, tone: 3 },
                notes: { resolution: 'Partly right.' }, breach: false, breachNote: '', verdict: 'A start.', strengths: ['Polite'], improve: ['Verify first'], betterLine: 'Can I have your address?' }) });
            return j({ success: true, text: 'Okay, I can hold on.' });
        }
        return j({ success: true });
    });
    await page.addInitScript(() => {
        sessionStorage.setItem('TVC_SESSION_V1', JSON.stringify({ username: 'ci', fullName: 'CI Trainee', batchId: 'B1', userType: 'Trainee' }));
        // A steady tone as the microphone (Chrome's fake device only beeps now and then), so every
        // frame the page sends is sound unless the page itself sends silence.
        navigator.mediaDevices.getUserMedia = async () => {
            const ctx = new AudioContext(), o = ctx.createOscillator(), d = ctx.createMediaStreamDestination();
            o.frequency.value = 330; o.connect(d); o.start(); ctx.resume().catch(() => {});
            return d.stream;
        };
        // A stand-in for Gemini Live: records what the page sends and answers setup (as a binary frame, like Google).
        window.__ws = [];
        window.WebSocket = class FakeWS {
            constructor(url) { this.url = url; this.readyState = 0; this.sent = []; window.__ws.push(this); setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 20); }
            send(d) {
                const m = JSON.parse(d); this.sent.push(m);
                if (m.setup && /busy/.test(this.url)) return setTimeout(() => { this.readyState = 3; this.onclose && this.onclose({ code: 1011, reason: 'RESOURCE_EXHAUSTED' }); }, 20);
                if (m.setup) setTimeout(() => this.onmessage && this.onmessage({ data: new Blob([JSON.stringify({ setupComplete: {} })]) }), 20);
            }
            emit(m) { this.onmessage && this.onmessage({ data: JSON.stringify(m) }); }
            close(code) { if (this.readyState === 3) return; this.readyState = 3; this.closedWith = code; setTimeout(() => this.onclose && this.onclose({ code: code || 1000, reason: '' }), 0); }
        };
        window.WebSocket.OPEN = 1;
    });
    await page.goto(base + '?program=reception', { waitUntil: 'load' });
    await page.waitForTimeout(1200);
    await page.evaluate(() => openFrontDeskDrill()); await page.waitForTimeout(300);
    // the live voice choice is on a line's screen (the home screen is only the call lines); the drill follows it
    await page.evaluate(() => fddOpenLine('FT', 'Reception Mock Calls'));
    if (!(await page.isChecked('#fdd-live'))) fail('a line doesn\'t offer live voice calls (checked by default)');
    await page.evaluate(() => { fddHome(); fddDrillSet('1'); fddStart(); });
    if (!(await page.isVisible('#fdd-phone button:has-text("Answer")'))) fail('the live call doesn\'t ring with an Answer button');
    if (await page.isVisible('.fdd-caller')) fail('the live call shows the caller\'s opening as text');
    await page.click('#fdd-phone button:has-text("Answer")');
    await page.waitForFunction(() => /On the call/.test((document.querySelector('#fdd-phone') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => fail('Answer didn\'t connect the call'));
    const sock = await page.evaluate(() => { const w = window.__ws[window.__ws.length - 1]; return w && { url: w.url, first: w.sent[0] }; });
    if (!sock || sock.url !== 'wss://live.test/ws?access_token=auth_tokens%2Fci' || !sock.first || !sock.first.setup || sock.first.setup.model !== 'models/gemini-3.8-live') fail(`the socket wasn't opened with the token and model: ${JSON.stringify(sock)}`);
    if (JSON.stringify(liveReqs.slice(0, 2).map(b => b.failed)) !== '[[],[1]]') fail(`a refused line wasn't retried with the refused try named: ${JSON.stringify(liveReqs)}`);
    await page.waitForFunction(() => window.__ws[window.__ws.length - 1].sent.some(m => m.realtimeInput && m.realtimeInput.audio), null, { timeout: 5000 }).catch(() => fail('the microphone isn\'t streamed to the call'));
    const audio = await page.evaluate(() => window.__ws[window.__ws.length - 1].sent.find(m => m.realtimeInput && m.realtimeInput.audio).realtimeInput.audio);
    if (!/^audio\/pcm;rate=\d+$/.test(audio.mimeType) || !audio.data || atob(audio.data).length < 1000) fail(`the microphone audio isn't PCM chunks: ${JSON.stringify({ m: audio.mimeType, n: audio.data && audio.data.length })}`);
    // the trainee greets and asks; the caller answers out loud
    const pcm = Buffer.alloc(4800 * 2); for (let i = 0; i < 4800; i++) pcm.writeInt16LE(Math.round(Math.sin(i / 8) * 8000), i * 2);
    await page.evaluate((b64) => {
        const w = window.__ws[window.__ws.length - 1];
        w.emit({ serverContent: { inputTranscription: { text: 'Thank you for calling. Can I get your full name ' } } });
        w.emit({ serverContent: { inputTranscription: { text: 'and your date of birth, please?' } } });
        w.emit({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: b64 } }] }, outputTranscription: { text: 'Sure, it\'s Maria Santos, ' } } });
        w.emit({ serverContent: { outputTranscription: { text: 'March 22nd, 1988.' }, turnComplete: true } });
    }, pcm.toString('base64'));
    await page.waitForTimeout(200);
    const tx = await page.$$eval('#fdd-ltx div', els => els.map(e => e.className + ': ' + e.textContent));
    if (tx.join('|') !== 'you: Thank you for calling. Can I get your full name and your date of birth, please?|caller: Sure, it\'s Maria Santos, March 22nd, 1988.') fail(`the live transcript is wrong: ${JSON.stringify(tx)}`);
    const ticked = await page.$$eval('#fdd-asks button.heard', els => els.map(e => e.textContent));
    if (ticked.join() !== '✓ Full name,✓ Date of birth') fail(`asking out loud didn't tick name and DOB: ${JSON.stringify(ticked)}`);
    const playing = await page.evaluate(() => document.getElementById('fdd-av').classList.contains('talking'));
    if (!playing) fail('the phone doesn\'t show the caller talking');
    // interrupting the caller, asking in writing, mute
    await page.evaluate(() => window.__ws[window.__ws.length - 1].emit({ serverContent: { interrupted: true } }));
    await page.click('#fdd-asks button:has-text("Address")');
    const asked = await page.evaluate(() => window.__ws[window.__ws.length - 1].sent.filter(m => m.realtimeInput && m.realtimeInput.text).map(m => m.realtimeInput.text));
    if (!asked.some(t => /address/i.test(t))) fail(`tapping Address didn't ask the caller in writing: ${JSON.stringify(asked)}`);
    await page.click('#fdd-phone button:has-text("Mute")');
    await page.waitForTimeout(250);
    const c1 = await page.evaluate(() => window.__ws[window.__ws.length - 1].sent.filter(m => m.realtimeInput && m.realtimeInput.audio).length);
    await page.waitForTimeout(600);
    const c2 = await page.evaluate(() => window.__ws[window.__ws.length - 1].sent.filter(m => m.realtimeInput && m.realtimeInput.audio).length);
    if (c2 !== c1) fail(`the microphone kept streaming while muted (${c1} → ${c2})`);
    await page.click('#fdd-phone button:has-text("Unmute")');
    // speakerphone (to show the call in Google Meet): louder, remembered, and the mic sends silence while the caller talks
    await page.click('#fdd-speaker');
    const sp = await page.evaluate(() => ({ st: LiveCall.state(), pref: localStorage.getItem('TVC_FDD_SPEAKER_V1'), meet: !!document.querySelector('#fdd-meet[open]') }));
    if (!sp.st || !sp.st.speaker || !(sp.st.volume > 1) || sp.pref !== 'on' || !sp.meet) fail(`Speaker didn't turn on speakerphone with the Meet instructions: ${JSON.stringify(sp)}`);
    const zeros = (b64) => { const s = atob(b64); for (let i = 0; i < s.length; i++) if (s.charCodeAt(i)) return false; return true; };
    const pcm1s = Buffer.alloc(24000 * 2); for (let i = 0; i < 24000; i++) pcm1s.writeInt16LE(Math.round(Math.sin(i / 8) * 8000), i * 2);
    const n0 = await page.evaluate((b64) => { const w = window.__ws[window.__ws.length - 1]; w.emit({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: b64 } }] }, outputTranscription: { text: 'Okay, my address is 1187 Willow Bend Drive.' } } }); return w.sent.length; }, pcm1s.toString('base64'));
    await page.waitForTimeout(150);
    const during = await page.evaluate(() => LiveCall.state().callerTalking);
    await page.waitForTimeout(450);
    const sentDuring = await page.evaluate((n) => window.__ws[window.__ws.length - 1].sent.slice(n).filter(m => m.realtimeInput && m.realtimeInput.audio).map(m => m.realtimeInput.audio.data), n0 + 2);
    if (!during || !sentDuring.length || !sentDuring.every(d => zeros(d))) fail(`on speakerphone the mic wasn't silenced while the caller talked (${during}, ${sentDuring.length} frames, ${sentDuring.filter(d => !zeros(d)).length} not silent)`);
    await page.waitForFunction(() => !LiveCall.state().callerTalking, null, { timeout: 4000 }).catch(() => fail('the caller never stopped talking'));
    const n1 = await page.evaluate(() => window.__ws[window.__ws.length - 1].sent.length);
    await page.waitForTimeout(500);
    const after = await page.evaluate((n) => window.__ws[window.__ws.length - 1].sent.slice(n).filter(m => m.realtimeInput && m.realtimeInput.audio).map(m => m.realtimeInput.audio.data), n1);
    if (!after.length || after.some(d => zeros(d))) fail(`on speakerphone the mic stayed silent after the caller finished (${after.filter(d => zeros(d)).length} of ${after.length} frames silent)`);
    await page.click('#fdd-speaker');
    const off = await page.evaluate(() => ({ st: LiveCall.state(), pref: localStorage.getItem('TVC_FDD_SPEAKER_V1') }));
    if (off.st.speaker || off.st.volume !== 1 || off.pref !== 'off') fail(`Speaker didn't turn off: ${JSON.stringify(off)}`);
    // score it with the answer key
    const cur = await page.evaluate(() => { const t = [...document.querySelectorAll('#fdd-panel .fdd-opt span')].map(s => s.textContent); return DRILL_CALLS.find(d => d.actions.every(a => t.includes(a))); });
    if (!cur) fail('couldn\'t tell which drill call this is');
    else {
        await page.fill('.fdd-search', cur.mock || 'zzzz-no-match');
        if (cur.mock) await page.click(`.fdd-row:has(.id:text-is("${cur.mock}"))`); else await page.click('button:has-text("No matching case on file")');
        await page.check(`input[name="fdd-auth"][value="${cur.auth}"]`);
        await page.check(`input[name="fdd-act"][value="${cur.answer}"]`);
        await page.click('#fdd-submit');
        await page.waitForTimeout(200);
        const closed = await page.evaluate(() => window.__ws[window.__ws.length - 1].readyState === 3);
        if (!closed) fail('scoring the call didn\'t hang up');
        if (!liveReqs.some(b => b.end === 2)) fail(`hanging up didn't tell the server the call ended: ${JSON.stringify(liveReqs)}`);
        if (!(await page.isVisible('.fdd-fb :text("Live call")'))) fail('the feedback doesn\'t mention the live call');
    }
    // the time limit: a warning, then the call hangs up by itself
    liveMode = 'short';
    await page.click('button:has-text("Next call")');
    await page.click('#fdd-phone button:has-text("Answer")');
    await page.waitForSelector('#fdd-phone .note:has-text("seconds left")', { timeout: 5000 }).catch(() => fail('no warning before the call\'s time limit'));
    await page.waitForSelector('#fdd-phone :text("Call ended")', { timeout: 5000 }).catch(() => fail('the call didn\'t hang up at its time limit'));
    if (!(await page.evaluate(() => window.__ws[window.__ws.length - 1].readyState === 3))) fail('the socket stayed open after the time limit');
    const cs = await page.evaluate(() => { const t = [...document.querySelectorAll('#fdd-panel .fdd-opt span')].map(s => s.textContent); return DRILL_CALLS.find(d => d.actions.every(a => t.includes(a))); });
    await page.fill('.fdd-search', cs.mock || 'zzzz-no-match');
    if (cs.mock) await page.click(`.fdd-row:has(.id:text-is("${cs.mock}"))`); else await page.click('button:has-text("No matching case on file")');
    await page.check(`input[name="fdd-auth"][value="${cs.auth}"]`);
    await page.check(`input[name="fdd-act"][value="${cs.answer}"]`);
    await page.click('#fdd-submit');
    // live voice not set up: this call runs as text, and so does the rest of the drill
    liveMode = 'off';
    await page.click('button:has-text("Next call")');
    await page.click('#fdd-phone button:has-text("Answer")');
    await page.waitForTimeout(400);
    if (!(await page.isVisible('.fdd-caller')) || !(await page.isVisible('.fdd-dup:has-text("set up")'))) fail('when live voice isn\'t set up, the call doesn\'t fall back to text with a note');
    await page.click('.fdd-asks button:has-text("Full name")');
    if (!(await page.isVisible('.fdd-tr .a'))) fail('the text fallback doesn\'t show the caller\'s answer');
    const c3 = await page.evaluate(() => { const t = [...document.querySelectorAll('#fdd-panel .fdd-opt span')].map(s => s.textContent); return DRILL_CALLS.find(d => d.actions.every(a => t.includes(a))); });
    await page.fill('.fdd-search', c3.mock || 'zzzz-no-match');
    if (c3.mock) await page.click(`.fdd-row:has(.id:text-is("${c3.mock}"))`); else await page.click('button:has-text("No matching case on file")');
    await page.check(`input[name="fdd-auth"][value="${c3.auth}"]`);
    await page.check(`input[name="fdd-act"][value="${c3.answer}"]`);
    await page.click('#fdd-submit');
    await page.click('button:has-text("Next call")');
    if (await page.isVisible('#fdd-phone')) fail('after live voice was found not set up, the next call still rang as a live call');
    // finish the drill and check what was saved
    for (let i = 0; i < 10 && await page.isVisible('#fdd-submit'); i++) {
        const c = await page.evaluate(() => { const t = [...document.querySelectorAll('#fdd-panel .fdd-opt span')].map(s => s.textContent); return DRILL_CALLS.find(d => d.actions.every(a => t.includes(a))); });
        await page.fill('.fdd-search', c.mock || 'zzzz-no-match');
        if (c.mock) await page.click(`.fdd-row:has(.id:text-is("${c.mock}"))`); else await page.click('button:has-text("No matching case on file")');
        await page.check(`input[name="fdd-auth"][value="${c.auth}"]`);
        await page.check(`input[name="fdd-act"][value="${c.answer}"]`);
        await page.click('#fdd-submit');
        await page.click('#fdd-panel button.fdd-go.alt');
    }
    await page.waitForTimeout(400);
    const saved = drills[0];
    if (!saved) fail('the drill result wasn\'t saved');
    else {
        const first = saved.details[0];
        if (!first.live || !/You: Thank you for calling/.test(first.transcript || '') || !/Caller: Sure, it's Maria Santos/.test(first.transcript || '')) fail(`the saved result doesn't keep the live call's transcript: ${JSON.stringify(first).slice(0, 300)}`);
        if (JSON.stringify(first.picked.asked) !== '["name","dob","address"]') fail(`the saved identifiers asked are ${JSON.stringify(first.picked.asked)}`);
        if (saved.details[2].live) fail('the text call is saved as live');
    }

    /* ---------- a practice call (no script) on live voice ---------- */
    liveMode = 'ok';
    await page.evaluate(() => { fddClose(); openFrontDeskDrill(); }); await page.waitForTimeout(300);
    const wsBefore = await page.evaluate(() => window.__ws.length);
    await page.evaluate(() => fddPracticeStart(DRILL_CALLS.find(d => d.level === 1).id));   // the first Core caller (no longer listed on the home screen)
    await page.click('#fdd-pc-id button:has-text("Answer")');
    await page.waitForFunction(() => /On the call/.test((document.getElementById('fdd-pc-status') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => fail('Answer didn\'t put the practice call on live voice'));
    if (await page.evaluate((n) => window.__ws.length, wsBefore) !== wsBefore + 1) fail('the practice call didn\'t open a live voice connection');
    await page.evaluate(() => {
        const w = window.__ws[window.__ws.length - 1];
        w.emit({ serverContent: { inputTranscription: { text: 'Thank you for calling, how can I help?' } } });
        w.emit({ serverContent: { outputTranscription: { text: 'Hi, I need some help with my case.' }, turnComplete: true } });
    });
    await page.fill('#fdd-pc-in', 'May I have your full name?');
    await page.click('#fdd-pc-send');
    await page.waitForTimeout(150);
    const typed = await page.evaluate(() => window.__ws[window.__ws.length - 1].sent.filter(m => m.realtimeInput && m.realtimeInput.text).map(m => m.realtimeInput.text));
    if (!typed.includes('May I have your full name?')) fail(`a typed line didn't go to the live caller: ${JSON.stringify(typed)}`);
    const ptx = await page.$$eval('#fdd-pc-tr .fdd-msg', els => els.map(e => e.className.split(' ')[1] + ':' + e.textContent));
    if (ptx.join('|') !== 'y:Thank you for calling, how can I help?|c:Hi, I need some help with my case.|y:May I have your full name?') fail(`the practice call's live transcript is wrong: ${JSON.stringify(ptx)}`);
    if (aiCalls.length) fail('a practice call on live voice asked /api/call-ai for the caller\'s lines');
    // speakerphone on a practice call: the caller gets louder and the setting is the drill's
    const spk0 = await page.evaluate(() => [LiveCall.state().speaker, localStorage.getItem('TVC_FDD_SPEAKER_V1')]);
    await page.click('#fdd-pc-ctl button:has-text("Speakerphone")');
    const spk1 = await page.evaluate(() => [LiveCall.state().speaker, LiveCall.state().volume > 1, localStorage.getItem('TVC_FDD_SPEAKER_V1'), document.getElementById('fdd-pc-status').textContent]);
    if (spk1[0] === spk0[0] || spk1[1] !== spk1[0] || spk1[2] !== (spk1[0] ? 'on' : 'off') || (spk1[0] && !/let the caller finish/.test(spk1[3]))) fail(`the practice call's Speakerphone button didn't switch speakerphone (${JSON.stringify([spk0, spk1])})`);
    await page.click('#fdd-pc-ctl button:has-text("Speakerphone")');
    // the live line drops (voice service busy): the call goes on with the standard voice, transcript and all
    await page.evaluate(() => { const w = window.__ws[window.__ws.length - 1]; w.readyState = 3; w.onclose({ code: 1011, reason: 'RESOURCE_EXHAUSTED: quota' }); });
    await page.waitForTimeout(200);
    if (!(await page.isVisible('.fdd-pc-note:has-text("standard voice")'))) fail('when the live line dropped, the practice call didn\'t say it goes on with the standard voice');
    await page.fill('#fdd-pc-in', 'Can you hold for one moment?');
    await page.click('#fdd-pc-send');
    await page.waitForFunction(() => /I can hold on/.test(document.getElementById('fdd-pc-tr').textContent), null, { timeout: 5000 }).catch(() => fail('the standard voice didn\'t carry the call on after the live line dropped'));
    const turn = aiCalls.find(b => b.purpose === 'caller');
    const roles = turn ? turn.messages.map(m => m.role[0]).join('') : '';
    if (!turn || roles !== 'umu' || !/help with my case/.test(turn.messages[1].text) || !/full name\?\s*Can you hold/.test(turn.messages[2].text)) fail(`the standard voice didn't get the live transcript so far: ${JSON.stringify(turn && turn.messages)}`);
    await page.click('button:has-text("Hang up")');
    const who = await page.evaluate((sys) => DRILL_CALLS.find(d => sys.includes(fddHeardAs(d.opening).slice(1, 40))), turn ? turn.system : ''); // hard names are written as heard
    if (!who) fail('couldn\'t tell which caller the practice call was');
    else {
        if (who.mock) { await page.fill('.fdd-search', who.mock); await page.click(`.fdd-row:has(.id:text-is("${who.mock}"))`); } else await page.click('#fdd-none');
        await page.click('#fdd-pc-go');
        await page.waitForSelector('.fdd-rv', { timeout: 5000 }).catch(() => {});
        // the scorecard: intro 1 (thanks only), closing 0, time 5, dead air 5, authentication from the call (the name only:
        // 1 of 4 or 5 → 1 for a caller to verify, 1 of 2 → 3 otherwise); reviewed: 3 each; a spoken call, so clarity and tone count
        const authPts = ['client', 'authorized', 'failed'].includes(who.auth) ? 1 : 3, want = Math.round((1 + authPts + 0 + 5 + 5 + 8 * 3) / 65 * 100);
        const sc = await page.textContent('.fdd-score').catch(() => '');
        const clarity = await page.evaluate(() => { const tr = [...document.querySelectorAll('.fdd-rub tr')].find(t => /Clarity of Speech/.test(t.textContent)); return tr ? tr.querySelector('td.s').textContent : ''; });
        if (sc !== want + '/100' || clarity !== '3/5') fail(`the live practice call scored ${sc}, clarity ${clarity} (expected ${want}/100, clarity 3/5: a spoken call)`);
        await page.waitForTimeout(300);
        const pr = drills.find(x => x.mode === 'practice');
        if (!pr || pr.details[0].voice !== 'live' || !/Receptionist: Thank you for calling, how can I help\?/.test(pr.details[0].transcript) || !/Caller: Okay, I can hold on\./.test(pr.details[0].transcript)) fail(`the practice call wasn't saved with its live and standard-voice transcript: ${JSON.stringify(pr && pr.details[0]).slice(0, 300)}`);
    }
    // after a busy line the next practice call tries live voice again; at its time limit it ends and goes to the wrap-up
    let asks = tokenAsks; liveMode = 'short';
    await page.click('button:has-text("Next caller")');
    await page.click('#fdd-pc-id button:has-text("Answer")');
    await page.waitForFunction(() => window.__ws.length && window.__ws[window.__ws.length - 1].readyState === 1 && /On the call|seconds left/.test(document.getElementById('fdd-pc-status').textContent), null, { timeout: 5000 }).catch(() => {});
    if (tokenAsks === asks) fail('after a busy line, the next practice call didn\'t try live voice again');
    await page.evaluate(() => window.__ws[window.__ws.length - 1].emit({ serverContent: { inputTranscription: { text: 'Good morning, Virtual Circle front desk.' } } }));
    await page.waitForSelector('#fdd-pc-go', { timeout: 6000 }).catch(() => fail('the practice call didn\'t end at its time limit'));
    if (!(await page.isVisible('.fdd-fb:has-text("time limit")'))) fail('the wrap-up doesn\'t say the call reached its time limit');
    if (!(await page.evaluate(() => window.__ws[window.__ws.length - 1].readyState === 3))) fail('the live line stayed open after the practice call\'s time limit');
    await page.evaluate(() => fddClose());
    // live voice not set up (a fresh visit): the practice call says so and goes on with the standard voice; the next one doesn't try again
    liveMode = 'off'; aiCalls.length = 0;
    await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(1000);
    await page.evaluate(() => openFrontDeskDrill()); await page.waitForTimeout(300);
    await page.evaluate(() => fddPracticeStart(DRILL_CALLS.find(d => d.level === 1).id));   // the first Core caller (no longer listed on the home screen)
    await page.click('#fdd-pc-id button:has-text("Answer")');
    await page.waitForSelector('.fdd-pc-note:has-text("set up")', { timeout: 5000 }).catch(() => fail('without live voice set up, the practice call doesn\'t say so'));
    await page.fill('#fdd-pc-in', 'Good morning, Harbor & Pine Injury Law.');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /I can hold on/.test(document.getElementById('fdd-pc-tr').textContent), null, { timeout: 5000 }).catch(() => fail('without live voice set up, the practice call didn\'t go on with the standard voice'));
    await page.evaluate(() => { fddClose(); openFrontDeskDrill(); }); await page.waitForTimeout(200);
    asks = tokenAsks;
    await page.evaluate(() => fddPracticeStart(DRILL_CALLS.find(d => d.level === 1).id));   // the first Core caller (no longer listed on the home screen)
    await page.click('#fdd-pc-id button:has-text("Answer")');
    await page.waitForTimeout(300);
    if (tokenAsks !== asks) fail('after live voice was found not set up, the next practice call asked for a live voice token again');
    await page.evaluate(() => fddClose());

    await browser.close(); server.close();
    if (failures.length) { console.log(`\n${failures.length} failure(s):`); failures.forEach((f, i) => console.log(`${i + 1}. ${f}`)); process.exit(1); }
    console.log('Live call test passed.');
})().catch(e => { console.error(e); failures.forEach((f, i) => console.log(`${i + 1}. ${f}`)); process.exit(1); });
