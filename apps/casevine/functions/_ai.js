import { portalBase } from "./_site.js";
// Not a routed endpoint (the leading _ keeps Pages from mapping a URL to it).
//
// The Gemini key pool for the Front Desk practice calls' standard voice and debriefs
// (/api/call-ai), built to hold up when a whole class calls at once. (Live voice
// balances its calls across the same keys in functions/api/live-call.js.) Every GEMINI_API_KEY secret on this Pages project is used:
// GEMINI_API_KEY and any numbered one (GEMINI_API_KEY1, GEMINI_API_KEY13, …). Free-tier
// limits are per Google Cloud project, so each key should come from its own project.
//
// The keys take turns ("interchanging"): each request starts on the next key, so the
// load is spread across all of them. A key that hits its limit rests (a minute for a
// per-minute limit, an hour for a daily one; a rejected key 10 minutes), and later
// requests skip it instead of paying for a failed call; the request itself moves on
// to the next key; a key out of credits or with billing off rests an hour and the request
// moves to the next key. Same rules as the EA/PA Worker's pool (worker.js callGemini) and
// the Training Portal's AI gateway.
// The rests live in this Worker instance's memory, which is enough: an instance that
// doesn't know a key is resting finds out with one 429.
//
// Gemini refuses some regions ("User location is not supported for the API use"), and a Pages
// Function runs near the trainee. A refused request is sent again from GeminiRelay, the EA-PA
// Worker's Durable Object pinned to western North America (the GEMINI_RELAY binding in
// wrangler.toml), and this instance keeps using the relay from then on. Same as the courses.
// Live voice's tokens (functions/_live.js) go the same way.

// High-volume caller turns start on Flash-Lite (the biggest free quota); the call review starts on Flash.
const LITE = 'gemini-3.5-flash-lite', FLASH = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash'];
export const modelsFor = (feature) => feature === 'review' ? [...FLASH, LITE] : [LITE, ...FLASH];

let keyTurn = Math.floor(Math.random() * 1000);
const rest = new Map();   // "<key name>|<model>" or "<key name>|*" → resting until (ms)
const resting = (k) => (rest.get(k) || 0) > Date.now();
const keyResting = (name, model) => resting(name + '|*') || resting(name + '|' + model);
const restKey = (name, model, ms) => rest.set(name + '|' + model, Date.now() + ms);
// How long a key rests after a 429: an hour when the daily quota is used up, otherwise a minute.
const restFor = (msg) => /per.?day|daily/i.test(String(msg || '')) ? 3600000 : 60000;
// A key out of credits or with billing off (a 402, a 429 about credits, a 400 about billing) rests an hour on every model and
// the request moves to the next key, which may have them. (Google's ordinary rate-limit message says "check your plan and
// billing details": that alone is only a rate limit.)
export const NO_CREDITS = /credit|prepa(?:y|id)|payment|insufficient|spend(?:ing)?[ _-]?(?:cap|limit)|free tier|enable billing|billing (?:account|is (?:not |in)?active|is disabled|disabled|not enabled)/i;

// Distinct keys only (the same key under two names would just fail twice).
export const keyNames = (env) => Object.keys(env || {}).filter(n => /^GEMINI_API_KEY\d*$/.test(n) && String(env[n] || '').trim()).sort()
    .filter((n, i, a) => a.findIndex(m => String(env[m]).trim() === String(env[n]).trim()) === i);
// The keys in this request's turn: the next key first, then the others in order.
function keyOrder(env) {
    const names = keyNames(env); if (!names.length) return [];
    const start = keyTurn++ % names.length;
    return names.slice(start).concat(names.slice(0, start));
}

export function aiStatus(env) {
    const names = keyNames(env);
    return { gateway: gatewayOn(env), claude: claudeOn(env), keys: names.length, resting: names.filter(n => [...rest.keys()].some(k => k.startsWith(n + '|') && resting(k))) };
}
// For tests: forget which keys are resting.
export function _resetAi() { rest.clear(); }

let viaRelay = false;
// For tests: forget that the region was refused.
export function _resetRelay() { viaRelay = false; }
export async function geminiFetch(env, url, init) {
    const relay = () => {
        const ns = env.GEMINI_RELAY, id = ns.idFromName('gemini-relay-' + Math.floor(Math.random() * 4));
        return ns.get(id, { locationHint: 'wnam' }).fetch('https://relay/', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url, headers: init.headers, body: init.body })
        });
    };
    if (viaRelay && env.GEMINI_RELAY) return relay();
    const r = await fetch(url, init);
    if (r.status !== 400 || !env.GEMINI_RELAY) return r;
    const text = await r.text();
    if (!/location is not supported/i.test(text)) return new Response(text, { status: r.status, headers: { 'Content-Type': 'application/json' } });
    viaRelay = true;
    return relay();
}


// The shared AI gateway (the Main Portal's /api/ai-gateway): when AI_GATEWAY_SECRET is set on this project, every AI call
// (the practice caller's lines, the call reviews and the live voice tokens) goes there and draws from the Portal's one master
// key pool and one shared budget with the Standard program and the Portal's own simulators. Without the secret this site still
// uses its own GEMINI_API_KEY pool below, as before.
export const gatewayOn = (env) => !!String((env && env.AI_GATEWAY_SECRET) || '').trim();
export async function gatewayPost(env, body) { return portalPost(env, '/api/ai-gateway', body); }
// A server-to-server request to the Portal with the gateway's shared secret (the AI gateway; graded calls, /api/call-results).
export async function portalPost(env, path, body) {
    const base = portalBase(env);
    if (!base) return { status: 503, data: { success: false, error: 'PORTAL_URL is not set on this project.' } };
    const url = base + path;
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Gateway-Key': String(env.AI_GATEWAY_SECRET).trim() }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
}

/* Claude (the primary provider on this site's own pool) */
// When ANTHROPIC_API_KEY is set on this Pages project, the practice caller's lines and the call reviews try Claude first;
// the GEMINI_API_KEY pool below answers only when Claude can't (a rate limit, no credits, a rejected key, too slow, a refusal).
// Same rules as the Portal's AI gateway (Training-Portal functions/_ai-gateway.js callClaude). Live voice stays on Gemini Live:
// Claude has no live-audio API. (With AI_GATEWAY_SECRET set every call goes to the Portal, which also puts Claude first.)
//   CLAUDE_CHAT_MODEL     claude-haiku-5-5    the caller's lines
//   CLAUDE_GRADING_MODEL  claude-sonnet-5-5   the call reviews (json)
export const claudeOn = (env) => !!String((env && env.ANTHROPIC_API_KEY) || '').trim();
const claudeModel = (env, grading) => String((grading ? env.CLAUDE_GRADING_MODEL : env.CLAUDE_CHAT_MODEL) || '').trim() || (grading ? 'claude-sonnet-5-5' : 'claude-haiku-5-5');
let claudeRest = 0;
export const _resetClaude = () => { claudeRest = 0; };   // (tests)
export async function callClaude(env, { system, messages, json, maxTokens, feature }) {
    if (claudeRest > Date.now()) return { ok: false, status: 429, error: 'Claude is resting after an error.' };
    const grading = !!(json || feature === 'review');
    // Claude takes alternating turns that start and end with the user: same-role lines are joined, and an opening
    // line from the caller gets a short user turn before it.
    const turns = [];
    for (const m of messages || []) {
        const role = m.role === 'model' || m.role === 'assistant' ? 'assistant' : 'user', text = String(m.text || '').trim();
        if (!text) continue;
        const prev = turns[turns.length - 1];
        if (prev && prev.role === role) prev.content += '\n\n' + text; else turns.push({ role, content: text });
    }
    if (!turns.length || turns[0].role !== 'user') turns.unshift({ role: 'user', content: '(Begin.)' });
    if (turns[turns.length - 1].role !== 'user') turns.push({ role: 'user', content: '(Continue.)' });
    const sys = (String(system || '') + (json ? '\n\nReply with only the JSON object: no code fences and no text before or after it.' : '')).trim();
    const model = claudeModel(env, grading), cap = Math.min(Math.max(Number(maxTokens) || 800, 128), 4096);
    const body = { model, max_tokens: Math.max(cap * 2, grading ? 8192 : 2048), messages: turns, output_config: { effort: grading ? 'medium' : 'low' } };
    if (sys) body.system = sys;
    const headers = { 'Content-Type': 'application/json', 'x-api-key': String(env.ANTHROPIC_API_KEY).trim(), 'anthropic-version': '2026-10-21' };
    if (model === 'claude-sonnet-5-5') { headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; body.fallbacks = 'default'; }
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), grading ? 45000 : 20000);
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
        return { ok: true, status: 200, text, model: data.model || model };
    } catch (e) {
        return { ok: false, status: 502, error: ctl.signal.aborted ? 'Claude took too long to answer.' : 'Claude unreachable: ' + (e && e.message || e) };
    } finally { clearTimeout(timer); }
}

// The Portal gateway's budget modules a CMS request may count under (a Call Simulator line's call counts under its line).
export const GATEWAY_MODULES = ['cms', 'standard', 'reception', 'intake', 'calendaring', 'ea-pa', 'pd'];
// req: { system, messages: [{ role: 'user'|'model', text }], json, maxTokens, feature: 'caller'|'review', module }
// → { ok, status, text, model, error }
export async function callAI(env, req) {
    if (gatewayOn(env)) {
        try {
            const g = await gatewayPost(env, { module: GATEWAY_MODULES.includes(req.module) ? req.module : 'cms', user: req.user || 'cms', system: req.system, messages: req.messages, json: !!req.json, maxTokens: req.maxTokens });
            if (g.data && g.data.success) return { ok: true, status: 200, text: g.data.text, model: g.data.model };
            return { ok: false, status: g.status === 429 ? 429 : g.status === 501 || g.status === 401 ? 502 : (g.status || 502), error: (g.data && g.data.error) || `AI gateway error ${g.status}` };
        } catch (e) { return { ok: false, status: 502, error: 'The shared AI gateway is unreachable: ' + (e && e.message || e) }; }
    }
    if (claudeOn(env)) {
        const c = await callClaude(env, req);
        if (c.ok) return c;
        console.error('call-ai: Claude failed, Gemini takes over:', c.status, c.error);
        if (!keyNames(env).length) return { ok: false, status: c.status === 429 ? 429 : 502, error: 'Claude: ' + c.error };
    }
    const names = keyOrder(env).filter(n => !resting(n + '|*'));
    if (!keyNames(env).length) return { ok: false, status: 500, error: 'The practice caller isn\'t set up on this site yet (ANTHROPIC_API_KEY or GEMINI_API_KEY).' };
    const payload = {
        contents: req.messages.map(m => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: String(m.text || '') }] })),
        // extra headroom: Gemini 3.x can spend part of the budget thinking before it answers
        generationConfig: { maxOutputTokens: req.maxTokens * 2, temperature: req.json ? 0.3 : 0.8 }
    };
    if (req.json) payload.generationConfig.responseMimeType = 'application/json';
    if (req.system) payload.systemInstruction = { parts: [{ text: String(req.system) }] };
    let last = null, limit = null;
    // Each model is tried on every key before the next model, so the quota of the
    // preferred model is used up across all keys first. Resting keys are skipped.
    for (const model of modelsFor(req.feature)) {
        for (const name of names.filter(n => !keyResting(n, model))) {
            const p = JSON.parse(JSON.stringify(payload));
            p.generationConfig.thinkingConfig = { thinkingLevel: 'low' };   // answer in about a second
            const send = (body) => geminiFetch(env, `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(env[name]).trim() }, body: JSON.stringify(body)
            });
            let res, data;
            try {
                res = await send(p); data = await res.json().catch(() => ({}));
                if (res.status === 400 && /thinking/i.test((data.error && data.error.message) || '')) {   // model without that setting
                    delete p.generationConfig.thinkingConfig; res = await send(p); data = await res.json().catch(() => ({}));
                }
            } catch (e) { last = { ok: false, status: 0, error: 'Gemini unreachable: ' + (e && e.message || e) }; continue; }
            if (res.ok) {
                const cand = (data.candidates || [])[0] || {};
                const text = ((cand.content && cand.content.parts) || []).filter(x => !x.thought).map(x => x.text || '').join('');
                if (text) return { ok: true, status: 200, text, model };
                last = { ok: false, status: 502, error: `no text (${cand.finishReason || 'blocked'})` };
                break;   // the same prompt won't do better on another key: next model
            }
            const msg = (data.error && data.error.message) || `Gemini error ${res.status}`;
            last = { ok: false, status: res.status, error: msg };
            if (res.status === 402 || NO_CREDITS.test(msg) && [400, 403, 429].includes(res.status)) {   // out of credits, billing off: the next key
                restKey(name, '*', 3600000);
                last = { ok: false, status: 502, error: 'A Gemini key is out of credits or has billing off: ' + msg };
                continue;
            }
            if (res.status === 429) { limit = last; restKey(name, model, restFor(msg)); continue; }   // next key, same model
            if ((res.status === 400 && /API key/i.test(msg)) || res.status === 401 || res.status === 403) {
                restKey(name, '*', 600000);   // rejected key (or the API isn't enabled in its project)
                last = { ok: false, status: 502, error: 'API key rejected: ' + msg };
                continue;
            }
            if (res.status === 404) break;          // model not available: next model
            if (res.status >= 500) continue;        // busy: next key
            break;                                  // anything else (a region Gemini refuses, a bad request) won't improve on another key
        }
        if (last && last.status === 400) break;
    }
    const out = limit || last || { ok: false, status: 429, error: 'every key is resting after reaching its limit; try again in a minute' };
    if (/location is not supported/i.test(out.error || '')) out.error = 'The practice caller isn\'t available from this region.';
    return out;
}
