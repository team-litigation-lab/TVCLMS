// The Portal's AI gateway: ONE place that holds the AI keys (Claude first, then the Gemini keys) and ONE shared budget for every call flow
// (the Portal's own simulators, the CMS, the Standard program and the other programs). Not a routed endpoint
// (the leading _ keeps Pages from mapping a URL to it).
//
//   callers   → functions/api/sim-ai.js        (Portal simulators, signed-in Portal session)
//             → functions/api/ai-gateway.js    (the CMS and the programs' Workers, with AI_GATEWAY_SECRET)
//   this file → keys + models + relay, the usage ledger (D1 TRAINING_DB), and the guardrails
//
// The primary provider is Claude (ANTHROPIC_API_KEY, see callClaude below); Gemini is the fallback and the live voice calls.
//
// Guardrails (every number can be changed with a Pages variable; the defaults suit the free Gemini tier):
//   AI_MINUTE_CALLS   60      requests per minute across ALL flows (the keys' combined per-minute room)
//   AI_DAILY_CALLS    4000    requests per day across all flows
//   AI_DAILY_TOKENS   3000000 tokens per day across all flows
//   AI_MODULE_SHARE   0.5     the most any ONE flow may take of the day's calls and tokens, so no flow starves the rest
//                             (it applies once the day is past 10% used: a quiet day isn't held back)
//   AI_USER_10MIN     150     requests per person per 10 minutes (one practice call is about 15 to 30)
//   AI_LIVE_COST      25      what one live voice call counts for (requests; about 400 tokens each), since its audio goes straight to Google
//   AI_REVIEW_RESERVE 0.1     the last share of the day's calls and tokens kept for the AI reviews and grading (json requests),
//                             so practice chats can't use it up; a review isn't held back by one flow's share either
// Whoever is refused gets a 429 with a plain reason and the page retries or tells the trainee to wait.
//
// Which goes first: with AI_RELAY_SECRET set the US relay answers first and the keys below are its fallback; set AI_PREFER=gemini
// and the keys answer first, the relay only when every key has failed (so the relay's credits are kept for when they're needed).
//
// The keys (GEMINI_API_KEY, GEMINI_API_KEY1, …): each request starts on the next key in turn, and each model is tried on
// every key before the next model, as the CMS's practice calls do (functions/_ai.js there). A key that hits a rate limit
// rests for that model (a minute; a day's quota, an hour) and the next key answers. A key that is out of credits, has
// billing off, or is rejected or blocked rests on every model (an hour; a rejected key, 10 minutes) and the next key
// answers. A busy key (5xx) or one that can't be reached hands over too. Only when every key has failed does the request fail.
//
// The ledger is three small tables created on first use: ai_usage_day (flow, day), ai_usage_user (person, day),
// ai_usage_minute (the minute). Tokens are the ones Gemini reports (usageMetadata), else about 4 characters each.

export const MODULES = ['standard', 'cms', 'reception', 'intake', 'calendaring', 'ea-pa', 'pd', 'medsum', 'ringchannel', 'ringcircle', 'portal'];
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
export const normModule = (m) => { const k = clean(m, 24).toLowerCase(); return MODULES.includes(k) ? k : 'portal'; };

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
export function limits(env) {
    return {
        minuteCalls: num(env.AI_MINUTE_CALLS, 60),
        dailyCalls: num(env.AI_DAILY_CALLS, 4000),
        dailyTokens: num(env.AI_DAILY_TOKENS, 3000000),
        moduleShare: Math.min(1, num(env.AI_MODULE_SHARE, 0.5)),
        user10: num(env.AI_USER_10MIN, 150),
        liveCost: num(env.AI_LIVE_COST, 25),
        reviewReserve: Math.min(0.5, Number.isFinite(Number(env.AI_REVIEW_RESERVE)) && env.AI_REVIEW_RESERVE !== '' && env.AI_REVIEW_RESERVE != null ? Math.max(0, Number(env.AI_REVIEW_RESERVE)) : 0.1)
    };
}

const day = () => new Date().toISOString().slice(0, 10);
const minuteBucket = () => Math.floor(Date.now() / 60000);
const tenMinBucket = () => Math.floor(Date.now() / 600000);

export async function ensureAiTables(db) {
    await db.batch([
        db.prepare(`CREATE TABLE IF NOT EXISTS ai_usage_day (day TEXT NOT NULL, module TEXT NOT NULL, calls INTEGER NOT NULL DEFAULT 0, tokens INTEGER NOT NULL DEFAULT 0, errors INTEGER NOT NULL DEFAULT 0, refused INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, module))`),
        db.prepare(`CREATE TABLE IF NOT EXISTS ai_usage_user (bucket INTEGER NOT NULL, user TEXT NOT NULL, calls INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (bucket, user))`),
        db.prepare(`CREATE TABLE IF NOT EXISTS ai_usage_minute (bucket INTEGER NOT NULL PRIMARY KEY, calls INTEGER NOT NULL DEFAULT 0)`)
    ]);
}

// Is this request allowed? → { ok: true } or { ok: false, reason, scope }. Counts the request when allowed.
// review: an AI review or grading (a json request): the day's reserve is open to it, and one flow's share doesn't hold it back.
export async function admit(db, env, { module, user, weight = 1, review = false }) {
    const L = limits(env), d = day();
    try {
        await ensureAiTables(db);
        const rows = (await db.prepare(`SELECT module, calls, tokens FROM ai_usage_day WHERE day = ?`).bind(d).all()).results || [];
        const total = rows.reduce((a, r) => ({ calls: a.calls + r.calls, tokens: a.tokens + r.tokens }), { calls: 0, tokens: 0 });
        const mine = rows.find(r => r.module === module) || { calls: 0, tokens: 0 };
        const open = review ? 1 : 1 - L.reviewReserve;   // (the reserve is for the reviews)
        if (total.calls + weight > L.dailyCalls * open || total.tokens >= L.dailyTokens * open) return { ok: false, scope: 'daily', reason: 'The shared AI budget for today is used up. It resets tomorrow; ask an admin if you need more now.' };
        // one flow may not take more than its share of the day, once the day is well under way (a review always may)
        const used = Math.max(total.calls / L.dailyCalls, total.tokens / L.dailyTokens);
        if (!review && used >= 0.1 && (mine.calls / Math.max(1, total.calls) > L.moduleShare || mine.tokens / Math.max(1, total.tokens) > L.moduleShare) && rows.length > 1)
            return { ok: false, scope: 'module', reason: 'This call flow has used its share of today’s shared AI budget so the others keep theirs. Try again a little later.' };
        const mb = minuteBucket();
        const m = await db.prepare(`SELECT calls FROM ai_usage_minute WHERE bucket = ?`).bind(mb).first();
        if (m && m.calls + Math.min(weight, 5) > L.minuteCalls) return { ok: false, scope: 'minute', reason: 'The AI is busy right now. Wait a few seconds and try again.' };
        const ub = tenMinBucket(), who = clean(user, 80) || 'anonymous';
        const u = await db.prepare(`SELECT calls FROM ai_usage_user WHERE bucket = ? AND user = ?`).bind(ub, who).first();
        if (u && u.calls + Math.min(weight, 5) > L.user10) return { ok: false, scope: 'user', reason: 'You have made a lot of AI requests in a short time. Wait a few minutes and try again.' };
        await db.batch([
            db.prepare(`INSERT INTO ai_usage_day (day, module, calls) VALUES (?, ?, ?) ON CONFLICT(day, module) DO UPDATE SET calls = calls + excluded.calls`).bind(d, module, weight),
            db.prepare(`INSERT INTO ai_usage_minute (bucket, calls) VALUES (?, ?) ON CONFLICT(bucket) DO UPDATE SET calls = calls + excluded.calls`).bind(mb, Math.min(weight, 5)),
            db.prepare(`INSERT INTO ai_usage_user (bucket, user, calls) VALUES (?, ?, ?) ON CONFLICT(bucket, user) DO UPDATE SET calls = calls + excluded.calls`).bind(ub, who, Math.min(weight, 5))
        ]);
        if (Math.random() < 0.03) await db.batch([
            db.prepare(`DELETE FROM ai_usage_minute WHERE bucket < ?`).bind(mb - 5),
            db.prepare(`DELETE FROM ai_usage_user WHERE bucket < ?`).bind(ub - 2),
            db.prepare(`DELETE FROM ai_usage_day WHERE day < date(?, '-60 days')`).bind(d)
        ]);
        return { ok: true };
    } catch (e) {
        console.error('ai-gateway: budget counter failed', e);   // never take the calls down because of the counter
        return { ok: true };
    }
}

export async function record(db, { module, tokens = 0, error = false, refused = false }) {
    try {
        await ensureAiTables(db);
        await db.prepare(`INSERT INTO ai_usage_day (day, module, tokens, errors, refused) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(day, module) DO UPDATE SET tokens = tokens + excluded.tokens, errors = errors + excluded.errors, refused = refused + excluded.refused`)
            .bind(day(), module, Math.max(0, Math.round(tokens)), error ? 1 : 0, refused ? 1 : 0).run();
    } catch (e) { console.error('ai-gateway: usage record failed', e); }
}

export async function usageSummary(db, env) {
    const L = limits(env), d = day();
    await ensureAiTables(db);
    const today = (await db.prepare(`SELECT module, calls, tokens, errors, refused FROM ai_usage_day WHERE day = ? ORDER BY calls DESC`).bind(d).all()).results || [];
    const week = (await db.prepare(`SELECT day, SUM(calls) AS calls, SUM(tokens) AS tokens FROM ai_usage_day WHERE day >= date(?, '-6 days') GROUP BY day ORDER BY day DESC`).bind(d).all()).results || [];
    const total = today.reduce((a, r) => ({ calls: a.calls + r.calls, tokens: a.tokens + r.tokens }), { calls: 0, tokens: 0 });
    return { day: d, limits: L, total, today, week, keys: keyNames(env).length, primary: claudeOn(env) ? 'claude' : 'gemini' };
}

/* ---------------------------------------------------------------- the keys */
export const keyNames = (env) => Object.keys(env || {}).filter(n => /^GEMINI_API_KEY\d*$/.test(n) && String(env[n] || '').trim()).sort()
    .filter((n, i, a) => a.findIndex(m => String(env[m]).trim() === String(env[n]).trim()) === i);

const rest = new Map();   // "<key name>|<model>" (or "|*": every model) → resting until (ms)
const resting = (name, model) => Math.max(rest.get(name + '|*') || 0, rest.get(name + '|' + model) || 0) > Date.now();
const restKey = (name, model, ms) => rest.set(name + '|' + model, Date.now() + ms);
// What a refusal says about the key: out of credits or billing off (it rests an hour: another key may have them), rejected or
// blocked (10 minutes), or only a rate limit (a minute; a day's quota, an hour).
// (Google's ordinary rate-limit message says "check your plan and billing details": that alone is only a rate limit.)
const NO_CREDITS = /credit|prepa(?:y|id)|payment|insufficient|spend(?:ing)?[ _-]?(?:cap|limit)|free tier|enable billing|billing (?:account|is (?:not |in)?active|is disabled|disabled|not enabled)/i;
const BAD_KEY = /API[ _]?key|leaked|suspended|permission|denied|not been used|is disabled|unauthori[sz]ed|unauthenticated/i;
const restFor = (msg) => /per.?day|daily|PerDay/i.test(msg) ? 3600000 : 60000;
const errOf = (d) => String((d && d.error && (d.error.message || d.error.status)) || '');
export const _resetKeys = () => rest.clear();   // (the checks)
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash'];
let turn = Math.floor(Math.random() * 1000);

async function viaRelay(env, { system, messages, json, maxTokens, signal }) {
    // AI_RELAY_URL, else the EA / PA course on COURSE_DOMAIN (see courseUrl in _utils.js); neither set: no relay.
    const dom = String(env.COURSE_DOMAIN || '').trim().replace(/^https?:\/\//i, '').replace(/^\.+|\/+$/g, '');
    const at = env.AI_RELAY_URL || (/^[a-z0-9.-]+$/i.test(dom) ? `https://ea-pa-training.${dom}/api/ai-relay` : '');
    if (!at) throw new Error('AI relay not set up (AI_RELAY_URL or COURSE_DOMAIN)');
    const r = await fetch(at, {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json', 'X-Relay-Key': env.AI_RELAY_SECRET },
        body: JSON.stringify({
            feature: json ? 'grading' : 'chat', system: String(system || ''), json: !!json, temperature: json ? 0.3 : 0.8,
            max_tokens: Math.min(Math.max(Number(maxTokens) || 800, 128), 4096),
            messages: messages.map(m => ({ role: m.role === 'model' ? 'assistant' : 'user', content: String(m.text || '') }))
        })
    });
    const data = await r.json().catch(() => ({}));
    const text = r.ok && data.content ? data.content.map(c => c.text || '').join('') : '';
    const u = data.usage || {};
    return { ok: r.ok && !!text, status: r.status, text, model: data.model, tokens: (u.input_tokens || 0) + (u.output_tokens || 0), error: (data.error && (data.error.message || data.error)) || data.detail || '' };
}

/* ---------------------------------------------------------------- Claude (the primary provider) */
// When ANTHROPIC_API_KEY is set, every text call tries Claude first. Gemini (the relay, then the keys above) answers only when
// Claude can't: a rate limit, no credits, a rejected key, busy, too slow, a refusal or no text. Without the key nothing changes.
// Live voice calls (runLiveToken) stay on Gemini Live: Claude has no live-audio API.
//   CLAUDE_CHAT_MODEL     claude-haiku-5-5    practice chats and live-call lines
//   CLAUDE_GRADING_MODEL  claude-sonnet-5-5   json requests (AI reviews, grading) and tier 'grading' (trainer tools)
// A rejected key rests 10 minutes, no credits an hour, a rate limit its retry-after (else a minute): Gemini answers meanwhile.
export const claudeOn = (env) => !!String((env && env.ANTHROPIC_API_KEY) || '').trim();
export const claudeModel = (env, grading) => String((grading ? env.CLAUDE_GRADING_MODEL : env.CLAUDE_CHAT_MODEL) || '').trim() || (grading ? 'claude-sonnet-5-5' : 'claude-haiku-5-5');
let claudeRest = 0;
export const _resetClaude = () => { claudeRest = 0; };   // (the checks)

// → { ok, text, model, tokens, via: 'claude' } or { ok: false, status, error, aborted }
export async function callClaude(env, { system, messages, json, maxTokens, signal, grading }) {
    if (!claudeOn(env)) return { ok: false, status: 500, error: 'No ANTHROPIC_API_KEY is set.' };
    if (claudeRest > Date.now()) return { ok: false, status: 429, error: 'Claude is resting after an error.' };
    grading = !!(grading || json);
    // Claude takes alternating turns that start and end with the user: same-role lines are joined, and an opening line
    // from the model (a simulator's greeting) gets a short user turn before it.
    const turns = [];
    for (const m of messages || []) {
        const role = m.role === 'model' || m.role === 'assistant' ? 'assistant' : 'user', text = String(m.text || '').trim();
        if (!text) continue;
        const prev = turns[turns.length - 1];
        if (prev && prev.role === role) prev.content += '\n\n' + text; else turns.push({ role, content: text });
    }
    if (!turns.length || turns[0].role !== 'user') turns.unshift({ role: 'user', content: '(Begin.)' });
    if (turns[turns.length - 1].role !== 'user') turns.push({ role: 'user', content: '(Continue.)' });
    const sys = String(system || '') + (json ? '\n\nReply with only the JSON object: no code fences and no text before or after it.' : '');
    const model = claudeModel(env, grading), cap = Math.min(Math.max(Number(maxTokens) || 800, 128), 4096);
    // max_tokens covers the model's thinking as well as its answer, so it has room above the caller's cap (only what's used is billed)
    const body = { model, max_tokens: Math.max(cap * 2, grading ? 8192 : 2048), messages: turns, output_config: { effort: grading ? 'medium' : 'low' } };
    if (sys.trim()) body.system = sys.trim();
    const headers = { 'Content-Type': 'application/json', 'x-api-key': String(env.ANTHROPIC_API_KEY).trim(), 'anthropic-version': '2026-10-21' };
    // Sonnet 5.5: a request its safety classifier declines is answered by a fallback model the server picks, instead of failing
    if (model === 'claude-sonnet-5-5') { headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; body.fallbacks = 'default'; }

    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), grading ? 45000 : 20000);
    const onAbort = () => ctl.abort();
    if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', onAbort, { once: true }); }
    const aborted = () => !!(signal && signal.aborted);
    try {
        const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: ctl.signal, headers, body: JSON.stringify(body) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            const msg = String((data.error && data.error.message) || `Claude error ${res.status}`);
            if (res.status === 401 || res.status === 403) claudeRest = Date.now() + 600000;
            else if (/credit balance|billing/i.test(msg)) claudeRest = Date.now() + 3600000;
            else if (res.status === 429) claudeRest = Date.now() + Math.min(Math.max(Number(res.headers.get('retry-after')) || 60, 5), 600) * 1000;
            return { ok: false, status: res.status, error: msg };
        }
        if (data.stop_reason === 'refusal') return { ok: false, status: 502, error: 'Claude declined this request.' };
        let text = (data.content || []).filter(b => b && b.type === 'text').map(b => b.text || '').join('');
        if (json) text = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
        if (!text.trim()) return { ok: false, status: 502, error: `Claude returned no text (${data.stop_reason || 'empty'}).` };
        const u = data.usage || {};
        return { ok: true, text, model: data.model || model, tokens: (u.input_tokens || 0) + (u.output_tokens || 0), via: 'claude' };
    } catch (e) {
        return { ok: false, status: aborted() ? 504 : 502, aborted: aborted(), error: ctl.signal.aborted && !aborted() ? 'Claude took too long to answer.' : 'Claude unreachable: ' + (e && e.message || e) };
    } finally {
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
    }
}

// One model call: Claude first when ANTHROPIC_API_KEY is set, else (or when Claude can't answer) the shared Gemini keys.
// → { ok, text, model, tokens, status, error }
// `signal` (optional, an AbortSignal) is for a caller with a deadline, such as work that runs after the response is sent: when it
// fires the relay and Gemini fetches stop and the answer is { ok: false, status: 504 } instead of walking on through the other keys and models.
// fast: a live call's next line (1–3 sentences): as little thinking as the model allows, so the caller answers in about a second
const noThinking = new Set();   // models that refused a thinking setting: not sent to them again (no second request every turn)
// AI_PREFER=gemini: the Portal's own Gemini keys answer first and the relay is only the fallback (when every key has failed, say
// out of credits or a region Gemini refuses). Unset (or "relay"), the relay goes first and the keys are the fallback, as before.
// (Either way Claude, when ANTHROPIC_API_KEY is set, answers before both.)
export const prefersKeys = (env) => /^gemini$/i.test(String((env && env.AI_PREFER) || '').trim());
export async function generate(env, { system, messages, json, maxTokens, signal, fast, grading }) {
    const chars = String(system || '').length + messages.reduce((a, m) => a + String(m.text || '').length, 0);
    const names = keyNames(env);
    const slow = () => ({ ok: false, status: 504, error: 'The AI took too long to answer.', tokens: 0 });
    if (claudeOn(env)) {
        const c = await callClaude(env, { system, messages, json, maxTokens, signal, grading });
        if (c.ok) return c;
        if (c.aborted || (signal && signal.aborted)) return slow();
        console.error('ai-gateway: Claude failed, Gemini takes over:', c.status, c.error);
        if (!names.length && !env.AI_RELAY_SECRET) return { ok: false, status: c.status === 429 ? 429 : 502, tokens: 0, error: c.status === 429 ? 'AI generation limit reached. Try again in a minute.' : 'Claude: ' + c.error };
    }
    const relay = async () => {
        try {
            const r = await viaRelay(env, { system, messages, json, maxTokens, signal });
            if (r.ok) return { ok: true, text: r.text, model: r.model, tokens: r.tokens || Math.ceil((chars + r.text.length) / 4), via: 'relay' };
            return { ok: false, status: r.status, error: r.status === 429 ? 'the relay is at its limit' : (r.error || `relay error ${r.status}`) };
        } catch (e) { return signal && signal.aborted ? slow() : { ok: false, status: 502, error: String(e && e.message || e) }; }
    };
    if (env.AI_RELAY_SECRET && names.length && prefersKeys(env)) {
        const k = await viaKeys(env, names, { system, messages, json, maxTokens, signal, fast, chars, slow });
        if (k.ok || k.status === 504 || (signal && signal.aborted)) return k;
        console.error('ai-gateway: the Gemini keys failed, trying the relay:', k.error);
        const r = await relay();
        if (r.ok || r.status === 504) return r;
        console.error('ai-gateway: the relay failed too:', r.error);
        return k;   // (the keys' reason says what to fix on the Portal)
    }
    let relayError = '';
    if (env.AI_RELAY_SECRET) {
        const r = await relay();
        if (r.ok || r.status === 504) return r;
        if (r.status === 429 && !names.length) return { ok: false, status: 429, error: 'AI generation limit reached. Try again in a minute.', tokens: 0 };
        relayError = r.error;   // (the keys here take over)
        console.error('ai-gateway: relay failed, calling Gemini directly:', relayError);
    }
    if (!names.length) return { ok: false, status: 500, tokens: 0, error: relayError ? 'The AI service is unavailable right now. Try again in a minute.' : 'No Gemini key is set on the Portal (GEMINI_API_KEY).' };
    return viaKeys(env, names, { system, messages, json, maxTokens, signal, fast, chars, slow });
}

// The Portal's own Gemini keys, in turn (see the top of the file). → { ok, text, model, tokens } or { ok: false, status, error }
async function viaKeys(env, names, { system, messages, json, maxTokens, signal, fast, chars, slow }) {
    const start = turn++ % names.length, ring = names.slice(start).concat(names.slice(0, start));
    // every key resting on every model: try them all anyway (a key may have been topped up or its minute may be over)
    const everyResting = MODELS.every(m => ring.every(n => resting(n, m)));

    const payload = {
        contents: messages.map(m => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: String(m.text || '') }] })),
        generationConfig: { maxOutputTokens: Math.min(Math.max(Number(maxTokens) || 800, 128), 4096) * 2, temperature: json ? 0.3 : 0.8 }
    };
    if (json) payload.generationConfig.responseMimeType = 'application/json';
    if (system) payload.systemInstruction = { parts: [{ text: String(system) }] };

    let last = null, limit = null, keyTrouble = null, other = null;   // other: a failure that isn't the key's (busy, no text, a bad request)
    // Each model is tried on every key before the next model, so the preferred model's quota is used across all keys first.
    for (const model of MODELS) {
        for (const name of ring.filter(n => everyResting || !resting(n, model))) {
            if (signal && signal.aborted) return slow();
            const p = JSON.parse(JSON.stringify(payload));
            if (!noThinking.has(model)) p.generationConfig.thinkingConfig = { thinkingLevel: fast ? 'minimal' : 'low' };
            const send = (b) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
                method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(env[name]).trim() }, body: JSON.stringify(b) });
            let res, data;
            try {
                res = await send(p); data = await res.json().catch(() => ({}));
                if (res.status === 400 && /thinking/i.test(errOf(data))) { noThinking.add(model); delete p.generationConfig.thinkingConfig; res = await send(p); data = await res.json().catch(() => ({})); }
            } catch (e) { if (signal && signal.aborted) return slow(); last = other = { status: 502, error: 'Gemini unreachable: ' + (e && e.message || e) }; continue; }   // next key
            if (res.ok) {
                const cand = (data.candidates || [])[0] || {};
                const text = ((cand.content && cand.content.parts) || []).filter(x => !x.thought).map(x => x.text || '').join('');
                const used = data.usageMetadata && data.usageMetadata.totalTokenCount;
                if (text) return { ok: true, text, model, tokens: used || Math.ceil((chars + text.length) / 4) };
                last = other = { status: 502, error: `Gemini returned no text (${cand.finishReason || 'blocked'}).` };
                break;   // the same request won't do better on another key: the next model
            }
            const msg = errOf(data) || `Gemini error ${res.status}`;
            last = { status: res.status, error: msg };
            if (res.status === 429 && !NO_CREDITS.test(msg)) { limit = last; restKey(name, model, restFor(msg)); continue; }   // a rate limit: the next key
            if ([401, 402, 403, 429].includes(res.status) || (res.status === 400 && (NO_CREDITS.test(msg) || BAD_KEY.test(msg)))) {
                const credits = res.status === 402 || NO_CREDITS.test(msg);   // out of credits or billing off: another key may have them
                restKey(name, '*', credits ? 3600000 : 600000);
                keyTrouble = { status: 502, credits, error: msg };
                console.error(`ai-gateway: ${name} ${credits ? 'is out of credits or has billing off' : 'was rejected'}; the next key takes over:`, msg);
                continue;
            }
            other = last;
            if (res.status === 404) break;          // the model isn't there: the next model
            if (res.status >= 500) continue;        // busy: the next key
            break;                                  // anything else (a region Gemini refuses, a bad request) won't improve on another key
        }
        if (last && last.status === 400 && !NO_CREDITS.test(last.error) && !BAD_KEY.test(last.error)) break;
    }
    const out = limit || other || keyTrouble || { status: 429, error: 'every key is resting' };
    const friendly = out.status === 429 ? 'AI generation limit reached. Try again in a minute.'
        : out === keyTrouble ? (keyTrouble.credits ? 'Every Gemini key on the Portal is out of credits or has billing off. Add a key with billing on (a GEMINI_API_KEY variable), or top one up.' : 'Every Gemini key on the Portal was rejected. Check the GEMINI_API_KEY variables.') + ' (' + keyTrouble.error.slice(0, 200) + ')'
        : /location is not supported/i.test(out.error) ? 'The AI caller isn’t available from this region yet: the US relay (AI_RELAY_SECRET) needs switching on.'
        : out.error;
    return { ok: false, status: out.status === 429 ? 429 : 502, error: friendly, tokens: 0 };
}

// The whole path for one request: budget → model → ledger. → { status, body }
// review: whether the AI-review reserve is open to this request. A server-side caller's json request (an AI review, grading:
// gcal-reviews.js, the gateway's own callers behind AI_GATEWAY_SECRET) is one by default; the Portal's browser endpoint
// (api/sim-ai.js) passes review: false, because a browser can set json itself and would otherwise claim the reserve.
export async function runAi(db, env, { module, user, system, messages, json, maxTokens, signal, fast, grading, review }) {
    module = normModule(module);
    const gate = await admit(db, env, { module, user, review: review === undefined ? !!json : !!review });
    if (!gate.ok) {
        await record(db, { module, refused: true });
        return { status: 429, body: { success: false, error: gate.reason, scope: gate.scope } };
    }
    const r = await generate(env, { system, messages, json, maxTokens, signal, fast: !!fast && !json, grading: !!grading });
    await record(db, { module, tokens: r.tokens || 0, error: !r.ok });
    return r.ok ? { status: 200, body: { success: true, text: r.text, model: r.model, tokens: r.tokens, module } } : { status: r.status || 502, body: { success: false, error: r.error } };
}

// A live voice call (Gemini Live): the caller builds the session setup (its script and voice), this mints the single-use token
// with the shared keys and counts the call against the shared budget (AI_LIVE_COST). The browser then talks to Google directly.
export async function runLiveToken(db, env, { module, user, setup, model, maxMinutes = 6 }) {
    module = normModule(module);
    const L = limits(env);
    const gate = await admit(db, env, { module, user, weight: L.liveCost });
    if (!gate.ok) { await record(db, { module, refused: true }); return { status: 429, body: { success: false, error: gate.reason, scope: gate.scope } }; }
    const names = keyNames(env), now = Date.now();
    const order = names.filter(n => !resting(n, 'live')), pool = order.length ? order : names;
    if (!pool.length) { await record(db, { module, error: true }); return { status: 500, body: { success: false, error: 'No Gemini key is set on the Portal (GEMINI_API_KEY).' } }; }
    const start = turn++ % pool.length;
    let last = { status: 502, error: 'No response.' };
    for (const name of pool.slice(start).concat(pool.slice(0, start))) {
        const res = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(env[name]).trim() },
            body: JSON.stringify({ uses: 1, expireTime: new Date(now + (maxMinutes + 2) * 60000).toISOString(), newSessionExpireTime: new Date(now + 2 * 60000).toISOString(),
                bidiGenerateContentSetup: Object.assign({}, setup, { model: 'models/' + String(model).replace(/^models\//, '') }) })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.name) { await record(db, { module, tokens: L.liveCost * 400 }); return { status: 200, body: { success: true, token: data.name, module } }; }
        last = { status: res.status, error: (data.error && data.error.message) || `Gemini error ${res.status}` };
        if (res.status === 429 && !NO_CREDITS.test(last.error)) restKey(name, 'live', 60000);   // a rate limit: the next key
        else if ([401, 402, 403, 429].includes(res.status) || (res.status === 400 && (NO_CREDITS.test(last.error) || BAD_KEY.test(last.error)))) restKey(name, '*', res.status === 402 || NO_CREDITS.test(last.error) ? 3600000 : 600000);
        else if (res.status < 500) break;   // (busy: the next key)
    }
    await record(db, { module, error: true });
    return { status: last.status === 429 ? 429 : 502, body: { success: false, error: last.status === 429 ? 'The line is busy (all keys are at their limit). Try again in a minute.' : last.error } };
}
