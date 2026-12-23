// CC0 Audio Engine (browser-only upgrade over Sfx in Feel.js).
// Plays curated CC0 .ogg/.mp3/.wav files from assets/audio/ through WebAudio buses (master → sfx/music/ambient),
// with random pitch/variant selection, ally attenuation, voice capping, smooth music crossfades, continuous loops,
// and automatic fallback to Sfx.playSynth when a file is unavailable (e.g. file:// CORS or still loading).
// All manifests, volume defaults, voice caps and fade durations live in CONFIG.audio (src/config.js).

(function installAudioEngine() {
  if (typeof window === 'undefined' || typeof Sfx === 'undefined' || typeof CONFIG === 'undefined') return;
  const CFG = CONFIG.audio;

  const A = {
    buses: null,         // { master, sfx, music, ambient }
    buffers: new Map(),  // relPath -> AudioBuffer
    loading: new Map(),  // relPath -> Promise<AudioBuffer|null>
    failed: new Set(),   // relPath
    voices: {},          // soundName -> count
    globalVoices: 0,
    loops: new Map(),    // id -> { src, gain }
    curMusic: null,      // { key, src, gain }
    pendingMusic: null,  // { key, opts }
    curAmbient: null,    // { key, src, gain, extra }
    pendingAmbient: null,
  };

  function ensureBuses() {
    if (!Sfx.ensure()) return false;
    if (A.buses) return true;
    const ctx = Sfx.ctx;
    const master = ctx.createGain();
    const sfx = ctx.createGain();
    const music = ctx.createGain();
    const ambient = ctx.createGain();
    sfx.connect(master);
    music.connect(master);
    ambient.connect(master);
    master.connect(ctx.destination);
    A.buses = { master, sfx, music, ambient };
    // Redirect legacy synth output through the SFX bus too.
    Sfx.master = sfx;
    syncVolumes();
    return true;
  }

  function syncVolumes() {
    if (!A.buses || !Sfx.ctx) return;
    const t = Sfx.ctx.currentTime;
    const muted = !!Settings.data.mute;
    A.buses.master.gain.setTargetAtTime(muted ? 0 : 1, t, 0.03);
    A.buses.sfx.gain.setTargetAtTime(Settings.volume('sfxVol'), t, 0.03);
    A.buses.music.gain.setTargetAtTime(Settings.volume('musicVol'), t, 0.05);
    A.buses.ambient.gain.setTargetAtTime(Settings.volume('ambientVol'), t, 0.05);
  }

  function loadBuffer(rel) {
    if (A.buffers.has(rel)) return Promise.resolve(A.buffers.get(rel));
    if (A.failed.has(rel)) return Promise.resolve(null);
    if (A.loading.has(rel)) return A.loading.get(rel);
    if (!ensureBuses()) return Promise.resolve(null);
    const p = fetch(CFG.base + rel)
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
      .then(ab => Sfx.ctx.decodeAudioData(ab))
      .then(buf => { A.buffers.set(rel, buf); A.loading.delete(rel); return buf; })
      .catch(() => { A.failed.add(rel); A.loading.delete(rel); return null; });
    A.loading.set(rel, p);
    return p;
  }

  function preloadCore() {
    if (Sfx.suppressed || !ensureBuses()) return;
    // Skip preload under file:// where browsers block fetch() for local files (synth fallback takes over cleanly).
    if (location.protocol === 'file:') return;
    for (const def of Object.values(CFG.sfx)) {
      for (const f of def.files) loadBuffer(f);
    }
  }

  function flushPending() {
    if (A.pendingMusic) { const p = A.pendingMusic; A.pendingMusic = null; Sfx.playMusic(p.key, p.opts); }
    if (A.pendingAmbient) { const p = A.pendingAmbient; A.pendingAmbient = null; Sfx.playAmbient(p.key, p.fade); }
  }

  function stopFade(entry, fade = CFG.stopFadeSec) {
    if (!entry || !Sfx.ctx) return;
    const t = Sfx.ctx.currentTime;
    try {
      entry.gain.gain.cancelScheduledValues(t);
      entry.gain.gain.setValueAtTime(entry.gain.gain.value, t);
      entry.gain.gain.linearRampToValueAtTime(0.0001, t + Math.max(0.05, fade));
      const src = entry.src, extra = entry.extra;
      setTimeout(() => {
        try { src.stop(); } catch {}
        try { src.disconnect(); } catch {}
        if (extra) for (const node of extra) { try { node.stop && node.stop(); } catch {} try { node.disconnect(); } catch {} }
        try { entry.gain.disconnect(); } catch {}
      }, Math.ceil(Math.max(0.05, fade) * 1000) + 80);
    } catch {}
  }

  // Soft procedural ocean wave ambient (used when ambient/ocean.flac is not bundled or fails to load).
  function createSynthOcean(targetGain) {
    const ctx = Sfx.ctx;
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 2.8;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 220;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    src.connect(filter);
    filter.connect(targetGain);
    src.start();
    lfo.start();
    return { src, extra: [filter, lfo, lfoGain] };
  }

  const origResume = Sfx.resume.bind(Sfx);
  Sfx.audio = A;
  Sfx.syncVolumes = syncVolumes;
  Sfx.preload = preloadCore;

  Sfx.resume = function () {
    origResume();
    if (!ensureBuses()) return;
    if (Sfx.ctx.state === 'suspended') {
      Sfx.ctx.resume().then(flushPending).catch(() => {});
    } else {
      flushPending();
    }
    if (!A.preloaded) { A.preloaded = true; preloadCore(); }
  };

  Sfx.play = function (name, opts = {}) {
    if (this.suppressed || Settings.data.mute || !ensureBuses()) return;
    if (this.ctx.state === 'suspended') return;
    const def = CFG.sfx[name];
    if (!def) return this.playSynth(name);

    const now = performance.now();
    const minGap = def.minGap || 0;
    if (minGap && this.last[name] && now - this.last[name] < minGap) return;

    if (A.globalVoices >= CFG.maxGlobalVoices) return;
    if ((A.voices[name] || 0) >= (def.maxVoices || CFG.defaultMaxVoices)) return;

    const file = def.files[Math.floor(Math.random() * def.files.length)];
    const buf = A.buffers.get(file);
    if (!buf) {
      if (location.protocol !== 'file:' && !A.failed.has(file)) loadBuffer(file);
      return this.playSynth(name);
    }

    this.last[name] = now;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const pv = def.pitchVar || 0;
    const baseRate = def.rate || 1;
    src.playbackRate.value = Math.max(0.25, baseRate * (1 + (Math.random() * 2 - 1) * pv));

    const allyMul = (!opts.full && typeof Feel !== 'undefined' && Feel.low(Feel.owner)) ? CFG.allyVol : 1;
    const gain = ctx.createGain();
    gain.gain.value = (def.vol == null ? CFG.defaultVol : def.vol) * (opts.vol == null ? 1 : opts.vol) * allyMul;
    src.connect(gain);
    gain.connect(A.buses.sfx);

    A.voices[name] = (A.voices[name] || 0) + 1;
    A.globalVoices++;
    src.onended = () => {
      A.voices[name] = Math.max(0, (A.voices[name] || 1) - 1);
      A.globalVoices = Math.max(0, A.globalVoices - 1);
      try { src.disconnect(); gain.disconnect(); } catch {}
    };
    src.start();
  };

  Sfx.startLoop = function (id, name, opts = {}) {
    if (this.suppressed || A.loops.has(id) || !ensureBuses()) return;
    if (this.ctx.state === 'suspended') return;
    if (opts.localOnly && typeof Feel !== 'undefined' && Feel.low(Feel.owner)) return;
    const def = CFG.sfx[name];
    if (!def) return;
    const file = def.files[0];
    const startWith = (buf) => {
      if (!buf || A.loops.has(id)) return;
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.value = (def.rate || 1) * (opts.rate || 1);
      const gain = ctx.createGain();
      const target = (def.vol == null ? CFG.defaultLoopVol : def.vol) * (opts.vol == null ? 1 : opts.vol);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(target, ctx.currentTime + CFG.loopFadeInSec);
      src.connect(gain);
      gain.connect(A.buses.sfx);
      src.start();
      A.loops.set(id, { src, gain });
    };
    const cached = A.buffers.get(file);
    if (cached) startWith(cached);
    else if (location.protocol !== 'file:' && !A.failed.has(file)) loadBuffer(file).then(startWith);
  };

  Sfx.stopLoop = function (id) {
    const entry = A.loops.get(id);
    if (!entry) return;
    A.loops.delete(id);
    stopFade(entry, CFG.loopFadeOutSec);
  };

  Sfx.stopAllLoops = function () {
    for (const [id, entry] of A.loops) stopFade(entry, CFG.allLoopsFadeOutSec);
    A.loops.clear();
  };

  Sfx.playMusic = function (key, opts = {}) {
    if (this.suppressed) return;
    const rel = CFG.music[key];
    if (!rel) return;
    if (A.curMusic && A.curMusic.key === key) return;
    if (!ensureBuses() || this.ctx.state === 'suspended') {
      A.pendingMusic = { key, opts };
      return;
    }
    if (location.protocol === 'file:') return;
    const fade = opts.fade != null ? opts.fade : CFG.crossfadeSec;
    const loop = opts.loop !== false;
    A.wantMusic = key;
    loadBuffer(rel).then(buf => {
      if (!buf || A.wantMusic !== key) return;
      if (A.curMusic && A.curMusic.key === key) return;
      if (A.curMusic) stopFade(A.curMusic, fade);
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = loop;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(1, ctx.currentTime + Math.max(0.08, fade));
      src.connect(gain);
      gain.connect(A.buses.music);
      src.start();
      A.curMusic = { key, src, gain };
    });
  };

  Sfx.stopMusic = function (fade = CFG.stopFadeSec) {
    A.wantMusic = null;
    A.pendingMusic = null;
    if (A.curMusic) { stopFade(A.curMusic, fade); A.curMusic = null; }
  };

  Sfx.playAmbient = function (key, fade = CFG.ambientFadeSec) {
    if (this.suppressed) return;
    if (A.curAmbient && A.curAmbient.key === key) return;
    if (!ensureBuses() || this.ctx.state === 'suspended') {
      A.pendingAmbient = { key, fade };
      return;
    }
    const startSynth = () => {
      if (A.wantAmbient !== key) return;
      if (A.curAmbient) stopFade(A.curAmbient, fade);
      const ctx = this.ctx;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.8, ctx.currentTime + Math.max(0.2, fade));
      gain.connect(A.buses.ambient);
      const o = createSynthOcean(gain);
      A.curAmbient = { key, src: o.src, gain, extra: o.extra };
    };
    A.wantAmbient = key;
    const rel = CFG.ambient[key];
    if (!rel || location.protocol === 'file:' || A.failed.has(rel)) { startSynth(); return; }
    loadBuffer(rel).then(buf => {
      if (A.wantAmbient !== key) return;
      if (!buf) { startSynth(); return; }
      if (A.curAmbient) stopFade(A.curAmbient, fade);
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(1, ctx.currentTime + Math.max(0.2, fade));
      src.connect(gain);
      gain.connect(A.buses.ambient);
      src.start();
      A.curAmbient = { key, src, gain };
    });
  };

  Sfx.stopAmbient = function (fade = CFG.stopFadeSec) {
    A.wantAmbient = null;
    A.pendingAmbient = null;
    if (A.curAmbient) { stopFade(A.curAmbient, fade); A.curAmbient = null; }
  };

  // Unlock WebAudio and flush pending menu/ambient music on the first user gesture anywhere on the page.
  const unlock = () => {
    if (!Sfx.ctx || Sfx.ctx.state === 'suspended' || A.pendingMusic || A.pendingAmbient) Sfx.resume();
  };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
    window.addEventListener(ev, unlock, { passive: true });
  }
})();
