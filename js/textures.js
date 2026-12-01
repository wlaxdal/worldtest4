'use strict';
// ---------- the pictures the ground is laid from ----------
// Each material has a small square picture, a tile TC cells across, that repeats without a seam; the living ground (grass, dry grass,
// heath) has one for each season. They are painted point by point once, when the world loads, and shrunk for the farther views. The
// ground itself (terrain.js) is then laid from them by the graphics card, which takes next to no time: that is what makes this world
// quick to paint, at the price of the ground repeating itself a little (which the shading and the drift of colour break up).
// A tile is painted first at 32 pixels a cell (enough for all but the nearest views, and a quarter of the work), when the world loads;
// the full 64 pixels a cell for the nearest views is painted after, in the background (texPrepare), and until it is ready the nearest
// views are laid at 32 (see TRN.draw).
const TC = 4;
let _tpx = 32; // (the resolution of the tile being painted: its edges are softened over one of its own pixels)
const SEASONAL = [0, 0, 0, 0, 1, 1, 1, 0, 0]; // (by MAT: which materials change with the season: dry grass, grass and heath)
const TIERS = [16, 32, 64];                   // the scales the ground is laid at, in pixels a cell (see terrain.js)
const Tex = {
  tile: [],   // tile[mat][season] = { 16: canvas, 32: canvas, 64: canvas, mean: [r, g, b] }
  ready: false
};

// ----- painting helpers (positions in cells within the tile, 0..TC) -----
const _c = { r: 0, g: 0, b: 0 };
function cset(r, g, b) { _c.r = r; _c.g = g; _c.b = b; }
function cmix(r, g, b, k) { _c.r += (r - _c.r) * k; _c.g += (g - _c.g) * k; _c.b += (b - _c.b) * k; }
function cmul(k) { _c.r *= k; _c.g *= k; _c.b *= k; }
function tcov(d) { const v = d * _tpx + 0.5; return v <= 0 ? 0 : v >= 1 ? 1 : v; } // one pixel of softening at an edge (d: how far inside, in cells)
// periodic noise on the tile: f waves a cell (TC * f must be whole), and the same in octaves
function tn(x, y, f, s) { return tileNoise(x * f, y * f, TC * f, s); }
function tf(x, y, f, oct, s) { let a = 0, amp = 0.5, n = 0; for (let i = 0; i < oct; i++) { a += tn(x, y, f, s + i * 17) * amp; n += amp; amp *= 0.5; f *= 2; } return a / n; }
// a square of a grid n squares across the tile, hashed so that the tile wraps
function wh(i, j, n, s) { return hashI(((i % n) + n) % n, ((j % n) + n) % n, s); }
// strokes (blades, straw, sedge, twigs): in each square g cells across, with chance p, a tapering stroke len long, wid wide at its
// foot, lying at a0 give or take spread. Gives in _st the topmost over the point: coverage c, which one h (0..1), how far along u
const _st = { c: 0, h: 0, u: 0 };
function tStrokes(x, y, g, s, p, len, wid, a0, spread) {
  const n = Math.round(TC / g), gx = Math.floor(x / g), gy = Math.floor(y / g); let best = -1; _st.c = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = gx + i, cy = gy + j, h = wh(cx, cy, n, s); if (h >= p) continue; const z = h / p; if (z <= best) continue;
    const L = len * (0.6 + 0.4 * wh(cx, cy, n, s + 1)), mx = (cx + wh(cx, cy, n, s + 2)) * g, my = (cy + wh(cx, cy, n, s + 3)) * g, dx = x - mx, dy = y - my;
    if (dx > L + wid || -dx > L + wid || dy > L + wid || -dy > L + wid) continue;
    const a = a0 + (wh(cx, cy, n, s + 4) - 0.5) * 2 * spread, ca = Math.cos(a), sa = Math.sin(a), t = (dx * ca + dy * sa) / L; if (t < -0.15 || t > 1.1) continue;
    const q = -dx * sa + dy * ca, tc = t < 0 ? 0 : t > 1 ? 1 : t, hw = wid * 0.5 * (1 - 0.75 * tc), ex = (t - tc) * L, c = tcov(hw - Math.sqrt(q * q + ex * ex));
    if (c <= 0) continue; best = z; _st.c = c; _st.h = z; _st.u = tc;
  }
}
// round or long things (pebbles, grains, leaves, specks): radius r0..r1 (more small than large), stretched ell times along a turn of
// their own. Gives in _dt the topmost: coverage c, which one h, offset from its middle dx, dy, radius r, how far out k (0..1)
const _dt = { c: 0, h: 0, dx: 0, dy: 0, r: 0, k: 0 };
function tDots(x, y, g, s, p, r0, r1, ell) {
  const n = Math.round(TC / g), gx = Math.floor(x / g), gy = Math.floor(y / g); let best = -1; _dt.c = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = gx + i, cy = gy + j, h = wh(cx, cy, n, s); if (h >= p) continue; const z = h / p; if (z <= best) continue;
    const q = wh(cx, cy, n, s + 3), r = r0 + (r1 - r0) * q * q, dx = x - (cx + 0.1 + 0.8 * wh(cx, cy, n, s + 1)) * g, dy = y - (cy + 0.1 + 0.8 * wh(cx, cy, n, s + 2)) * g, R = r * (ell || 1) + 0.02;
    if (dx > R || -dx > R || dy > R || -dy > R) continue;
    let d; if (ell > 1) { const a = wh(cx, cy, n, s + 4) * PI, ca = Math.cos(a), sa = Math.sin(a), u = (dx * ca + dy * sa) / ell, v = -dx * sa + dy * ca; d = Math.sqrt(u * u + v * v); } else d = Math.sqrt(dx * dx + dy * dy);
    const c = tcov(r - d); if (c <= 0) continue;
    best = z; _dt.c = c; _dt.h = z; _dt.dx = dx; _dt.dy = dy; _dt.r = r; _dt.k = d / r;
  }
}
// cells (Voronoi) on the wrapped grid: f1, f2 the distances to the nearest two points, h the nearest's hash, dx, dy the offset from it
const _tv = { f1: 0, f2: 0, h: 0, dx: 0, dy: 0 };
function tVor(x, y, g, s, jit) {
  const n = Math.round(TC / g), gx = Math.floor(x / g), gy = Math.floor(y / g); let f1 = 1e9, f2 = 1e9, h1 = 0, ddx = 0, ddy = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = gx + i, cy = gy + j, dx = x - (cx + 0.5 + (wh(cx, cy, n, s) - 0.5) * jit) * g, dy = y - (cy + 0.5 + (wh(cx, cy, n, s + 1) - 0.5) * jit) * g, d = dx * dx + dy * dy;
    if (d < f1) { f2 = f1; f1 = d; h1 = wh(cx, cy, n, s + 2); ddx = dx; ddy = dy; } else if (d < f2) f2 = d;
  }
  _tv.f1 = Math.sqrt(f1); _tv.f2 = Math.sqrt(f2); _tv.h = h1; _tv.dx = ddx; _tv.dy = ddy;
}
// a dome lit from the upper left: how much brighter (over 1) or darker it is at dx, dy from the middle of a thing of radius r
function tdome(dx, dy, r, k, s) { return 1 + (-(dx + dy) / (r * 1.414)) * s * (0.4 + 0.6 * k) - 0.2 * s * k * k * k; }

// ----- the materials -----
// (x, y: the point in the tile, in cells; s: the season, 0 spring .. 3 winter. Each leaves its colour in _c)
function pxDeep(x, y) {
  const sw = tf(x, y, 0.25, 3, 11), r = tn(x + sw * 2, y, 0.75, 12);
  cset(28, 60, 88); cmul(0.9 + 0.2 * sw); const band = Math.abs(r - 0.5); if (band < 0.06) cmix(60, 98, 124, (0.06 - band) * 5);
}
function pxWater(x, y) {
  const sw = tf(x, y, 0.5, 3, 21); cset(58, 108, 116); cmul(0.92 + 0.16 * sw);
  // soft light lines where the ripples cross (the sky in them), and the bed showing through in places
  const a = Math.abs(tn(x + sw, y, 1, 22) - 0.5), b = Math.abs(tn(x, y + sw, 1.25, 23) - 0.5);
  if (a < 0.05) cmix(120, 164, 170, (0.05 - a) * 6); if (b < 0.04) cmix(110, 156, 162, (0.04 - b) * 6);
  const bed = tf(x, y, 0.75, 2, 24); if (bed > 0.6) cmix(84, 112, 96, (bed - 0.6) * 1.2);
}
function pxSand(x, y) {
  const d = tf(x, y, 0.5, 3, 31); cset(214, 196, 150); cmul(0.93 + 0.12 * d);
  cmul(1 + 0.035 * Math.sin((x * 0.55 + y) * 9 + tn(x, y, 0.5, 32) * 5)); // wind ripples
  tDots(x, y, 0.05, 33, 0.55, 0.007, 0.013, 0); if (_dt.c > 0) cmul(1 + (_dt.h < 0.5 ? -0.12 : 0.1) * _dt.c);
  tDots(x, y, 0.5, 34, 0.25, 0.02, 0.04, 1.4); if (_dt.c > 0) cmix(240, 232, 220, _dt.c * 0.8); // bits of shell
  const wet = tf(x, y, 0.25, 2, 35); if (wet > 0.62) cmul(1 - (wet - 0.62) * 0.8);
}
function pxDirt(x, y) {
  const d = tf(x, y, 0.5, 3, 41); cset(120, 94, 66); cmul(0.86 + 0.26 * d); cmul(0.94 + 0.1 * tn(x, y, 4, 42));
  tVor(x, y, 0.8, 43, 0.9); { const e = (_tv.f2 - _tv.f1) * 0.5; if (e < 0.012) cmul(1 - 0.28 * (0.012 - e) / 0.012); }
  tDots(x, y, 0.16, 44, 0.4, 0.02, 0.05, 0); if (_dt.c > 0) { const k = tdome(_dt.dx, _dt.dy, _dt.r, _dt.k, 0.4) * (0.85 + 0.3 * _dt.h); cmix(132 * k, 120 * k, 104 * k, _dt.c); }
  tStrokes(x, y, 0.25, 45, 0.18, 0.14, 0.022, tn(x, y, 0.5, 46) * 6, 1.2); if (_st.c > 0) cmix(104, 116, 60, _st.c * 0.8);
}
function pxScree(x, y) {
  tVor(x, y, 0.16, 51, 0.95);
  const e = (_tv.f2 - _tv.f1) * 0.5, h = _tv.h, g0 = 96 + h * 70;
  cset(g0 * (1 + (h - 0.5) * 0.08), g0 * 0.98, g0 * (0.94 - (h - 0.5) * 0.06));
  cmul(tdome(_tv.dx, _tv.dy, 0.09, sstep(0, 0.09, _tv.f1), 0.45));
  if (e < 0.014) { const k = 1 - 0.55 * sstep(0.014, 0, e); cmul(k); }
  cmul(0.92 + 0.12 * tn(x, y, 6, 52));
}
function pxRock(x, y) {
  const d = tf(x, y, 0.5, 3, 61); cset(124, 120, 112); cmul(0.84 + 0.3 * d); cmul(0.95 + 0.08 * tn(x, y, 5, 62));
  // broad plates split by dark joints, each plate lit along its upper left edge
  tVor(x + (tn(x, y, 1, 63) - 0.5) * 0.3, y + (tn(x, y, 1, 64) - 0.5) * 0.3, 1, 65, 0.9);
  { const e = (_tv.f2 - _tv.f1) * 0.5; cmul(0.94 + 0.12 * _tv.h); if (e < 0.05) cmul(1 + 0.07 * (_tv.dx + _tv.dy < 0 ? 1 : -1) * (1 - e / 0.05)); if (e < 0.013) cmul(1 - 0.5 * (1 - e / 0.013)); }
  tVor(x, y, 0.4, 66, 0.95); { const e = (_tv.f2 - _tv.f1) * 0.5; if (e < 0.006 && tn(x, y, 0.5, 67) > 0.45) cmul(0.75); }
  // lichen, in two colours
  tDots(x, y, 0.4, 68, 0.3, 0.04, 0.12, 0); if (_dt.c > 0 && tn(x, y, 3, 69) > 0.4) { if (_dt.h < 0.6) cmix(172, 176, 120, _dt.c * 0.55); else cmix(196, 150, 70, _dt.c * 0.5); }
}
// grass: a short turf of blades lying in soft swirls, darker and lighter in patches
const GRASS_C = [[96, 140, 54], [78, 116, 46], [112, 110, 58], [100, 98, 70]], GRASS_T = [[150, 188, 82], [128, 156, 70], [158, 140, 76], [134, 126, 96]];
function pxGrass(x, y, s) {
  const B = GRASS_C[s], T = GRASS_T[s], d = tf(x, y, 0.5, 3, 81), cl = tn(x, y, 2, 82);
  cset(B[0], B[1], B[2]); cmul(0.8 + 0.32 * d); cmul(0.9 + 0.16 * cl);
  const a0 = tn(x, y, 0.25, 83) * 7 + tn(x, y, 1, 84) * 1.5;
  tStrokes(x, y, 0.07, 85, 0.9, 0.16, 0.026, a0, 0.5); if (_st.c > 0) { const k = 0.66 + 0.5 * _st.u; cmix(B[0] * k * 0.95, B[1] * k, B[2] * k * 0.9, _st.c); }
  tStrokes(x + 0.03, y + 0.02, 0.09, 86, 0.75, 0.19, 0.026, a0 + 0.4, 0.45);
  if (_st.c > 0) { const k = 0.75 + 0.35 * _st.u, dry = s === 1 && _st.h > 0.8 ? 1 : 0; cmix((dry ? 196 : T[0]) * k, (dry ? 170 : T[1]) * k, (dry ? 100 : T[2]) * k, _st.c * 0.9); }
  if (d < 0.38) { tDots(x, y, 0.1, 87, 0.5, 0.012, 0.024, 0); if (_dt.c > 0) cmix(92, 76, 54, _dt.c * (0.38 - d) * 4); } // earth showing in the thin patches
}
// dry grass: straw-coloured tussocks on pale earth
const DRY_E = [[160, 140, 98], [174, 150, 104], [164, 138, 98], [150, 134, 108]], DRY_T = [[150, 156, 84], [206, 182, 112], [186, 156, 100], [164, 150, 120]];
function pxDry(x, y, s) {
  const E = DRY_E[s], T = DRY_T[s], d = tf(x, y, 0.5, 3, 91), tm = sstep(0.38, 0.62, tf(x, y, 0.75, 2, 92));
  cset(E[0], E[1], E[2]); cmul(0.88 + 0.2 * d); cmul(0.95 + 0.08 * tn(x, y, 4, 93));
  tDots(x, y, 0.12, 94, 0.35, 0.014, 0.03, 0); if (_dt.c > 0) cmul(1 + (_dt.h < 0.5 ? -0.16 : 0.1) * _dt.c);
  const a0 = tn(x, y, 0.5, 95) * 6;
  cmul(1 - 0.12 * tm);
  tStrokes(x, y, 0.1, 96, 0.85 * tm + 0.1, 0.26, 0.022, a0, 1.6); if (_st.c > 0) { const k = 0.7 + 0.4 * _st.u; cmix(T[0] * k, T[1] * k, T[2] * k, _st.c); }
}
// heath: low cushions of heather and ling, purple in bloom at the end of summer
const HEATH_C = [[80, 92, 52], [74, 84, 50], [112, 82, 58], [72, 60, 46]], HEATH_B = [null, [150, 92, 150], [128, 84, 96], null];
function pxHeath(x, y, s) {
  const C = HEATH_C[s], B = HEATH_B[s], d = tf(x, y, 0.5, 3, 111), cl = tf(x, y, 1.25, 2, 112);
  cset(58, 50, 38); cmul(0.85 + 0.25 * d);
  // the shrubs: a close tangle of short twiggy strokes, thicker in clumps, lit on top
  const a0 = tn(x, y, 0.5, 113) * 6, dens = 0.45 + 0.5 * sstep(0.35, 0.6, cl);
  tStrokes(x, y, 0.06, 114, dens, 0.11, 0.024, a0, 3.2); if (_st.c > 0) { const k = (0.72 + 0.4 * _st.u) * (0.85 + 0.3 * cl); cmix(C[0] * k, C[1] * k, C[2] * k, _st.c); }
  tStrokes(x + 0.03, y + 0.02, 0.07, 115, dens * 0.8, 0.09, 0.022, a0 + 1, 3.2); if (_st.c > 0) { const k = (0.85 + 0.4 * _st.u) * (0.9 + 0.3 * cl); cmix(C[0] * k * 1.1, C[1] * k * 1.1, C[2] * k, _st.c); }
  // in bloom: specks of purple over the clumps (late summer), fading to rust in autumn
  if (B) { tDots(x, y, 0.045, 116, 0.75 * sstep(0.4, 0.65, cl), 0.007, 0.013, 0); if (_dt.c > 0) { const k = 0.85 + 0.3 * _dt.h; cmix(B[0] * k, B[1] * k, B[2] * k, _dt.c); } }
}
const PX = [pxDeep, pxWater, pxSand, pxDirt, pxDry, pxGrass, pxHeath, pxScree, pxRock]; // (by MAT)

// paint one tile (material m in season s) at res pixels a cell: all at once (paintTile), or some rows at a time (tileJob, tileRows).
// At 32 it gives the 32 and (shrunk) 16 pictures and the mean colour; at 64, the 64 picture
function tileJob(m, s, res) { const n = TC * res, c = mk(n, n), g = c.getContext('2d'); return { m, s, res, n, c, g, img: g.createImageData(n, n), y: 0, sr: 0, sg: 0, sb: 0 }; }
function tileRows(J, rows) {
  const d = J.img.data, f = PX[J.m], n = J.n, y1 = Math.min(n, J.y + rows), keep = _tpx; _tpx = J.res;
  for (let py = J.y, p = J.y * n * 4; py < y1; py++) for (let px = 0; px < n; px++, p += 4) {
    f((px + 0.5) / J.res, (py + 0.5) / J.res, J.s);
    d[p] = _c.r; d[p + 1] = _c.g; d[p + 2] = _c.b; d[p + 3] = 255; J.sr += d[p]; J.sg += d[p + 1]; J.sb += d[p + 2];
  }
  _tpx = keep; J.y = y1; if (J.y < n) return null;
  J.g.putImageData(J.img, 0, 0);
  if (J.res === 64) return { 64: J.c };
  const out = { 32: J.c, mean: [J.sr / (n * n), J.sg / (n * n), J.sb / (n * n)] }, q = mk(TC * 16, TC * 16), qg = q.getContext('2d');
  qg.imageSmoothingQuality = 'high'; qg.drawImage(J.c, 0, 0, TC * 16, TC * 16); out[16] = q;
  return out;
}
function paintTile(m, s, res) { const J = tileJob(m, s, res); let out = null; while (!out) out = tileRows(J, J.n); return out; }
// the tile of material m in season s (its 32 and 16 pictures made the first time it is asked for; its 64 picture, if painted yet)
function tileOf(m, s) {
  if (!SEASONAL[m]) s = 0;
  const T = Tex.tile[m] || (Tex.tile[m] = []); return T[s] || (T[s] = paintTile(m, s, 32));
}
// are the 64 pictures ready of every tile the ground needs now (this season's, and the next one's as the living ground turns to it)?
function tilesHi(ss) {
  for (let m = 0; m < MAT_N; m++) { if (!tileOf(m, ss.s)[64]) return false; if (SEASONAL[m] && ss.f > 0 && !tileOf(m, ss.n)[64]) return false; }
  return true;
}

// make what the world needs to be shown: the tiles for this season and the next (the other seasons' tiles are made as they come
// near, and the 64 pictures after the world is shown: see texPrepare)
async function initTextures(season, onProg) {
  const todo = [];
  for (let m = 0; m < MAT_N; m++) { todo.push([m, season]); if (SEASONAL[m]) todo.push([m, (season + 1) % 4]); }
  for (let k = 0; k < todo.length; k++) { tileOf(todo[k][0], todo[k][1]); if ((k & 3) === 3) await onProg(0.84 + 0.1 * k / todo.length, 'Painting the ground'); }
  Tex.ready = true;
}
// a few rows at a time, paint ahead of need (called from the frame with the time it can spare): first the next season's tiles, then
// the 64 pictures of this season's, then of the next's. Returns false when there is nothing left to do.
function texPrepare(season, ms) {
  const t0 = performance.now(), s = season, n = (season + 1) % 4;
  const want = () => {
    for (let m = 0; m < MAT_N; m++) if (SEASONAL[m] && !(Tex.tile[m] && Tex.tile[m][n])) return [m, n, 32];
    for (let m = 0; m < MAT_N; m++) { const ss = SEASONAL[m] ? s : 0; if (!tileOf(m, ss)[64]) return [m, ss, 64]; }
    for (let m = 0; m < MAT_N; m++) if (SEASONAL[m] && !tileOf(m, n)[64]) return [m, n, 64];
    return null;
  };
  while (performance.now() - t0 < ms) {
    let J = Tex.job;
    if (J) { const T = Tex.tile[J.m] && Tex.tile[J.m][J.s]; if ((J.res === 32 && T) || (J.res === 64 && T && T[64])) J = Tex.job = null; }
    if (!J) { const w = want(); if (!w) return false; J = Tex.job = tileJob(w[0], w[1], w[2]); }
    const out = tileRows(J, 4);
    if (out) { const T = Tex.tile[J.m] || (Tex.tile[J.m] = []); if (J.res === 32) T[J.s] = out; else if (T[J.s]) T[J.s][64] = out[64]; Tex.job = null; }
  }
  return true;
}
