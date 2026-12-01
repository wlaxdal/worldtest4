'use strict';
// ---------- the world: one land, grown from a seed ----------
// The land is grown in stages (genWorld): its height, the sea round it, how far each place is from the sea, how wet and how steep it
// is, and from all of those what covers the ground there (its material). There is no water on the land: no rivers, no lakes, no
// marsh; the only water is the sea round it. Nothing stands on the land yet: it is left clear for what is to come (see entities.js).
// Everything follows from the seed alone: the same seed grows the same world.

// What covers the ground: its material. They are numbered in the order they are laid when the ground is painted (terrain.js): each
// is laid over those before it, so where two meet it is the later one's ragged edge that lies over the earlier.
const MAT = { DEEP: 0, WATER: 1, SAND: 2, DIRT: 3, DRY: 4, GRASS: 5, HEATH: 6, SCREE: 7, ROCK: 8 };
const MAT_N = 9;
const MAT_NAMES = ['Deep sea', 'Shallow sea', 'Sand', 'Bare earth', 'Dry grass', 'Grass', 'Heath', 'Scree', 'Rock'];
// what water a cell holds (world.water): there is only the sea
const WATER = { NONE: 0, SEA: 1 };

const world = {
  seed: 1,
  h: null,      // Float32: the height of the ground. Below 0 lies under the sea; the highest peaks come to about 1
  sea: null,    // Uint8: 1 for the sea
  water: null,  // Uint8: WATER (the same as sea, kept for a reader that asks what water is where)
  seaD: null,   // Uint8: how far a cell is from the sea, in cells (255 for 255 or more)
  moist: null,  // Float32 0..1: how wet the ground is
  slope: null,  // Float32: how steep (0 flat; mountain sides about 0.5 to 1, cliffs more)
  mat: null,    // Uint8: MAT
  block: null,  // Uint8: 1 where something stands that cannot be walked through. Empty for now: the entities to come will set it
  snowF: null, snowK: null, // where lying snow comes first and last (see drawSnowGround)
  ready: false
};

// ----- reading the world -----
function inW(x, y) { return x >= 0 && y >= 0 && x < WS && y < WS; }
function cellOf(x, y) { return (y | 0) * WS + (x | 0); }
function matAt(x, y) { return inW(x, y) ? world.mat[cellOf(x, y)] : MAT.DEEP; }
function waterAt(x, y) { return inW(x, y) ? world.water[cellOf(x, y)] : WATER.SEA; }
function isSea(x, y) { return !inW(x, y) || world.sea[cellOf(x, y)] === 1; }
// can something walk here? Not in the deep sea, nor where something blocks the cell. (The shallows along the coast can be waded.)
function passable(x, y) { if (!inW(x, y)) return false; const i = cellOf(x, y); return world.mat[i] !== MAT.DEEP && !world.block[i]; }
// the height of the ground at a point, read smoothly between the cells
function heightAt(x, y) { return bilin(world.h, x, y); }
function bilin(A, x, y) {
  let ax = x - 0.5, ay = y - 0.5; if (ax < 0) ax = 0; else if (ax > WS - 1.001) ax = WS - 1.001; if (ay < 0) ay = 0; else if (ay > WS - 1.001) ay = WS - 1.001;
  const xi = ax | 0, yi = ay | 0, tx = ax - xi, ty = ay - yi, k = yi * WS + xi;
  return A[k] * (1 - tx) * (1 - ty) + A[k + 1] * tx * (1 - ty) + A[k + WS] * (1 - tx) * ty + A[k + WS + 1] * tx * ty;
}

// ----- what covers the ground -----
// The material at a place, from what the place is like there: its height h, how far it is from the sea (sd), how wet (m) and how
// steep (sl) it is, and two small noises (n1, n2, each -0.5..0.5) that fray every boundary, so that no line between two grounds is a
// contour. The ground painter asks this for points between the cells too (reading the fields smoothly), so the painted edges wander
// inside the cells.
function classify(h, sd, m, sl, n1, n2) {
  if (h < 0) return -h > 0.045 + n1 * 0.02 ? MAT.DEEP : MAT.WATER;
  // the shore: a strip of sand along the sea, wider where the land is low
  if (sd < 3.5 + n2 * 5 && h < 0.03 + n1 * 0.02) return MAT.SAND;
  // high ground: bare rock on the peaks and crags, scree below them, heath below that
  const rock = 0.6 + n2 * 0.07, scree = 0.49 + n1 * 0.06;
  if (sl > 1.05 + n2 * 0.4) return h > 0.08 ? MAT.ROCK : MAT.SCREE; // (cliffs)
  if (h > rock) return sl > 0.5 + n1 * 0.2 || h > 0.74 + n1 * 0.06 ? MAT.ROCK : MAT.SCREE;
  if (h > scree) return sl > 0.55 + n2 * 0.3 ? MAT.SCREE : MAT.HEATH;
  // the lowland: heath on the higher, wetter ground; grass; dry grass and bare earth where it is dry
  if (h > 0.3 + n2 * 0.06 && m > 0.4) return MAT.HEATH;
  if (m < 0.3 + n1 * 0.08) return m < 0.11 + n2 * 0.05 ? MAT.DIRT : MAT.DRY;
  return MAT.GRASS;
}
// the two fraying noises, at a point
let _n1 = 0, _n2 = 0;
function fray(x, y, S) { _n1 = vnoise(x / 6.5, y / 6.5, S + 50) * 0.7 + vnoise(x / 2.1, y / 2.1, S + 52) * 0.3 - 0.5; _n2 = vnoise(x / 19, y / 19, S + 51) - 0.5; }
// the material at any point, cells or between them: what the ground painter uses (terrain.js)
function matAtPoint(x, y) {
  const W = world; fray(x, y, W.seed);
  return classify(bilin(W.h, x, y), bilin(W.seaD, x, y), bilin(W.moist, x, y), bilin(W.slope, x, y), _n1, _n2);
}

// ----- the height of the land -----
// ridged noise: sharp crests where smooth noise crosses its middle, each octave weighted by the last, so the ridges branch
function ridged(x, y, oct, s) {
  let a = 0, amp = 0.5, f = 1, n = 0, w = 1;
  for (let i = 0; i < oct; i++) { let v = 1 - Math.abs(vnoise(x * f, y * f, s + i * 31) * 2 - 1); v *= v; v *= w; w = clamp(v * 1.7, 0, 1); a += v * amp; n += amp; amp *= 0.5; f *= 2.03; }
  return a / n;
}
// The broad shape of the land (before the sea is set): a swell of noise read in bent ground, held down towards the edges of the map
function continent(x, y, S) {
  const bx = x + (vnoise(x / 190, y / 190, S + 3) - 0.5) * 90, by = y + (vnoise(x / 190 + 9, y / 190, S + 4) - 0.5) * 90;
  // (held down by a round bowl, itself bent by a slow noise so the coast is no circle, and hard down at the very edge of the map)
  const nx = x / WS - 0.5, ny = y / WS - 0.5, r = Math.sqrt(nx * nx + ny * ny) * 2 + (vnoise(x / 160, y / 160, S + 8) - 0.5) * 0.4, edge = Math.max(Math.abs(nx), Math.abs(ny)) * 2;
  return fbm(bx / 330, by / 330, 5, S + 1) - 0.95 * r * r - 1.5 * sstep(0.86, 1, edge);
}
// hills and mountains, added to the land above the coast (c: how far above the sea line the broad shape stands there)
function relief(x, y, c, S) {
  const inland = sstep(0, 0.09, c);
  const bx = x + (vnoise(x / 120, y / 120, S + 13) - 0.5) * 50, by = y + (vnoise(x / 120 + 5, y / 120, S + 14) - 0.5) * 50;
  const hills = (fbm(bx / 105, by / 105, 4, S + 5) - 0.47) * 0.17;
  // ranges: long belts where a slow noise is high, and in them ridged peaks
  const belt = sstep(0.52 - MOUNTAINS * 0.04, 0.66 - MOUNTAINS * 0.03, fbm(bx / 430 + 13, by / 430, 3, S + 6));
  const peaks = belt > 0 ? Math.pow(ridged(bx / 150, by / 150, 5, S + 7), 1.5) * belt : 0;
  return c * 0.85 + inland * (0.06 + hills + peaks * 1.05);
}

async function genWorld(seed, onProg) {
  const S = world.seed = seed | 0, N = WS2, W = world;
  world.ready = false;
  // 1. the broad shape, at half the resolution, and the sea line set so that LAND of the map is land
  const CW = WS >> 1, C = new Float32Array(CW * CW);
  for (let v = 0; v < CW; v++) { for (let u = 0; u < CW; u++) C[v * CW + u] = continent(u * 2 + 1, v * 2 + 1, S); if ((v & 63) === 63) await onProg(0.02 + 0.12 * v / CW, 'Raising the land'); }
  let lineV; { const s = Float32Array.from(C).sort(); lineV = s[Math.floor((1 - LAND) * s.length)]; }
  for (let i = 0; i < C.length; i++) C[i] -= lineV;
  // 2. hills and mountains on the land (at half resolution), then the whole at full resolution with a fine roughness over it
  const RL = new Float32Array(CW * CW);
  for (let v = 0; v < CW; v++) { for (let u = 0; u < CW; u++) { const c = C[v * CW + u]; RL[v * CW + u] = c > 0 ? relief(u * 2 + 1, v * 2 + 1, c, S) : c * 1.6; } if ((v & 63) === 63) await onProg(0.14 + 0.2 * v / CW, 'Raising the mountains'); }
  const H = W.h = new Float32Array(N);
  for (let y = 0; y < WS; y++) {
    const fv = clamp((y - 0.5) / 2, 0, CW - 1.001), v0 = fv | 0, ty = fv - v0;
    for (let x = 0; x < WS; x++) {
      const fu = clamp((x - 0.5) / 2, 0, CW - 1.001), u0 = fu | 0, tx = fu - u0, k = v0 * CW + u0;
      const e = RL[k] * (1 - tx) * (1 - ty) + RL[k + 1] * tx * (1 - ty) + RL[k + CW] * (1 - tx) * ty + RL[k + CW + 1] * tx * ty;
      H[y * WS + x] = e + (vnoise(x / 9, y / 9, S + 9) - 0.5) * 0.014 * (e > 0 ? 1 : 0.3) + (vnoise(x / 3.2, y / 3.2, S + 10) - 0.5) * 0.004;
    }
    if ((y & 127) === 127) await onProg(0.34 + 0.12 * y / WS, 'Raising the mountains');
  }
  // the land's heights are spread the same way whatever the seed: over half of it lowland, a fifth hills, a few hundredths mountain,
  // and the highest hundredth bare peaks. (Each land cell's height is set by how much of the land lies lower: so the order of heights,
  // and with it every hollow and ridge, is kept.)
  { let mx = 0; for (let i = 0; i < N; i++) if (H[i] > mx) mx = H[i];
    const NB = 4096, hist = new Uint32Array(NB); let n = 0; for (let i = 0; i < N; i++) if (H[i] > 0) { hist[Math.min(NB - 1, (H[i] / mx * NB) | 0)]++; n++; }
    const cdf = new Float32Array(NB + 1); for (let b = 0, s = 0; b < NB; b++) { cdf[b] = s / n; s += hist[b]; } cdf[NB] = 1;
    const P = [0, 0.55, 0.8, 0.92, 0.97, 0.99, 1], Hh = [0, 0.14, 0.28, 0.44, 0.6, 0.76, 1];
    for (let i = 0; i < N; i++) { if (H[i] <= 0) continue; const f = H[i] / mx * NB, b = Math.min(NB - 1, f | 0), p = cdf[b] + (cdf[b + 1] - cdf[b]) * (f - b);
      let k = 1; while (k < P.length - 1 && p > P[k]) k++; H[i] = Math.max(1e-4, Hh[k - 1] + (Hh[k] - Hh[k - 1]) * (p - P[k - 1]) / (P[k] - P[k - 1])); } }
  // 3. the sea: the water below 0 that reaches the edge of the map. Ground below 0 that does not reach it would be a lake: instead it
  // is raised just above the sea, a dry hollow, so that the only water is the sea
  const SEA = W.sea = new Uint8Array(N);
  { const st = new Int32Array(N); let sp = 0;
    for (let k = 0; k < WS; k++) for (const i of [k, (WS - 1) * WS + k, k * WS, k * WS + WS - 1]) if (H[i] < 0 && !SEA[i]) { SEA[i] = 1; st[sp++] = i; }
    while (sp) { const i = st[--sp], x = i % WS, y = (i / WS) | 0;
      if (x > 0 && !SEA[i - 1] && H[i - 1] < 0) { SEA[i - 1] = 1; st[sp++] = i - 1; } if (x < WS - 1 && !SEA[i + 1] && H[i + 1] < 0) { SEA[i + 1] = 1; st[sp++] = i + 1; }
      if (y > 0 && !SEA[i - WS] && H[i - WS] < 0) { SEA[i - WS] = 1; st[sp++] = i - WS; } if (y < WS - 1 && !SEA[i + WS] && H[i + WS] < 0) { SEA[i + WS] = 1; st[sp++] = i + WS; } } }
  for (let i = 0; i < N; i++) if (!SEA[i] && H[i] < 0.004) H[i] = 0.004 + 0.003 * vnoise((i % WS) / 5, ((i / WS) | 0) / 5, S + 11);
  const WA = W.water = new Uint8Array(N); for (let i = 0; i < N; i++) WA[i] = SEA[i] ? WATER.SEA : WATER.NONE;
  await onProg(0.48, 'Wetting the land');
  // 4. how far each cell is from the sea (two sweeps over the map, the near neighbours each way)
  const SD = W.seaD = new Uint8Array(N);
  { const D = new Float32Array(N); for (let i = 0; i < N; i++) D[i] = SEA[i] ? 0 : 1e6; chamfer(D); for (let i = 0; i < N; i++) SD[i] = Math.min(255, D[i]); }
  // 5. how wet the ground is (a slow noise, wetter near the sea and drier up high), and how steep
  const MO = W.moist = new Float32Array(N), SL = W.slope = new Float32Array(N);
  // (the noise of wetness, a broad wave and a smaller one so that the dry ground comes in patches, is read at half the resolution,
  // and between those points smoothly)
  const NM = new Float32Array(CW * CW);
  for (let v = 0; v < CW; v++) for (let u = 0; u < CW; u++) { const x = u * 2 + 1, y = v * 2 + 1; NM[v * CW + u] = 0.62 * fbm(x / 230, y / 230, 3, S + 30) + 0.38 * fbm(x / 64, y / 64, 3, S + 31); }
  for (let y = 0; y < WS; y++) {
    const fv = clamp((y - 0.5) / 2, 0, CW - 1.001), v0 = fv | 0, ty = fv - v0;
    for (let x = 0; x < WS; x++) {
      const i = y * WS + x, h = H[i], fu = clamp((x - 0.5) / 2, 0, CW - 1.001), u0 = fu | 0, tx = fu - u0, k = v0 * CW + u0;
      const nm = NM[k] * (1 - tx) * (1 - ty) + NM[k + 1] * tx * (1 - ty) + NM[k + CW] * (1 - tx) * ty + NM[k + CW + 1] * tx * ty;
      MO[i] = clamp(0.47 + (nm - 0.5) * 1.6 + 0.14 * Math.exp(-SD[i] / 30) - 0.22 * Math.max(0, h - 0.35), 0, 1);
      const gx = (H[x < WS - 1 ? i + 1 : i] - H[x > 0 ? i - 1 : i]) * 0.5, gy = (H[y < WS - 1 ? i + WS : i] - H[y > 0 ? i - WS : i]) * 0.5;
      SL[i] = Math.sqrt(gx * gx + gy * gy) * 46;
    }
    if ((y & 127) === 127) await onProg(0.48 + 0.2 * y / WS, 'Wetting the land');
  }
  // 6. what covers the ground in each cell
  const MT = W.mat = new Uint8Array(N);
  for (let y = 0; y < WS; y++) {
    for (let x = 0; x < WS; x++) { const i = y * WS + x; fray(x + 0.5, y + 0.5, S); MT[i] = classify(H[i], SD[i], MO[i], SL[i], _n1, _n2); }
    if ((y & 127) === 127) await onProg(0.68 + 0.14 * y / WS, 'Laying the ground');
  }
  // 7. nothing stands on the land yet: the grid of blocked cells is empty, for the entities to come
  W.block = new Uint8Array(N);
  // (where lying snow comes first and where last is worked out after the world is shown, a little at a time: see snowMarks)
  world.ready = true;
}
// distances over the map, in cells (a chamfer sweep: down and right, then up and left, each cell taking the nearest of its
// neighbours' distances plus the step to them)
function chamfer(D) {
  const Q = 1.4142;
  for (let y = 0; y < WS; y++) for (let x = 0; x < WS; x++) { const i = y * WS + x; let d = D[i];
    if (x > 0 && D[i - 1] + 1 < d) d = D[i - 1] + 1; if (y > 0) { if (D[i - WS] + 1 < d) d = D[i - WS] + 1; if (x > 0 && D[i - WS - 1] + Q < d) d = D[i - WS - 1] + Q; if (x < WS - 1 && D[i - WS + 1] + Q < d) d = D[i - WS + 1] + Q; } D[i] = d; }
  for (let y = WS - 1; y >= 0; y--) for (let x = WS - 1; x >= 0; x--) { const i = y * WS + x; let d = D[i];
    if (x < WS - 1 && D[i + 1] + 1 < d) d = D[i + 1] + 1; if (y < WS - 1) { if (D[i + WS] + 1 < d) d = D[i + WS] + 1; if (x < WS - 1 && D[i + WS + 1] + Q < d) d = D[i + WS + 1] + Q; if (x > 0 && D[i + WS - 1] + Q < d) d = D[i + WS - 1] + Q; } D[i] = d; }
}

// ----- lying snow -----
// Where snow lies first and where last: each cell has a mark, and snow lies wherever the mark is under the depth of snow there is
// (snowAt). The marks run in broad drifts, made of three waves of noise turned off the grid and read in bent ground, rounded off,
// and stretched over the range the depth runs. High ground has lower marks (snow comes there first and goes last). None on the sea.
// (It runs in the background once the world is shown, some rows at a time, since nothing needs it before the first snow; until it is
// done, snow does not lie. world.snowF is set only when it is complete.)
async function snowMarks(S) {
  const W = world, F = new Float32Array(WS2), B = new Float32Array(WS2), K = new Float32Array(WS2);
  const c1 = Math.cos(0.52), s1 = Math.sin(0.52), c2 = Math.cos(1.31), s2 = Math.sin(1.31), c3 = Math.cos(2.17), s3 = Math.sin(2.17);
  for (let y = 0, i = 0; y < WS; y++) {
    for (let x = 0; x < WS; x++, i++) {
      const wx = x + 22 * (vnoise(x / 47, y / 47, S + 74) - 0.5), wy = y + 22 * (vnoise(x / 47, y / 47, S + 75) - 0.5);
      F[i] = 0.56 * vnoise((wx * c1 - wy * s1) / 36, (wx * s1 + wy * c1) / 36, S + 71) + 0.3 * vnoise((wx * c2 - wy * s2) / 17, (wx * s2 + wy * c2) / 17, S + 72) + 0.14 * vnoise((wx * c3 - wy * s3) / 8.5, (wx * s3 + wy * c3) / 8.5, S + 73) - W.h[i] * 0.5;
    }
    if ((y & 31) === 31) await new Promise(r => setTimeout(r, 0));
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < WS; y++) { const o = y * WS; for (let x = 0; x < WS; x++) { const a = x > 1 ? x - 2 : 0, b = x < WS - 2 ? x + 2 : WS - 1; let s = 0; for (let k = a; k <= b; k++) s += F[o + k]; B[o + x] = s / (b - a + 1); } }
    for (let x = 0; x < WS; x++) for (let y = 0; y < WS; y++) { const a = y > 1 ? y - 2 : 0, b = y < WS - 2 ? y + 2 : WS - 1; let s = 0; for (let k = a; k <= b; k++) s += B[k * WS + x]; F[y * WS + x] = s / (b - a + 1); }
  }
  let lo = 1e9, hi = -1e9; for (let i = 0; i < WS2; i++) if (!W.sea[i]) { if (F[i] < lo) lo = F[i]; if (F[i] > hi) hi = F[i]; }
  const k = 0.62 / Math.max(0.05, hi - lo);
  for (let i = 0; i < WS2; i++) F[i] = W.sea[i] ? 9 : 0.19 + (F[i] - lo) * k;
  for (let y = 0, i = 0; y < WS; y++) for (let x = 0; x < WS; x++, i++) {
    const gx = (F[x < WS - 1 ? i + 1 : i] - F[x > 0 ? i - 1 : i]) * 0.5, gy = (F[y < WS - 1 ? i + WS : i] - F[y > 0 ? i - WS : i]) * 0.5;
    K[i] = 1 / clamp(Math.sqrt(gx * gx + gy * gy) * SNOW_EDGE, 0.008, 0.1);
  }
  if (W.seed === S) { W.snowK = K; W.snowF = F; }
}
// how much snow lies at a place, from none (0) to a full cover (1), for the depth of snow there is now (env.snowCover)
function snowAt(x, y) {
  const c = env.snowCover; if (!(c > SNOW_SHOWS) || !world.snowF || !inW(x, y)) return 0;
  const i = cellOf(x, y), a = (0.12 + 0.76 * c - world.snowF[i]) * world.snowK[i]; return a <= 0 ? 0 : a >= 1 ? 1 : a;
}
