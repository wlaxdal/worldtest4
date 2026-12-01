'use strict';
// ---------- camera, frame composition, light and weather ----------
const R = { cv: null, ctx: null, w: 0, h: 0, px: 0, q: 1, m: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, view: { x0: 0, y0: 0, x1: 0, y1: 0 }, lights: [], glows: [], spr: {}, zc: 1, share: null };
function initRender() {
  R.cv = document.getElementById('cv'); R.ctx = R.cv.getContext('2d', { alpha: false });
  R.light = mk(8, 8); R.lctx = R.light.getContext('2d');
  resizeRender(); window.addEventListener('resize', resizeRender);
  // soft round sprites: lights (pushLight), shadows, mist, cloud
  const soft = (stops) => { const c = mk(64, 64), g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); for (const s of stops) gr.addColorStop(s[0], s[1]); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return c; };
  R.spr.white = soft([[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]);
  R.spr.warm = soft([[0, 'rgba(255,214,160,1)'], [0.45, 'rgba(255,190,120,0.5)'], [1, 'rgba(255,170,90,0)']]);
  R.spr.dark = soft([[0, 'rgba(0,0,0,0.75)'], [0.55, 'rgba(0,0,0,0.4)'], [1, 'rgba(0,0,0,0)']]);
  R.spr.mist = soft([[0, 'rgba(235,240,245,0.5)'], [0.5, 'rgba(235,240,245,0.22)'], [1, 'rgba(235,240,245,0)']]);
  // grain tile
  const gs = mk(512, 512), gg = gs.getContext('2d'), gi = gg.createImageData(512, 512), gd = gi.data;
  for (let i = 0; i < 512 * 512; i++) { const x = i % 512, y = (i / 512) | 0, v = clamp(128 + 255 * 1.3 * (tileNoise(x / 2.56, y / 2.56, 200, 11) - 0.5), 0, 255) | 0; gd[i * 4] = gd[i * 4 + 1] = gd[i * 4 + 2] = v; gd[i * 4 + 3] = 255; }
  gg.putImageData(gi, 0, 0); R.grain = R.ctx.createPattern(gs, 'repeat');
}
function resizeRender() {
  const cw = window.innerWidth, ch = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
  let s = dpr; const maxPx = 2.4e6 * (R.q || 1) * (R.q || 1); if (cw * ch * s * s > maxPx) s = Math.sqrt(maxPx / (cw * ch));
  const old = R.px; if (old && G.cam) { const k = s / old; G.cam.z *= k; G.cam.tz *= k; }
  R.px = s; R.w = R.cv.width = Math.round(cw * s); R.h = R.cv.height = Math.round(ch * s);
  R.light.width = Math.ceil(R.w / 4); R.light.height = Math.ceil(R.h / 4);
  const v = R.vig = mk(256, 256), g = v.getContext('2d'), gr = g.createRadialGradient(128, 128, 60, 128, 128, 180);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.5)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
}
function minZoom() { return CAM_FAR * R.px; }
function maxZoom() { return CAM_NEAR * R.px; }
function camMatrix() {
  const c = G.cam, m = R.m, cs = Math.cos(-c.rot) * c.z, sn = Math.sin(-c.rot) * c.z;
  const shx = G.shake > 0.01 ? (rnd() - 0.5) * G.shake * 14 * R.px : 0, shy = G.shake > 0.01 ? (rnd() - 0.5) * G.shake * 14 * R.px : 0;
  m.a = cs; m.b = sn; m.c = -sn; m.d = cs; m.e = R.w / 2 + shx - (m.a * c.x + m.c * c.y); m.f = R.h / 2 + shy - (m.b * c.x + m.d * c.y);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let k = 0; k < 4; k++) { const p = s2w(k & 1 ? R.w : 0, k & 2 ? R.h : 0); if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  const v = R.view; v.x0 = x0; v.y0 = y0; v.x1 = x1; v.y1 = y1;
}
function setCam(ctx) { const m = R.m; ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f); }
function setEnt(ctx, x, y, ang, s) {
  const m = R.m, c = Math.cos(ang) * s, sn = Math.sin(ang) * s;
  ctx.setTransform(m.a * c + m.c * sn, m.b * c + m.d * sn, -m.a * sn + m.c * c, -m.b * sn + m.d * c, m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f);
}
// screen (canvas px) -> world
function s2w(sx, sy) { const c = G.cam, dx = (sx - R.w / 2) / c.z, dy = (sy - R.h / 2) / c.z, cs = Math.cos(c.rot), sn = Math.sin(c.rot); return { x: c.x + dx * cs - dy * sn, y: c.y + dx * sn + dy * cs }; }
function inView(x, y, pad) { const v = R.view; return x > v.x0 - pad && x < v.x1 + pad && y > v.y0 - pad && y < v.y1 + pad; }
// Lights for the night: a lamp or a fire (pushLight) lifts the dark of the light pass with one of R.spr's soft sprites ('warm',
// 'white'); a glow (pushGlow) is added over the picture as well. Push them each frame, before lightPass, for whatever is in view.
function pushLight(x, y, r, key, a) { if (R.lights.length < 4000) R.lights.push(x, y, r, key, a); }
function pushGlow(x, y, r, key, a) { if (R.glows.length < 900) R.glows.push(x, y, r, key, a); }
// a fine grain over the ground, the same size on the screen at every zoom (two octaves of one tile, by the zoom)
const GRAIN = 0.12;
function groundGrain(ctx, z, x0, y0, w, h) {
  const kf = Math.log2(36 / z), k = Math.floor(kf), f = kf - k, g = R.grain, gn = GRAIN * (1 - 0.1 * Math.sin(TAU * (f - 0.05)));
  ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = g;
  for (let i = 0; i < 2; i++) { const u = i + 1 - f, a = gn * Math.sin(u * PI / 2); if (a < 0.012) continue; ctx.globalAlpha = a; g.setTransform(new DOMMatrix().rotate((((k + i) % 9 + 9) % 9) * 40).scale(Math.pow(2, k + i) / 30)); ctx.fillRect(x0, y0, w, h); }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
// the light of the hour over everything: the ambient colour (env.amb), the shadows of the clouds drifting with the wind, and lights
function lightPass(ctx) {
  const lc = R.lctx, A = env.amb, m = R.m, LW = R.light.width, LH = R.light.height;
  const r = A[0] + env.flash * 0.6, g = A[1] + env.flash * 0.6, b = A[2] + env.flash * 0.7;
  if (r < 0.97 || g < 0.97 || b < 0.97 || env.cloud > 0.2 || R.lights.length) {
    lc.setTransform(1, 0, 0, 1, 0, 0); lc.globalCompositeOperation = 'source-over'; lc.globalAlpha = 1;
    lc.fillStyle = 'rgb(' + clamp(r * 255 | 0, 0, 255) + ',' + clamp(g * 255 | 0, 0, 255) + ',' + clamp(b * 255 | 0, 0, 255) + ')'; lc.fillRect(0, 0, LW, LH);
    lc.setTransform(m.a * 0.25, m.b * 0.25, m.c * 0.25, m.d * 0.25, m.e * 0.25, m.f * 0.25);
    if (env.light > 0.2 && env.cloud > 0.1) { // drifting cloud shadows (their drift is summed frame by frame, so a gust does not throw them about)
      const v = R.view, cell = 120, t = G.time, dtc = clamp(t - (R._ct === undefined ? t : R._ct), 0, 0.2); R._ct = t;
      R._cox = (R._cox || 0) + dtc * (0.8 + env.wind.x * 3); R._coy = (R._coy || 0) + dtc * (0.4 + env.wind.y * 3);
      const ox = R._cox, oy = R._coy;
      const gx0 = Math.floor((v.x0 - ox) / cell) - 1, gx1 = Math.floor((v.x1 - ox) / cell) + 1, gy0 = Math.floor((v.y0 - oy) / cell) - 1, gy1 = Math.floor((v.y1 - oy) / cell) + 1;
      for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) { const h = hashI(gx, gy, 71); if (h > 0.2 + env.cloud * 0.7) continue; const rr2 = 70 + h * 80; lc.globalAlpha = env.cloud * env.light * 0.32; lc.drawImage(R.spr.dark, (gx + hashI(gx, gy, 72)) * cell + ox - rr2, (gy + hashI(gx, gy, 73)) * cell + oy - rr2, rr2 * 2, rr2 * 2); }
    }
    lc.globalCompositeOperation = 'lighter'; const Ls = R.lights, S = R.spr;
    for (let i = 0; i < Ls.length; i += 5) { const rad = Ls[i + 2]; lc.globalAlpha = Math.min(1, Ls[i + 4]); lc.drawImage(S[Ls[i + 3]], Ls[i] - rad, Ls[i + 1] - rad, rad * 2, rad * 2); }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'multiply'; ctx.imageSmoothingEnabled = true; ctx.drawImage(R.light, 0, 0, R.w, R.h); ctx.globalCompositeOperation = 'source-over';
  }
  const Gs = R.glows;
  if (Gs.length) { setCam(ctx); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < Gs.length; i += 5) { const rad = Gs[i + 2]; ctx.globalAlpha = Math.min(1, Gs[i + 4]); ctx.drawImage(R.spr[Gs[i + 3]], Gs[i] - rad, Gs[i + 1] - rad, rad * 2, rad * 2); } ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
}
// ----- water: the light moving on the sea -----
// It is laid over the painted sea through a picture of where the sea is (a pixel a cell, made once: waterMasks), on a page the size of
// the screen: two drifting layers of bright ripple lines, 'screen'ed on, brighter by day and in sun, and driven a little by the wind.
const _wtr = { cv: null, g: null, pat: null };
function waterMasks() {
  const W = world, all = mk(WS, WS), ga = all.getContext('2d'), ia = ga.createImageData(WS, WS);
  for (let i = 0, p = 3; i < WS2; i++, p += 4) if (W.sea[i]) ia.data[p] = 255;
  ga.putImageData(ia, 0, 0); W.wmask = all;
  // the ripple light: soft bright lines where two waves of noise cross their middles
  const n = 256, c = mk(n, n), g = c.getContext('2d'), img = g.createImageData(n, n), d = img.data;
  for (let y = 0, p = 0; y < n; y++) for (let x = 0; x < n; x++, p += 4) {
    const a = Math.abs(tileNoise(x / 32, y / 32, 8, 801) - 0.5), b = Math.abs(tileNoise(x / 21.333, y / 21.333, 12, 802) - 0.5), v = Math.max(0, 0.05 - a) * 14 + Math.max(0, 0.04 - b) * 12;
    d[p] = 220; d[p + 1] = 238; d[p + 2] = 255; d[p + 3] = clamp(v * 255, 0, 255);
  }
  g.putImageData(img, 0, 0); _wtr.pat = R.ctx.createPattern(c, 'repeat');
}
function drawWater(ctx) {
  const W = world, sh = R.share; if (!W.wmask || !sh || sh.sea < 0.002) return;
  const S = _wtr, Wd = R.w, Hd = R.h, m = R.m, v = R.view, t = G.time;
  if (!S.cv || S.cv.width !== Wd || S.cv.height !== Hd) { S.cv = mk(Wd, Hd); S.g = S.cv.getContext('2d'); }
  const g = S.g, sx = clamp(Math.floor(v.x0) - 1, 0, WS - 1), sy = clamp(Math.floor(v.y0) - 1, 0, WS - 1), sw = clamp(Math.ceil(v.x1) + 1, 1, WS) - sx, shh = clamp(Math.ceil(v.y1) + 1, 1, WS) - sy;
  if (sw < 1 || shh < 1) return;
  const a = (0.18 + 0.4 * clamp(env.light, 0, 1)) * (1 - 0.5 * env.cloud); if (a < 0.02) return;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, Wd, Hd);
  g.setTransform(m.a, m.b, m.c, m.d, m.e, m.f); g.imageSmoothingEnabled = true; g.drawImage(W.wmask, sx, sy, sw, shh, sx, sy, sw, shh);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = S.pat;
  for (const T of [new DOMMatrix().translate(t * 0.12 + env.wind.x * 2, t * 0.05).scale(7 / 256), new DOMMatrix().translate(-t * 0.07, t * 0.1).rotate(37).scale(5 / 256)]) { S.pat.setTransform(T); g.fillRect(sx, sy, sw, shh); }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = a; ctx.drawImage(S.cv, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; setCam(ctx);
}
// Rain seen from straight above: drops striking the ground, each a pale fleck that opens into a small ring and is gone in under half a
// second. Strikes belong to the ground (where one falls depends only on the place and the moment), on grids of doubling coarseness so
// that about the same number are on the screen at any zoom.
const _rainB = [[], [], []];
function drawRainFloor(ctx, zc, t) {
  const rn = env.rain; if (rn < 0.02) return;
  const lv = Math.max(0, Math.log2(13 / zc / 0.75)), n = Math.floor(lv), fr = lv - n, prob = 0.3 * Math.pow(rn, 0.8), u = Math.max(1, 7 / zc);
  ctx.lineWidth = Math.max(0.035, 1 / zc);
  rainLevel(ctx, zc, t, n, prob * Math.pow(4, -fr), 1 - fr, u, rn);
  if (fr > 0.04) rainLevel(ctx, zc, t, n + 1, prob, fr, u, rn);
}
function rainLevel(ctx, zc, t, n, prob, wgt, u, rn) {
  const v = R.view, g = 0.75 * Math.pow(2, n), life = 0.42, per = 1.5, far = zc < 4, s0 = 91 + n * 8;
  const x0 = Math.max(0, Math.floor(v.x0 / g)), x1 = Math.min(Math.floor(WS / g), Math.floor(v.x1 / g)), y0 = Math.max(0, Math.floor(v.y0 / g)), y1 = Math.min(Math.floor(WS / g), Math.floor(v.y1 / g));
  if ((x1 - x0) * (y1 - y0) > 60000) return;
  const B = _rainB; B[0].length = B[1].length = B[2].length = 0;
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    const tt = t / per + hashI(cx, cy, s0), k = Math.floor(tt), f = (tt - k) * per / life; if (f >= 1) continue;
    if (hashI(cx * 7 + k, cy * 13 - k, s0 + 1) > prob) continue;
    B[f < 0.3 ? 0 : f < 0.62 ? 1 : 2].push((cx + hashI(cx + k, cy, s0 + 2)) * g, (cy + hashI(cx, cy + k, s0 + 3)) * g, f);
  }
  for (let b = 0; b < 3; b++) {
    const L = B[b]; if (!L.length) continue; const al = (b === 0 ? 0.42 : b === 1 ? 0.27 : 0.13) * (0.55 + 0.45 * rn) * wgt;
    if (far) { ctx.fillStyle = 'rgba(214,226,238,' + al.toFixed(3) + ')'; const s = 1.5 / zc; for (let i = 0; i < L.length; i += 3) ctx.fillRect(L[i] - s / 2, L[i + 1] - s / 2, s, s); continue; }
    ctx.strokeStyle = 'rgba(214,226,238,' + al.toFixed(3) + ')'; ctx.beginPath();
    for (let i = 0; i < L.length; i += 3) { const r = (0.08 + L[i + 2] * 0.42) * u; ctx.moveTo(L[i] + r, L[i + 1]); ctx.ellipse(L[i], L[i + 1], r, r * 0.86, 0, 0, TAU); }
    ctx.stroke();
    if (b === 0) { ctx.fillStyle = 'rgba(232,240,248,' + (al * 1.2).toFixed(3) + ')'; ctx.beginPath(); for (let i = 0; i < L.length; i += 3) { const r = 0.05 * u; ctx.moveTo(L[i] + r, L[i + 1]); ctx.arc(L[i], L[i + 1], r, 0, TAU); } ctx.fill(); }
  }
}
// Falling snow, seen from straight above: flakes come into sight high up, are carried sideways by the wind while they flutter, dwindle
// as they sink and are gone when they land. They belong to the world (where a flake is depends on the place and the moment), on grids
// of doubling coarseness, the two nearest the zoom drawn. A blizzard (env.bliz) is the same snow driven, with fine snow streaking past.
const _snow = { at: 0, ax: 0, ay: 0, T: 0, F: 0, spr: null };
function snowSprites() {
  const out = [], rg = mulberry32(4711);
  for (let v = 0; v < 16; v++) {
    const c = mk(16, 16), g = c.getContext('2d'); g.translate(8, 8); g.scale(0.5, 0.5); g.rotate(rg() * TAU); g.fillStyle = g.strokeStyle = '#f3f6fa'; g.lineCap = 'round';
    if (v % 4 === 3) {
      g.globalAlpha = 0.8; g.beginPath(); g.arc(0, 0, 2.6 + rg() * 1.4, 0, TAU); g.fill();
      for (let a = 0; a < 6; a++) { if (rg() < 0.18) continue; const an = a * TAU / 6 + (rg() - 0.5) * 0.3, len = 5 + rg() * 8; g.globalAlpha = 0.5 + rg() * 0.3; g.lineWidth = 1.7 + rg() * 1.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(an) * len, Math.sin(an) * len); g.stroke(); }
    } else { const m = 2 + ((rg() * 4) | 0); for (let q = 0; q < m; q++) { const an = rg() * TAU, d = q ? 2 + rg() * 6 : 0, r = 2.2 + rg() * 3.6; g.globalAlpha = 0.45 + rg() * 0.35; g.beginPath(); g.ellipse(Math.cos(an) * d, Math.sin(an) * d, r, r * (0.55 + rg() * 0.45), rg() * PI, 0, TAU); g.fill(); } }
    out.push(c);
  }
  return out;
}
function drawSnowfall(ctx, zc) {
  const sn = env.snow, S = _snow; if (!(sn > 0.02)) { S.at = 0; return; }
  const b = env.bliz || 0, wind = env.wind, v = R.view, spr = S.spr || (S.spr = snowSprites()), lightK = 0.6 + 0.4 * clamp(env.light, 0, 1), pix = 1 / G.cam.z;
  const now = performance.now() / 1000, dt = S.at && G.speed > 0 ? Math.min(0.1, now - S.at) : 0; S.at = now; S.F += dt; S.T += dt * (1 + 1.6 * b);
  const wa = wind.a + b * ((vnoise(S.F * 0.31, 5, 91) - 0.5) * 1.5 + (vnoise(S.F * 1.3, 8, 92) - 0.5) * 0.5), wx = Math.cos(wa), wy = Math.sin(wa), sp = (0.45 + 1.6 * wind.s) * (1 + 1.5 * b);
  S.ax += wx * sp * dt; S.ay += wy * sp * dt;
  const P = 30 / Math.sqrt(1 + 1.1 * b), lv = Math.log2(P / zc), n0 = Math.floor(lv), fr = lv - n0, F = S.F, T = S.T, stK = b > 0.05 ? 0.17 * b * Math.pow(4, -fr) : 0;
  setCam(ctx); ctx.fillStyle = '#f3f6fa'; ctx.beginPath();
  for (let q = 0; q < 2; q++) {
    const n = n0 + q, g = Math.pow(2, n), wgt = q ? fr : 1 - fr * fr, keep = (q ? 1 : Math.pow(4, -fr)) * Math.min(1, sn), sd = 60 + (((n % 16) + 16) % 16) * 11;
    const dk = 0.8 + 0.35 * (n & 1), ox = S.ax * dk, oy = S.ay * dk, sk = 0.9 * g / 30;
    const cx0 = Math.floor((v.x0 - ox) / g) - 1, cx1 = Math.floor((v.x1 - ox) / g) + 1, cy0 = Math.floor((v.y0 - oy) / g) - 1, cy1 = Math.floor((v.y1 - oy) / g) + 1;
    if ((cx1 - cx0) * (cy1 - cy0) > 20000) continue;
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      if (q === 0 && stK > 0) { const hs = hashI(cx, cy, sd + 8);
        if (hs < stK) { const P2 = 1.6 + 1.4 * hashI(cx, cy, sd + 9), ph = T / P2 + hs * 317, k = Math.floor(ph), f = ph - k, run = 0.7 * sp * (f - 0.5) * P2 / (1 + 1.6 * b), len = (8 + 16 * hashI(cx, cy, sd + 10)) / 30 * g * Math.sin(f * PI);
          const x = (cx + hashI(cx + k * 3, cy - k, sd + 11)) * g + ox + wx * run, y = (cy + hashI(cx - k * 5, cy + k * 2, sd + 12)) * g + oy + wy * run; ctx.moveTo(x, y); ctx.lineTo(x - wx * len, y - wy * len); } }
      const h0 = hashI(cx, cy, sd); if (h0 > keep || wgt < 0.03) continue;
      const P1 = 6 + 6 * hashI(cx, cy, sd + 1), ph = T / P1 + hashI(cx, cy, sd + 2), k = Math.floor(ph), f = ph - k, d = hashI(cx + k * 7, cy - k * 3, sd + 3);
      const al = (0.32 + 0.42 * hashI(cx, cy, sd + 7)) * Math.min(1, f * 6) * Math.min(1, (1 - f) * 4) * wgt * lightK; if (al < 0.012) continue;
      const fa = (0.13 + 0.17 * d + 0.3 * b) * g, fw = 0.5 + (h0 / keep) * 0.9 + 1.4 * b, pz = cx * 1.7 + cy * 2.3;
      const x = (cx + hashI(cx + k * 13, cy + k * 5, sd + 4)) * g + ox + (Math.sin(F * fw + pz) + Math.sin(F * fw * 0.37 + cy) * 0.6) * fa;
      const y = (cy + hashI(cx - k * 11, cy + k * 17, sd + 5)) * g + oy + Math.cos(F * fw * 0.83 + pz * 1.3) * fa;
      const size = (4.2 + 7 * d * d + 2 * hashI(cx, cy, sd + 6)) * (1 - 0.42 * f) * sk;
      ctx.globalAlpha = al;
      if (size * zc < 5.4) { const odd = (cx + cy) & 1, a = Math.max(pix, size * (odd ? 0.4 : 0.3)), bq = Math.max(pix, size * (odd ? 0.28 : 0.42)); ctx.fillRect(x - a / 2, y - bq / 2, a, bq); }
      else ctx.drawImage(spr[(((cx * 5 + cy * 3 + k) % 16) + 16) % 16], x - size / 2, y - size / 2, size, size);
    }
  }
  ctx.globalAlpha = 1;
  if (b > 0.05) {
    ctx.lineWidth = 1 / zc; ctx.strokeStyle = 'rgba(240,244,250,' + (0.11 * b * lightK).toFixed(3) + ')'; ctx.stroke();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = 'rgba(236,242,248,' + (b * (0.025 + 0.05 * vnoise(S.F * 0.5, 2, 93)) * lightK).toFixed(3) + ')'; ctx.fillRect(0, 0, R.w, R.h); setCam(ctx);
  }
}
// Snow lying on the land: patches with soft ragged edges that spread from where it lies first (world.snowF) until they join, and
// shrink back the same way as it melts. From two pictures of the whole land a pixel a cell (the depth's twentieths either side of
// the present depth), drawn to a page of their own with the snow's grain laid on, then laid on the ground.
const _sg = { cv: null, g: null, m: [null, null], lv: [-1, -1], img: null, tex: null, T: null };
function snowMask(lv) {
  const S = _sg, slot = lv & 1; if (!S.m[slot]) S.m[slot] = mk(WS, WS); if (S.lv[slot] === lv) return S.m[slot];
  const g = S.m[slot].getContext('2d'), img = S.img || (S.img = g.createImageData(WS, WS)), d = img.data, T = world.snowF, K = world.snowK, cc = 0.12 + 0.76 * lv / 20;
  for (let i = 0, p = 0; i < WS2; i++, p += 4) {
    const dp = cc - T[i]; let a = dp * K[i]; if (a <= 0) { d[p + 3] = 0; continue; } if (a > 1) a = 1; a = a * a * (3 - 2 * a);
    let w = dp * 4.5; if (w > 1) w = 1; w = w * w * (3 - 2 * w);
    d[p] = 214 + 26 * w; d[p + 1] = 224 + 21 * w; d[p + 2] = 240 + 10 * w; d[p + 3] = a * (176 + 62 * w);
  }
  g.putImageData(img, 0, 0); S.lv[slot] = lv; return S.m[slot];
}
function drawSnowGround(ctx, v) {
  const c = env.snowCover; if (!(c > SNOW_SHOWS) || !world.snowF) return;
  const S = _sg, W = R.w, H = R.h, z = G.cam.z, m = R.m, xq = Math.min(19.999, c * 20), k = Math.floor(xq), f = xq - k;
  if (S.T !== world.snowF) { S.T = world.snowF; S.lv[0] = S.lv[1] = -1; }
  if (!S.cv || S.cv.width !== W || S.cv.height !== H) { S.cv = mk(W, H); S.g = S.cv.getContext('2d'); S.tex = null; }
  const g = S.g;
  if (!S.tex) {
    const tc = mk(256, 256), tg = tc.getContext('2d'), ti = tg.createImageData(256, 256), td = ti.data;
    for (let i = 0; i < 65536; i++) { const x = i & 255, y = i >> 8, q = tileNoise(x / 2.56, y / 2.56, 100, 23), p = i * 4;
      if (q < 0.44) { td[p] = 128; td[p + 1] = 150; td[p + 2] = 188; td[p + 3] = Math.min(84, (0.44 - q) * 440); } else if (q > 0.6) { td[p] = td[p + 1] = td[p + 2] = 255; td[p + 3] = Math.min(200, (q - 0.6) * 900); } }
    tg.putImageData(ti, 0, 0); S.tex = g.createPattern(tc, 'repeat');
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, W, H);
  g.setTransform(m.a, m.b, m.c, m.d, m.e, m.f); g.imageSmoothingEnabled = true;
  const sx = clamp(Math.floor(v.x0) - 2, 0, WS - 1), sy = clamp(Math.floor(v.y0) - 2, 0, WS - 1), sw = clamp(Math.ceil(v.x1) + 2, 1, WS) - sx, sh = clamp(Math.ceil(v.y1) + 2, 1, WS) - sy; if (sw < 1 || sh < 1) return;
  if (k > 0) g.drawImage(snowMask(k), sx, sy, sw, sh, sx, sy, sw, sh);
  if (f > 0.01) { g.globalAlpha = f; g.drawImage(snowMask(k + 1), sx, sy, sw, sh, sx, sy, sw, sh); g.globalAlpha = 1; }
  { g.globalCompositeOperation = 'source-atop'; g.fillStyle = S.tex; const kf = Math.log2(36 / z), kk = Math.floor(kf), ff = kf - kk;
    for (let i = 0; i < 2; i++) { const a = 0.85 * Math.sin((i + 1 - ff) * PI / 2); if (a < 0.02) continue; g.globalAlpha = a; S.tex.setTransform(new DOMMatrix().rotate((((kk + i) % 9 + 9) % 9) * 40 + 17).scale(Math.pow(2, kk + i) / 30)); g.fillRect(sx, sy, sw, sh); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(S.cv, 0, 0); setCam(ctx);
}

// ---------- the frame ----------
// In this order: the sea past the map's edge; the ground (terrain.js) and its grain; wet ground; the light on the sea; lying snow;
// rain striking the ground; the entities (entities.js); mist; then the light of the hour and the clouds' shadows over all of it,
// falling snow, a lightning flash and the vignette.
function render() {
  const ctx = R.ctx, W = R.w, H = R.h, t = G.time, z = G.cam.z, v = R.view;
  R.lights.length = 0; R.glows.length = 0;
  camMatrix();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  { const c = Tex.ready ? tileOf(MAT.DEEP, 0).mean : [28, 60, 88]; ctx.fillStyle = 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')'; ctx.fillRect(0, 0, W, H); } // (the open sea past the map)
  setCam(ctx); ctx.imageSmoothingEnabled = true;
  TRN.draw(ctx, v, z);
  const zc = z / R.px; R.zc = zc;
  groundGrain(ctx, z, Math.max(0, v.x0), Math.max(0, v.y0), Math.min(WS, v.x1) - Math.max(0, v.x0), Math.min(WS, v.y1) - Math.max(0, v.y0));
  frameSurface(ctx, zc, t);
  lightPass(ctx);
  drawSnowfall(ctx, zc);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (env.flash > 0) { ctx.fillStyle = 'rgba(235,240,255,' + (env.flash * 0.4).toFixed(3) + ')'; ctx.fillRect(0, 0, W, H); }
  ctx.globalAlpha = 0.5 + (1 - env.light) * 0.25; ctx.drawImage(R.vig, 0, 0, W, H); ctx.globalAlpha = 1;
}
function frameSurface(ctx, zc, t) {
  const v0 = R.view, v = { x0: Math.max(v0.x0, 0), y0: Math.max(v0.y0, 0), x1: Math.min(v0.x1, WS), y1: Math.min(v0.y1, WS) };
  const vw = Math.max(0, v.x1 - v.x0), vh = Math.max(0, v.y1 - v.y0);
  if (env.wet > 0.05) { ctx.fillStyle = 'rgba(20,26,34,' + (env.wet * 0.14).toFixed(3) + ')'; ctx.fillRect(v.x0, v.y0, vw, vh); }
  drawWater(ctx);
  drawSnowGround(ctx, v);
  drawRainFloor(ctx, zc, t);
  // ===== the entities: what lies, stands or walks on the land (entities.js; drawn through setCam / setEnt) =====
  Ents.draw(ctx);
  // mist: puffs drifting slowly, the same at every zoom
  if (env.mist > 0.03) {
    const cell = 40, gx0 = Math.floor(v.x0 / cell) - 1, gx1 = Math.floor(v.x1 / cell) + 1, gy0 = Math.floor(v.y0 / cell) - 1, gy1 = Math.floor(v.y1 / cell) + 1;
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
      const h = hashI(gx, gy, 91), x = (gx + h) * cell + Math.sin(t * 0.05 + h * 9) * 14, y = (gy + hashI(gx, gy, 92)) * cell + Math.cos(t * 0.04 + h * 7) * 10, r = 30 + h * 24;
      ctx.globalAlpha = env.mist * (0.35 + h * 0.4); ctx.drawImage(R.spr.mist, x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }
}
// what the camera sees, roughly: the share of the view that is sea, open ground (grass, dry grass, heath, bare earth) and high ground
// (scree and rock), and how far the nearest coast is from the middle of the screen. The sound follows it (audio.js), and the sea's
// light is skipped when there is none in view. Worked out a few times a second.
function viewShare() {
  const v = R.view, n = 20, s = R.share || (R.share = {}); let sea = 0, open = 0, high = 0, tot = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = v.x0 + (i + 0.5) / n * (v.x1 - v.x0), y = v.y0 + (j + 0.5) / n * (v.y1 - v.y0); tot++;
    if (!inW(x, y)) { sea++; continue; }
    const c = cellOf(x, y), m = world.mat[c];
    if (world.sea[c]) sea++; else if (m >= MAT.SCREE) high++; else if (m !== MAT.SAND) open++;
  }
  s.sea = sea / tot; s.water = s.sea; s.open = open / tot; s.high = high / tot;
  const c = G.cam; s.coast = inW(c.x, c.y) ? world.seaD[cellOf(c.x, c.y)] : 0;
  return s;
}
