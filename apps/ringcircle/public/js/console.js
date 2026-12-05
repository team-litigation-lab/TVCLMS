/* =========================================================
   🤖 AI calls: the trainer's side of RING CIRCLE (🛡 Admin → 🤖 AI calls)
   Every call on RING CIRCLE is an AI call: the AI plays the caller and
   the trainee takes it on their own phone. Here the trainer
   • sees who is online (✋ asked for a call, available or away);
   • 🎭 Send AI callers… — picks the calls the AI may play (one, a few
     to draw from, or any call on a line), the voice, whether they are
     graded mock calls, and which trainees to ring (one or many);
   • follows each call (👂 the transcript and the note as they happen),
     ends one if needed, and opens the AI's review when it's over.
   #/console (the old trainer console's address) lands here.
   ========================================================= */
(function () {
  'use strict';
  const { esc } = U;
  const C = window.Console = {};
  // What the trainer last chose in 🎭 Send AI callers (kept for the next time the window opens).
  const pick = C.pick = { track: 'reception', graded: null, voice: '', aiPool: [] };
  // 📋 Graded mock call: starts as ⚙️ Setup says, then as the trainer last left it (on this computer).
  const gradedPick = () => {
    if (pick.graded === null) { let v = null; try { v = localStorage.getItem('mcv_graded'); } catch (e) {} pick.graded = v === null ? !!(App.cfg.settings && App.cfg.settings.defaultGraded) : v === '1'; }
    return pick.graded;
  };
  const lineOf = (track) => App.cfg.lines[track === 'intake' ? 'intake' : 'main'];
  const here = () => App.route.name === 'aicalls' || App.route.sub === 'aicalls';

  /* ---------- Switchboard messages ---------- */
  C.onUp = function () { if (here()) { renderAiCalls(); renderOnline(); } };
  C.onPresence = function () { if (here()) renderOnline(); };
  C.onBoard = function (m) {
    switch (m.t) {
      case 'ai-call': aiUpsert(m.call); return;
      case 'ai-failed': U.toast(m.reason, 'error'); return;
      case 'ai-line': {
        const c = C.ai.get(m.callId); if (!c) return;
        const x = c.lines.find((l) => l.id === m.id); if (x) x.text = m.text; else c.lines.push({ id: m.id, who: m.who, text: m.text });
        if (C.follow === m.callId) renderFollow();
        return;
      }
      // 🔎 The case file the trainee opened on an AI call the trainer sent.
      case 'case': {
        const c = C.ai.get(m.callId); if (!c) return;
        c.caseId = m.caseId || ''; c.caseName = m.name || ''; c.caseRight = m.right;
        if (C.follow === m.callId) renderFollow();
        return;
      }
      case 'graded':
        if (C.ai.has(m.callId)) { if (m.state === 'done') C.loadAi(); else aiUpsert({ callId: m.callId, grade: m.state }); }
        return;
    }
  };

  /* ---------- 🎭 Send AI callers ----------
     The trainer chooses which calls the AI may play (one, a few for it to draw from, or any call on the
     line), the voice it speaks with, whether the calls are graded, and which trainees to ring — several
     at once, each getting a call drawn from the chosen set. opts: { ids, track, who } to start ticked
     (🎭 Scenario Picker's 🤖 Send to trainees, or a trainee's 🤖 Send on this page). */
  C.ai = new Map();
  function aiSetup(opts) {
    opts = opts || {};
    if (!App.cfg.features.ai) return U.toast('AI callers need the Gemini keys (see ⚙️ Setup).', 'error');
    const online = (App.presence.trainees || []).filter((x) => !x.call);
    const chosen = new Set(opts.ids || pick.aiPool);
    const who = new Set(opts.who ? [opts.who] : []);
    let track = opts.track || pick.track, prog = '';
    const fits = (x) => x.track === track && x.ai !== false && (!prog || !x.program || x.program === prog);
    const body = () => {
      const list = App.cfg.scenarios.filter(fits);
      return `<div class="ai-setup">
        <h4>🎚 The caller's voice</h4>
        <select class="input" id="asVoice">${App.voiceOptions(pick.voice)}</select>
        <h4>🎭 The calls the AI may play</h4>
        <div class="pill-tabs" id="asProg" style="margin-bottom:6px">${[{ k: '', icon: '🗂', short: 'Every program' }].concat(App.cfg.programs || []).map((p) => `<button data-asprog="${p.k}" class="${p.k === prog ? 'on' : ''}">${p.icon} ${esc(p.short)}</button>`).join('')}</div>
        <div class="pill-tabs" id="asTrack">${Object.entries(App.cfg.tracks).map(([k, x]) => `<button data-astrack="${k}" class="${k === track ? 'on' : ''}">${x.icon} ${esc(x.label)}</button>`).join('')}</div>
        <p class="small muted">Tick the calls to draw from. With none ticked, the AI plays any call on the ${esc(lineOf(track).label)}${prog ? ' for the program picked' : ''}. Each trainee gets one call drawn from what you tick.</p>
        <div class="pick-list" id="asScens">${list.map((x) => `<label class="pick ${chosen.has(x.id) ? 'on' : ''}"><input type="checkbox" data-asid="${esc(x.id)}" ${chosen.has(x.id) ? 'checked' : ''}>
          <span><b>${esc(x.title)}</b><br><span class="small muted">${esc(x.caller.name)} · ${esc(x.level)}${x.caseId ? ' · ' + esc(x.caseId) : ''}</span></span></label>`).join('') || '<div class="empty small">No call on this line.</div>'}</div>
        <div class="row" style="margin:8px 0"><button class="btn btn-sm" data-asall="1">Tick all ${list.length}</button><button class="btn btn-sm" data-asnone="1">Clear</button></div>
        <h4>👥 Who to ring</h4>
        <div class="pick-list" id="asWho">${online.map((x) => `<label class="pick ${who.has(x.id) ? 'on' : ''}"><input type="checkbox" data-aswho="${esc(x.id)}" ${who.has(x.id) ? 'checked' : ''}>
          <span><b>${esc(x.name)}</b><br><span class="small muted">${esc(x.batch)} · ${x.status === 'available' ? 'available' : 'away'}${x.hand ? ' · ✋ asked for a call' : ''}</span></span></label>`).join('') || '<div class="empty small">Nobody is free: trainees open 📞 My phone to take calls.</div>'}</div>
        <div class="row" style="margin:8px 0"><button class="btn btn-sm" data-aswhoall="1">Everyone free</button>
          <span class="spacer"></span><label class="check small"><input type="checkbox" id="asGraded" ${gradedPick() ? 'checked' : ''}> 📋 Graded mock calls</label></div>
      </div>`;
    };
    const m = App.modal({ deck: true, title: '🎭 Send AI callers', wide: true, body: body(),
      foot: '<button class="btn btn-primary" data-assend="1">🤖 Ring them</button><button class="btn" data-x>Cancel</button>' });
    const redraw = () => { U.$('.modal-body', m.el).innerHTML = body(); };
    m.el.addEventListener('change', (e) => {
      const s = e.target.dataset.asid, w = e.target.dataset.aswho;
      if (s) { if (e.target.checked) chosen.add(s); else chosen.delete(s); e.target.closest('.pick').classList.toggle('on', e.target.checked); }
      if (w) { if (e.target.checked) who.add(w); else who.delete(w); e.target.closest('.pick').classList.toggle('on', e.target.checked); }
      if (e.target.id === 'asVoice') pick.voice = e.target.value;
    });
    m.el.addEventListener('click', (e) => {
      const tb = e.target.closest('[data-astrack]');
      if (tb) { track = tb.dataset.astrack; redraw(); return; }
      const pb = e.target.closest('[data-asprog]');
      if (pb) { prog = pb.dataset.asprog; redraw(); return; }
      if (e.target.closest('[data-asall]')) { App.cfg.scenarios.filter(fits).forEach((x) => chosen.add(x.id)); redraw(); return; }
      if (e.target.closest('[data-asnone]')) { chosen.clear(); redraw(); return; }
      if (e.target.closest('[data-aswhoall]')) { online.forEach((x) => who.add(x.id)); redraw(); return; }
      if (!e.target.closest('[data-assend]')) return;
      if (!who.size) return U.toast('Tick at least one trainee to ring.', 'error');
      const graded = !!U.$('#asGraded', m.el).checked;
      pick.graded = graded; try { localStorage.setItem('mcv_graded', graded ? '1' : '0'); } catch (err) {}
      pick.aiPool = [...chosen]; pick.voice = U.$('#asVoice', m.el).value; pick.track = track;
      // none ticked: any call on the line, or with a program picked, any of that program's calls on it
      const ids = chosen.size || !prog ? [...chosen].filter((id) => App.scen[id] && App.scen[id].track === track) : App.cfg.scenarios.filter(fits).map((x) => x.id);
      [...who].forEach((traineeId) => App.board.send({ t: 'ai-ring', traineeId, scenarioIds: ids, track, graded, voice: pick.voice }));
      U.toast(`🤖 Ringing ${who.size} trainee${who.size > 1 ? 's' : ''} with an AI caller${ids.length === 1 ? ': ' + App.scen[ids[0]].title : ids.length ? ' from ' + ids.length + ' calls' : ' (any ' + App.cfg.tracks[track].label + ' call)'}.`, 'ok');
      m.close();
    });
  }
  C.aiSetup = aiSetup;

  function aiUpsert(c) {
    const cur = C.ai.get(c.callId) || { lines: [] };
    C.ai.set(c.callId, Object.assign(cur, c));
    renderAiCalls(); if (C.follow === c.callId) renderFollow();
  }
  const aiLabel = (c) => c.status === 'ringing' ? `<span class="badge orange">Ringing</span>`
    : c.status === 'live' ? `<span class="badge green">On the call <span data-since="${c.answeredAt}">${U.since(c.answeredAt)}</span></span>`
      : c.status === 'missed' ? '<span class="badge red">Missed</span>' : c.status === 'declined' ? '<span class="badge red">Declined</span>' : c.status === 'cancelled' ? '<span class="badge">Busy</span>'
        : c.score != null ? `<span class="badge blue">🤖 ${c.score}%</span>` : c.grade === 'failed' ? '<span class="badge red">AI couldn\'t review</span>' : '<span class="badge amber">Ended · AI reviewing</span>';
  // 🤖 The AI calls ringing or on the line, the ones that ended and their scores.
  function renderAiCalls() {
    const box = U.$('#aiBox'); if (!box) return;
    if (!U.$('#aiCalls', box)) box.innerHTML = '<div class="card" id="aiCalls"></div>';
    const el = U.$('#aiCalls', box); if (!el) return;
    const list = [...C.ai.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
    el.innerHTML = `${list.length ? '' : `<div class="empty">${App.cfg.features.ai ? 'No AI calls yet. <b>🎭 Send AI callers…</b> rings one or several trainees with an AI caller.' : 'AI callers need the Gemini keys (see ⚙️ Setup).'}</div>`}
      ${list.map((c) => `<div class="aic"><div class="aic-who"><div class="nm">${esc(c.traineeName)} ${aiLabel(c)}</div><div class="bt">${esc(c.title)}${c.voice ? ' · 🎚 ' + esc(c.voice) : ''}${c.graded ? ' · 📋 graded' : ''}</div></div>
        ${['ringing', 'live'].includes(c.status) ? `<button class="btn btn-sm" data-aifollow="${esc(c.callId)}">👂 Follow</button><button class="btn btn-sm" data-aistop="${esc(c.callId)}" title="End this AI call">⏹</button>`
          : c.status === 'ended' ? `<a class="btn btn-sm" href="#/call/${esc(c.callId)}">📋 Review</a>` : ''}</div>`).join('')}`;
  }
  // ☎ Who is online: trainees with RING CIRCLE open, ✋ the ones asking for a call first.
  function renderOnline() {
    const el = U.$('#aiOnline'); if (!el) return;
    const all = (App.presence.trainees || []).slice().sort((a, b) => (b.hand - a.hand) || (a.handAt - b.handAt) || (a.status === 'available' ? -1 : 1) - (b.status === 'available' ? -1 : 1) || a.name.localeCompare(b.name));
    const hands = all.filter((x) => x.hand).length;
    el.innerHTML = `<div class="card-head"><h3>☎ Who's on</h3><span class="spacer"></span><span class="badge green">${all.length} online</span>${hands ? `<span class="badge orange">✋ ${hands}</span>` : ''}</div>
      ${all.map((x) => `<div class="tr" style="cursor:default"><span class="led ${x.call ? 'ringing' : x.status === 'available' ? 'available' : 'away'}"></span>
        <div style="flex:1"><div class="nm">${esc(x.name)}${x.hand ? ' ✋' : ''}</div><div class="bt small muted">${esc(x.batch || '')} · ${x.call ? 'on an AI call' : x.status === 'available' ? 'available' : 'away'}${x.hand ? ' · asked for a call' : ''}</div></div>
        ${x.call ? '' : `<button class="btn btn-sm" data-aiwho="${esc(x.id)}" ${App.cfg.features.ai ? '' : 'disabled'} title="Send ${esc(x.name)} an AI caller">🤖 Send</button>`}</div>`).join('')
        || '<div class="empty small">Nobody has RING CIRCLE open. Trainees open it from the Virtual Circle Portal to take calls.</div>'}`;
  }
  // 👂 Follow: the call's transcript and the trainee's note, live.
  function renderFollow() {
    const c = C.ai.get(C.follow), box = U.$('#aiFollow'); if (!c || !box) return;
    const form = App.formFor(c.track), n = c.note || {};
    box.innerHTML = `<p class="small">${aiLabel(c)} · ${esc(c.title)}${c.caseId ? ` · 🔎 working from <b>${esc(c.caseId)}</b>${c.caseRight === false ? ' <span class="badge red">not this call\'s case</span>' : ''}` : ''}</p>
      <div class="grid2"><div><h4>💬 What's being said</h4><div class="transcript" style="max-height:340px">${c.lines.map((l) => `<div class="tl ${l.who}"><b>${l.who === 'caller' ? 'AI caller' : esc(c.traineeName)}</b>${esc(l.text)}</div>`).join('') || '<div class="empty small">Nothing yet.</div>'}</div></div>
      <div><h4>📝 ${esc(form.title)}</h4><div class="live-note">${form.fields.filter((f) => n[f.k]).map((f) => `<div class="ln"><b>${esc(f.label)}</b><span>${esc(n[f.k])}</span></div>`).join('') || '<div class="empty small">Nothing typed yet.</div>'}</div></div></div>
      ${c.status === 'ended' ? `<p style="margin-top:10px"><a class="btn btn-primary" href="#/call/${esc(c.callId)}">📋 Open the call and the AI's review</a></p>` : ''}`;
    const t = U.$('.transcript', box); if (t) t.scrollTop = t.scrollHeight;
  }
  function aiFollow(id) {
    C.follow = id;
    const m = App.modal({ deck: true, title: '👂 Following an AI call', wide: true, body: '<div id="aiFollow"></div>', onClose: () => { C.follow = null; } });
    m.el.addEventListener('click', (e) => { if (e.target.closest('a[href^="#/call/"]')) m.close(); });
    renderFollow();
  }
  C.loadAi = async function () {
    try { (await API.post('/api/ai/assigned')).calls.forEach((c) => aiUpsert(c)); } catch (e) { /* the list fills as calls come in */ }
  };

  /* ---------- 🤖 AI calls: the page ---------- */
  App.register('aicalls', {
    trainer: true,
    render() {
      const app = App.host();
      app.innerHTML = `<div class="ai-page">
        <div class="card-head"><h2>🤖 AI calls</h2><span class="spacer"></span>
          <a class="btn" href="#/admin/practice" title="Take a practice call with the AI caller yourself, the way a trainee does">🎧 Try one yourself</a>
          <button class="btn btn-primary" data-act="aisetup" ${App.cfg.features.ai ? '' : 'disabled'} title="Choose the calls, the voice and who to ring">🎭 Send AI callers…</button></div>
        <p class="muted">Every call on RING CIRCLE is an AI call: the AI plays the caller and the trainee takes it on their own phone. Send callers to one trainee or to a whole batch, follow a call as it happens, and read the AI's review when it's over (📋 Graded Calls). <b>🎧 Try one yourself</b> takes the same call, as a trainee would.</p>
        <div class="grid2 ai-grid"><div id="aiBox"></div><div class="card roster" id="aiOnline"></div></div></div>`;
      app.firstChild.addEventListener('click', onClick);
      renderAiCalls(); renderOnline();
      C.loadAi();
    }
  });

  function onClick(e) {
    const af = e.target.closest('[data-aifollow]'); if (af) { aiFollow(af.dataset.aifollow); return; }
    const as = e.target.closest('[data-aistop]'); if (as) { if (confirm('End this AI call? The trainee\'s phone hangs up and the call is reviewed as it is.')) App.board.send({ t: 'ai-stop', callId: as.dataset.aistop }); return; }
    const aw = e.target.closest('[data-aiwho]'); if (aw) { aiSetup({ who: aw.dataset.aiwho }); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'aisetup') aiSetup();
  }
})();
