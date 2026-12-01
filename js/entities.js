'use strict';
// ---------- entities: what is to live on the land ----------
// Nothing lives here yet. This is the place for monsters, factions, travellers, beasts, buildings and the rest: a list of them, a grid
// to find them by place, and the two calls the frame makes (Ents.update, from the clock, so that it runs with the speed of time; and
// Ents.draw, from the marked place in frameSurface, over the ground and its snow and rain and under the mist and the night).
// An entity is any object with x and y (in cells). Give it update(dt) to move or think (dt in game seconds), draw(ctx) to be seen (the
// context comes set to the world: draw in cells, or through setEnt(ctx, x, y, angle, scale)), and solid: true if nothing can pass
// through the cell it stands in (it is then counted in world.block, which passable() reads). Move it with Ents.move, so that the grid
// and the blocked cells follow it.
const ENT_SQ = 16; // the grid's squares, in cells
const Ents = {
  list: [], grid: new Map(),
  _key(x, y) { return ((y / ENT_SQ) | 0) * 4096 + ((x / ENT_SQ) | 0); },
  _put(e) { const k = e._k = this._key(e.x, e.y); let s = this.grid.get(k); if (!s) this.grid.set(k, s = new Set()); s.add(e); },
  _take(e) { const s = this.grid.get(e._k); if (s) { s.delete(e); if (!s.size) this.grid.delete(e._k); } },
  _block(e, d) { if (e.solid && inW(e.x, e.y)) { const i = cellOf(e.x, e.y); world.block[i] = Math.max(0, world.block[i] + d); } },
  add(e) { this.list.push(e); this._put(e); this._block(e, 1); return e; },
  remove(e) { const i = this.list.indexOf(e); if (i < 0) return; this.list.splice(i, 1); this._take(e); this._block(e, -1); },
  move(e, x, y) { this._block(e, -1); e.x = x; e.y = y; this._block(e, 1); if (this._key(x, y) !== e._k) { this._take(e); this._put(e); } },
  // f(e) for each entity in the rectangle x0..x1, y0..y1 (cells); and for each within r of x, y
  each(x0, y0, x1, y1, f) {
    for (let gy = Math.floor(y0 / ENT_SQ); gy <= Math.floor(y1 / ENT_SQ); gy++) for (let gx = Math.floor(x0 / ENT_SQ); gx <= Math.floor(x1 / ENT_SQ); gx++) {
      const s = this.grid.get(gy * 4096 + gx); if (s) for (const e of s) if (e.x >= x0 && e.x <= x1 && e.y >= y0 && e.y <= y1) f(e);
    }
  },
  near(x, y, r, f) { this.each(x - r, y - r, x + r, y + r, e => { if (dist2(e.x, e.y, x, y) <= r * r) f(e); }); },
  update(dt) { for (let i = 0; i < this.list.length; i++) { const e = this.list[i]; if (e.update) e.update(dt); } },
  // those in view (and a little beyond, for any that are drawn larger than a cell), lowest on the screen last, so that the nearer
  // overlaps the farther
  _vis: [],
  draw(ctx) {
    if (!this.list.length) return;
    const v = R.view, L = this._vis; L.length = 0; this.each(v.x0 - 4, v.y0 - 4, v.x1 + 4, v.y1 + 4, e => { if (e.draw) L.push(e); });
    L.sort((a, b) => a.y - b.y); for (const e of L) { e.draw(ctx); setCam(ctx); }
  }
};
