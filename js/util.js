'use strict';
// ---------- math / random / noise helpers ----------
const TAU = Math.PI * 2, PI = Math.PI;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
function angDiff(a, b) { let d = (b - a) % TAU; if (d > PI) d -= TAU; else if (d < -PI) d += TAU; return d; }
function turnToward(a, b, max) { const d = angDiff(a, b); return a + clamp(d, -max, max); }
const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
const expK = (rate, dt) => 1 - Math.exp(-rate * dt);

let _rs = ((Date.now() ^ 0x9e3779b9) | 0) || 1;
function rnd() { _rs ^= _rs << 13; _rs ^= _rs >>> 17; _rs ^= _rs << 5; return (_rs >>> 0) / 4294967296; }
const rr = (a, b) => a + (b - a) * rnd();
const ri = n => (rnd() * n) | 0;
const pick = a => a[(rnd() * a.length) | 0];
const chance = p => rnd() < p;

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hashI(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hashI(xi, yi, s), b = hashI(xi + 1, yi, s), c = hashI(xi, yi + 1, s), d = hashI(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, oct, s) {
  let a = 0, amp = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { a += vnoise(x * f, y * f, s + i * 17) * amp; n += amp; amp *= 0.5; f *= 2; }
  return a / n;
}
// periodic value noise (tiles with period `per` lattice cells)
function tileNoise(x, y, per, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % per) + per) % per, y0 = ((yi % per) + per) % per, x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
  const a = hashI(x0, y0, s), b = hashI(x1, y0, s), c = hashI(x0, y1, s), d = hashI(x1, y1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// One shape for every object of a kind: a maker that copies the fields named in keys out of o, in that order, into a new object
// (undefined where o has none, as a field it does not have reads), and after them any other field o has. The browser looks a field up
// fast only on objects it has seen in a handful of shapes, and an object's shape is the fields it has been given, in the order it was
// given them. The ants were given theirs as each came to need them: in a big colony they came in hundreds of shapes, and every look
// at a field, in every loop over them, was the browser's slow, general kind. Made with all their fields at once, they share one.
// (A field not in the list still works: it only makes a new shape. See ANT_FIELDS, CRIT_FIELDS, ITEM_FIELDS.) The fields are set one
// by one in a maker of their own (Mk), not written out as an object: the browser keeps an object written out with more than 128
// fields, as an ant's are, in its slowest form of all, and one built by a maker whatever the count.
function shapeMaker(keys) {
  const Mk = new Function('o', "'use strict'; " + keys.map(k => 'this.' + k + ' = o.' + k + ';').join(' '));
  return o => { const n = new Mk(o); for (const k in o) if (!(k in n)) n[k] = o[k]; return n; };
}
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function shade(hex, f) { const c = hexToRgb(hex); return 'rgb(' + clamp(c[0] * f | 0, 0, 255) + ',' + clamp(c[1] * f | 0, 0, 255) + ',' + clamp(c[2] * f | 0, 0, 255) + ')'; }
function mixHex(h1, h2, t) { const a = hexToRgb(h1), b = hexToRgb(h2); return 'rgb(' + (lerp(a[0], b[0], t) | 0) + ',' + (lerp(a[1], b[1], t) | 0) + ',' + (lerp(a[2], b[2], t) | 0) + ')'; }
const DX8 = [1, -1, 0, 0, 1, 1, -1, -1], DY8 = [0, 0, 1, -1, 1, -1, 1, -1];
// ?ff=1 lets a hidden tab load (browsers hold back animation frames there): used by the fast-forward test harness
const NO_RAF = location.search.indexOf('ff=1') >= 0;
function nextFrame() { return new Promise(r => NO_RAF ? setTimeout(r, 0) : requestAnimationFrame(r)); }
function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
