'use strict';
// ---------- boot, main loop, camera and input ----------
// ?seed=12345 or #s12345 grows a particular world (the seed box sets #s); without either, each load grows a new one.
const QS = new URLSearchParams(location.search);

// the shared state of the running world: the clock (time, in game seconds), how fast it runs (speed), the frame count, and the camera
const G = {
  time: 0, frame: 0, speed: 1, shake: 0,
  cam: { x: HS, y: HS, z: 26, rot: 0, tx: HS, ty: HS, tz: 26, trot: 0 },
  opts: { sound: true }
};

const Game = {
  last: 0, fps: 60, shareT: 0,
  async boot() {
    initRender();
    const fill = document.getElementById('loadFill'), text = document.getElementById('loadText');
    const marks = this.marks = []; let lastT = null, lastAt = performance.now();
    const prog = async (f, t) => { fill.style.width = (f * 100).toFixed(0) + '%'; if (t && t !== lastT) { const now = performance.now(); if (lastT) marks.push([lastT, Math.round(now - lastAt)]); lastT = t; lastAt = now; text.textContent = t + '…'; } await nextFrame(); };
    const hs = /^#s(\d+)$/.exec(location.hash), seed = hs ? (+hs[1] | 0) : QS.get('seed') ? (+QS.get('seed') | 0) : (Math.random() * 2e9) | 0;
    const t0 = performance.now();
    await genWorld(seed, prog);
    await initTextures(env.season, prog);
    waterMasks();
    await TRN.init(prog);
    // start on open ground near the middle of the land, looking over it
    const st = startSpot(); G.cam.x = G.cam.tx = st.x; G.cam.y = G.cam.ty = st.y;
    G.cam.z = G.cam.tz = CAM_START * R.px; camMatrix(); viewShare();
    await TRN.warm(G.cam.x, G.cam.y, G.cam.z, prog);
    this.loadMs = performance.now() - t0;
    document.getElementById('loading').style.display = 'none';
    snowMarks(world.seed); // (where lying snow comes first: worked out in the background, see world.js)
    Panel.init(); WorldMap.init();
    this.last = performance.now();
    requestAnimationFrame(t => this.frame(t));
  },
  frame(ts) {
    const real = Math.min(0.1, (ts - this.last) / 1000), f0 = performance.now(); this.last = ts; G.frame++;
    this.fps += (1 / Math.max(real, 0.001) - this.fps) * 0.05;
    // (the entities run on the same clock as the sky, in the same steps, so that they keep pace with it at any speed)
    let rem = real * G.speed; while (rem > 0.0001) { const dt = Math.min(rem, 0.05); G.time += dt; updateEnv(dt); Ents.update(dt); rem -= dt; }
    updateCam(real); Input.update(real);
    this.shareT -= real; if (this.shareT <= 0) { this.shareT = 0.4; viewShare(); }
    // new pieces of ground are laid in what is left of the frame, so that laying them does not push a frame past its time
    TRN.tick(clamp(12 - (performance.now() - f0) - (this.drawMs || 5), 2, 12));
    { const r0 = performance.now(); render(); this.drawMs = (this.drawMs || 5) * 0.8 + (performance.now() - r0) * 0.2; }
    Sfx.update(real);
    Panel.update(); WorldMap.update();
    requestAnimationFrame(t => this.frame(t));
  }
};
// a spot of open ground near the middle of the land: the grass cell nearest the middle of the map with grass all round it
function startSpot() {
  let best = null, bd = 1e18;
  for (let y = 40; y < WS - 40; y += 6) for (let x = 40; x < WS - 40; x += 6) {
    if (matAt(x, y) !== MAT.GRASS) continue;
    let ok = true; for (let d = 0; d < 8 && ok; d++) if (matAt(x + DX8[d] * 6, y + DY8[d] * 6) !== MAT.GRASS) ok = false;
    if (!ok) continue; const dd = dist2(x, y, HS, HS); if (dd < bd) { bd = dd; best = { x: x + 0.5, y: y + 0.5 }; }
  }
  return best || { x: HS, y: HS };
}

// the camera eases towards where it is sent (tx, ty, tz), and its middle stays over the map
function updateCam(dt) {
  const c = G.cam;
  c.tz = clamp(c.tz, minZoom(), maxZoom());
  c.tx = clamp(c.tx, 0, WS); c.ty = clamp(c.ty, 0, WS);
  const k = expK(8, dt); c.x += (c.tx - c.x) * k; c.y += (c.ty - c.y) * k;
  c.z *= Math.pow(c.tz / c.z, expK(7, dt));
  c.rot += angDiff(c.rot, c.trot) * expK(3.5, dt);
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 1.6);
}

// ---------- input: drag to pan, wheel to zoom, WASD / arrows to move, Q / E to turn, M for the map ----------
const Input = {
  keys: {}, drag: null,
  init() {
    const cv = R.cv;
    cv.addEventListener('pointerdown', e => { Sfx.init(); this.drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => {
      const d = this.drag; if (!d) return; const c = G.cam, dx = (e.clientX - d.x) * R.px / c.z, dy = (e.clientY - d.y) * R.px / c.z, cs = Math.cos(c.rot), sn = Math.sin(c.rot);
      c.tx -= dx * cs - dy * sn; c.ty -= dx * sn + dy * cs; c.x = c.tx; c.y = c.ty; d.x = e.clientX; d.y = e.clientY;
    });
    const up = () => { this.drag = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => {
      e.preventDefault(); const c = G.cam, f = Math.pow(1.0012, -e.deltaY), old = c.tz;
      c.tz = clamp(c.tz * f, minZoom(), maxZoom());
      const p = s2w(e.clientX * R.px, e.clientY * R.px), k = old / c.tz; c.tx = p.x - (p.x - c.tx) * k; c.ty = p.y - (p.y - c.ty) * k;
    }, { passive: false });
    window.addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; Sfx.init(); const k = e.key.toLowerCase(); this.keys[k] = true; if (k === 'm') WorldMap.toggle(); });
    window.addEventListener('keyup', e => { this.keys[e.key.toLowerCase()] = false; });
    window.addEventListener('blur', () => { this.keys = {}; });
  },
  update(dt) {
    const K = this.keys, c = G.cam, sp = PAN_SPEED / (c.z / R.px) * dt; let mx = 0, my = 0;
    if (K.a || K.arrowleft) mx--; if (K.d || K.arrowright) mx++; if (K.w || K.arrowup) my--; if (K.s || K.arrowdown) my++;
    if (mx || my) { const cs = Math.cos(c.rot), sn = Math.sin(c.rot); c.tx += (mx * cs - my * sn) * sp; c.ty += (mx * sn + my * cs) * sp; }
    if (K.q) c.trot -= dt * 1.2; if (K.e) c.trot += dt * 1.2;
  }
};

// ---------- the map: the whole world (the overview, terrain.js), the view on it, and a click to go there ----------
const WorldMap = {
  el: null, cv: null, g: null, open: false,
  init() { this.el = document.getElementById('map'); this.cv = document.getElementById('mapcv'); this.g = this.cv.getContext('2d');
    this.cv.addEventListener('pointerdown', e => { const r = this.cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * WS, y = (e.clientY - r.top) / r.height * WS; G.cam.tx = G.cam.x = x; G.cam.ty = G.cam.y = y; }); },
  toggle() { this.open = !this.open; this.el.style.display = this.open ? 'block' : 'none'; document.getElementById('mapBtn').classList.toggle('on', this.open); },
  update() {
    if (!this.open || (G.frame & 3)) return;
    const g = this.g, n = this.cv.width, k = n / WS, v = R.view;
    g.imageSmoothingEnabled = true; g.drawImage(TRN.ov, 0, 0, n, n);
    g.strokeStyle = 'rgba(255,250,230,0.95)'; g.lineWidth = 1.5; g.strokeRect(v.x0 * k, v.y0 * k, (v.x1 - v.x0) * k, (v.y1 - v.y0) * k);
  }
};

// ---------- the test panel: what is under the middle of the screen, the sky, and buttons to change it ----------
const Panel = {
  init() {
    Input.init();
    const $ = id => document.getElementById(id);
    this.info = $('info');
    $('seedIn').value = world.seed;
    const regrow = h => { location.hash = h; location.reload(); };
    $('seedGo').onclick = () => { const v = $('seedIn').value.trim(); regrow(v ? 's' + Math.abs(+v | 0) : ''); };
    $('seedNew').onclick = () => regrow('');
    $('mapBtn').onclick = () => WorldMap.toggle();
    for (const w of Object.keys(WEATHER_NAME)) {
      const b = document.createElement('button'); b.textContent = WEATHER_NAME[w];
      b.onclick = () => { Sfx.init(); if (w === 'snow' && env.season !== 3) setSeason(3); else if ((w === 'rain' || w === 'storm') && env.season === 3) setSeason(0); setWeather(w); if (w === 'storm') { env.brew = 4; env.rumT = 1; } };
      $('weather').appendChild(b);
    }
    SEASON_NAMES.forEach((n, s) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => setSeason(s); $('season').appendChild(b); });
    for (const [n, h] of [['Dawn', 0.26], ['Noon', 0.5], ['Dusk', 0.74], ['Night', 0.95]]) {
      const b = document.createElement('button'); b.textContent = n;
      b.onclick = () => { const d = Math.floor(env.clock / DAYLEN); let c = (d + h) * DAYLEN; if (c < env.clock) c += DAYLEN; env.clock = c; };
      $('hour').appendChild(b);
    }
    for (const s of [0, 1, 10, 60, 300]) {
      const b = document.createElement('button'); b.textContent = s ? s + '×' : 'Pause'; b.onclick = () => { G.speed = s; this.mark(); };
      $('speed').appendChild(b);
    }
    $('sound').onclick = () => { Sfx.init(); G.opts.sound = !G.opts.sound; Sfx.setMuted(!G.opts.sound); $('sound').textContent = G.opts.sound ? 'Sound: on' : 'Sound: off'; };
    $('hide').onclick = () => { const b = document.body.classList.toggle('bare'); $('hide').textContent = b ? 'Show panel' : 'Hide panel'; };
    this.mark();
  },
  mark() { for (const b of document.querySelectorAll('#speed button')) b.classList.toggle('on', b.textContent === (G.speed ? G.speed + '×' : 'Pause')); },
  update() {
    if ((G.frame & 7) !== 0) return;
    const h = env.tod * 24, hh = Math.floor(h), mm = Math.floor((h - hh) * 60), c = G.cam, p = s2w(R.w / 2, R.h / 2), x = p.x, y = p.y;
    let ground = 'beyond the map';
    if (inW(x, y)) { const i = cellOf(x, y); ground = MAT_NAMES[world.mat[i]] + (world.sea[i] ? '' : ', height ' + Math.round(world.h[i] * 1000)) + ' (' + (x | 0) + ', ' + (y | 0) + ')'; }
    this.info.textContent = SEASON_NAMES[env.season] + ', day ' + (env.day % SEASON_DAYS + 1) + ' of ' + SEASON_DAYS + ' · ' + String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0') +
      '\n' + WEATHER_NAME[env.weather] + (env.weather === 'snow' && env.bliz > 0.3 ? ' (blizzard)' : '') + ' · wind ' + env.wind.s.toFixed(2) + ' · rain ' + env.rain.toFixed(2) + ' · snow lying ' + env.snowCover.toFixed(2) +
      '\n' + ground + '\nzoom ' + (c.z / R.px).toFixed(1) + ' · ' + Math.round(Game.fps) + ' fps';
  }
};

Game.boot();
