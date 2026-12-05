/* =========================================================
   The Switchboard: one Durable Object that is the phone system.
   ---------------------------------------------------------
   RING CIRCLE only has AI calls: an AI caller (Gemini Live, run in the
   trainee's browser) rings the trainee's phone. There is no call
   between people, so no audio, signalling or relay passes through here.
   • Every open page (a trainee's phone, a trainer's 🛡 Admin) holds a
     WebSocket here (hibernation API, so an idle class costs nothing).
     It carries who is online (and who ✋ asked for a call), a trainer
     🤖 sending an AI caller to a trainee's phone, the transcript of that
     call for the trainer following it, and a grade landing.
   • Call records (every one an AI call: mode 'ai'), trainees,
     trainer-written scenarios, the 💬 messaging threads, the grading
     settings and the used Portal tickets are kept in this object's
     SQLite storage (strongly consistent).
   • An AI call that runs past its time limit (a tab closed mid-call)
     is ended here by an alarm; the Grader (src/grader.js) grades it.
   ========================================================= */
import { DurableObject } from 'cloudflare:workers';
import { SCENARIOS, cleanScenario, lineOf, LINES, NOTE_FORMS, TRACKS, CASES, weightedScore, DEFAULT_SETTINGS, traineeView, voiceOk, courseCall, programOk } from './scenarios.js';
import { reportGradedCall, splitName } from './portal.js';
import { threadById, traineeThread, dueBeats, nextBeatAt, msgScore, lineOfThread, msgProgramOk, roleProgram } from './messaging.js';

const AUDIO_WAIT = 3 * 60000;   // autograding waits this long after a call for its recording …
const NOTE_WAIT = 10 * 60000;   // … and this long for the trainee to submit the note
const OPEN = 1;

const now = () => Date.now();
const newId = () => new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + crypto.randomUUID().replace(/-/g, '').slice(0, 8);
// An AI call's time limit (AI_MAX_MINUTES), plus 2 minutes' grace before the alarm ends it.
const aiMs = (env) => (Math.min(15, Math.max(2, Number(env.AI_MAX_MINUTES) || 8)) + 2) * 60000;

function cleanNote(track, note) {
  const form = NOTE_FORMS[(TRACKS[track] || TRACKS.reception).note];
  const out = {};
  form.fields.forEach((f) => { const v = note && note[f.k]; if (v != null && v !== '') out[f.k] = String(v).slice(0, f.type === 'textarea' ? 4000 : 400); });
  return out;
}

export class Switchboard extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS trainees (id TEXT PRIMARY KEY, name TEXT, batch TEXT, created_at INTEGER, last_seen INTEGER, archived INTEGER DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS calls (id TEXT PRIMARY KEY, mode TEXT, track TEXT, scenario_id TEXT, title TEXT, trainee_id TEXT, trainee_name TEXT, batch TEXT, trainer TEXT,
      status TEXT, created_at INTEGER, answered_at INTEGER, ended_at INTEGER, reviewed INTEGER DEFAULT 0, score REAL, data TEXT)`);
    this.sql.exec(`CREATE INDEX IF NOT EXISTS calls_by_trainee ON calls (trainee_id, created_at)`);
    this.sql.exec(`CREATE INDEX IF NOT EXISTS calls_by_time ON calls (created_at)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS scenarios (id TEXT PRIMARY KEY, data TEXT, updated_at INTEGER, deleted INTEGER DEFAULT 0)`);
    // 💬 Automated Messaging threads (src/messaging.js): the texting simulator's own records, kept apart
    // from the calls so a thread is never a call in the Call Logs, the graded calls or the metrics.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS msgs (id TEXT PRIMARY KEY, thread_id TEXT, title TEXT, trainee_id TEXT, trainee_name TEXT, batch TEXT,
      status TEXT, created_at INTEGER, ended_at INTEGER, score REAL, data TEXT)`);
    this.sql.exec(`CREATE INDEX IF NOT EXISTS msgs_by_trainee ON msgs (trainee_id, created_at)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS usage (id INTEGER PRIMARY KEY AUTOINCREMENT, who TEXT, kind TEXT, at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS tickets (sig TEXT PRIMARY KEY, exp INTEGER)`);   // Portal tickets already used
    // Each trainee's PIN (a salted hash) from when RING CIRCLE had its own sign-in form (no longer used).
    if (!this.sql.exec(`SELECT name FROM pragma_table_info('trainees') WHERE name = 'pin'`).toArray().length) this.sql.exec('ALTER TABLE trainees ADD COLUMN pin TEXT');
    // Each trainee's desk extension (7001, 7002, …) from when trainers dialed trainees (no longer dialed; kept on the record).
    if (!this.sql.exec(`SELECT name FROM pragma_table_info('trainees') WHERE name = 'ext'`).toArray().length) this.sql.exec('ALTER TABLE trainees ADD COLUMN ext TEXT');
    // Trainees who come in from the Virtual Circle Portal (its ticket vouches for them: no PIN needed).
    if (!this.sql.exec(`SELECT name FROM pragma_table_info('trainees') WHERE name = 'portal'`).toArray().length) this.sql.exec('ALTER TABLE trainees ADD COLUMN portal INTEGER DEFAULT 0');
    // Pages ping every 20 seconds; this answers without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  /* ---------------- storage helpers ---------------- */
  row(id) {
    const r = this.sql.exec('SELECT * FROM calls WHERE id = ?', id).toArray()[0];
    if (!r) return null;
    r.data = JSON.parse(r.data || '{}');
    return r;
  }
  save(r) {
    this.sql.exec(`INSERT OR REPLACE INTO calls (id, mode, track, scenario_id, title, trainee_id, trainee_name, batch, trainer, status, created_at, answered_at, ended_at, reviewed, score, data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    r.id, r.mode, r.track, r.scenario_id, r.title, r.trainee_id, r.trainee_name, r.batch, r.trainer, r.status,
    r.created_at, r.answered_at || null, r.ended_at || null, r.reviewed ? 1 : 0, r.score == null ? null : r.score, JSON.stringify(r.data || {}));
  }
  trainee(id) { return this.sql.exec('SELECT * FROM trainees WHERE id = ?', id).toArray()[0] || null; }

  scenario(id) {
    const c = this.sql.exec('SELECT data FROM scenarios WHERE id = ? AND deleted = 0', id).toArray()[0];
    if (c) return JSON.parse(c.data);
    return SCENARIOS.find((s) => s.id === id) || null;
  }

  /* ---------------- sockets ---------------- */
  open(tag) { return this.ctx.getWebSockets(tag).filter((w) => w.readyState === OPEN); }
  send(ws, msg) { if (!ws) return; try { ws.send(JSON.stringify(msg)); } catch (e) { /* closing */ } }
  att(ws) { return ws.deserializeAttachment() || {}; }
  setAtt(ws, patch) { const a = Object.assign(this.att(ws), patch); ws.serializeAttachment(a); return a; }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    let who; try { who = JSON.parse(request.headers.get('X-Who') || ''); } catch (e) { who = null; }
    if (!who || !who.role || !who.id) return new Response('Unauthorized', { status: 401 });
    const prof = who.role === 't' ? this.trainee(who.id) : null;
    if (who.role === 't' && (!prof || prof.archived)) return new Response('Unknown trainee', { status: 403 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const cid = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    this.ctx.acceptWebSocket(server, ['c:' + cid, 'u:' + who.id, 'r:' + who.role]);
    const me = { cid, role: who.role, id: who.id, name: prof ? prof.name : who.id, batch: prof ? prof.batch : '', status: who.role === 't' ? 'available' : 'online', hand: false, handAt: 0, call: null, at: now() };
    server.serializeAttachment(me);
    if (prof) this.sql.exec('UPDATE trainees SET last_seen = ? WHERE id = ?', now(), who.id);
    this.send(server, { t: 'hello', cid, me });
    this.presence();
    // The page sends its token as a WebSocket subprotocol ("mcv", <token>), so it stays out of URLs and logs.
    const proto = /(^|,\s*)mcv(\s*,|$)/.test(request.headers.get('Sec-WebSocket-Protocol') || '') ? { 'Sec-WebSocket-Protocol': 'mcv' } : {};
    return new Response(null, { status: 101, webSocket: client, headers: proto });
  }

  // Trainers see every trainee whose phone is open (and who ✋ asked for a call); trainees see how many trainers are on.
  presence(exclude) {
    const all = this.ctx.getWebSockets().filter((w) => w !== exclude && w.readyState === OPEN).map((w) => [w, this.att(w)]);
    const byId = new Map();
    for (const [, a] of all) {
      if (a.role !== 't') continue;
      const cur = byId.get(a.id) || { id: a.id, name: a.name, batch: a.batch, status: 'away', hand: false, handAt: 0, call: null, tabs: 0 };
      cur.tabs++;
      if (a.status === 'available') cur.status = 'available';
      if (a.hand) { cur.hand = true; cur.handAt = Math.max(cur.handAt, a.handAt || 0); }
      if (a.call) cur.call = a.call;
      byId.set(a.id, cur);
    }
    const trainees = [...byId.values()];
    // One row per trainer account (a trainer with two tabs open is one trainer).
    const desks = [...new Set(all.filter(([, a]) => a.role === 'a').map(([, a]) => a.name))].map((name) => ({ name }));
    for (const [w, a] of all) {
      if (a.role === 'a') this.send(w, { t: 'presence', trainees, desks });
      // A trainee sees the trainers who are on and the rest of their own batch.
      else this.send(w, { t: 'presence', trainers: desks.length, desks,
        peers: trainees.filter((x) => !a.batch || !x.batch || x.batch === a.batch)
          .map((x) => ({ id: x.id, name: x.name, batch: x.batch, status: x.status, call: !!x.call, hand: !!x.hand, me: x.id === a.id })) });
    }
  }

  async armAlarm(at) {
    const cur = await this.ctx.storage.getAlarm();
    if (!cur || cur > at) await this.ctx.storage.setAlarm(at);
  }

  // Ends AI calls a little after their time limit, even if the tab was closed.
  async alarm() {
    const t = now(), lim = aiMs(this.env);
    let next = 0;
    for (const x of this.sql.exec(`SELECT id FROM calls WHERE status IN ('ringing', 'live')`).toArray()) {
      const r = this.row(x.id);
      if (t - r.created_at >= lim) {
        r.status = 'ended'; r.ended_at = t; r.data.metrics = Object.assign({ endedBy: 'caller', endReason: 'time-limit' }, r.data.metrics || {});
        this.save(r);
        if (r.data.assigned) { this.freePhones(r); this.tellTrainers({ t: 'ai-call', call: this.aiBrief(r) }); }
      } else next = next ? Math.min(next, r.created_at + lim) : r.created_at + lim;
    }
    if (next) await this.ctx.storage.setAlarm(next + 250);
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 100000) return;
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    const me = this.att(ws);
    const t = now();
    const r = m.callId ? this.row(String(m.callId)) : null;
    // The trainee whose AI call this is.
    const party = !!(r && r.mode === 'ai' && me.role === 't' && r.trainee_id === me.id);

    switch (m.t) {
      case 'status':
        if (me.role === 't') { this.setAtt(ws, { status: m.status === 'away' ? 'away' : 'available' }); this.presence(); }
        return;
      case 'hand':   // ✋ a trainee asks their trainer for an AI call
        if (me.role === 't') { this.setAtt(ws, { hand: !!m.up, handAt: m.up ? t : 0 }); this.presence(); }
        return;

      /* ----- 🤖 the trainer sends an AI caller to a trainee's phone -----
         The AI plays the caller (the call picked, or a random one on the line); the trainee's phone rings, and their
         browser runs the conversation (as on 🎧 Practice). The trainer follows it (transcript, note and case file) and
         the AI grades it when the note is in. */
      case 'ai-ring': {
        if (me.role !== 'a') return;
        const tr = this.trainee(String(m.traineeId || ''));
        if (!tr || tr.archived) return this.send(ws, { t: 'ai-failed', reason: 'Pick a trainee first.' });
        // One call, or a few for the AI to draw from (🎭 AI caller setup), or none: a random call on the line.
        const ids = (Array.isArray(m.scenarioIds) ? m.scenarioIds : m.scenarioId ? [m.scenarioId] : []).map(String).filter(Boolean).slice(0, 60);
        let s = null;
        if (ids.length) {
          const picked = ids.map((id) => this.scenario(id)).filter(Boolean);
          if (!picked.length) return this.send(ws, { t: 'ai-failed', reason: 'That call isn\'t in the library any more.' });
          const playable = picked.filter((x) => x.ai !== false);
          if (!playable.length) return this.send(ws, { t: 'ai-failed', reason: picked.length === 1 ? `"${picked[0].title}" is switched off for the AI caller. Pick another call.` : 'None of those calls is switched on for the AI caller.' });
          s = playable[Math.floor(Math.random() * playable.length)];
        }
        if (!s) {
          const track = TRACKS[m.track] ? m.track : 'reception';
          const pool = this.listScenarios().filter((x) => x.track === track && x.ai !== false);
          if (!pool.length) return this.send(ws, { t: 'ai-failed', reason: 'No call on this line can be played by the AI.' });
          s = pool[Math.floor(Math.random() * pool.length)];
        }
        const phones = this.open('u:' + tr.id).filter((w) => this.att(w).role === 't');
        if (!phones.length) return this.send(ws, { t: 'ai-failed', reason: `${tr.name}'s phone isn't open.` });
        if (phones.some((w) => { const a = this.att(w); if (!a.call) return false; const c = this.row(a.call); return c && ['ringing', 'live'].includes(c.status); })) return this.send(ws, { t: 'ai-failed', reason: `${tr.name} is on another call.` });
        if (this.countUsage(me.id, 'aiassign', 3600000) >= 120) return this.send(ws, { t: 'ai-failed', reason: 'That\'s a lot of AI calls this hour. Try again in a little while.' });
        this.logUsage(me.id, 'aiassign');
        const line = lineOf(s.track);
        const r2 = { id: newId(), mode: 'ai', track: s.track, scenario_id: s.id, title: s.title, trainee_id: tr.id, trainee_name: tr.name, batch: tr.batch, trainer: me.name,
          status: 'live', created_at: t, answered_at: t,
          data: { scenario: s, assigned: { by: me.name, cid: me.cid, at: t }, graded: !!m.graded, voice: voiceOk(m.voice), metrics: {}, note: {}, transcript: [], events: [{ t: 'ring', at: t }] } };
        this.save(r2);
        phones.forEach((w) => this.setAtt(w, { call: r2.id, hand: false, handAt: 0 }));
        const view = traineeView(s);
        phones.forEach((w) => this.send(w, { t: 'ai-incoming', callId: r2.id, scenario: view, line, lineLabel: LINES[line].label, lineNumber: LINES[line].number,
          callerId: view.callerId, trainer: me.name, graded: !!m.graded }));
        this.tellTrainers({ t: 'ai-call', call: this.aiBrief(r2) });
        await this.armAlarm(t + aiMs(this.env));
        this.presence();
        return;
      }
      case 'ai-answer': {   // the trainee picked up (the other tabs stop ringing)
        if (!party || !r.data.assigned || r.status !== 'live') return;
        r.data.assigned.answeredAt = t; r.answered_at = t;
        this.save(r);
        for (const w of this.open('u:' + me.id)) if (w !== ws) { this.setAtt(w, { call: null }); this.send(w, { t: 'taken', callId: r.id }); }
        this.tellTrainers({ t: 'ai-call', call: this.aiBrief(r) });
        return;
      }
      case 'ai-decline': {   // not answered: declined, busy, or rang out
        if (!party || !r.data.assigned || r.status !== 'live' || r.data.assigned.answeredAt) return;
        const why = ['declined', 'busy', 'no-answer'].includes(m.reason) ? m.reason : 'declined';
        r.status = why === 'no-answer' ? 'missed' : why === 'declined' ? 'declined' : 'cancelled'; r.ended_at = t;
        r.data.assigned.outcome = why;
        this.save(r);
        this.freePhones(r);
        this.tellTrainers({ t: 'ai-call', call: this.aiBrief(r) });
        return;
      }
      case 'ai-line': {   // what was said, as it's transcribed, for the trainer following the call
        if (!party || !r.data.assigned || r.status !== 'live') return;
        this.tellTrainers({ t: 'ai-line', callId: r.id, who: m.who === 'caller' ? 'caller' : 'trainee', id: String(m.id || '').slice(0, 40), text: String(m.text || '').slice(0, 2000) });
        return;
      }
      case 'ai-stop': {   // a trainer ends an AI call they're following
        if (me.role !== 'a' || !r || r.mode !== 'ai' || !r.data.assigned || r.status !== 'live') return;
        for (const w of this.open('u:' + r.trainee_id)) this.send(w, { t: 'ai-stop', callId: r.id });
        return;
      }

      /* ----- 🔎 Case lookup: the case file the trainee is working from -----
         The trainee opens a file during the AI call and marks it as the one the call is about; a trainer
         following a call they sent sees it, and the grade says which file they worked from. */
      case 'case': {
        if (!party || !['live', 'ended'].includes(r.status)) return;
        if (r.data.noteSubmittedAt) return;
        const id = String(m.caseId || '').slice(0, 20);
        if (id && !CASES[id]) return;
        const mx = r.data.metrics = r.data.metrics || {};
        const want = (r.data.scenario && r.data.scenario.caseId) || '';
        mx.wantCase = want;
        if (id) {
          mx.casePicks = (mx.casePicks || []).slice(-19);
          if (!mx.casePicks.length || mx.casePicks[mx.casePicks.length - 1].id !== id) mx.casePicks.push({ id, at: t });
        }
        mx.caseId = id;
        mx.rightCase = want ? id === want : null;
        r.data.caseId = id;
        this.save(r);
        if (r.data.assigned) this.tellTrainers({ t: 'case', callId: r.id, caseId: id, name: id ? CASES[id].name : '', want, right: mx.rightCase });
        return;
      }
    }
  }

  async webSocketClose(ws, code) { this.presence(ws); try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch (e) {} }
  async webSocketError(ws) { this.presence(ws); }

  /* =========================================================
     Called by the Worker (RPC). Identity is already checked there.
     ========================================================= */
  // A trainee the Virtual Circle Portal signed in (its ticket, src/portal.js): the Portal checked who they are, so no PIN.
  traineePortalSignIn(id, name, batch) {
    const cur = this.trainee(id);
    if (cur && cur.archived) return { error: 'This account is archived. Ask your trainer to restore it.', status: 403 };
    if (cur) this.sql.exec('UPDATE trainees SET portal = 1, last_seen = ? WHERE id = ?', now(), id);
    else this.sql.exec('INSERT INTO trainees (id, name, batch, created_at, last_seen, portal) VALUES (?, ?, ?, ?, ?, 1)', id, name, batch, now(), now());
    const t = this.trainee(id);
    return { trainee: { id: t.id, name: t.name, batch: t.batch } };
  }
  // Each Portal ticket signs someone in once: a ticket copied from the address bar or history is no use.
  claimTicket(sig, exp) {
    if (!sig) return false;
    const t = now();
    this.sql.exec('DELETE FROM tickets WHERE exp < ?', t - 60000);
    if (this.sql.exec('SELECT sig FROM tickets WHERE sig = ?', sig).toArray().length) return false;
    this.sql.exec('INSERT INTO tickets (sig, exp) VALUES (?, ?)', sig, Math.max(Number(exp) || 0, t + 60000));
    return true;
  }
  getTrainee(id) { const t = this.trainee(id); if (t) delete t.pin; return t; }
  listTrainees() {
    return this.sql.exec(`SELECT t.id, t.name, t.batch, t.created_at, t.last_seen, t.archived,
      (SELECT COUNT(*) FROM calls c WHERE c.trainee_id = t.id AND c.status = 'ended' AND c.mode = 'ai') AS calls,
      (SELECT AVG(score) FROM calls c WHERE c.trainee_id = t.id AND c.mode = 'ai' AND c.score IS NOT NULL) AS avg
      FROM trainees t ORDER BY batch, name`).toArray();
  }
  setArchived(id, archived) { this.sql.exec('UPDATE trainees SET archived = ? WHERE id = ?', archived ? 1 : 0, id); return this.getTrainee(id); }

  /* 📊 Trainee Monitoring (Utilization), on 🛡 Admin: how much each trainee has practiced with the AI caller.
     The AI calls they took (the ones a trainer sent apart from the ones they started), the ones a trainer sent that
     rang out or were declined, the time they spent on the line, their average, the holds and transfers they used,
     and their 💬 messaging threads. The holds and the transfers are counted out of each call's metrics in its JSON;
     if this build of SQLite has no JSON functions, utilization() falls back to the rest, which are plain columns. */
  utilization() {
    const sent = `json_extract(c.data, '$.assigned') IS NOT NULL`;
    const base = `SELECT t.id, t.name, t.batch, t.created_at, t.last_seen, t.archived,
      (SELECT COUNT(*) FROM calls c WHERE c.trainee_id = t.id AND c.mode = 'ai' AND c.status = 'ended') AS calls,
      (SELECT COUNT(*) FROM calls c WHERE c.trainee_id = t.id AND c.mode = 'ai' AND c.status = 'ended' AND c.score IS NOT NULL) AS graded,
      (SELECT AVG(c.score) FROM calls c WHERE c.trainee_id = t.id AND c.mode = 'ai' AND c.score IS NOT NULL) AS avg,
      (SELECT SUM(MAX(c.ended_at - c.answered_at, 0)) FROM calls c WHERE c.trainee_id = t.id AND c.mode = 'ai' AND c.status = 'ended' AND c.answered_at IS NOT NULL AND c.ended_at IS NOT NULL) AS talkMs,
      (SELECT COUNT(*) FROM msgs m WHERE m.trainee_id = t.id AND m.status = 'ended') AS threads,
      (SELECT AVG(m.score) FROM msgs m WHERE m.trainee_id = t.id AND m.score IS NOT NULL) AS threadAvg`;
    const json = `,
      (SELECT COUNT(*) FROM calls c WHERE c.trainee_id = t.id AND c.mode = 'ai' AND c.status = 'ended' AND ${sent}) AS sent,
      (SELECT COUNT(*) FROM calls c WHERE c.trainee_id = t.id AND c.mode = 'ai' AND c.status IN ('missed', 'declined', 'cancelled') AND ${sent}) AS missed,
      (SELECT SUM(COALESCE(json_array_length(json_extract(c.data, '$.metrics.holds')), 0)) FROM calls c WHERE c.trainee_id = t.id AND c.mode = 'ai' AND c.status = 'ended') AS holds,
      (SELECT SUM(COALESCE(json_array_length(json_extract(c.data, '$.metrics.transfers')), 0)) FROM calls c WHERE c.trainee_id = t.id AND c.mode = 'ai' AND c.status = 'ended') AS transfers`;
    const tail = ` FROM trainees t ORDER BY batch, name`;
    try { return this.sql.exec(base + json + tail).toArray(); }
    catch (e) { return this.sql.exec(base + tail).toArray(); }
  }

  listScenarios() {
    const custom = this.sql.exec('SELECT data FROM scenarios WHERE deleted = 0 ORDER BY updated_at').toArray().map((x) => JSON.parse(x.data));
    return [...SCENARIOS, ...custom.filter((c) => !SCENARIOS.some((s) => s.id === c.id))];
  }
  saveScenario(o) {
    const s = cleanScenario(o);
    if (SCENARIOS.some((x) => x.id === s.id)) s.id = 'cu_' + crypto.randomUUID().slice(0, 8);
    this.sql.exec('INSERT OR REPLACE INTO scenarios (id, data, updated_at, deleted) VALUES (?, ?, ?, 0)', s.id, JSON.stringify(s), now());
    return s;
  }
  deleteScenario(id) { this.sql.exec('UPDATE scenarios SET deleted = 1, updated_at = ? WHERE id = ?', now(), id); return true; }

  listCalls(f) {
    f = f || {};
    const where = [], args = [];
    if (f.traineeId) { where.push('trainee_id = ?'); args.push(f.traineeId); }
    if (f.batch) { where.push('batch = ?'); args.push(f.batch); }
    if (f.mode) { where.push('mode = ?'); args.push(f.mode); }
    if (f.before) { where.push('created_at < ?'); args.push(Number(f.before)); }
    if (f.done) where.push(`status = 'ended'`);
    if (f.sent) where.push(`json_extract(data, '$.assigned') IS NOT NULL`);
    const rows = this.sql.exec(`SELECT * FROM calls ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC LIMIT ?`, ...args, Math.max(1, Math.min(Math.floor(Number(f.limit)) || 50, 200))).toArray();
    return rows.map((r) => {
      const d = JSON.parse(r.data || '{}');
      return { id: r.id, mode: r.mode, track: r.track, scenarioId: r.scenario_id, title: r.title, traineeId: r.trainee_id, traineeName: r.trainee_name, batch: r.batch, trainer: r.trainer,
        status: r.status, createdAt: r.created_at, answeredAt: r.answered_at, endedAt: r.ended_at, reviewed: !!r.reviewed, score: r.score, draft: !!d.reviewDraft,
        talkMs: d.metrics && d.metrics.talkMs, ringMs: d.metrics && d.metrics.ringMs, recording: !!d.recording, ai: !!d.ai, noteSubmitted: !!d.noteSubmittedAt, reviewSeen: !!(d.review && d.review.seenAt),
        graded: !!d.graded, sent: !!d.assigned, sentBy: d.assigned ? d.assigned.by || '' : '', autograde: (d.autograde && d.autograde.state) || '' };
    });
  }
  getCall(id) { return this.row(id); }
  deleteCall(id) { this.sql.exec('DELETE FROM calls WHERE id = ?', id); return true; }
  /* 🧹 Clear one batch's call logs (🛡 Admin → Call Logs): every call record of that batch, and no other
     batch's. A call still ringing or on the line is left alone. With `preview` it only counts them.
     Returns the ids, so the Worker can delete their recordings from KV too. */
  clearBatchCalls(batch, preview) {
    const b = String(batch || '').trim().slice(0, 80);
    if (!b) return { ids: [] };
    const where = `batch = ? AND (status IS NULL OR status NOT IN ('ringing', 'live'))`;
    const ids = this.sql.exec(`SELECT id FROM calls WHERE ${where}`, b).toArray().map((r) => r.id);
    if (!preview && ids.length) this.sql.exec(`DELETE FROM calls WHERE ${where}`, b);
    return { ids };
  }

  // A call with the AI caller that the trainee (or a trainer trying it) starts: the browser runs the call.
  async startAiCall(who, scenarioId, voice, program, graded) {
    const s = this.scenario(scenarioId);
    if (!s) return { error: 'No such scenario', status: 404 };
    if (s.ai === false && who.role !== 'a') return { error: 'This call isn\'t open for practice.', status: 403 };
    const t = now();
    const r = { id: newId(), mode: 'ai', track: s.track, scenario_id: s.id, title: s.title, trainee_id: who.id, trainee_name: who.name, batch: who.batch || '', trainer: '',
      status: 'live', created_at: t, answered_at: t, data: { scenario: s, voice: voiceOk(voice), program: programOk(program), graded: !!graded, byTrainer: who.role === 'a', metrics: {}, note: {}, transcript: [], events: [] } };
    this.save(r);
    await this.armAlarm(t + aiMs(this.env));
    return { id: r.id, scenario: s };
  }

  // Typed practice calls: the conversation is kept here, so the caller's lines are the AI's, not the page's.
  appendTyped(id, who, lines) {
    const r = this.row(id);
    if (!r || r.mode !== 'ai' || r.trainee_id !== who.id || r.status !== 'live') return null;
    r.data.typed = true;
    r.data.transcript = (r.data.transcript || []).concat(lines).slice(-400);
    this.save(r);
    return r.data.transcript;
  }

  /* What a phone may change on a call record once it's placed.
     Trainees: their own note (until they submit it), and while the call is on the transcript, timings and end.
     Trainers: a review of their own, sent in place of the AI's scorecard. */
  async updateCall(id, who, p) {
    const r = this.row(id);
    if (!r) return { error: 'No such call' };
    const mine = who.role === 't' && r.trainee_id === who.id;
    if (who.role !== 'a' && !mine) return { error: 'Not allowed' };
    const d = r.data;
    if (mine) {
      if (p.note && !d.noteSubmittedAt) { d.note = cleanNote(r.track, p.note); if (d.assigned) r._tell = true; }
      if (p.submit && !d.noteSubmittedAt && r.status !== 'live') { d.noteSubmittedAt = now(); r._grade = 'note'; }
      if (p.seen && d.review && !d.review.seenAt) d.review.seenAt = now();
      if (r.mode === 'ai' && r.status === 'live') {
        if (Array.isArray(p.transcript) && !d.typed) d.transcript = p.transcript.slice(0, 400).map((x) => ({ who: x && x.who === 'caller' ? 'caller' : 'trainee', text: String((x && x.text) || '').slice(0, 1500) })).filter((x) => x.text);
        if (p.metrics && typeof p.metrics === 'object') {
          const m = p.metrics, n = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : undefined);
          // 🔎 the case files picked during the call (the 'case' messages) stay with the metrics the phone sends at the end
          const old = d.metrics || {}, kept = {};
          for (const k of ['casePicks', 'caseId', 'wantCase', 'rightCase']) if (old[k] !== undefined) kept[k] = old[k];
          d.metrics = Object.assign(kept, { ringMs: n(m.ringMs), talkMs: n(m.talkMs), endedBy: m.endedBy === 'caller' ? 'caller' : 'trainee', endReason: String(m.endReason || '').slice(0, 40),
            holds: (Array.isArray(m.holds) ? m.holds : []).slice(0, 30).map((h) => ({ start: n(h.start), end: n(h.end) })),
            transfers: (Array.isArray(m.transfers) ? m.transfers : []).slice(0, 10).map((x) => ({ to: String(x.to || '').slice(0, 80), ext: String(x.ext || '').slice(0, 8), result: String(x.result || '').slice(0, 20), dept: String(x.dept || '').slice(0, 20), pickDept: String(x.pickDept || '').slice(0, 20) })),
            voice: m.voice === 'text' ? 'text' : 'voice' });
        }
        if (p.end) { r.status = 'ended'; r.ended_at = now(); r._grade = 'end'; if (d.assigned) r._freed = true; }
      }
    }
    // The trainee only ever sees the review that was sent; a saved draft stays with the trainer until sent.
    if (who.role === 'a' && p.review) {
      const v = p.review, str = (x, n) => String(x == null ? '' : x).slice(0, n);
      const score5 = (x) => { const n = Math.round(Number(x)); return n >= 1 && n <= 5 ? n : null; };
      const criteria = (Array.isArray(v.criteria) ? v.criteria : []).slice(0, 24).map((c) => ({ name: str(c.name, 80), score: score5(c.score), evaluation: str(c.evaluation, 1500) }));
      const sc = weightedScore(r.track, criteria, this.getSettings().weights);
      const rev = { verdict: str(v.verdict, 80), summary: str(v.summary, 3000), criteria,
        goals: (Array.isArray(v.goals) ? v.goals : []).slice(0, 20).map((g) => ({ goal: str(g.goal, 300), met: ['yes', 'partly', 'no', 'n/a'].includes(g.met) ? g.met : 'no', evidence: str(g.evidence, 500) })),
        note: str(v.note, 1500), tips: (Array.isArray(v.tips) ? v.tips : []).slice(0, 5).map((x) => str(x, 300)).filter(Boolean),
        by: who.id, savedAt: now(), avg: sc ? sc.avg : null, pct: sc ? sc.pct : null };
      if (v.send) {
        d.review = Object.assign(rev, { sentAt: now(), seenAt: null });
        delete d.reviewDraft;
        r.reviewed = 1;
        r.score = sc ? sc.pct : null;
      } else d.reviewDraft = rev;
    }
    const why = r._grade; delete r._grade;
    const sent = who.role === 'a' && p.review && p.review.send;
    const tell = r._tell || r._freed, freed = r._freed; delete r._tell; delete r._freed;
    this.save(r);
    if (freed) this.freePhones(r);
    if (tell) this.tellTrainers({ t: 'ai-call', call: this.aiBrief(r) });
    // The note is in (or a practice call ended): the call may be ready to grade. A note submitted after
    // the AI already graded without it is graded again, unless a trainer has started on the review.
    if (why) this.scheduleGrade(r.id, { again: why === 'note' && !d.review && !d.reviewDraft }).catch(() => {});
    // The review the trainer sent is the trainee's score: the Portal's course counts it (reportCall).
    if (sent) await this.reportCall(r.id);
    return { ok: true, call: r };
  }

  /* ---------------- autograding ----------------
     An AI call is graded once it has ended, its recording for grading is in (a voice call) and the trainee
     has submitted the note; or after AUDIO_WAIT / NOTE_WAIT if either never comes. The Grader
     (src/grader.js) does the grading and calls applyAutograde. `force` grades now (a trainer's
     "grade again", or the trainee asking again). */
  async scheduleGrade(id, opts) {
    opts = opts || {};
    const r = this.row(id);
    if (!r || r.status !== 'ended' || !this.env.GRADER) return null;
    if (r.mode !== 'ai') return null;   // an old live call between people (RING CIRCLE no longer has them) isn't graded again
    const d = r.data;
    const ag = d.autograde || {};
    if (!opts.force && !opts.again && (ag.state === 'done' || ag.state === 'grading')) return ag;
    const t = now(), end = r.ended_at || t;
    let due = t;
    // A grade a trainer (or the trainee, on a practice call) asked for now stays now: a later automatic re-queue (the
    // recording's audio arriving, the note autosaving) doesn't push it back behind the note and audio waits.
    const forced = !!opts.force || (!!ag.forced && ag.state === 'queued');
    if (!forced) {
      const recorded = !!(d.metrics && d.metrics.voice === 'voice');
      if (recorded && this.env.TVC_KV && !d.gradeAudio) due = Math.max(due, end + AUDIO_WAIT);
      if (!d.noteSubmittedAt) due = Math.max(due, end + NOTE_WAIT);
    }
    d.autograde = { state: 'queued', due, at: t };
    if (forced) d.autograde.forced = true;
    this.save(r);
    await this.env.GRADER.get(this.env.GRADER.idFromName('grader')).enqueue(id, due);
    this.tellGraded(r);
    return d.autograde;
  }
  // The recording for grading (8 kHz WAV in KV) and what the phone measured in it (dead air).
  async markGradeAudio(id, stats) {
    const r = this.row(id);
    if (!r) return null;
    r.data.gradeAudio = true;
    if (stats) r.data.audioStats = stats;
    this.save(r);
    await this.scheduleGrade(id, { again: !!(r.data.autograde && r.data.autograde.state === 'done' && !r.data.autograde.fromAudio && !r.data.review && !r.data.reviewDraft) });
    return true;
  }
  autogradeState(id, patch) {
    const r = this.row(id);
    if (!r) return null;
    r.data.autograde = Object.assign({}, r.data.autograde || {}, patch, { at: now() });
    this.save(r);
    this.tellGraded(r);
    return r.data.autograde;
  }
  // The AI's scorecard: the trainee's result on the call (a trainer's review, once sent, is shown beside it).
  async applyAutograde(id, grade) {
    const r = this.row(id);
    if (!r) return null;
    const d = r.data, st = this.getSettings();
    const sc = weightedScore(r.track, grade.criteria, st.weights);
    grade.at = now(); grade.ai = true;
    grade.avg = sc ? sc.avg : null; grade.pct = sc ? sc.pct : null;
    if (grade.transcript && !(d.transcript && d.transcript.length)) d.transcript = grade.transcript;
    delete grade.transcript;
    d.autograde = { state: 'done', at: now(), fromAudio: !!grade.fromAudio, model: grade.model || '' };
    d.ai = grade;
    if (!r.reviewed) r.score = grade.pct;
    this.save(r);
    this.tellGraded(r);
    // The AI's grade is the trainee's score: the Portal's course counts it.
    if (r.score != null) await this.reportCall(id);
    return r;
  }

  /* 📊 A graded call to the Virtual Circle Portal, so it counts in the trainee's course (src/portal.js
     reportGradedCall): the Portal keeps it on their Portal account and in the course's own store.
     Sent only when the trainee has a score they can see, once per score (a re-grade or a new review
     sends the new one), and never for a trainer trying 🎧 practice themselves. Best effort: if the
     Portal can't be reached (or AI_GATEWAY_SECRET isn't set here), the call stays on RING CIRCLE and
     why is kept on the record (data.reported). */
  async reportCall(id) {
    const r = this.row(id);
    if (!r || r.score == null) return null;
    const d = r.data || {};
    if (d.byTrainer) return null;
    if (d.reported && d.reported.ok && d.reported.score === r.score) return null;
    const name = splitName(r.trainee_name);
    if (!name) return null;
    const grade = d.review || d.ai || {};
    const res = await reportGradedCall(this.env, {
      first: name.first, last: name.last, batch: r.batch || '', username: r.trainee_id,
      call: Object.assign({
        id: r.id, title: r.title, score: Math.round(r.score), verdict: String(grade.verdict || grade.summary || '').slice(0, 400),
        secs: Math.round(Math.max(0, (r.ended_at || now()) - (r.answered_at || r.created_at)) / 1000),
        voice: (d.metrics && d.metrics.voice) || '', at: new Date(now()).toISOString()
      }, courseCall(r.track, (d.scenario && d.scenario.program) || d.program, d.scenario && d.scenario.cmsLine))
    });
    const row = this.row(id);
    if (row) { row.data.reported = { at: now(), score: r.score, ok: !!res.ok, error: res.ok ? '' : res.code || '' }; this.save(row); }
    return res;
  }

  // 🤖 AI calls a trainer sent: what 🛡 Admin → 🤖 AI calls shows, and the phones that were ringing.
  aiBrief(r) {
    const d = r.data || {}, a = d.assigned || {};
    const status = r.status === 'live' ? (a.answeredAt ? 'live' : 'ringing') : r.status;
    return { callId: r.id, traineeId: r.trainee_id, traineeName: r.trainee_name, batch: r.batch, title: r.title, track: r.track,
      status, outcome: a.outcome || '', by: a.by || r.trainer || '', createdAt: r.created_at, answeredAt: a.answeredAt || null, endedAt: r.ended_at || null, graded: !!d.graded,
      note: d.note || {}, caseId: d.caseId || '', voice: d.voice || '', grade: (d.autograde && d.autograde.state) || '', score: r.score == null ? null : r.score };
  }
  freePhones(r) {
    for (const w of this.open('u:' + r.trainee_id)) if (this.att(w).call === r.id) this.setAtt(w, { call: null });
    this.presence();
  }
  tellTrainers(msg) { for (const w of this.open('r:a')) this.send(w, msg); }
  assignedCalls() {
    return this.sql.exec(`SELECT * FROM calls WHERE mode = 'ai' AND created_at > ? AND json_extract(data, '$.assigned') IS NOT NULL ORDER BY created_at DESC LIMIT 60`, now() - 12 * 3600000)
      .toArray().map((r) => { r.data = JSON.parse(r.data || '{}'); return this.aiBrief(r); });
  }

  // Open pages of the trainer and the trainee update when a call's grade changes.
  tellGraded(r) {
    const msg = { t: 'graded', callId: r.id, state: (r.data.autograde || {}).state || '' };
    for (const w of this.ctx.getWebSockets()) {
      if (w.readyState !== OPEN) continue;
      const a = this.att(w);
      if ((a.role === 'a') || (a.role === 't' && a.id === r.trainee_id)) this.send(w, msg);
    }
  }

  /* ---------------- ⚙️ settings (graded AI calls) ---------------- */
  getSettings() {
    const row = this.sql.exec(`SELECT v FROM settings WHERE k = 'grading'`).toArray()[0];
    const v = row ? JSON.parse(row.v) : {};
    const out = Object.assign({}, DEFAULT_SETTINGS, v);
    out.weights = Object.assign({ reception: {}, calendar: {}, intake: {}, claims: {} }, v.weights || {});
    return out;
  }
  saveSettings(o) {
    o = o || {};
    const cur = this.getSettings();
    const weights = {};
    for (const [track, t] of Object.entries(TRACKS)) {
      weights[track] = {};
      const w = (o.weights && o.weights[track]) || cur.weights[track] || {};
      t.rubric.forEach((m) => { const k = Number(w[m.name]); if (Number.isFinite(k) && k >= 0 && k <= 10 && k !== 1) weights[track][m.name] = Math.round(k * 100) / 100; });
    }
    const pm = Number(o.passMark);
    const v = {
      defaultGraded: o.defaultGraded === undefined ? cur.defaultGraded : !!o.defaultGraded,
      passMark: o.passMark === null || o.passMark === '' ? null : Number.isFinite(pm) && pm > 0 && pm <= 100 ? Math.round(pm) : cur.passMark,
      weights
    };
    this.sql.exec(`INSERT OR REPLACE INTO settings (k, v) VALUES ('grading', ?)`, JSON.stringify(v));
    return this.getSettings();
  }

  // 📋 Graded AI calls: every graded AI call (a trainer sent it graded, or the trainee took it from a Portal course) with its scorecard.
  gradedCalls(f) {
    f = f || {};
    const args = [];
    let where = `status = 'ended' AND mode = 'ai'`;
    if (f.batch) { where += ' AND batch = ?'; args.push(f.batch); }
    const rows = this.sql.exec(`SELECT * FROM calls WHERE ${where} ORDER BY created_at DESC LIMIT 2000`, ...args).toArray();
    const out = [];
    for (const r of rows) {
      const d = JSON.parse(r.data || '{}');
      if (!d.graded || d.byTrainer) continue;
      const card = (d.review && d.review.sentAt ? d.review : null) || d.ai || null;
      out.push({ id: r.id, createdAt: r.created_at, traineeId: r.trainee_id, traineeName: r.trainee_name, batch: r.batch, track: r.track, title: r.title, trainer: r.trainer,
        sentBy: d.assigned ? d.assigned.by || '' : '',
        status: d.review && d.review.sentAt ? 'reviewed' : d.ai ? 'ai' : (d.autograde && d.autograde.state) || 'pending',
        score: r.score, avg: card ? card.avg : null,
        criteria: card ? card.criteria : [], verdict: card ? card.verdict : '', summary: card ? card.summary : '',
        talkMs: d.metrics && d.metrics.talkMs, recording: !!d.recording, noteSubmitted: !!d.noteSubmittedAt });
    }
    return out;
  }

  setRecording(id, meta) {
    const r = this.row(id);
    if (!r) return null;
    r.data.recording = meta;
    this.save(r);
    return true;
  }

  /* =========================================================
     💬 The Automated Messaging simulator (src/messaging.js)
     ---------------------------------------------------------
     A thread is a record of its own: the automation's messages, the
     client's, the trainee's replies, and the scorecard at the end. A
     graded thread goes to the Virtual Circle Portal the way the CMS's
     💬 Client Messaging conversations do (kind: 'message'), so it
     counts in the trainee's course on its own line: 'Automated Messaging' for the
     automation's threads, 'Client Messaging' for the ones a client starts.
     ========================================================= */
  msgRow(id) {
    const r = this.sql.exec('SELECT * FROM msgs WHERE id = ?', id).toArray()[0];
    if (!r) return null;
    r.data = JSON.parse(r.data || '{}');
    return r;
  }
  msgSave(r) {
    this.sql.exec(`INSERT OR REPLACE INTO msgs (id, thread_id, title, trainee_id, trainee_name, batch, status, created_at, ended_at, score, data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    r.id, r.thread_id, r.title, r.trainee_id, r.trainee_name, r.batch, r.status, r.created_at, r.ended_at || null, r.score == null ? null : r.score, JSON.stringify(r.data || {}));
  }
  // What a page shows of a thread: the trainee's own view of it (never the contact's persona, and the
  // checklist only once the thread has ended).
  msgBrief(r) {
    const t = threadById(r.thread_id);
    const d = r.data || {};
    const done = r.status === 'ended';
    const view = traineeThread(t) || { id: r.thread_id, title: r.title };
    if (done && t) Object.assign(view, { goals: t.goals || [], contact: { name: t.contact.name, role: t.contact.role, number: t.contact.number }, caseId: t.caseId || '' });
    return {
      id: r.id, threadId: r.thread_id, title: r.title, status: r.status, createdAt: r.created_at, endedAt: r.ended_at,
      traineeId: r.trainee_id, traineeName: r.trainee_name, batch: r.batch, score: r.score,
      thread: view, program: d.program || '', graded: !!d.graded, turns: d.turns || [], sentBeats: d.sentBeats || 0,
      nextBeatAt: r.status === 'live' ? nextBeatAt(t, r.created_at, d.sentBeats || 0) : 0,
      grade: d.grade || null, grading: d.grading ? { state: d.grading.state, error: d.grading.error || '' } : null,
      reported: d.reported ? { ok: !!d.reported.ok, error: d.reported.error || '' } : null
    };
  }
  // 💬 Start a thread: the automation's first message is already on it (the beats that are due at once).
  async startMsgThread(who, threadId, program, graded) {
    const t = threadById(String(threadId || ''));
    if (!t) return { error: 'No such messaging thread', status: 404 };
    const open = this.sql.exec(`SELECT id FROM msgs WHERE trainee_id = ? AND status = 'live'`, who.id).toArray();
    for (const o of open) this.endMsgThread(o.id, who, 'left');   // one thread at a time, like one call at a time
    const at = now();
    const r = { id: newId(), thread_id: t.id, title: t.title, trainee_id: who.id, trainee_name: who.name, batch: who.batch || '',
      status: 'live', created_at: at, ended_at: null, score: null,
      data: { program: msgProgramOk(program) || roleProgram(program) || msgProgramOk(t.program) || 'FT', graded: !!graded, byTrainer: who.role === 'a', turns: [], sentBeats: 0 } };
    this.msgSave(r);
    this.deliverBeats(r.id);
    return { id: r.id, msg: this.msgBrief(this.msgRow(r.id)) };
  }
  // The automation's sequence, as far as it has come due. It sends whether or not the trainee replied.
  deliverBeats(id) {
    const r = this.msgRow(id);
    if (!r || r.status !== 'live') return null;
    const t = threadById(r.thread_id);
    const d = r.data;
    const beats = dueBeats(t, r.created_at, d.sentBeats || 0, now());
    if (!beats.length) return r;
    d.turns = (d.turns || []).concat(beats).slice(-200);
    d.sentBeats = (d.sentBeats || 0) + beats.length;
    this.msgSave(r);
    return r;
  }
  // The thread as it stands, with anything the automation owes it delivered first.
  msgThread(id, who) {
    const r = this.msgRow(id);
    if (!r || (who.role !== 'a' && r.trainee_id !== who.id)) return null;
    return this.msgBrief(this.deliverBeats(id) || r);
  }
  // The trainee's own message. The reply is the AI contact's, written by the Worker (it holds the key).
  appendMsg(id, who, text) {
    const r = this.msgRow(id);
    if (!r || r.trainee_id !== who.id || r.status !== 'live') return { error: 'This thread is closed.', status: 404 };
    const said = String(text || '').trim().slice(0, 1500);
    this.deliverBeats(id);
    const row = this.msgRow(id);
    const d = row.data;
    if (said) {
      d.turns = (d.turns || []).concat([{ who: 'trainee', text: said, at: now() }]).slice(-200);
      if (d.firstReplyAt == null) {
        const first = (d.turns || []).find((x) => x.who === 'contact');
        if (first) d.firstReplyAt = now();
      }
      this.msgSave(row);
    }
    return { msg: this.msgBrief(this.msgRow(id)) };
  }
  // The contact's reply, once the Worker has it from the AI.
  appendMsgReply(id, text) {
    const r = this.msgRow(id);
    if (!r || r.status !== 'live') return null;
    const said = String(text || '').trim().slice(0, 1500);
    if (!said) return this.msgBrief(r);
    r.data.turns = (r.data.turns || []).concat([{ who: 'contact', text: said, at: now() }]).slice(-200);
    this.msgSave(r);
    return this.msgBrief(this.msgRow(id));
  }
  // What the scorer is given: the thread, its timings, and how fast the trainee answered.
  msgForGrading(id) {
    const r = this.msgRow(id);
    if (!r) return null;
    const d = r.data || {}, turns = d.turns || [];
    const firstContact = turns.find((x) => x.who === 'contact' || x.who === 'auto');
    return {
      threadId: r.thread_id, openedAt: r.created_at, turns,
      sent: turns.filter((x) => x.who === 'trainee').length,
      secs: Math.round(Math.max(0, (r.ended_at || now()) - r.created_at) / 1000),
      firstReplySec: d.firstReplyAt && firstContact ? Math.max(0, Math.round((d.firstReplyAt - firstContact.at) / 1000)) : null
    };
  }
  endMsgThread(id, who, why) {
    const r = this.msgRow(id);
    if (!r || (who.role !== 'a' && r.trainee_id !== who.id)) return null;
    if (r.status === 'live') {
      this.deliverBeats(id);
      const row = this.msgRow(id);
      row.status = 'ended'; row.ended_at = now();
      row.data.endedBy = who.role === 'a' ? 'trainer' : 'trainee';
      if (why) row.data.endReason = String(why).slice(0, 40);
      this.msgSave(row);
    }
    return this.msgBrief(this.msgRow(id));
  }
  msgGradingState(id, patch) {
    const r = this.msgRow(id);
    if (!r) return null;
    r.data.grading = Object.assign({}, r.data.grading || {}, patch, { at: now() });
    this.msgSave(r);
    return this.msgBrief(this.msgRow(id));
  }
  // The scorecard: the trainee's result on the thread, and the Portal's copy of it.
  async applyMsgGrade(id, grade) {
    const r = this.msgRow(id);
    if (!r) return null;
    const sc = msgScore(grade.criteria);
    grade.at = now(); grade.ai = true;
    grade.avg = sc ? sc.avg : null; grade.pct = sc ? sc.pct : null;
    r.data.grade = grade;
    r.data.grading = { state: 'done', at: now(), model: grade.model || '' };
    r.score = grade.pct;
    this.msgSave(r);
    if (r.score != null && r.data.graded) await this.reportMsgThread(id);
    return this.msgBrief(this.msgRow(id));
  }
  /* 📊 A graded thread to the Virtual Circle Portal, so it counts in the trainee's course: the same
     /api/call-results the Call Sim posts to, with kind: 'message', which files it as the
     Portal's 💬 Client Messaging simulator on the thread's own line (lineOfThread, src/portal.js).
     Best effort, as a call's is: why it didn't go is kept on the record (data.reported). */
  async reportMsgThread(id) {
    const r = this.msgRow(id);
    if (!r || r.score == null) return null;
    const d = r.data || {};
    if (d.byTrainer || !d.graded) return null;
    if (d.reported && d.reported.ok && d.reported.score === r.score) return null;
    const name = splitName(r.trainee_name);
    if (!name) return null;
    const grade = d.grade || {};
    const res = await reportGradedCall(this.env, {
      first: name.first, last: name.last, batch: r.batch || '', username: r.trainee_id, kind: 'message',
      call: {
        id: r.id, program: msgProgramOk(d.program) || 'FT', line: lineOfThread(threadById(r.thread_id)), lesson: null, title: r.title,
        score: Math.round(r.score), verdict: String(grade.verdict || grade.summary || '').slice(0, 400),
        secs: Math.round(Math.max(0, (r.ended_at || now()) - r.created_at) / 1000), voice: '', at: new Date(now()).toISOString()
      }
    });
    const row = this.msgRow(id);
    if (row) { row.data.reported = { at: now(), score: r.score, ok: !!res.ok, error: res.ok ? '' : res.code || '' }; this.msgSave(row); }
    return res;
  }
  // The threads a page lists: a trainee's own, or every trainee's for a trainer.
  listMsgThreads(f) {
    f = f || {};
    const where = [], args = [];
    if (f.traineeId) { where.push('trainee_id = ?'); args.push(f.traineeId); }
    if (f.status) { where.push('status = ?'); args.push(String(f.status)); }
    const rows = this.sql.exec(`SELECT * FROM msgs ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC LIMIT ?`,
      ...args, Math.min(200, Math.max(1, Number(f.limit) || 60))).toArray();
    return rows.map((r) => { r.data = JSON.parse(r.data || '{}'); return this.msgBrief(r); });
  }

  logUsage(who, kind) { this.sql.exec('INSERT INTO usage (who, kind, at) VALUES (?, ?, ?)', who, kind, now()); if (Math.random() < 0.02) this.sql.exec('DELETE FROM usage WHERE at < ?', now() - 7 * 86400000); }
  countUsage(who, kind, sinceMs) { return this.sql.exec('SELECT COUNT(*) AS n FROM usage WHERE who = ? AND kind = ? AND at > ?', who, kind, now() - sinceMs).toArray()[0].n; }

  stats() {
    const q = (x, ...a) => this.sql.exec(x, ...a).toArray()[0];
    return {
      trainees: q('SELECT COUNT(*) AS n FROM trainees WHERE archived = 0').n,
      online: new Set(this.ctx.getWebSockets('r:t').filter((w) => w.readyState === OPEN).map((w) => this.att(w).id)).size,
      aiNow: q(`SELECT COUNT(*) AS n FROM calls WHERE status = 'live' AND mode = 'ai'`).n,
      calls: q(`SELECT COUNT(*) AS n FROM calls WHERE status = 'ended' AND mode = 'ai'`).n,
      threads: q(`SELECT COUNT(*) AS n FROM msgs WHERE status = 'ended'`).n
    };
  }
}
