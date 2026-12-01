# worldtest4

One land, grown from a seed: an island ringed by sea, with lowland, hills and ranges of mountains whose peaks are bare rock. It is the ground for a world to come, left clear for monsters, factions and events to be added later: there are no plants or creatures on it, no rivers or lakes, and no snow but what the weather brings. It has seasons, weather, day and night, and sound. It is built on [worldtest3](https://github.com/wlaxdal/worldtest3), with the same kind of terrain and the same quick way of painting it.

**No biomes.** What covers the ground at a place follows from what the place is like: how high, how steep and how wet (`classify`, in `js/world.js`). Grass over most of the lowland, dry grass and bare earth where it is dry, heath on the higher, wetter ground, scree and rock on the mountains, sand along the shore.

**The only water is the sea.** The shallows along the coast can be waded; the deep sea cannot. Any hollow that would have held a lake is dry ground.

**Built to paint quickly.** Each kind of ground has a small picture (a tile), painted once when the world loads, and a piece of ground is laid from those tiles by the graphics card through ragged masks, then shaded. A piece takes a few milliseconds, so the ground keeps up with the camera on a slow machine.

| | |
|---|---|
| Size | 1024 x 1024 cells, about a metre and a half each (a person about one cell). Half of it land |
| Ground | Deep sea, shallow sea, sand, bare earth, dry grass, grass, heath, scree, rock |
| On it | Nothing yet: see "Adding entities" below |

## Run it

```
node server.js
```

Then open http://localhost:5173 in a current desktop Chrome, Edge or Firefox. Add `?seed=12345` or `#s12345` to the address to grow a particular world; without it, each load grows a new one. It takes a few seconds to grow.

**Controls.** Drag (or WASD / arrow keys) to move, the wheel to zoom, Q / E to turn, M for the map (click it to go there). The panel shows the date, the hour, the weather and the ground under the middle of the screen, and has buttons to force any weather, season or hour, change the speed of time (up to 300x), grow another seed, and turn the sound on or off. Click anywhere once to start the sound.

## Seasons, weather and sound

The living ground has a picture for each season, and in the last third of each season it turns towards the next one's: the grass fresh green in spring, deeper in summer with yellowing blades, olive in autumn and dull in winter; dry grass greener in spring and golden in summer; heath blooming purple at the end of summer and rusty in autumn.

The weather is clear, overcast, rain, thunderstorm, mist or snow (sometimes a blizzard), with day and night, drifting cloud shadows, wet ground after rain, and in winter snow that falls and lies in drifts, deepening while it snows and melting back in spring.

The sound is all synthesised in the browser and follows what the camera is over: the wind and its gusts through the grass, rain and its drips, thunder, the sea's wash and its waves breaking (louder the nearer the coast), birdsong by day (most in spring, none in the rain) and crickets on summer nights.

## Adding entities

`js/entities.js` holds an empty layer ready for them (`Ents`). An entity is any object with `x` and `y` in cells; give it `update(dt)` to move or think, `draw(ctx)` to be seen, and `solid: true` if nothing can pass through its cell.

```js
const wolf = Ents.add({
  x: 512, y: 512, solid: true,
  update(dt) { /* dt in game seconds: runs with the speed of time */ },
  draw(ctx) { ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(this.x, this.y, 0.4, 0, TAU); ctx.fill(); }
});
Ents.move(wolf, 513, 512);                 // move with Ents.move, so the grid and the blocked cells follow
Ents.near(512, 512, 10, e => { /* each entity within 10 cells */ });
Ents.remove(wolf);
```

- **Drawing:** `Ents.draw` is called from the marked place in `frameSurface` (`js/render.js`): over the ground, the lying snow and the rain, and under the mist, the night's darkness and the falling snow. The context comes set to the world, so draw in cells, or through `setEnt(ctx, x, y, angle, scale)`. Entities lower on the screen are drawn last, over those above them.
- **Time:** `Ents.update(dt)` runs from the clock in the same steps as the weather, so entities keep pace with it at any speed (and stop when it is paused).
- **Reading the land:** `matAt(x, y)` gives the ground (`MAT.GRASS`, `MAT.ROCK`...; names in `MAT_NAMES`), `isSea(x, y)` whether it is sea, `heightAt(x, y)` the height (below 0 under the sea, about 1 at the highest peaks), and `passable(x, y)` whether something can walk there (not the deep sea, nor a cell a solid entity stands in). The fields behind them are in `world`: `moist`, `slope`, `seaD` (how far from the sea), and `block` (how many solid entities stand in each cell).
- **Lights at night:** call `pushLight(x, y, radius, 'warm', strength)` each frame from an entity's `draw` for a lamp or a campfire.
- **Weather:** `env` holds everything about the sky (`env.light`, `env.rain`, `env.season`, `env.wind`...); `snowLies()` says whether any snow lies, and `snowAt(x, y)` how much at a place. `setWeather('rain')` and `setSeason(2)` are what the panel's buttons call.

## What's in it

| File | What it does |
|---|---|
| `js/config.js` | Tuning: the clock, the size of the world, how much is land, how many mountains, the camera's zoom and speed |
| `js/util.js` | Math, seeded random numbers, value noise (and noise that tiles) |
| `js/world.js` | Growing the world (`genWorld`): the land's shape, hills and ridged mountains, their heights spread the same way for every seed, the sea, how wet and steep each place is, the ground (`classify`); and where lying snow comes first (`snowMarks`, done in the background after the world is shown) |
| `js/textures.js` | The tiles of every ground, by season (painted at 32 pixels a cell when the world loads, at 64 for the nearest views in the background after) |
| `js/terrain.js` | Laying the ground (`TRN`): pieces 8 cells square, at 16, 32 or 64 pixels a cell by the zoom, each laid from the tiles through masks and shaded; the nearest first, a few each frame. The whole world at a pixel a cell (the overview) stands in for pieces not yet laid, and is the map |
| `js/entities.js` | The layer for what is to live on the land: empty |
| `js/env.js` | The clock, sun and light, seasons, wind, weather, and what the weather leaves behind (wet ground, lying snow) |
| `js/render.js` | Camera, the frame, the light of the hour with drifting cloud shadows, the light moving on the sea, rain striking the ground, falling and lying snow, mist |
| `js/audio.js` | All the sound |
| `js/main.js` | Boot, the main loop, the camera, input, the panel and the map |
