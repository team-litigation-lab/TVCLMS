/* Phone sounds, all synthesized (no audio files):
     ring()       the phone ringing when an AI caller calls (double ring)
     endTone()    three short beeps when a call ends
   (The hold music the AI caller hears is ai-call.js's own.)
   Browsers only play sound after the person has clicked on the page; any click unlocks it. */
(function () {
  'use strict';
  const Ctx = window.AudioContext || window.webkitAudioContext;
  let ctx = null;
  function ac() {
    if (!ctx) { ctx = new Ctx(); if (window.VoIP && VoIP.Speaker) VoIP.Speaker.register(ctx); }   // 🔊 follows the speaker key
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  ['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, () => { try { ac(); } catch (e) {} }, { capture: true, passive: true }));

  function tone(freqs, at, dur, gain, dest, type) {
    const c = ac(), g = c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.015);
    g.gain.setValueAtTime(gain, Math.max(at + 0.02, at + dur - 0.03));
    g.gain.linearRampToValueAtTime(0, at + dur);
    g.connect(dest);
    freqs.forEach((f) => { const o = c.createOscillator(); o.type = type || 'sine'; o.frequency.value = f; o.connect(g); o.start(at); o.stop(at + dur + 0.05); });
  }

  let loop = null;
  function stop() { if (!loop) return; clearInterval(loop.timer); try { loop.bus.disconnect(); } catch (e) {} loop = null; }
  function play(kind, pattern, freqs, gain) {
    stop();
    let c; try { c = ac(); } catch (e) { return; }
    const bus = c.createGain(); bus.connect(c.destination);
    const period = pattern.reduce((a, [on, off]) => a + on + off, 0);
    let next = c.currentTime + 0.05;
    const schedule = () => { while (next < c.currentTime + period + 0.5) { let t = next; pattern.forEach(([on, off]) => { tone(freqs, t, on, gain, bus); t += on + off; }); next += period; } };
    schedule();
    loop = { kind, bus, timer: setInterval(schedule, 500) };
  }

  const Sounds = {
    unlock: ac,
    ring() { play('ring', [[0.4, 0.2], [0.4, 2.0]], [400, 450], 0.16); },
    stop,
    playing() { return loop ? loop.kind : null; },
    endTone() { try { const c = ac(); for (let i = 0; i < 3; i++) tone([480, 620], c.currentTime + 0.05 + i * 0.5, 0.25, 0.06, c.destination); } catch (e) {} }
  };
  window.Sounds = Sounds;
})();
