/* =========================================================
   The trainee's phone: ☎ Console

   Every call on RING CIRCLE is an AI call. On the main screen it is the
   phone and nothing else; the panes a call needs (🔎 Case lookup, 📝 the
   note, 📇 the directory, 📘 the rules) come up beside it while the call
   is on, and ☎ Switchboard folds the board out of the phone's own key.
     • the AI callers a trainer sends ring this phone (✋ Ask for a call
       tells the trainers you're ready for one);
     • the trainee's own practice calls with an AI caller (Gemini Live, or
       typed), picked on 🎭 the Scenario Picker, or rung straight away by
       a graded Call Sim link from the Portal.
   The AI scores each call once the note is in.
   A trainer's own practice call runs on 🎧 Try practice (🛡 Admin).
   App.p is the call on this phone: { mode: 'ai', status: waiting ·
   ringing · connecting · live · ended, caller ID, timings, hold, mute,
   transfer, note … }.
   ========================================================= */
(function () {
  'use strict';
  const { esc } = U;
  const T = window.Trainee = {};
  const active = (p) => p && ['ringing', 'calling', 'connecting', 'live'].includes(p.status);
  /* A trainee's ☎ Console draws every call they take — an AI caller a trainer sent, and their own practice
     calls. A trainer's own practice call is drawn on 🎧 Try practice, where they start it. */
  const onPage = () => (App.trainer() ? App.at('practice') : App.at('phone'));
  // 'ai' while a practice call the person started themselves is on the phone; 'desk' is the phone waiting for a trainer's AI caller.
  const modeOf = () => (App.trainer() || (App.p && !App.p.assigned) ? 'ai' : 'desk');


  /* =========================================================
     Switchboard messages
     ========================================================= */
  T.onUp = function () {
    App.board.send({ t: 'status', status: App.status });
    if (App.hand) App.board.send({ t: 'hand', up: true });
    if (!(App.p && active(App.p))) renderAll();
  };

  T.onPresence = function () {
    const el = U.$('#trOnline');
    if (el) el.innerHTML = trainerLine();
    renderSide();
  };
  const trainerLine = () => App.trainersOnline ? `🎓 ${App.trainersOnline} trainer${App.trainersOnline > 1 ? 's' : ''} online` : 'No trainer online';

  T.onBoard = function (m) {
    const p = App.p;
    switch (m.t) {
      case 'ai-incoming': return aiIncoming(m);
      case 'ai-stop': if (p && p.callId === m.callId && active(p)) { endAi('caller', 'stopped', 'Your trainer ended the call'); U.toast('Your trainer ended the AI call.'); } return;
      case 'taken': if (p && p.assigned && p.callId === m.callId && p.status === 'ringing') { clearTimeout(p.ringTimer); stopAlerts(); App.p = null; U.toast('Answered on another tab.'); renderAll(); } return;
      case 'graded': if (p && p.callId === m.callId && p.wake) p.wake(); return;
    }
  };

  /* 🤖 An AI caller a trainer sent: it rings My phone like any call. On answer, this page runs the conversation (as on
     🎧 Practice: the AI plays the caller), streams the transcript to the trainer, and the AI reviews it when the note is in. */
  function aiIncoming(m) {
    if (App.p && active(App.p)) { App.board.send({ t: 'ai-decline', callId: m.callId, reason: 'busy' }); U.toast(`Your trainer sent an AI caller (${m.lineLabel}). Finish this call to take the next one.`, 'error'); return; }
    const p = App.p = { mode: 'ai', assigned: { trainer: m.trainer }, graded: !!m.graded, status: 'ringing', ringAt: Date.now(), callId: m.callId, scenario: m.scenario, surprise: true,
      line: m.line, lineLabel: m.lineLabel, lineNumber: m.lineNumber, callerId: m.callerId || { name: 'WIRELESS CALLER', number: '' }, track: m.scenario.track, hideCases: m.scenario.hideCases || [],
      note: {}, lines: [], muted: false, held: false, rec: App.cfg.features.recordings, metrics: { holds: [], transfers: [] } };
    App.hand = false;
    Sounds.ring();
    App.notify('📞 Incoming call', `${m.lineLabel}: ${p.callerId.name} ${p.callerId.number}`);
    App.flashTitle(true, '📞 Incoming call…');
    // Rings out like a real call: a missed call after 45 seconds.
    p.ringTimer = setTimeout(() => { if (App.p === p && p.status === 'ringing') { stopAlerts(); App.board.send({ t: 'ai-decline', callId: p.callId, reason: 'no-answer' }); App.p = null; U.toast(`Missed call from ${p.callerId.name}.`); renderAll(); App.onCallBar(); } }, 45000);
    if (App.route.name !== 'phone') App.nav('#/phone'); else renderAll();
    App.onCallBar();
  }
  // The transcript, line by line, to the trainer following an AI call they sent (a few updates a second at most).
  function aiLine(p, who, text, id) {
    if (!p.assigned) return;
    p.outLines = p.outLines || {}; p.outLines[id] = { who, text };
    if (p.lineTimer) return;
    p.lineTimer = setTimeout(() => { p.lineTimer = null; const o = p.outLines; p.outLines = {}; Object.entries(o).forEach(([k, v]) => App.board.send({ t: 'ai-line', callId: p.callId, id: k, who: v.who, text: v.text })); }, 400);
  }
  function stopAlerts() { Sounds.stop(); App.flashTitle(false); App.clearNotify(); }

  /* ---------- the call's keys ---------- */
  function answer() {
    const p = App.p;
    if (!p || p.status !== 'ringing') return;
    return answerAi();
  }
  function decline() {
    const p = App.p; if (!p || p.status !== 'ringing') return;
    stopAlerts();
    if (p.assigned) { clearTimeout(p.ringTimer); App.board.send({ t: 'ai-decline', callId: p.callId, reason: 'declined' }); App.p = null; renderAll(); App.onCallBar(); return; }
    endAi('trainee', 'declined');
  }

  function toggleHold() {
    const p = App.p; if (!p || p.status !== 'live') return;
    const on = !p.held;
    p.held = on;
    if (on) p.holdAt = Date.now();
    AiCall.hold(on);
    const hs = p.metrics.holds;
    if (on) hs.push({ start: Date.now() }); else if (hs.length && !hs[hs.length - 1].end) hs[hs.length - 1].end = Date.now();
    renderDevice();
  }
  function toggleMute() {
    const p = App.p; if (!p || p.status !== 'live') return;
    p.muted = !p.muted;
    AiCall.mute(p.muted);
    renderDevice();
  }
  // ↪ Transfer with no call on: the trainee looks through the extensions, and the phone says what would happen.
  function previewTransfer(ext) {
    const d = App.dirEntry(ext); if (!d) return;
    U.toast(`↪ On a call this rings ${d.name} (ext ${ext}): tell the caller, Hold, then Transfer. The caller hears hold music while it rings.`);
  }
  // ↪ To a firm extension: the caller holds while it rings; it connects (the call ends, transferred) or nobody picks up.
  async function doTransfer(ext, kind, dept) {
    const p = App.p; if (!p || p.status !== 'live') return;
    const d = App.dirEntry(ext); if (!d) return;
    if (p.transfer && p.transfer.state === 'ringing') return U.toast('A transfer is already ringing.', 'error');
    if (!p.held) toggleHold();
    p.transfer = { to: d.name, ext, state: 'ringing' };
    renderDevice();
    const res = await AiCall.transfer(d.name, !(p.scenario.unavailable || []).includes(ext));
    if (App.p !== p || p.status !== 'live') return;
    p.metrics.transfers.push({ to: d.name, ext, result: res, dept: d.dept || '', pickDept: dept || '' });
    if (res === 'connected') return endAi('trainee', 'transferred', `Transferred to ${d.name} (ext ${ext})`);
    // nobody picked up: back to the caller (the AI hears it)
    const hs = p.metrics.holds; if (hs.length && !hs[hs.length - 1].end) hs[hs.length - 1].end = Date.now();
    p.held = false; p.transfer.state = 'no-answer';
    renderDevice();
  }

  /* ↪ The transfer picker: the firm's extensions, by department. With no call on, it's a look at who's where. */
  function pickTransfer() {
    const p = App.p, live = !!(p && p.status === 'live');
    const f = App.cfg.firm;
    /* 🏢 The firm's extensions by department: the trainee picks the department the caller needs first, then the person
       (which department they chose is on the call's record and graded with the transfer). */
    const depts = f.departments || [];
    const deptSel = depts.length ? `<div class="tx-dept"><label for="txDept"><b>🏢 Department</b></label><select class="input" id="txDept"><option value="">Choose the department the caller needs…</option>${depts.map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join('')}</select><span class="small muted" id="txDeptWhat"></span></div>` : '';
    const firm = `<h4 style="margin:14px 0 6px">📇 Firm extensions</h4>${deptSel}<div id="txDeptEmpty" class="empty small${depts.length ? '' : ' hidden'}">Choose a department to see who to transfer to.</div>${f.directory.map((d) => `<div class="dir-row${depts.length ? ' hidden' : ''}" data-dept="${esc(d.dept || '')}"><span class="ext">${esc(d.ext)}</span><div style="flex:1"><b>${esc(d.name)}</b><div class="small muted">${esc(d.role)}</div></div>${live ? `<button class="btn btn-sm" data-tx="cold" data-ext="${esc(d.ext)}" title="Send the caller through">↪ Transfer</button>` : `<button class="btn btn-sm" data-tx="look" data-ext="${esc(d.ext)}">↪ Transfer</button>`}</div>`).join('')}`;
    const m = App.modal({ deck: true, title: '↪ Transfer the call',
      body: `<p class="small muted">The caller holds while the extension rings. Tell the caller before you transfer them.</p>${firm}` });
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tx]'); if (!b || b.disabled) return;
      m.close();
      if (b.dataset.tx === 'look') return previewTransfer(b.dataset.ext);
      doTransfer(b.dataset.ext, b.dataset.tx, (U.$('#txDept', m.el) || {}).value || '');
    });
    const sel = U.$('#txDept', m.el);
    if (sel) sel.addEventListener('change', () => {
      const v = sel.value, x = depts.find((y) => y.id === v);
      U.$$('.dir-row[data-dept]', m.el).forEach((row) => row.classList.toggle('hidden', !v || row.dataset.dept !== v));
      U.$('#txDeptEmpty', m.el).classList.toggle('hidden', !!v);
      U.$('#txDeptWhat', m.el).textContent = x ? x.handles.charAt(0).toUpperCase() + x.handles.slice(1) + '.' : '';
    });
  }

  function hangup() {
    const p = App.p; if (!p || !active(p)) return;
    return endAi('trainee', 'hangup');
  }

  /* ---------- the note ---------- */
  const pushNote = U.debounce(() => {
    const p = App.p; if (!p || p.submitted) return;
    if (p.callId) API.post('/api/call/update', { id: p.callId, note: p.note }).catch(() => {});
  }, 700);

  async function submitNote() {
    const p = App.p; if (!p || p.status !== 'ended' || p.submitted) return;
    const btn = U.$('#submitNote'); if (btn) { btn.disabled = true; btn.textContent = 'Submitting…'; }
    try {
      await API.post('/api/call/update', { id: p.callId, note: p.note, submit: true });
      p.submitted = true;
      U.toast('Note submitted.', 'ok');
      renderWork();
      gradeAi(p);
    } catch (e) { U.toast(e.message, 'error'); if (btn) { btn.disabled = false; btn.textContent = 'Submit my note'; } }
  }

  /* =========================================================
     Practice with an AI caller
     ========================================================= */
  // The line a Call Sim link asks for: ?track= (reception, calendar, intake), or the line's name
  // from a course's link (?line=Reception Mock Calls) or an older ?flow= (calendaring → calendar).
  function linkTrack(link) {
    const t = String(link.track || '').toLowerCase(), l = String(link.line || '').toLowerCase();
    if (App.cfg.tracks[t]) return t;
    if (/claims mock calls/.test(l)) return 'claims';
    if (t === 'calendaring' || /calendar/.test(l)) return 'calendar';
    if (t === 'intake' || /intake/.test(l)) return 'intake';
    if (t === 'reception' || /reception|front desk/.test(l)) return 'reception';
    return '';
  }

  async function startAi(scenarioId, opts) {
    if (App.p && active(App.p)) return U.toast('Finish the call you are on first.', 'error');
    let r;
    // program and graded: the Call Sim link the trainee came in on (App.callLink), so the Portal's
    // course counts the call on the right line (src/portal.js reportGradedCall).
    try { r = await API.post('/api/ai/start', { scenarioId, voice: (opts && opts.voice) || '', program: App.callLink.program, graded: !!(opts && opts.graded) }); } catch (e) { return U.toast(e.message, 'error'); }
    const s = r.scenario;
    const line = App.cfg.lines[s.line];
    App.p = { mode: 'ai', status: 'waiting', callId: r.callId, scenario: s, surprise: !!opts.surprise, typed: !!opts.typed, showTranscript: !!opts.transcript,
      line: s.line, lineLabel: line.label, lineNumber: line.number, callerId: s.callerId || { name: 'WIRELESS CALLER', number: '' }, track: s.track, hideCases: s.hideCases || [],
      graded: !!(opts && opts.graded),
      note: {}, lines: [], muted: false, held: false, rec: App.cfg.features.recordings, metrics: { holds: [], transfers: [] } };
    if (App.trainer()) { if (App.at('practice')) App.views.practice.render(); else location.hash = '#/admin/practice'; }
    else if (App.route.name === 'phone') renderAll();
    else location.hash = '#/phone';
    const p = App.p;
    setTimeout(() => {
      if (App.p !== p || p.status !== 'waiting') return;
      p.status = 'ringing'; p.ringAt = Date.now();
      Sounds.ring(); App.flashTitle(true, '📞 Incoming call…');
      renderAll();
    }, 1500 + Math.random() * 2500);
  }

  async function answerAi() {
    const p = App.p;
    stopAlerts();
    if (p.assigned) { clearTimeout(p.ringTimer); App.board.send({ t: 'ai-answer', callId: p.callId }); }
    p.status = 'connecting'; p.answeredAt = Date.now(); p.metrics.ringMs = p.answeredAt - p.ringAt;
    if (!p.note.when) p.note.when = U.stamp();
    renderAll();
    p.voice = await AiCall.start({
      callId: p.callId, forceText: p.typed, readAloud: true,
      onState: (st) => {
        if (App.p !== p) return;
        if (st === 'live' && p.status === 'connecting') { p.status = 'live'; p.answeredAt = Date.now(); renderAll(); }
        if (st === 'ended' && p.status !== 'ended') endAi('caller', 'limit');
      },
      onLine: (who, text, id) => { if (App.p !== p) return; const x = p.lines.find((l) => l.id === id); if (x) x.text = text; else p.lines.push({ id, who, text }); drawLine(who, text, id); aiLine(p, who, text, id); },
      onError: (msg) => U.toast(msg, 'error'),
      onNotice: (msg) => { p.notice = msg; renderDevice(); },
      onBusy: (b) => { const el = U.$('#typeBusy'); if (el) el.classList.toggle('hidden', !b); }
    });
    if (App.p === p && p.voice === 'text') { p.showTranscript = true; renderAll(); }
  }

  async function endAi(by, reason, note) {
    const p = App.p; if (!p || p.status === 'ended') return;
    stopAlerts();
    const wasRinging = p.status === 'ringing' || p.status === 'waiting';
    const res = await AiCall.stop(true);
    VoIP.Mic.close();
    p.status = 'ended'; p.endedAt = Date.now();
    if (!p.answeredAt || wasRinging) p.answeredAt = p.endedAt;
    const hs = p.metrics.holds; if (hs.length && !hs[hs.length - 1].end) hs[hs.length - 1].end = p.endedAt;
    p.held = false; p.muted = false;
    p.endNote = note || (reason === 'declined' ? 'You declined the call' : by === 'caller' ? 'The call reached its time limit' : 'You hung up');
    const transcript = (res && res.transcript) || p.lines.map((l) => ({ who: l.who, text: l.text }));
    p.metrics.talkMs = p.endedAt - p.answeredAt; p.metrics.endedBy = by; p.metrics.endReason = reason; p.metrics.voice = (res && res.mode) || p.voice || 'voice';
    Sounds.endTone();
    renderAll();
    try { await API.post('/api/call/update', { id: p.callId, transcript, metrics: p.metrics, note: p.note, end: true }); } catch (e) { U.toast(e.message, 'error'); }
    // The recording (to play back and download) and its copy for the AI grader (8 kHz WAV, dead air measured).
    if (res && res.recording && res.recording.blob.size > 2000 && App.cfg.features.recordings) {
      p.audioUp = (async () => {
        await API.postBlob(`/api/recording/put?id=${encodeURIComponent(p.callId)}&dur=${p.metrics.talkMs}`, res.recording.blob, res.recording.type);
        await VoIP.uploadForGrading(p.callId, res.recording.blob);
      })().catch(() => {});
    }
  }

  // Submitting the note sends the call to the AI grader (the same Mock Calls Metrics as graded calls); this waits for the scorecard.
  async function gradeAi(p, again) {
    p.grading = true; p.gradeError = null; renderWork();
    try {
      if (again) await API.post('/api/ai/autograde', { id: p.callId });
      if (p.audioUp) await p.audioUp;
      const until = Date.now() + 5 * 60000;
      while (App.p === p && Date.now() < until) {
        const c = (await API.post('/api/call', { id: p.callId })).call;
        if (c.ai) { p.grade = c.ai; p.score = c.score; break; }
        const ag = c.autograde || {};
        if (ag.state === 'failed' || ag.state === 'off') throw new Error(ag.error || 'The AI couldn\'t grade this call.');
        await new Promise((res) => { p.wake = res; setTimeout(res, 3000); });
      }
      if (!p.grade && App.p === p) throw new Error('Grading is taking longer than usual: your scorecard will be in My calls when it\'s ready.');
    } catch (e) { p.gradeError = e.message; }
    p.grading = false;
    if (App.p === p) renderWork();
  }

  function sendTyped() {
    const inp = U.$('#typeIn'); if (!inp) return;
    const v = inp.value.trim(); if (!v || AiCall.busy()) return;
    inp.value = '';
    AiCall.say(v);
  }

  function drawLine(who, text, id) {
    const box = U.$('#trLines'); if (!box) return;
    let el = box.querySelector(`[data-line="${id}"]`);
    if (!el) { el = document.createElement('div'); el.className = 'tl ' + who; el.dataset.line = id; box.appendChild(el); }
    el.innerHTML = `<b>${who === 'caller' ? 'Caller' : 'You'}</b>${esc(text)}`;
    box.scrollTop = box.scrollHeight;
  }

  /* =========================================================
     Rendering
     ========================================================= */
  function renderAll() { if (!onPage()) { App.onCallBar(); return; } renderDevice(); renderSide(); renderWork(); App.onCallBar(); }

  /* ---------- ☎ the switchboard, joined to the phone ----------
     As much of the board as a trainee needs: their own line, the trainers who are on, and the rest of their
     batch. The RING CIRCLE mark over the board, in the same dark case as the phone and joined to it with
     nothing between them, so the two read as one piece of equipment. It folds away to a thin rail (the
     phone and the workspace take the room back). */
  const FOLD = 'tside';
  function renderSide() {
    const el = U.$('#tside'); if (!el) return;
    const wrap = el.parentElement;
    const folded = App.folded(FOLD);
    if (wrap) wrap.classList.toggle('side-folded', folded);
    if (folded) { el.innerHTML = App.railHTML(FOLD, 'Switchboard', '☎'); fitBoard(); return; }
    const peers = (App.peers || []).slice().sort((a, b) => (a.me ? -1 : b.me ? 1 : 0) || (b.hand - a.hand) || a.name.localeCompare(b.name));
    const desks = App.desks || [];
    const mine = peers.find((x) => x.me);
    const batch = (mine && mine.batch) || (App.me && App.me.batch) || '';
    el.innerHTML = `<div class="side-brand" role="img" aria-label="Virtual Circle RING CIRCLE">${App.markSVG}<div class="sb-word">RING <em>CIRCLE</em></div>
        <div class="sb-sub">The Virtual Circle · Switchboard</div></div><div class="card roster" id="troster">
      <div class="card-head"><h3>☎ Switchboard</h3><span class="spacer"></span><span class="badge green">${peers.length || 1} online</span>${App.foldKey(FOLD, 'the switchboard')}</div>
      <div class="my-line">
        <div class="small muted">My line</div>
        <div class="nm">${esc((App.me && App.me.name) || 'Me')}</div>
        <div class="bt">${esc(batch || 'No batch')} · ${App.status === 'away' ? 'away' : 'available'}${App.hand ? ' · ✋ asked for a call' : ''}</div>
      </div>
      <div class="side-h small muted">${desks.length ? 'Trainers on' : 'No trainer online'}</div>
      ${desks.map((d) => `<div class="tr" style="cursor:default"><span class="led available"></span>
        <div style="flex:1;min-width:0"><div class="nm">🎓 ${esc(d.name)}</div><div class="bt">can send you an AI caller</div></div></div>`).join('')}
      <div class="side-h small muted">${esc(batch ? batch : 'All batches')}</div>
      ${peers.map((x) => `<div class="tr ${x.me ? 'sel' : ''}" style="cursor:default"><span class="led ${x.call ? 'ringing' : x.status}"></span>
        <div style="flex:1;min-width:0"><div class="nm">${esc(x.name)}${x.me ? ' <span class="badge">you</span>' : ''} ${x.hand ? '<span class="hand-wave" title="Asked for a mock call">✋</span>' : ''}</div>
        <div class="bt">${x.call ? 'on a call' : x.status === 'available' ? 'available' : 'away'}</div></div></div>`).join('') || '<div class="empty small">Nobody else is online.</div>'}
      <p class="small muted" style="margin:10px 0 0">Your trainer sends AI callers to this phone. ✋ Ask for a call tells them you're ready for one; 🎭 Practice rings one up yourself.</p></div>`;
    fitBoard();
  }

  /* The board and the phone are one piece, so they end on the same line: whichever is shorter is
     stretched to the other. Measured once it would go stale the moment anything reflowed either of
     them, so it follows them. */
  let deckWatch = null, fitting = false;
  const spkKey = () => `<button type="button" class="dev-link" data-act="speaker" aria-pressed="${VoIP.Speaker.on}" title="🔊 Speaker: ${VoIP.Speaker.on ? 'on: the call plays on the speakers. Press to go back to the headset' : 'off: the call plays in the headset. Press to put it on the speakers'} (choose them in 🎧 Audio check)">${VoIP.Speaker.on ? '🔊 Speaker on' : '🔈 Speaker'}</button>`;

  function fitBoard() {
    const card = U.$('#troster'), dev = U.$('#device'), brand = U.$('#tside .side-brand');
    if (!card || !dev || fitting) return;
    fitting = true;
    try {
      card.style.minHeight = ''; dev.style.minHeight = '';
      if (window.innerWidth <= 1060) return;
      const phone = dev.getBoundingClientRect().height;
      /* The board rides along as the page scrolls, so it can only grow as tall as the window. A phone
         can be taller than that: then neither stays put, and the pair scrolls
         together rather than ending on different lines. */
      const grid = dev.parentElement;
      if (grid) grid.classList.toggle('tall-phone', phone > window.innerHeight - 96);
      const brandH = brand ? brand.getBoundingClientRect().height : 0;
      const board = card.getBoundingClientRect().height + brandH;
      if (board > phone + 1) dev.style.minHeight = Math.round(board) + 'px';
      else if (phone > board + 1) card.style.minHeight = Math.round(phone - brandH) + 'px';
    } finally { fitting = false; }
    if (!window.ResizeObserver) return;
    if (deckWatch) deckWatch.disconnect();
    deckWatch = new ResizeObserver(() => { if (!fitting) fitBoard(); });
    deckWatch.observe(dev);
    if (brand) deckWatch.observe(brand);
    deckWatch.observe(card);
  }
  window.addEventListener('resize', () => { if (App.at('phone')) fitBoard(); });

  T.renderAll = renderAll;

  // The screen's foot: the lines that ring this phone, and on a call the one the caller came in on.
  function lineCid(p, mode) {
    if (mode === 'ai') return p ? '🎧 <b>AI caller</b> · practice' : '🎧 <b>Practice phone</b> · an AI caller rings it';
    const f = App.cfg.firm;
    if (p && p.lineLabel) return `Came in on <b>${esc(p.lineLabel)}${p.lineNumber ? ' ' + esc(p.lineNumber) : ''}</b>`;
    return `Takes calls on <b>Main ${esc(f.mainLine)}</b> · <b>Intake ${esc(f.intakeLine)}</b>`;
  }

  function idleInfo(mode) {
    if (mode === 'ai') {
      const p = App.p;
      if (p && p.status === 'waiting') return { state: 'Practice', title: 'Waiting for the call…', sub: 'Your phone will ring in a moment.' };
      return { state: 'Practice', title: 'Pick a practice call', sub: 'An AI caller will ring this phone.' };
    }
    return App.status === 'away' ? { state: 'Away', title: 'Away', sub: 'Your trainer sees you as away.' }
      : { state: 'Ready', title: 'Waiting for a call', sub: App.hand ? '✋ Your trainer can see you asked for a mock call.' : 'An AI caller rings this phone when your trainer sends one.' };
  }

  // A trainee's Console shows every call; 🎧 Try practice shows the trainer's own practice call.
  function shown() {
    const p = App.p; if (!p) return null;
    return App.trainer() ? (!p.assigned ? p : null) : p;
  }
  function renderDevice() {
    const el = U.$('#device'); if (!el) return;
    const mode = modeOf();
    const p = shown();
    const status = p ? (p.status === 'waiting' ? 'idle' : p.status) : 'idle';
    const led = !App.connected && mode === 'desk' ? 'offline' : status === 'ringing' ? 'ringing' : ['connecting', 'live'].includes(status) ? 'live' : mode === 'desk' ? App.status : 'available';
    const lineKeys = mode === 'desk'
      ? `<div class="line-keys two" role="group" aria-label="My line"><button class="${App.status === 'available' ? 'on' : ''}" data-act="available" aria-pressed="${App.status === 'available'}" title="Ready for a call: your trainer sees you as available">● Available</button><button class="${App.status === 'away' ? 'on' : ''}" data-act="away" aria-pressed="${App.status === 'away'}" title="Stepped out: your trainer sees you as away">◌ Away</button></div>`
      : '';
    const idleKeys = mode === 'desk'
      ? `<div class="dev-keys three idle-keys" role="group" aria-label="This phone">
           <button class="key hand ${App.hand ? 'on' : ''}" data-act="hand" title="Tell the trainers you're ready for an AI caller"><span class="ic">✋</span>${App.hand ? 'Asked' : 'Ask for a call'}</button>
           <button class="key" data-act="notify" title="Let the browser alert you when a call rings, even on another tab"><span class="ic">🔔</span>Alert me</button>
           <a class="key" href="#/logs/scenarios" style="text-decoration:none" title="Pick a practice call on 🗂 Call Logs & Scenario Picker; the AI caller rings this phone"><span class="ic">🎭</span>Practice</a>
         </div>
         <div class="dev-keys three idle-keys" role="group" aria-label="On the call">
           <button class="key mute" disabled title="Turn your microphone off while you check something (once a call is connected)"><span class="ic">🎙</span>Mute</button>
           <button class="key" disabled title="Ask the caller first, then put them on hold: they hear hold music until you resume (once a call is connected)"><span class="ic">⏸</span>Hold</button>
           <button class="key" data-act="transfer" title="The firm's extensions, by department. Open the list now, transfer once a call is connected"><span class="ic">↪</span>Transfer</button>
         </div>
         <p class="dev-hint">Every call here is an AI caller. On a call: ask to hold, Hold, then Transfer — as at the real front desk.</p>`
      : '';
    let msg = '';
    if (p && p.transfer && p.status === 'live') {
      const tx = p.transfer;
      const where = `<b>${esc(tx.to)}</b>${tx.ext ? ` (ext ${esc(tx.ext)})` : ''}`;
      msg = tx.state === 'ringing' ? `<div class="dev-msg transfer">↪ Transferring to ${where}… The caller hears hold music.</div>`
        : `<div class="dev-msg transfer">📵 No answer at ext ${esc(tx.ext)} (${esc(tx.to)}). You are back with the caller.</div>`;
    }
    else if (p && p.notice && p.status === 'live') msg = `<div class="dev-msg">${esc(p.notice)}</div>`;
    else if (p && p.rec && p.status === 'ringing') msg = `<div class="dev-msg">● This call will be recorded for your review.</div>`;
    const head = mode === 'desk'
      ? `<span class="led ${led}"></span><b>My phone</b><span class="spacer"></span><span id="trOnline">${trainerLine()}</span>`
      : `<span class="led ${led}"></span><b>Practice phone</b><span class="spacer"></span><span>AI caller</span>`;
    const shownCall = p && p.status !== 'waiting' ? p : null;
    el.innerHTML = `<div class="dev-head">${head}</div>
      ${App.lcdHTML(shownCall, idleInfo(mode), lineCid(shownCall, mode))}
      ${msg}
      ${shownCall ? '' : lineKeys}
      ${App.keysHTML(shownCall, idleKeys)}
      <div class="dev-foot"><span title="Call volume">🔉</span><input type="range" min="0" max="1" step="0.05" value="${App.volume}" data-act="volume" aria-label="Call volume">${spkKey()}${!App.connected && mode === 'desk' ? '<span>Offline</span>' : `<button type="button" class="dev-link" data-act="miccheck">🎧 Audio check</button>`}</div>`;
  }

  // What comes up beside the phone: how a call goes while it's idle, and the panes a call needs once one is on.
  function renderWork() {
    const el = U.$('#work'); if (!el) return;
    const grid = U.$('#phoneGrid');
    const mode = modeOf();
    const p = shown();
    /* ☎ The Console is the switchboard and the phone and nothing else: the panes a call needs come up
       when a call does, and the trainee's own screens are a tab away. */
    const solo = !p && grid && grid.classList.contains('with-side');
    if (grid) grid.classList.toggle('solo', !!solo);
    if (solo) { el.innerHTML = ''; syncCms(); fitBoard(); return; }
    if (!p || p.status === 'waiting') {
      syncCms();
      if (mode === 'ai' && p) { el.innerHTML = briefHTML(p); return; }
      el.innerHTML = welcomeHTML();
      loadRecent();
      return;
    }
    const track = p.track;
    const ended = p.status === 'ended';
    const tabs = [['note', '📝 Note'], ['lookup', p.cmsOpen ? '🔎 Case lookup · 🗂 CASEVINE' : '🔎 Case lookup'], ['dir', '📇 Directory'], ['rules', '📘 Rules']];
    if (p.showTranscript || ended) tabs.splice(1, 0, ['tr', p.voice === 'text' ? '💬 Conversation' : '💬 Transcript']);
    // A typed call opens on the conversation; a call a trainer sent opens on the case file, as at the real front desk.
    const start = p.voice === 'text' && !ended ? 'tr' : 'note';
    // The pane the trainee last opened stays open: the screen redraws often during a call.
    const first = p.tab && tabs.some(([k]) => k === p.tab) ? p.tab : start;
    let wrap = '';
    if (ended) {
      if (p.submitted) wrap = gradeHTML(p);
    } else if (p.status === 'ringing') {
      wrap = `<div class="note-box" style="margin-bottom:14px">📞 <b>Answer within 3 rings.</b> Greet with the firm name and your name. ${!p.surprise ? `<br><span class="small muted">${esc(p.scenario.facts || '')}</span>` : ''}</div>`;
    }
    const trPane = `<div class="pane" data-pane="tr">
        ${p.voice === 'text' && !ended ? '<p class="small muted">This call is typed: write what you would say, and press Enter.</p>' : '<p class="small muted">What the phone heard (transcribed as you talk; names and numbers may be slightly off).</p>'}
        <div class="transcript" id="trLines">${p.lines.map((l) => `<div class="tl ${l.who}" data-line="${esc(l.id)}"><b>${l.who === 'caller' ? 'Caller' : 'You'}</b>${esc(l.text)}</div>`).join('')}</div>
        ${p.voice === 'text' && !ended ? `<div class="row" style="margin-top:10px"><input class="input" id="typeIn" placeholder="Type what you say…" style="flex:1" autocomplete="off"><button class="btn btn-primary" data-act="send">Send</button><span id="typeBusy" class="small muted hidden">Caller is typing…</span></div>` : ''}
      </div>`;
    // The call is over and the note isn't in: Submit my note at the end of the tab row.
    const submit = ended && !p.submitted ? `<span class="spacer"></span><button type="button" class="btn btn-orange btn-sm" id="submitNote" data-act="submit" title="The AI scores the call when you submit">Submit my note</button>` : '';

    el.innerHTML = `${wrap}<div class="work-tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === first ? 'on' : ''}"${k === 'lookup' && p.cmsOpen ? ` title="${p.lkOpen ? 'Click to fold the search away' : 'Click to search the case files'}"` : ''}>${l}${k === 'lookup' && p.cmsOpen ? ` <span class="lk-caret">${p.lkOpen ? '▲' : '▼'}</span>` : ''}</button>`).join('')}${submit}</div>
      <div class="pane ${first === 'note' ? 'on' : ''}" data-pane="note">${p.cmsOpen || p.status === 'ringing' ? '' : `<div class="lk-cms note-cms"><button type="button" class="btn btn-sm btn-primary" data-act="cmsnote" title="CASEVINE under your note, signed in as you: keep writing the note while you work the file">🗂 Open CASEVINE</button><span class="small muted">Your note stays here, CASEVINE opens under it.</span></div>`}${App.noteFormHTML(track, p.note, p.submitted, { bare: true })}</div>
      ${trPane.replace('class="pane"', `class="pane ${first === 'tr' ? 'on' : ''}"`)}
      <div class="pane ${first === 'lookup' ? 'on' : ''} ${p.cmsOpen && !p.lkOpen ? 'lk-folded' : ''}" data-pane="lookup">${p.cmsOpen && !p.lkOpen
        ? ''
        : `${p.cmsOpen ? '' : `<div class="lk-cms"><button type="button" class="btn btn-sm btn-primary" data-act="cmsopen" title="CASEVINE beside the call, signed in as you">🗂 Open CASEVINE</button></div>`}${App.lookupHTML(p)}${p.cmsOpen ? '<div class="row" style="margin-top:8px"><button type="button" class="btn btn-sm" data-act="lkopen">▲ Fold the search</button></div>' : ''}`}</div>
      <div class="pane" data-pane="dir">${App.directoryHTML(p.status === 'live')}</div>
      <div class="pane" data-pane="rules">${App.rulesHTML(track)}</div>`;
    App.bindLookup(el, { hide: p.hideCases, live: !ended && p.status !== 'waiting',
      // 🔎 the file the trainee worked from goes on the call's record (graded: was it the right one?)
      onPick: (id) => { p.caseId = id; if (!App.trainer()) App.board.send({ t: 'case', callId: p.callId, caseId: id }); },
      onOpen: (id) => openCmsSplit(id) });
    const box = U.$('#trLines', el); if (box) box.scrollTop = box.scrollHeight;
    syncCms();
  }

  /* 🗂 CASEVINE beside the call: CASEVINE in a frame under the workspace tabs, signed in as the trainee
     (the same Portal ticket 🔎 Case lookup's "Open in CASEVINE" uses; CASEVINE keeps its session in a frame, see its
     functions/_utils.js). The frame is made once and kept: the workspace redraws often during a call, and a frame
     that's redrawn reloads, so it lives beside #work (not in it) and is only shown or hidden. */
  // CASEVINE shows under 🔎 Case lookup and under 📝 Note once it's opened (the note and the file side by side:
  // the trainee writes their first notes, then works the file in CASEVINE with the note still in sight).
  // On 📇 Directory and 📘 Rules it's kept, hidden.
  const cmsTabOn = () => { const p = shown(); return !!(p && p.status !== 'waiting' && p.cmsOpen && U.$('#work [data-pane="lookup"].on, #work [data-pane="note"].on')); };
  function syncCms() {
    const box = U.$('#cmsSplit'); if (!box) return;
    const on = cmsTabOn(), p = shown();
    box.classList.toggle('hidden', !on);
    if (on && !box.dataset.loaded) loadCms(p.cmsCase || p.caseId || '', true);
  }

  // Open CASEVINE under Case lookup (the search folds to one bar), on a case file when one is given.
  function openCmsSplit(caseId, tab) {
    const p = shown(), box = U.$('#cmsSplit'), w = U.$('#work');
    if (!box || !w || !p) { App.openCase(caseId); return; }
    p.cmsOpen = true; p.lkOpen = false; p.tab = tab || 'lookup';
    // 💻 A laptop: the switchboard folds away the first time CASEVINE opens, so CASEVINE has the room (« brings it back).
    if (window.innerWidth < 1500 && !T.autoFolded && !App.folded('tside')) { T.autoFolded = true; App.folded('tside', true); renderSide(); }
    if (caseId) p.cmsCase = caseId;   // the file asked for, not the one picked for the note
    const reload = box.dataset.loaded && caseId && box.dataset.case !== caseId;
    renderWork();   // syncCms loads the frame the first time (on p.cmsCase)
    if (reload) loadCms(caseId);
    // The workspace tabs stay in sight above CASEVINE (the lookup's button can sit far down the page).
    if (w.getBoundingClientRect().top < 70) window.scrollBy({ top: w.getBoundingClientRect().top - 84 });
  }
  let cmsSeq = 0;
  async function loadCms(caseId, quiet) {
    const box = U.$('#cmsSplit'); if (!box) return;
    const seq = String(++cmsSeq);   // a later open wins over an earlier one still on its way
    box.dataset.loaded = '1'; box.dataset.case = caseId || ''; box.dataset.seq = seq;
    box.innerHTML = `<div class="cms-split-head"><b>🗂 CASEVINE</b>${caseId ? ` <span class="badge">${esc(caseId)}</span>` : ''}<span class="small muted cms-msg" style="flex:1">Opening, signed in as you…</span>${App.zoomHTML()}
        <button class="btn btn-sm" data-cms="tab" title="Open CASEVINE in its own browser tab instead">↗ New tab</button><button class="btn btn-sm" data-cms="close" title="Close CASEVINE beside the call">✕ Close</button></div>
      ${App.cmsFrameHTML('CASEVINE')}`;
    App.grip(box);
    box.onclick = (e) => {
      const b = e.target.closest('[data-cms]'); if (!b) return;
      if (b.dataset.cms === 'tab') App.openCase(box.dataset.case || '', b);
      else { box.innerHTML = ''; delete box.dataset.loaded; delete box.dataset.case; box.classList.add('hidden'); const q = shown(); if (q) { if (q.tab !== 'note') q.tab = 'lookup'; q.cmsOpen = false; q.cmsCase = ''; } renderWork(); }
    };
    try {
      const r = await API.post('/api/cms-link', { caseId: caseId || '' });
      if (box.dataset.seq !== seq) return;
      const f = U.$('.cms-frame', box), msg = U.$('.cms-msg', box);
      if (!f) return;
      f.src = r.url;
      if (msg) msg.textContent = r.authed ? 'Signed in as you. Search the client the way you would at the front desk.' : 'CASEVINE will ask you to come in from the Virtual Circle Portal (no Portal secret is set on this site).';
    } catch (e) {
      if (box.dataset.seq !== seq) return;
      const msg = U.$('.cms-msg', box); if (msg) msg.textContent = 'Couldn\'t open CASEVINE: ' + e.message;
      if (!quiet) U.toast('Couldn\'t open CASEVINE: ' + e.message, 'error');
    }
  }

  function welcomeHTML() {
    return `<h2>AI mock calls</h2>
      <p class="muted">Keep this page open with your headset on. Every call here is an AI caller: when your trainer sends one, your phone rings here; answer it and handle the call like a real one. You can also ring one up yourself on 🎭 Practice.</p>
      <ol class="small" style="padding-left:18px">
        <li><b>Answer within 3 rings</b> and greet with the firm name and your name.</li>
        <li>Look the caller up in <b>🔎 Case lookup</b>, verify before you share anything, and use <b>Hold</b> and <b>Transfer</b> like on a real phone.</li>
        <li>Fill in the <b>📝 Note</b> while you talk, then submit it when the call ends: the AI scores the call and the note.</li>
        <li><b>✋ Ask for a call</b> tells the trainers you're ready for an AI caller.</li>
      </ol>
      <div class="row" style="margin:6px 0 18px"><button class="btn" data-act="miccheck">🎙 Check my microphone</button><button class="btn" data-act="notify">🔔 Alert me when a call rings</button><a class="btn" href="#/logs/scenarios">🎧 Practice with an AI caller</a></div>
      <h3>Recent calls</h3><div id="recent" class="small muted">Loading…</div>`;
  }
  async function loadRecent() {
    try {
      const r = await API.post('/api/calls', { limit: 5 });
      const el = U.$('#recent'); if (!el) return;
      el.innerHTML = r.calls.length ? `<table class="list">${r.calls.map((c) => `<tr class="click" onclick="location.hash='#/call/${esc(c.id)}'"><td>${U.when(c.createdAt)}</td><td><b>${esc(c.title)}</b></td><td>${c.sent ? '<span class="badge">🤖 Sent by your trainer</span>' : '<span class="badge">🎧 Practice</span>'}</td><td>${c.score != null ? `<b>${c.score}%</b>` : c.status === 'ended' ? '<span class="badge amber">Awaiting the AI\'s score</span>' : `<span class="badge">${esc(c.status)}</span>`}</td></tr>`).join('')}</table>` : 'No calls yet.';
    } catch (e) { const el = U.$('#recent'); if (el) el.textContent = ''; }
  }

  function briefHTML(p) {
    const s = p.scenario;
    return `<h2>${p.surprise ? '🎲 A surprise call' : esc(s.title)}</h2>
      <p class="muted">${p.surprise ? `A caller will ring the <b>${esc(p.lineLabel)}</b>. Handle it like a real call.` : esc(s.you)}</p>
      ${!p.surprise && s.facts ? `<div class="note-box">${esc(s.facts)}</div>` : ''}
      <p class="small muted" style="margin-top:12px">Your phone will ring in a moment…</p>`;
  }

  function gradeHTML(p) {
    if (p.grading) return `<div class="note-box" style="margin-bottom:14px">⏳ The AI is grading your call on the ${esc((App.cfg.tracks[p.track] || {}).sheet || 'Mock Calls Metrics')}${p.voice === 'voice' ? ' (it listens to the recording)' : ''}…</div>`;
    if (p.gradeError) return `<div class="err-box" style="margin-bottom:14px">The AI couldn't score this call: ${esc(p.gradeError)} <button class="btn btn-sm" data-act="regrade">Try again</button> <a href="#/call/${esc(p.callId)}">Open the call</a></div>`;
    const g = p.grade; if (!g) return '';
    p.seenGrade = true;
    return `<div class="card" style="margin-bottom:14px;border-color:#fbe3a0">
      <div class="row"><div class="score-big">${p.score != null ? p.score + '%' : '–'}</div><div style="flex:1"><div class="verdict">${esc(g.verdict)}${g.avg != null ? ` <span class="badge">Weighted average ${g.avg} / 5</span>` : ''}</div><div class="small">${esc(g.summary)}</div></div></div>
      <div class="row" style="margin-top:12px"><a class="btn btn-primary" href="#/call/${esc(p.callId)}">See the full scorecard →</a><button class="btn" data-act="next">Take another call</button></div></div>`;
  }

  /* ---------- clicks and typing on the phone pages ---------- */
  function bindPage(root) {
    root.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-tab]');
      if (tab) {
        // 🔎 Case lookup clicked again with CASEVINE open: the search opens (or folds away) above CASEVINE.
        if (tab.dataset.tab === 'lookup' && tab.classList.contains('on') && App.p && App.p.cmsOpen) { App.p.lkOpen = !App.p.lkOpen; renderWork(); return; }
        if (App.p) App.p.tab = tab.dataset.tab;
        const w = U.$('#work');
        U.$$('[data-tab]', w).forEach((b) => b.classList.toggle('on', b === tab));
        U.$$('[data-pane]', w).forEach((x) => x.classList.toggle('on', x.dataset.pane === tab.dataset.tab));
        syncCms();
        return;
      }

      const fold = e.target.closest('[data-fold]');
      if (fold) { App.folded(fold.dataset.fold, !App.folded(fold.dataset.fold)); renderSide(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'answer') answer();
      else if (act === 'decline') decline();
      else if (act === 'hangup') hangup();
      else if (act === 'mute') toggleMute();
      else if (act === 'speaker') App.toggleSpeaker(renderDevice);
      else if (act === 'cmsopen') openCmsSplit((App.p && App.p.caseId) || '');
      else if (act === 'cmsnote') openCmsSplit((App.p && App.p.caseId) || '', 'note');
      else if (act === 'lkopen') { const q = shown(); if (q) { q.lkOpen = !q.lkOpen; renderWork(); } }
      else if (act === 'hold') toggleHold();
      else if (act === 'transfer') pickTransfer();
      else if (act === 'transfer-to') doTransfer(b.dataset.ext, b.dataset.kind);
      else if (act === 'miccheck') App.micCheck();
      else if (act === 'submit') submitNote();
      else if (act === 'regrade') gradeAi(App.p, true);
      else if (act === 'send') sendTyped();
      else if (act === 'next') { App.p = null; renderAll(); if (App.trainer() && App.at('practice')) App.views.practice.render(); }
      else if (act === 'hand') { App.hand = !App.hand; App.board.send({ t: 'hand', up: App.hand }); renderDevice(); renderSide(); if (App.hand) askNotify(); }
      else if (act === 'available' || act === 'away') { App.status = act; App.board.send({ t: 'status', status: act }); renderDevice(); renderSide(); if (act === 'available') askNotify(); }
      else if (act === 'notify') askNotify(true);
    });
    root.addEventListener('input', (e) => {
      if (e.target.dataset && e.target.dataset.act === 'volume') { App.volume = Number(e.target.value); VoIP.setVolume(App.volume); if (window.AiCall && AiCall.volume) AiCall.volume(App.volume); return; }
      const k = e.target.dataset && e.target.dataset.k;
      if (k && App.p && !App.p.submitted) { App.p.note[k] = e.target.value; pushNote(); }
    });
    root.addEventListener('change', (e) => { const k = e.target.dataset && e.target.dataset.k; if (k && App.p && !App.p.submitted) { App.p.note[k] = e.target.value; pushNote(); } });
    root.addEventListener('keydown', (e) => { if (e.target.id === 'typeIn' && e.key === 'Enter') { e.preventDefault(); sendTyped(); } });
  }


  function askNotify(tell) {
    try {
      if (!('Notification' in window)) return tell && U.toast('This browser can\'t show call alerts.');
      if (Notification.permission === 'default') Notification.requestPermission().then((r) => tell && U.toast(r === 'granted' ? 'You\'ll get an alert when a call rings.' : 'Alerts are off. The phone still rings on this page.'));
      else if (tell) U.toast(Notification.permission === 'granted' ? 'Alerts are on.' : 'Alerts are blocked in this browser\'s site settings.');
    } catch (e) {}
  }

  /* =========================================================
     Pages
     ========================================================= */
  /* ☎ Console: the trainee's main screen. ☎ The switchboard beside the phone (« minimizes it to a
     rail), the phone itself, and on the right how an AI mock call goes — replaced by the panes the
     call needs once one is on the line. */
  App.register('phone', {
    trainee: true,
    render() {
      const app = App.host();
      /* A finished call is cleared once the trainee has seen what came of it, and the phone is ready for
         the next one: an AI call (a trainer's, or their own practice) waits until its score is read. */
      if (App.p && App.p.status === 'ended' && App.p.submitted && !App.p.grading && App.p.seenGrade) App.p = null;
      app.innerHTML = `<div class="phone-layout with-side" id="phoneGrid"><div class="tside" id="tside"></div><div class="device" id="device"></div><div class="work-col"><div class="work card" id="work"></div><div class="cms-split card hidden" id="cmsSplit"></div></div></div>`;
      bindPage(app.firstChild);
      renderAll();
    }
  });


  /* 🎭 The Scenario Picker's practice calls (a tab of 🗂 Call Logs & Scenario Picker for a trainee,
     🎧 Try practice under 🛡 Admin for a trainer). A trainee's practice call then runs on ☎ their
     Console, the one phone they take every call on; a trainer's runs here. */
  // 🎭 A line's practice calls, a screen at a time: the cards keep a readable size (no narrower than 250px, bold two-line titles, the elite navy card), and as
  // many as fit between the grid's top and the window's bottom make a page; when there are more, Page 1, Page 2 … buttons
  // (and ‹ ›) move between them. Phones keep the whole list, scrolling.
  function fitPractice() {
    const g = document.querySelector('.practice-grid'), pager = document.getElementById('practicePager'); if (!g || !pager) return;
    const cards = [...g.children].filter((c) => c.classList.contains('scen'));
    cards.forEach((c) => { c.hidden = false; }); g.style.gridTemplateColumns = ''; pager.innerHTML = '';
    if (innerWidth <= 760 || !cards.length) return;
    const cs = getComputedStyle(g), rgap = parseFloat(cs.rowGap) || 0, cgap = parseFloat(cs.columnGap) || 0, gap = rgap, w = g.clientWidth, rowH = cards[0].getBoundingClientRect().height + rgap;
    const cols = Math.max(1, Math.floor((w + cgap) / (250 + cgap)));
    const rows = Math.max(2, Math.floor((innerHeight - g.getBoundingClientRect().top - 44 - 40 + gap) / rowH));   // 40: the pager's own row
    const per = cols * rows, pages = Math.ceil(cards.length / per);
    g.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    if (pages <= 1) { T.page = 0; return; }
    T.page = Math.min(Math.max(0, T.page || 0), pages - 1);
    cards.forEach((c, i) => { c.hidden = Math.floor(i / per) !== T.page; });
    const btn = (p, label, aria, dis) => `<button type="button" class="btn btn-sm${p === T.page && !aria ? ' on' : ''}" data-page="${p}"${dis ? ' disabled' : ''}${aria ? ` aria-label="${aria}"` : ''}>${label}</button>`;
    pager.innerHTML = btn(T.page - 1, '‹', 'Previous page', T.page === 0)
      + Array.from({ length: pages }, (_, p) => btn(p, 'Page ' + (p + 1))).join('')
      + btn(T.page + 1, '›', 'Next page', T.page === pages - 1)
      + `<span class="muted small">${T.page * per + 1}–${Math.min(cards.length, (T.page + 1) * per)} of ${cards.length}</span>`;
    pager.onclick = (e) => { const b = e.target.closest('[data-page]'); if (b && !b.disabled) { T.page = +b.dataset.page; fitPractice(); } };
  }
  window.addEventListener('resize', () => { clearTimeout(T.fitT); T.fitT = setTimeout(fitPractice, 120); });

  App.register('practice', {
    render() {
      const app = App.host();
      if (App.p && App.p.assigned && !active(App.p)) App.p = null;   // a finished AI call a trainer sent stays in My calls
      if (App.p && App.p.mode === 'ai' && App.p.status === 'ended' && App.p.submitted && !App.p.grading) App.p = null;   // finished: back to the picker
      if (App.p && App.p.assigned && active(App.p)) { U.toast('You are on a call.'); location.hash = '#/phone'; return; }
      // A trainee's practice call runs on ☎ their Console: the picker hands it over and follows it there.
      if (!App.trainer() && App.p && !App.p.assigned) { location.hash = '#/phone'; return; }
      if (App.p) {
        app.innerHTML = `<div class="phone-layout" id="phoneGrid"><div class="device" id="device"></div><div class="work-col"><div class="work card" id="work"></div><div class="cms-split card hidden" id="cmsSplit"></div></div></div>`;
        bindPage(app.firstChild);
        renderAll();
        return;
      }
      if (!App.cfg.features.ai) {
        app.innerHTML = `<div class="card"><h2>🎧 Practice with an AI caller</h2><p>AI practice callers aren't set up on this site yet${App.trainer() ? ': add the GEMINI_API_KEY5 … secrets (see ⚙️ Setup)' : '. Ask your trainer'}.</p></div>`;
        return;
      }
      // 📞 The Call Sim link from the Portal (a course's "Take a graded call", the REALeX page):
      // open on its line, and for a graded call ring one straight away, with a caller the trainee doesn't
      // see first (the same as 🎲 Surprise me). Done once, so it doesn't ring again on every render.
      const link = App.callLink;
      if (link.track || link.line) { const t = linkTrack(link); if (t) { T.track = t; } link.track = link.line = ''; }
      const track = T.track || 'reception';
      // the program: the one the Portal link named (the course they came from), or every program; the calls are CASEVINE's
      const progs = App.cfg.programs || [];
      const prog = T.program != null ? T.program : progs.some((p) => p.k === App.callLink.program) ? App.callLink.program : '';
      const list = App.cfg.scenarios.filter((s) => s.track === track && s.ai !== false && (!prog || !s.program || s.program === prog));
      // 🎧 Try it on a trainer's 🎭 Scenario Picker: that call rings straight away.
      if (App.practicePick) { const id = App.practicePick; App.practicePick = ''; if (App.scen[id]) { startAi(id, { voice: T.voice }); return; } }
      if (link.graded) {
        link.graded = false;
        if (list.length && App.cfg.features.ai) { const s = list[Math.floor(Math.random() * list.length)]; startAi(s.id, { surprise: true, graded: true, voice: T.voice }); return; }
      }
      app.innerHTML = `<div class="card">
        <div class="card-head"><h2>🎭 ${App.trainer() ? 'Try a practice call' : 'Practice with an AI caller'}</h2>${App.trainer() ? '<span class="spacer"></span><a class="btn btn-sm" href="#/admin/aicalls">← 🤖 AI calls</a>' : ''}</div>
        <p class="muted practice-intro" title="An AI caller rings your practice phone and talks with you out loud, like a real caller (use a headset). Handle the call, take the note, and the AI scores it on the program's Mock Calls Metrics.">An AI caller rings your practice phone and talks with you out loud, like a real caller (use a headset). Handle the call, take the note, and the AI scores it on the program's Mock Calls Metrics. Calls last up to ${App.cfg.features.aiMinutes} minutes.</p>
        <div class="row" style="margin:12px 0 16px">
          <div class="pill-tabs" id="tpg">${[{ k: '', icon: '🗂', short: 'Every program' }].concat(progs).map((p) => `<button data-prog="${p.k}" class="${p.k === prog ? 'on' : ''}">${p.icon} ${esc(p.short)}</button>`).join('')}</div>
          <div class="pill-tabs" id="trk">${Object.entries(App.cfg.tracks).map(([k, t]) => `<button data-track="${k}" class="${k === track ? 'on' : ''}">${t.icon} ${esc(t.label)}</button>`).join('')}</div>
          <span class="spacer"></span>
          <label class="check small"><input type="checkbox" id="optTr"> Show the live transcript</label>
          <label class="check small"><input type="checkbox" id="optTyped"> Type instead of talking</label>
          <label class="check small" title="The voice the AI caller speaks with: the same call, a different person on the line">🎚 <select class="input input-sm" id="optVoice">${App.voiceOptions(T.voice)}</select></label>
          <button class="btn btn-orange" id="surprise">🎲 Surprise me</button>
        </div>
        <div class="practice-legend"><span><i style="background:#16a34a"></i>Beginner</span><span><i style="background:#2545d3"></i>Intermediate</span><span><i style="background:#dc2626"></i>Advanced</span><span>· Point at a call for its details · ${list.length} call${list.length === 1 ? '' : 's'}</span></div>
        <div class="scen-grid practice-grid">${list.map((s) => `<div class="scen lv-${esc(s.level || '')}" data-id="${esc(s.id)}" title="${esc([s.title, [s.level, s.program && ((progs.find((p) => p.k === s.program)) || {}).label, s.dir === 'out' ? 'You call out' : '', s.caseId || 'New caller'].filter(Boolean).join(' · '), s.facts || ''].filter(Boolean).join('\n'))}">
            <div class="meta">${App.levelBadge(s.level)}${s.program && !prog ? `<span class="badge">${esc(((progs.find((p) => p.k === s.program)) || {}).icon || '')} ${esc(s.program)}</span>` : ''}${s.dir === 'out' ? '<span class="badge" title="You place this call: when you pick up, you are through to them">📤 You call out</span>' : ''}${s.caseId ? `<span class="badge">${esc(s.caseId)}</span>` : '<span class="badge">New caller</span>'}${s.custom ? '<span class="badge blue">Trainer-written</span>' : ''}</div>
            <h4>${esc(s.title)}</h4><p>${esc(s.facts || '')}</p>
            <div><button class="btn btn-primary btn-sm" aria-label="Take this call: ${esc(s.title)}"><span aria-hidden="true">📞</span><span class="take-tx"> Take this call</span></button></div></div>`).join('') || '<div class="empty">No practice calls on this line yet.</div>'}</div>
        <div class="practice-pager" id="practicePager"></div>
      </div>`;
      const opts = () => { T.voice = U.$('#optVoice').value; return { transcript: U.$('#optTr').checked, typed: U.$('#optTyped').checked, voice: T.voice }; };
      U.$('#tpg').onclick = (e) => { const b = e.target.closest('[data-prog]'); if (b) { T.program = b.dataset.prog; T.page = 0; App.views.practice.render(); } };
      U.$('#trk').onclick = (e) => { const b = e.target.closest('[data-track]'); if (b) { T.track = b.dataset.track; T.page = 0; App.views.practice.render(); } };
      app.querySelector('.scen-grid').onclick = (e) => { const c = e.target.closest('[data-id]'); if (c) startAi(c.dataset.id, opts()); };
      U.$('#surprise').onclick = () => { if (!list.length) return; const s = list[Math.floor(Math.random() * list.length)]; startAi(s.id, Object.assign(opts(), { surprise: true })); };
      fitPractice(); requestAnimationFrame(fitPractice);
    }
  });
})();