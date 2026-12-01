'use strict';
// ---------- the sound of the world: everything is synthesised live with WebAudio ----------
// The weather: the wind (a low bed, and a whistle in the stronger gusts), gusts hissing through the grass, the rain (a quiet hiss,
// with separate drops falling, and dripping after it has passed) and thunder. And the land the camera is over (R.share, see
// viewShare): the sea's wash and its waves breaking, louder the nearer the coast; birds by day over the open country (most in spring,
// few in winter, none in the rain), and crickets on summer nights over the grass.
// All of it follows env (env.js): call Sfx.update(dt) once a frame. Sfx.init() must be called from a click or a key press, since a
// browser lets a page start sound only after the person has done something on it.
const Sfx = {
  ac: null, ready: false, muted: false, vol: 0.8,
  t: { sw: 0, rustle: 3, drop: 0, wave: 2, bird: 2, cricket: 1 },
  swV: 0.3, swT: 0.3, _amb: false,
  init(ctx) {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC && !ctx) return;
    const ac = this.ac = ctx || new AC();
    const g = (v, to) => { const n = ac.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 3; comp.connect(ac.destination);
    this.master = g(this.muted ? 0 : this.vol, comp);
    // reverb. the tail is darkened, so that it reads as open air and not as hiss
    const len = (ac.sampleRate * 2.6) | 0, ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.1) * (i < 400 ? i / 400 : 1); }
    this.rev = ac.createConvolver(); this.rev.buffer = ir; this.revOut = g(0.4, this.master); { const rlp = ac.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 4800; this.rev.connect(rlp); rlp.connect(this.revOut); }
    this.fx = g(0.9, this.master);
    this.surf = g(1, this.master);
    // noise sources: white, and brown (a softer, lower rush)
    const nb = this.noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const bb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), bd = bb.getChannelData(0); let lastv = 0; for (let i = 0; i < bd.length; i++) { lastv = (lastv + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = lastv * 3.5; }
    const loop = (buf) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
    const flt = (type, f, q) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; };
    // wind
    this.windF = flt('lowpass', 400, 0.3); this.windG = g(0, this.surf); loop(bb).connect(this.windF); this.windF.connect(this.windG);
    this.wind2F = flt('bandpass', 1500, 2.2); this.wind2G = g(0, this.surf); loop(nb).connect(this.wind2F); this.wind2F.connect(this.wind2G);
    // rain
    const rh = flt('highpass', 1500), rl = flt('lowpass', 6200); this.rainG = g(0, this.surf); loop(nb).connect(rh); rh.connect(rl); rl.connect(this.rainG);
    const rl2 = flt('lowpass', 420); this.rainLowG = g(0, this.master); loop(bb).connect(rl2); rl2.connect(this.rainLowG);
    // the sea's wash: a low rush under everything near the coast (its waves breaking are separate sounds: see update)
    const sl = flt('lowpass', 520, 0.4); this.seaG = g(0, this.surf); loop(bb).connect(sl); sl.connect(this.seaG);
    this.ready = true;
  },
  // a bird: one of a few kinds of song, from somewhere to one side
  birdSong(pan, k) {
    const kind = ri(4), v = 0.01 + 0.016 * Math.min(1, k);
    if (kind === 0) { const f = rr(3200, 5200); for (let i = 0, n = 6 + ri(10); i < n; i++) this.tone('sine', f, f * 0.92, 0.035, v, pan, true, 0.004, i * 0.055); } // a trill
    else if (kind === 1) { let t = 0, f = rr(2400, 3800); for (let i = 0, n = 4 + ri(6); i < n; i++) { const f2 = clamp(f * rr(0.8, 1.3), 1800, 6000); this.tone('sine', f, f2, rr(0.05, 0.12), v, pan, true, 0.006, t); t += rr(0.07, 0.16); f = f2; } } // a warble
    else if (kind === 2) { const f = rr(2600, 3600); this.tone('sine', f, f * 0.98, 0.16, v, pan, true, 0.01, 0); this.tone('sine', f * 0.8, f * 0.78, 0.2, v, pan, true, 0.01, 0.22); } // a call, falling
    else for (let i = 0, n = 2 + ri(3); i < n; i++) { const f = rr(4000, 6000); this.tone('sine', f, f * 0.6, 0.03, v * 0.8, pan, true, 0.003, i * rr(0.09, 0.2)); } // chirps
  },
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.vol, this.ac.currentTime, 0.1); },
  out(vol, pan, rev) {
    const ac = this.ac, g = ac.createGain(); g.gain.value = this._amb ? vol * 5 : vol;
    const dest = this._amb ? this.surf : this.fx;
    if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan || 0; g.connect(p); p.connect(dest); if (rev) p.connect(this.rev); }
    else { g.connect(dest); if (rev) g.connect(this.rev); }
    return g;
  },
  tone(type, f0, f1, dur, vol, pan, rev, at, delay) {
    const ac = this.ac, t = ac.currentTime + (delay || 0), o = ac.createOscillator(), e = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(1, t + (at || 0.005)); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(e); e.connect(this.out(vol, pan, rev)); o.start(t); o.stop(t + dur + 0.05);
  },
  noise(ftype, f0, f1, q, dur, vol, pan, rev, delay, at) {
    const ac = this.ac, t = ac.currentTime + (delay || 0), s = ac.createBufferSource(), f = ac.createBiquadFilter(), e = ac.createGain();
    s.buffer = this.noiseBuf; s.loop = true; f.type = ftype; f.Q.value = q || 1; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(1, t + (at || 0.006)); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(e); e.connect(this.out(vol, pan, rev)); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  },
  // one roll of thunder: low noise whose loudness swells and sinks several times, as the sound comes in from along the stroke
  // and back off the hills. no two are alike: the number of swells, their height and their spacing are drawn afresh each time
  rumble(t0, dur, f0, f1, vol, pan, swells) {
    const ac = this.ac, s = ac.createBufferSource(), f = ac.createBiquadFilter(), e = ac.createGain();
    s.buffer = this.noiseBuf; s.loop = true; f.type = 'lowpass'; f.Q.value = 0.7; f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    e.gain.setValueAtTime(0.0001, t0); let t = t0;
    for (let k = 0; k < swells && t < t0 + dur - 0.2; k++) {
      const seg = dur / swells * rr(0.55, 1.5), peak = (1 - k / swells * 0.75) * rr(0.4, 1), up = Math.min(seg * rr(0.12, 0.45), 0.9), end = Math.min(t0 + dur, t + seg);
      e.gain.linearRampToValueAtTime(peak, Math.min(end, t + up)); e.gain.linearRampToValueAtTime(peak * rr(0.12, 0.5), end); t = end;
    }
    e.gain.linearRampToValueAtTime(0.0001, t0 + dur + 0.4);
    s.connect(f); f.connect(e); e.connect(this.out(vol, pan, true)); s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.5);
  },
  // thunder. far off it is only a long low grumble; nearer, a heavier roll with a second one answering it from another quarter;
  // close by, a crack and a tearing sound first, then the boom, then the long tail rolling away
  thunder(delay, far) {
    if (!this.ready || this.muted) return;
    const t0 = this.ac.currentTime + (delay || 0), d = far ? rr(0.7, 1) : Math.pow(Math.random(), 1.4) * 0.65, p = rr(-0.7, 0.7);
    if (d > 0.68) { // far
      const v = 0.26 + (1 - d) * 0.4;
      this.rumble(t0, rr(5, 9), rr(120, 190), rr(32, 46), v, p, 4 + ri(5));
      if (chance(0.55)) this.rumble(t0 + rr(1.2, 3.5), rr(4, 8), rr(90, 150), 34, v * 0.7, -p * rr(0.4, 1), 3 + ri(5));
      return;
    }
    const near = d < 0.22, v = 0.95 - d * 0.5;
    if (near) { // the crack, and the air tearing
      this.noise('highpass', rr(2200, 3400), 700, 1, rr(0.1, 0.28), 0.24, p, true, delay);
      this.noise('bandpass', rr(700, 1500), 240, 0.8, rr(0.4, 0.9), 0.3, p, true, (delay || 0) + 0.03);
      if (chance(0.5)) this.noise('highpass', rr(1800, 2800), 600, 1, rr(0.08, 0.2), 0.16, -p, true, (delay || 0) + rr(0.12, 0.3));
      this.tone('sine', rr(58, 74), 30, rr(0.7, 1.2), 0.3, 0, true, 0.01, delay);
    }
    this.rumble(t0 + (near ? 0.05 : 0), rr(2.6, 4.4), near ? rr(420, 620) : rr(240, 380), rr(44, 60), v, p, 2 + ri(3));
    this.rumble(t0 + rr(0.5, 1.4), rr(5, 9), rr(110, 170), rr(32, 44), v * 0.8, -p * rr(0.3, 1), 4 + ri(5));
    if (chance(0.6)) this.rumble(t0 + rr(2.5, 5), rr(4, 7), rr(80, 120), 32, v * 0.5, rr(-0.8, 0.8), 3 + ri(4));
  },
  update(dt) {
    if (!this.ready) return; const ac = this.ac, now = ac.currentTime, Q = this.t;
    const set = (p, v, tc) => p.setTargetAtTime(v, now, tc || 0.4);
    const winter = env.season === 3, rain = env.rain, wind = env.wind.s;
    // a slow tide under everything: the gusts. it is why no two minutes sound alike
    Q.sw -= dt; if (Q.sw <= 0) { Q.sw = rr(2.5, 9); this.swT = Math.pow(Math.random(), 1.6); }
    this.swV += (this.swT - this.swV) * Math.min(1, dt / 2.2);
    const gust = this.swV;
    set(this.windG.gain, (0.008 + wind * 0.13) * (0.2 + gust) * (winter ? 1.3 : 1), 0.9); this.windF.frequency.setTargetAtTime(240 + gust * 480 + wind * 180, now, 1.2);
    set(this.wind2G.gain, wind * Math.max(0, gust - 0.55) * 0.045 * (winter ? 1.6 : 1), 0.8); this.wind2F.frequency.setTargetAtTime(1200 + gust * 900, now, 1.5);
    const rn = Math.min(rain, 0.6); // rain is a quiet bed under its own separate drops, and a storm's rain is no louder than heavy rain: the thunder carries the storm
    set(this.rainG.gain, rn * 0.05 * (0.8 + gust * 0.4)); set(this.rainLowG.gain, rn * 0.055);
    if (this.muted) return;
    this._amb = true;
    // ----- wind in the grass: each gust is its own hiss, somewhere off to one side (fainter and higher in winter, when the grass is short) -----
    const sh = R.share || {}, grassy = 0.5 + (sh.open || 0) * 0.8;
    Q.rustle -= dt; if (Q.rustle <= 0) { Q.rustle = rr(1.5, 6) / Math.max(0.15, wind * (0.3 + gust)); if (wind > 0.12 && gust > 0.3) { const hi = winter ? 1.5 : 1; this.noise('bandpass', rr(2600, 5200) * hi, rr(1800, 3400) * hi, 0.7, rr(1.2, 2.8), (0.005 + wind * 0.03) * gust * 0.4 * (winter ? 0.5 : 1) * grassy, rr(-0.9, 0.9), false, 0, rr(0.25, 0.7)); } }
    // ----- rain: over the bed, only the wet sounds: drops into water while it falls, and the dripping after it has passed -----
    if (rn > 0.05 || env.wet > 0.3) {
      const rate = rn > 0.05 ? 1.2 + rn * 10 : 0.3; Q.drop -= dt; let guard = 0;
      while (Q.drop <= 0 && guard++ < 3) { Q.drop += -Math.log(Math.random() + 1e-6) / rate; const p = rr(-1, 1), k = rn > 0.05 ? 0.4 + rn : 0.5, f = rr(900, 2300); this.tone('sine', f, f * 0.6, 0.05, rr(0.006, 0.016) * k, p, false, 0.003); }
    }
    this._amb = false;
    // ----- the sea: its wash and its waves breaking, by how much of it is in view and how near the coast is -----
    const sea = Math.min(1, (sh.sea || 0) * 1.8 + Math.max(0, 1 - (sh.coast || 0) / 40) * 0.5);
    set(this.seaG.gain, sea * (0.05 + wind * 0.05), 1.5);
    Q.wave -= dt; if (Q.wave <= 0) { Q.wave = rr(4, 9); if (sea > 0.05) this.noise('bandpass', rr(500, 900), rr(260, 380), 0.6, rr(2.2, 3.6), sea * (0.035 + wind * 0.04), rr(-0.7, 0.7), true, 0, rr(0.5, 1.2)); }
    // ----- creatures -----
    const day = clamp(env.light, 0, 1), night = 1 - sstep(0.1, 0.5, env.light), dry = 1 - Math.min(1, rain * 2.5), s = env.season, sf = env.seasonF;
    // birds by day over the open country: most in spring and early summer, a few in winter, none in the rain or the dark, fewer up on the
    // bare rock and out over the sea
    const birdK = day * [1, 0.75, 0.35, 0.12][s] * (0.2 + (sh.open || 0) * 0.9 + (sh.high || 0) * 0.2) * dry * (1 - env.mist * 0.4);
    Q.bird -= dt; if (Q.bird <= 0) { Q.bird = rr(1.5, 6) / Math.max(0.1, birdK); if (birdK > 0.05) this.birdSong(rr(-0.9, 0.9), birdK); }
    // crickets on summer nights over the open ground
    const crK = night * (s === 1 ? 1 : s === 0 ? sstep(0.5, 1, sf) * 0.6 : s === 2 ? (1 - sstep(0, 0.5, sf)) * 0.7 : 0) * ((sh.open || 0) * 1.5 + 0.15) * (1 - Math.min(1, rain * 3));
    Q.cricket -= dt; if (Q.cricket <= 0) { Q.cricket = rr(0.15, 0.6) / Math.max(0.2, crK); if (crK > 0.05) { const f = rr(4300, 4900), p = rr(-1, 1), v = 0.004 + 0.007 * Math.min(1, crK); for (let i = 0, n = 3 + ri(2); i < n; i++) this.tone('sine', f, f, 0.018, v, p, false, 0.002, i * 0.035); } }
  }
};
