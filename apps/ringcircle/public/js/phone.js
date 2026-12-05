/* =========================================================
   The phone's plumbing (AI calls only: there is no call between people)
   ---------------------------------------------------------
   Board      this page's line to the Switchboard (a WebSocket that
              reconnects on its own, pings every 20 s, and queues
              messages while it is reconnecting): who is online, a
              trainer sending an AI caller to a trainee's phone, and
              a grade landing.
   Mic        opens the microphone with echo cancellation, and follows
              a headset that is plugged in or swapped mid-call.
   Speaker    where the AI caller plays (headset or speakers).
   toWav8k / uploadForGrading   the AI call's recording as the 8 kHz
              WAV the AI grader listens to, with the dead air measured.
   ========================================================= */
(function () {
  'use strict';

  class Board {
    constructor() { this.ws = null; this.handlers = {}; this.queue = []; this.stopped = true; this.backoff = 1000; this.up = false; this.cid = null; this.fails = 0; }
    on(t, fn) { (this.handlers[t] = this.handlers[t] || []).push(fn); return this; }
    emit(t, m) { (this.handlers[t] || []).forEach((fn) => { try { fn(m); } catch (e) { console.error(e); } }); (this.handlers['*'] || []).forEach((fn) => { try { fn(m); } catch (e) {} }); }
    connect() {
      this.stopped = false;
      if (this.ws && this.ws.readyState <= 1) return;
      // The sign-in token travels as a subprotocol, not in the URL.
      const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
      let ws;
      try { ws = new WebSocket(url, ['mcv', API.token || '']); } catch (e) { return this.retry(); }
      this.ws = ws;
      ws.onopen = () => { this.backoff = 1000; clearInterval(this.ping); this.ping = setInterval(() => { if (ws.readyState === 1) ws.send('ping'); }, 20000); };
      ws.onmessage = (ev) => {
        if (ev.data === 'pong') return;
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.t === 'hello') {
          this.up = true; this.cid = m.cid; this.fails = 0;
          this.emit('up', m);
          const q = this.queue; this.queue = [];
          q.forEach((x) => this.send(x));
        }
        this.emit(m.t, m);
      };
      ws.onclose = (ev) => {
        clearInterval(this.ping);
        const was = this.up; this.up = false;
        if (this.ws === ws) this.ws = null;
        if (was) this.emit('down', { code: ev.code });
        if (ev.code === 1008 || ev.code === 4001) return;
        this.retry();
      };
      ws.onerror = () => {};
    }
    retry() {
      if (this.stopped) return;
      // Several failures in a row: maybe the sign-in expired (a refused WebSocket can't say why).
      if (++this.fails >= 3) { this.fails = 0; this.emit('trouble', {}); }
      clearTimeout(this.rt);
      this.rt = setTimeout(() => this.connect(), this.backoff);
      this.backoff = Math.min(this.backoff * 1.7, 10000);
    }
    send(obj) {
      if (this.ws && this.ws.readyState === 1 && this.up) { this.ws.send(JSON.stringify(obj)); return true; }
      if (this.queue.length < 300) this.queue.push(obj);
      return false;
    }
    close() { this.stopped = true; clearTimeout(this.rt); clearInterval(this.ping); if (this.ws) try { this.ws.close(1000); } catch (e) {} this.ws = null; this.up = false; }
  }

  /* 🎤 The microphone. Which one: the trainee's choice in 🎧 Audio check; otherwise the computer's default, unless that is a
     laptop's built-in microphone while a headset's microphone is plugged in (Windows often leaves the default on the
     laptop): then the headset's. A headset unplugged, swapped or reconnected mid-call doesn't leave the call silent: the
     new microphone takes over (swap), and every call, mix, recording and AI caller using the old one moves to it (onChange). */
  const MIC_KEY = 'mcv_mic';
  const HEADSET_IN = /headset|headphone|earphone|earbud|airpods|buds|hands-?free|bluetooth|usb|jabra|plantronics|poly\b|logitech|sennheiser|epos|hyperx|razer|corsair|steelseries|yealink|koss|anker|soundcore/i;
  const BUILTIN_IN = /built-?in|internal|integrated|microphone array|realtek|intel|smart sound|webcam|camera|macbook|imac/i;
  const BLUETOOTH = /hands-?free|bluetooth|airpods|buds|\bbt\b/i;
  const Mic = {
    stream: null, chosen: '', listeners: new Set(),
    load() { try { this.chosen = localStorage.getItem(MIC_KEY) || ''; } catch (e) {} return this; },
    async inputs() {
      try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'); } catch (e) { return []; }
    },
    // The device to ask for ('' = the computer's default).
    async pick() {
      const list = await this.inputs();
      if (this.chosen && list.some((d) => d.deviceId === this.chosen)) return this.chosen;
      const def = list.find((d) => d.deviceId === 'default') || null;
      if (!def || !def.label) return '';   // no names until the microphone is allowed: the default, and pick again once it is
      const defName = def.label.replace(/^(Default|Communications) - /, '');
      if (HEADSET_IN.test(defName) || !BUILTIN_IN.test(defName)) return '';
      const real = list.filter((d) => !['default', 'communications', ''].includes(d.deviceId));
      const headset = real.find((d) => HEADSET_IN.test(d.label) && !BUILTIN_IN.test(d.label));
      return headset ? headset.deviceId : '';
    },
    async get(id) {
      const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
      if (id) audio.deviceId = { exact: id };
      try { return await navigator.mediaDevices.getUserMedia({ audio }); }
      catch (e) {
        if (id && e && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError' || e.name === 'NotReadableError')) { delete audio.deviceId; return navigator.mediaDevices.getUserMedia({ audio }); }
        throw e;
      }
    },
    async open() {
      if (this.stream && this.stream.getAudioTracks().some((t) => t.readyState === 'live')) return this.stream;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('This browser can\'t use a microphone here. Use Chrome or Edge on a computer, over https.'), { code: 'NO_MIC' });
      let id = '';
      try {
        id = await this.pick();
        this.stream = await this.get(id);
        // The first time, the microphone's names were hidden until now: if a headset's microphone should have been used, use it.
        if (!id) { const better = await this.pick(); if (better && better !== this.settings().deviceId) { const s = await this.get(better).catch(() => null); if (s) { this.stream.getTracks().forEach((t) => t.stop()); this.stream = s; } } }
      } catch (e) {
        const blocked = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
        throw Object.assign(new Error(blocked ? 'The microphone is blocked. Click the 🔒 in the address bar, allow the microphone, then try again.' : 'No microphone was found. Plug in a headset, then try again.'), { code: 'NO_MIC' });
      }
      this.watch();
      Speaker.apply().catch(() => {});   // the headset's own earpiece (a Bluetooth headset's hands-free output) once its microphone is open
      return this.stream;
    },
    close() { if (this.stream) this.stream.getTracks().forEach((t) => { try { t.onended = null; t.stop(); } catch (e) {} }); this.stream = null; },
    track() { return this.stream ? this.stream.getAudioTracks()[0] : null; },
    settings() { const t = this.track(); try { return (t && t.getSettings && t.getSettings()) || {}; } catch (e) { return {}; } },
    label() { const t = this.track(); return t ? t.label || '' : ''; },
    isBluetooth() { return BLUETOOTH.test(this.label()); },
    isHeadset() { return HEADSET_IN.test(this.label()) && !BUILTIN_IN.test(this.label()); },
    watch() { const t = this.track(); if (t) t.onended = () => { if (this.track() === t) this.swap(true).catch(() => {}); }; },
    // Move to the microphone that should be in use now. force: even if it's the same device (the old one stopped working).
    async swap(force) {
      if (!this.stream || this.swapping) return;
      this.swapping = true;
      try {
        const old = this.track(), oldStream = this.stream;
        const id = await this.pick();
        const now = this.settings().deviceId;
        if (!force && old && old.readyState === 'live' && (id ? id === now : true)) return;
        let next;
        try { next = await this.get(id); } catch (e) { console.warn('microphone', e && e.message); return; }
        const t = next.getAudioTracks()[0];
        if (old && t) t.enabled = old.enabled;   // a muted call stays muted
        this.stream = next;
        this.watch();
        this.listeners.forEach((f) => { try { f(next, old, oldStream); } catch (e) { console.warn('microphone listener', e); } });
        if (oldStream) oldStream.getTracks().forEach((x) => { try { x.onended = null; x.stop(); } catch (e) {} });
        await Speaker.apply();
      } finally { this.swapping = false; }
    },
    // 🎧 Audio check: the trainee's choice ('' = automatic). A call in progress moves to it.
    async choose(id) {
      this.chosen = id || '';
      try { if (this.chosen) localStorage.setItem(MIC_KEY, this.chosen); else localStorage.removeItem(MIC_KEY); } catch (e) {}
      if (this.stream) await this.swap(true);
    },
    onChange(f) { this.listeners.add(f); return () => this.listeners.delete(f); }
  }.load();

  /* A recording as 8 kHz mono WAV (phone quality, small enough for the AI to grade: up to 15 minutes),
     and the dead air in it: stretches of 4 seconds or more where nobody speaks (hold music is sound,
     so a hold isn't dead air). Returns { wav, stats: { durationSec, deadAir: { count, total, longest, gaps } } }. */
  async function toWav8k(blob) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const c = new Ctx();
    const buf = await c.decodeAudioData(await blob.arrayBuffer());
    try { c.close(); } catch (e) {}
    const rate = 8000, secs = Math.min(buf.duration, 15 * 60);
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(secs * rate)), rate);
    const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
    const out = await off.startRendering();
    const pcm = out.getChannelData(0);
    const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const w = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); view.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); w(36, 'data'); view.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) { const s = Math.max(-1, Math.min(1, pcm[i])); view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    return { wav: new Blob([view.buffer], { type: 'audio/wav' }), stats: deadAir(pcm, rate) };
  }

  // Silence = 200 ms frames quieter than the call's own noise floor (×3, at least -46 dB); 4 s or more in a row is dead air.
  function deadAir(pcm, rate) {
    const frame = Math.round(rate / 5), n = Math.floor(pcm.length / frame);
    const rms = new Float32Array(n);
    for (let f = 0; f < n; f++) { let s = 0; for (let i = f * frame; i < (f + 1) * frame; i++) s += pcm[i] * pcm[i]; rms[f] = Math.sqrt(s / frame); }
    const sorted = Array.from(rms).sort((a, b) => a - b);
    const floor = sorted[Math.floor(sorted.length * 0.1)] || 0;
    const thr = Math.max(0.005, floor * 3);
    const gaps = [];
    let run = 0;
    const edge = 5;   // ignore the first and last second (picking up, hanging up)
    for (let f = edge; f <= n - edge; f++) {
      if (f < n - edge && rms[f] < thr) { run++; continue; }
      if (run * 0.2 >= 4) gaps.push([Math.round((f - run) * 0.2 * 10) / 10, Math.round(run * 0.2 * 10) / 10]);
      run = 0;
    }
    const total = gaps.reduce((a, g) => a + g[1], 0);
    return { durationSec: Math.round(pcm.length / rate), deadAir: { count: gaps.length, total: Math.round(total), longest: gaps.reduce((a, g) => Math.max(a, g[1]), 0), gaps: gaps.slice(0, 20) } };
  }

  // After a call: the copy the AI grades from, uploaded with what was measured in it.
  async function uploadForGrading(callId, blob) {
    const { wav, stats } = await toWav8k(blob);
    await API.postBlob(`/api/recording/put?id=${encodeURIComponent(callId)}&kind=grade`, wav, 'audio/wav', { 'X-Audio-Stats': JSON.stringify(stats) });
    return stats;
  }

  // Microphone level (0 to 1) for the mic check and the "you're talking" light.
  function meter(stream, onLevel) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const c = new Ctx(), src = c.createMediaStreamSource(stream), an = c.createAnalyser();
    an.fftSize = 512; src.connect(an);
    const data = new Uint8Array(an.fftSize);
    let raf;
    const tick = () => { an.getByteTimeDomainData(data); let peak = 0; for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i] - 128)); onLevel(Math.min(1, peak / 64)); raf = requestAnimationFrame(tick); };
    tick();
    return () => { cancelAnimationFrame(raf); try { c.close(); } catch (e) {} };
  }

  /* 🔊 Speaker: where the call is heard, like a desk phone's speaker key.
     Off: the headset (the computer's default audio output). On: the speakers, so a room can listen.
     The call audio, the phone's sounds (ringing, ringback, keypad tones) and the AI caller all follow it.
     Chrome and Edge can send audio to a chosen output (setSinkId); the speaker is found by its name
     ("Speakers", "Built-in", "Realtek"…) unless the audio check sets one. Kept on this computer. */
  const SPK_KEY = 'mcv_speaker';
  const SPK_NAME = /speaker|built-?in|internal|realtek|lautsprecher|altavoz|haut-parleur|alto-falante|altoparlant/i;
  const NOT_SPK = /headset|headphone|earphone|earbud|airpods|buds|hands-?free|bluetooth/i;
  const Speaker = {
    on: false, headset: '', speaker: '', targets: new Set(), listeners: new Set(), followers: new Set(), last: null,
    load() { try { Object.assign(this, JSON.parse(localStorage.getItem(SPK_KEY) || '{}')); } catch (e) {} return this; },
    store() { try { localStorage.setItem(SPK_KEY, JSON.stringify({ on: this.on, headset: this.headset, speaker: this.speaker })); } catch (e) {} },
    supported() { return !!(window.HTMLMediaElement && 'setSinkId' in HTMLMediaElement.prototype); },
    async outputs() {
      try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput'); } catch (e) { return []; }
    },
    // The outputs to use: { headset, speaker } device ids, their names, and whether the speaker is a different output.
    async route() {
      const list = await this.outputs();
      const real = list.filter((d) => !['default', 'communications', ''].includes(d.deviceId));
      const def = list.find((d) => d.deviceId === 'default') || real[0] || null;
      const has = (id) => id && list.some((d) => d.deviceId === id);
      // Speaker off: the output the trainee chose; otherwise, when the microphone in use is a headset's, that headset's own
      // earpiece (the output in its group: a Bluetooth headset's hands-free output, which is the only one that plays while its
      // microphone is open, or a USB headset that isn't the computer's default); otherwise the computer's default output.
      let headset = has(this.headset) ? this.headset : '';
      if (!headset && Mic.stream && (Mic.isHeadset() || Mic.isBluetooth())) {
        const g = Mic.settings().groupId;
        const own = g && real.find((d) => d.groupId === g);
        if (own) headset = own.deviceId;
      }
      if (!headset) headset = 'default';
      let speaker = has(this.speaker) ? list.find((d) => d.deviceId === this.speaker) : null;
      if (!speaker) {
        const other = real.filter((d) => !def || d.groupId !== def.groupId);
        speaker = other.find((d) => SPK_NAME.test(d.label) && !NOT_SPK.test(d.label))
          || (def && SPK_NAME.test(def.label) && !NOT_SPK.test(def.label) ? def : null)
          || other.find((d) => !NOT_SPK.test(d.label)) || null;
      }
      const name = (id) => { const d = list.find((x) => x.deviceId === id); return d ? d.label.replace(/^(Default|Communications) - /, '') : ''; };
      const speakerId = speaker ? speaker.deviceId : headset;
      const same = (a, b) => { const x = list.find((d) => d.deviceId === a), y = list.find((d) => d.deviceId === b); return a === b || (x && y && x.groupId && x.groupId === y.groupId); };
      return { list, headset, speaker: speakerId, headsetName: name(headset) || 'the computer\'s sound', speakerName: name(speakerId) || 'the computer\'s sound', separate: !same(headset, speakerId) };
    },
    async sinkId() {
      const r = this.last = await this.route(); return this.on ? r.speaker : r.headset;
    },
    // A <audio> element or an AudioContext that plays call audio.
    async register(target) { if (!target) return; this.targets.add(target); try { await this.applyTo(target, await this.sinkId()); } catch (e) {} },
    unregister(target) { this.targets.delete(target); },
    async applyTo(t, id) {
      if (!t || typeof t.setSinkId !== 'function' || (t.state === 'closed')) return;
      const want = id === 'default' ? '' : id;
      if ((t.sinkId || '') === want || (t.sinkId && t.sinkId.type === 'none')) return;
      try { await t.setSinkId(want); } catch (e) { console.warn('setSinkId', e && e.message); }
    },
    async apply() {
      const id = await this.sinkId();
      await Promise.all([...this.targets].map((t) => this.applyTo(t, id)));
      this.followers.forEach((f) => { try { f(); } catch (e) { this.followers.delete(f); } });
      return id;
    },
    // Turn the speaker on or off. Returns a note when there's nothing to switch to.
    async set(on) {
      this.on = !!on; this.store();
      await this.apply();
      const r = this.last || {};
      let note = '';
      if (!this.supported()) note = 'This browser can\'t choose where sound plays: use Chrome or Edge.';
      else if (this.on && !r.separate) note = (r.list || []).length > 1 || (r.list || []).some((d) => d.label) ? `There's no separate speaker: the call plays on ${r.speakerName}. Choose one in 🎧 Audio check.` : 'Allow the microphone (🎧 Audio check) so the phone can find your speakers.';
      this.listeners.forEach((f) => { try { f(this.on); } catch (e) {} });
      return { on: this.on, note, name: this.on ? r.speakerName : r.headsetName };
    },
    toggle() { return this.set(!this.on); },
    onChange(f) { this.listeners.add(f); }
  }.load();
  let devTimer = null;
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => {
    clearTimeout(devTimer);
    devTimer = setTimeout(() => { Mic.swap(false).catch(() => {}).then(() => Speaker.apply()).catch(() => {}); }, 600);
  });
  // 🔉 The call volume, kept on this computer (0–1).
  const VOL_KEY = 'mcv_volume';
  function volume() { try { const v = parseFloat(localStorage.getItem(VOL_KEY)); return isFinite(v) ? Math.max(0, Math.min(1, v)) : 1; } catch (e) { return 1; } }
  function setVolume(v) { try { localStorage.setItem(VOL_KEY, String(v)); } catch (e) {} }

  window.VoIP = { Board, Mic, toWav8k, uploadForGrading, meter, Speaker, volume, setVolume };
})();
