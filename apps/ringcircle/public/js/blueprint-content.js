/* 🧭 The RING CIRCLE Blueprint\'s slides (blueprint.js draws them and makes the PDFs; it\'s the same file on
   every Virtual Circle platform). TRAINEE: the trainee\'s phone. TRAINER: 🛡 Admin, sending AI callers (trainers only).
   A slide is { icon, title, points: [...], where, tip }. Change the wording here; the page and the PDFs are made
   from it each time, stamped with the deployed version. README → 🧭 Blueprint. */
(function () {
  'use strict';
  const TRAINEE = {
    sub: 'How to take AI mock calls on your training phone',
    slides: [
      { icon: '☎', title: 'What RING CIRCLE is', points: [
          'A training phone in your browser for the Receptionist and Intake mock calls.',
          'Every call is an AI caller that talks back out loud: your trainer sends one to your phone, or you ring one up to practice.',
          'You handle the call like a real one and take the note; the AI grades the call on the program\'s Mock Calls Metrics for its line.',
          'No phone numbers and no phone bills: it all runs in Chrome or Edge.'],
        where: 'The Virtual Circle Portal → 🎓 Training Hub → ☎ RING CIRCLE.',
        tip: 'Wear a headset, and use Chrome or Edge on a computer.' },
      { icon: '🏠', title: 'Opening RING CIRCLE', points: [
          'There\'s no separate sign-in: sign in on the Virtual Circle Portal, then open ☎ RING CIRCLE from 🎓 Training Hub.',
          'You arrive signed in, on your phone, as your Portal name and batch.',
          'Opening RING CIRCLE\'s own link only shows the way to the Portal.',
          '🎧 Audio check tests your microphone, headset and speaker before the first call.'],
        where: 'The Virtual Circle Portal · ☎ Console → 🎧 Audio check.',
        tip: 'Keep the Portal open in its own tab: it\'s your way back in.' },
      { icon: '☎', title: 'The Console: your phone', points: [
          'You have two buttons on the top bar: ☎ Console, your phone, and 🗂 Call Logs & Scenario Picker, the next screen.',
          'The Console is the phone and nothing else. Keep it open with your headset on: the AI callers your trainer sends ring it.',
          'Set ● Available when you\'re ready for a call, or ◌ Away when you step out.',
          '✋ Ask for a call tells the trainers you\'re ready for an AI caller; ☎ Switchboard beside the phone shows the trainers on and the rest of your batch.'],
        where: 'Top bar → ☎ Console.',
        tip: 'Stay on Available during mock-call sessions, even between calls.' },
      { icon: '🔔', title: 'Answering a call', points: [
          'When the phone rings, it shows the line (Main Line or Intake Line) and the caller ID.',
          'Answer within 3 rings: the phone counts them for your scorecard.',
          'Greet the caller the way the line\'s rules say, then find out who they are and why they\'re calling.'],
        where: '☎ Console, when the phone rings.',
        tip: 'The caller ID can be withheld: never assume who\'s calling.' },
      { icon: '🗂', title: 'During the call', points: [
          '📝 Note: the message slip, the calendar entry or the intake note, depending on the line.',
          '🔎 Case lookup: the firm\'s case files, searched by name, phone, date of birth or case number. Mark the file the call is about: the grade checks it.',
          '🗂 CASEVINE: its Training Library beside the call, signed in as you (Case lookup\'s "Open in CASEVINE" opens a file there).',
          '📇 Directory: the firm\'s extensions, with Transfer buttons.',
          '📘 Rules: the front-desk rules and the line\'s reminders.'],
        where: '☎ Console: they come up beside the phone while you\'re on a call.',
        tip: 'Verify the caller before you share anything from the file.' },
      { icon: '⏸', title: 'The phone\'s keys', points: [
          'Mute: the caller can\'t hear you. 🔈 Speaker: the call plays on your speakers instead of your headset.',
          'Hold: the caller hears hold music. The phone times every hold for your scorecard.',
          'Transfer: pick the department, then the extension; the caller is held while it rings, and it may not be answered.',
          'Hang up when the call is done.'],
        where: 'The phone\'s keys.',
        tip: 'Tell the caller before you put them on hold or transfer them.' },
      { icon: '📨', title: 'After the call', points: [
          'Finish your note and submit it.',
          'The AI grades the call from the recording (or the conversation, for a typed call) and your note.',
          'Your scorecard appears in 🗂 Call Logs & Scenario Picker → 📞 Call Logs: each metric\'s score and feedback, the weighted average and tips. A graded call also counts in your course on the Portal.'],
        where: 'Top bar → 🗂 Call Logs & Scenario Picker → 📞 Call Logs.',
        tip: 'Read every scorecard before your next call.' },
      { icon: '🎧', title: 'Practice with an AI caller', points: [
          'Pick a call on 🗂 Call Logs & Scenario Picker → 🎭 Scenario Picker and an AI caller rings ☎ your Console.',
          'Pick a call, or 🎲 Surprise me for a random call on a line.',
          'Hold and Transfer work, and the AI grades the call on the same metrics when you submit the note.',
          'Type instead of talking runs the call as text, if your microphone isn\'t available.'],
        where: 'Top bar → 🗂 Call Logs & Scenario Picker → 🎭 Scenario Picker.',
        tip: 'Practice a line before your graded mock call on it.' }
    ]
  };
  const TRAINER = {
    sub: 'Sending AI callers and reviewing the graded calls',
    slides: [
      { icon: '🏠', title: 'Opening RING CIRCLE', points: [
          'Open ☎ RING CIRCLE from the Virtual Circle Portal (🎓 Training Hub or Master Control): you arrive on 🛡 Admin → 🤖 AI calls, under your Portal name.',
          'Your top bar has two buttons: 🛡 Admin and 🏠 Main Portal. 🛡 Admin holds 🤖 AI calls, 📋 Graded Calls, Call Logs, 📊 Trainee Monitoring, 🎭 Scenario Picker, 💬 Messaging and ⚙️ Setup.',
          'Trainees open it from the Portal too: no sign-in form, no PINs. The trainer passphrase is only for when the Portal is down.'],
        where: 'The Virtual Circle Portal · the top bar.',
        tip: 'Open 🛡 Admin → ⚙️ Setup once before your first session to check the AI and the audio.' },
      { icon: '☎', title: '🤖 AI calls and the Switchboard', points: [
          'Every call on RING CIRCLE is an AI call: the AI plays the caller, the trainee takes it on their own phone.',
          '☎ Who\'s on: every trainee with RING CIRCLE open, ✋ the ones who asked for a call first. 🤖 Send rings that trainee.',
          '🎭 Send AI callers…: choose the calls the AI may play (one, a few to draw from, or any call on a line), the voice, 📋 graded or not, and who to ring — one trainee or a whole batch.',
          'The list shows each call ringing, on the line, missed or ended, with the AI\'s score once it lands.'],
        where: '🛡 Admin → 🤖 AI calls.',
        tip: 'Start with trainees who have their hand up.' },
      { icon: '👂', title: 'Following a call', points: [
          '👂 Follow: what\'s being said, line by line, and the trainee\'s note as they type it.',
          'The case file the trainee is working from, and whether it\'s the call\'s case.',
          '⏹ ends an AI call; it is graded as it stands.',
          '📋 Review opens the call once it ends: the recording, the note, the transcript and the AI\'s scorecard.'],
        where: '🛡 Admin → 🤖 AI calls → 👂 Follow.',
        tip: 'Follow a call or two from each batch to see where they struggle.' },
      { icon: '📋', title: 'Graded calls', points: [
          '📋 Graded mock calls (on by default) also count in the trainee\'s course on the Virtual Circle Portal.',
          'The AI listens to the recording and scores each metric of the line\'s Mock Calls Metrics, 1 to 5 with feedback, once the trainee submits the note.',
          'On a call\'s page you can change any score or feedback and 📨 Send your own review; ✨ Grade again asks the AI once more.',
          '📋 Graded Calls: each trainee\'s Reception, Calendar and Intake grades, with ⬇ Export CSV.'],
        where: '🛡 Admin → 📋 Graded Calls · a call\'s page.',
        tip: 'Play the recording before you change a grade.' },
      { icon: '👥', title: 'Call Logs and Trainee Monitoring', points: [
          '🗂 Call Logs: every AI call, its recording and its scorecard, filtered by batch, trainee and 🤖 Sent by a trainer. 🧹 Clear this batch\'s call logs empties one batch\'s logs.',
          '📊 Trainee Monitoring (Utilization): the AI calls each trainee took, the time on the line, the callers that rang out, the holds and transfers they used, their average and their 💬 messaging threads. ⬇ Export CSV takes the table away.'],
        where: '🛡 Admin → 🗂 Call Logs · 📊 Trainee Monitoring.',
        tip: 'Compare a batch\'s averages before you send the next round of callers.' },
      { icon: '📚', title: 'The Scenario Picker', points: [
          '🎭 The Scenario Picker lists every call, by program, line and level, on the firm\'s case files. 🤖 Send to trainees rings trainees with that caller; 🎧 Try it takes it yourself.',
          '⧉ Copy a built-in call to change it, or ＋ Write a new call: the caller, the case, the script, the goals.',
          'The built-in calls are CASEVINE\'s own Call Sim calls.'],
        where: '🛡 Admin → 🎭 Scenario Picker.',
        tip: 'Write a call for anything the batch keeps getting wrong.' },
      { icon: '⚙️', title: 'Setup, Try practice and this Blueprint', points: [
          '⚙️ Setup: today\'s numbers, the grading settings (graded by default, the pass mark, the metric weights), the AI test and an audio check.',
          '🎧 Try practice: take a practice call with the AI caller yourself, as a trainee would.',
          '🧭 Blueprint: the Trainee blueprint is the deck to share on day one; ⬇ Download PDF gives either as a handout.'],
        where: '🛡 Admin → ⚙️ Setup · 🎧 Try practice · 🧭 Blueprint.',
        tip: 'Take a practice call yourself before a new batch\'s first session.' }
    ]
  };

  // The deployed version: the page\'s ETag (it changes with every deploy), shortened.
  let ver = null;
  function version() {
    if (ver) return ver;
    ver = fetch(location.pathname, { method: 'HEAD', cache: 'no-store' })
      .then(r => { const t = (r.headers.get('etag') || '').replace(/^W\//, '').replace(/[^A-Za-z0-9]/g, ''); return t ? 'deploy ' + t.slice(0, 8) : ''; })
      .catch(() => '');
    return ver;
  }
  window.TVC_BLUEPRINT = {
    product: 'Virtual Circle RING CIRCLE',
    site: 'RING CIRCLE',
    file: 'RING_CIRCLE',
    logo: 'ringcircle-mark.png',
    brand: 'The Virtual Circle',
    trainee: TRAINEE,
    trainer: TRAINER,
    // trainers get both decks; trainees the trainee deck
    role: () => { const A = window.App; if (!A || !A.me) return null; return A.trainer() ? 'trainer' : 'trainee'; },
    version
    // No Blueprint button: the Main Portal's 🧭 Blueprint page is where the blueprints live. The trainer
    // deck opens only from its own address, #/blueprint, which that page links to (trainers only).
  };
  // #/blueprint (from the Main Portal): open the trainer deck once a trainer is signed in. The router sends an
  // unknown address to the home page, so the request is noted here, before it runs.
  const BP_LINK = /^#\/blueprint\/?$/;
  let bpPending = BP_LINK.test(location.hash);
  function openFromLink() {
    const A = window.App;
    if (!bpPending || !window.TVCBlueprint || !A || !A.me || !A.trainer()) return;
    bpPending = false;
    setTimeout(() => { try { TVCBlueprint.open('trainer'); } catch (e) { bpPending = true; } }, 0);
  }
  window.addEventListener('hashchange', () => { if (BP_LINK.test(location.hash)) { bpPending = true; openFromLink(); } });
  if (window.App && typeof App.header === 'function') {
    const header = App.header;
    App.header = function () { const r = header.apply(this, arguments); if (window.TVCBlueprint) TVCBlueprint.refresh(); openFromLink(); return r; };
  }
})();
