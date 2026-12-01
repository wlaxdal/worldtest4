'use strict';
// ---------- sky, seasons and weather ----------
// One clock drives everything: env.clock, in seconds of game time. A day is DAYLEN seconds, a season SEASON_DAYS days.
// updateEnv(dt) moves it on and works out the light, the sun, the wind, the weather and what the weather leaves behind
// (wet ground, lying snow). Weather sounds are started from here through Sfx (audio.js).
const env = {
  tod: 0.29, day: 0, season: 0, seasonF: 0, light: 1, elev: 0, amb: [1, 1, 1], sun: { x: 0.6, y: 0.5, len: 1 },
  rain: 0, rainT: 0, snow: 0, snowCover: 0, bliz: 0, blizT: 0, cloud: 0, cloudT: 0, mist: 0, mistT: 0, wet: 0.2, flash: 0,
  weather: 'clear', wT: 150, wind: { a: 0.6, s: 0.4, x: 0.3, y: 0.2, gust: 0 }, boltT: 8, clock: DAYLEN * 0.29
};
const WEATHER_NAME = { clear: 'Clear', cloudy: 'Overcast', rain: 'Rain', storm: 'Thunderstorm', mist: 'Mist', snow: 'Snow' };
function updateEnv(dt) {
  env.clock += dt;
  const d = env.clock / DAYLEN, day = Math.floor(d);
  const sd = d / SEASON_DAYS; env.season = Math.floor(sd) % 4; env.seasonF = sd - Math.floor(sd); // (before the new day is announced: it names the season)
  if (day !== env.day) env.day = day;
  env.tod = d - day;
  const yf = (d / (4 * SEASON_DAYS)) % 1, dayF = env.dayF = 0.64 + 0.08 * Math.cos((yf - 0.375) * TAU), t1 = 0.5 + dayF / 2, td = env.tod;
  const sa = env.sa = td >= 0.5 - dayF / 2 && td <= t1 ? (td - 0.5 + dayF / 2) / dayF * PI : PI + (td > t1 ? td - t1 : td + 1 - t1) / (1 - dayF) * PI;
  const el = env.elev = Math.sin(sa);
  env.light = sstep(-0.14, 0.24, el);
  // ambient colour
  const N = [0.3, 0.36, 0.6], Tw = [0.98, 0.6, 0.44], D = [1, 0.985, 0.95], A = env.amb;
  const moon = 0.85 + 0.3 * Math.cos((env.day % 8) / 8 * TAU);
  if (el < 0.03) { const k = sstep(-0.3, 0.03, el); for (let i = 0; i < 3; i++) A[i] = lerp(N[i] * moon, Tw[i], k); }
  else { const k = sstep(0.03, 0.4, el); for (let i = 0; i < 3; i++) A[i] = lerp(Tw[i], D[i], k); }
  const dim = 1 - 0.17 * env.cloud * env.light - 0.12 * env.rain;
  A[0] *= dim; A[1] *= dim; A[2] *= dim * (1 + 0.04 * env.cloud);
  if (env.season === 3) { A[0] *= 0.94; A[2] *= 1.04; } else if (env.season === 2) { A[2] *= 0.95; }
  // sun direction (shadows fall away from the sun)
  env.sun.x = Math.cos(sa) * 0.9; env.sun.y = 0.45; env.sun.len = env.light > 0.02 ? clamp(0.25 + (1 - Math.max(0, el)) * 1.6, 0.25, 1.9) : 0.3;
  // weather
  env.wT -= dt; if (env.wT <= 0) pickWeather();
  if (env.season === 3 && (env.weather === 'rain' || env.weather === 'storm')) setWeather('snow'); // rain that was falling as autumn ended turns to snow: it does not rain in winter
  if (env.brew > 0) {
    env.brew -= dt; env.rumT = (env.rumT || 0) - dt;
    if (env.rumT <= 0) { env.rumT = rr(7, 13); Sfx.thunder(rr(0.2, 1.5), true); env.flash = Math.max(env.flash, 0.22); }
    if (env.brew <= 0) {
      env.brew = 0; if (env.weather === 'storm') env.rainT = 1;
    }
  }
  const k = expK(0.05, dt);
  env.rain += (env.rainT - env.rain) * k; env.cloud += (env.cloudT - env.cloud) * k; env.mist += (env.mistT - env.mist) * expK(0.02, dt);
  env.snow += ((env.weather === 'snow' ? 1 : 0) - env.snow) * k;
  // a blizzard is a snowfall with a hard wind in it (blizT says how hard, when the snow begins: see setWeather). it comes on and dies
  // away over half a minute. it blows harder, veers, drives more snow faster (drawSnowfall) and lays it down quicker; nothing else
  env.bliz += ((env.weather === 'snow' ? env.blizT || 0 : 0) - (env.bliz || 0)) * expK(0.035, dt);
  // snow lies deeper the more of it has fallen: it takes some thirteen minutes of snowfall in all to cover the land (SNOW_LAY), which a
  // winter gives by about its end, a blizzard laying it nearly twice as fast. it does not go in winter. in any other season it
  // melts away over eleven minutes or so (SNOW_MELT), the last places to be covered clearing first (see drawSnowGround)
  if (env.season === 3) env.snowCover = Math.min(1, env.snowCover + env.snow * dt * SNOW_LAY * (1 + 0.8 * env.bliz)); else env.snowCover = Math.max(0, env.snowCover - dt * SNOW_MELT);
  env.wet = clamp(env.wet + env.rain * dt * 0.012 - dt * 0.0016 * (env.season === 1 ? 1.8 : 1) * (0.4 + env.light), 0, 1);
  // wind
  const w = env.wind; w.a += (vnoise(G.time * 0.01, 3, 77) - 0.5) * dt * 0.3;
  const base = { clear: 0.35, cloudy: 0.6, rain: 0.8, storm: 1.5, mist: 0.12, snow: 0.5 }[env.weather] + 1.15 * env.bliz; // (snow falls in light airs, unless it is a blizzard)
  w.gust = vnoise(G.time * 0.13, 9, 78);
  w.s += (base * (0.5 + w.gust) - w.s) * expK(0.3, dt);
  w.x = Math.cos(w.a) * w.s; w.y = Math.sin(w.a) * w.s;
  // lightning
  if (env.flash > 0) env.flash = Math.max(0, env.flash - dt * 3.2);
  if (env.weather === 'storm' && env.rain > 0.6) {
    env.boltT -= dt;
    if (env.boltT <= 0) { env.boltT = rr(5, 18); env.flash = 1; Sfx.thunder(rr(0.3, 2.4)); }
  }
}
function pickWeather() {
  const s = env.season, morning = env.tod > 0.2 && env.tod < 0.33;
  const W = [
    [['clear', 4], ['cloudy', 2], ['rain', 3], ['storm', 1.2], ['mist', morning ? 3 : 0.3]],
    [['clear', 6], ['cloudy', 2], ['rain', 1], ['storm', 1.5], ['mist', morning ? 1 : 0]],
    [['clear', 3], ['cloudy', 3], ['rain', 3], ['storm', 1.6], ['mist', morning ? 4 : 1]],
    [['clear', 3], ['cloudy', 3], ['snow', 4], ['mist', 1]]
  ][s];
  let tot = 0; for (const w of W) tot += w[1];
  let r = rnd() * tot, pickd = 'clear'; for (const w of W) { r -= w[1]; if (r <= 0) { pickd = w[0]; break; } }
  if (pickd === env.weather && pickd !== 'clear') pickd = 'clear';
  if (pickd === 'storm' && env.clock < (env.stormT || 0)) pickd = 'cloudy'; // storms do not come one on top of another
  if (pickd === 'storm') env.stormT = env.clock + DAYLEN * rr(0.9, 1.4);
  setWeather(pickd);
}
function setWeather(w) {
  env.weather = w; env.wT = rr(130, 340);
  env.rainT = w === 'rain' ? rr(0.45, 0.7) : w === 'storm' ? 1 : 0;
  env.cloudT = w === 'clear' ? rr(0, 0.25) : w === 'mist' ? 0.4 : w === 'cloudy' ? 0.8 : 1;
  env.mistT = w === 'mist' ? 1 : 0;
  env.blizT = w === 'snow' && chance(BLIZZARD) ? rr(0.7, 1) : 0;
  if (w === 'storm') { env.brew = rr(45, 70); env.rumT = rr(3, 8); env.rainT = 0; env.wT = rr(100, 200) + env.brew; env.boltT = rr(14, 26); } else env.brew = 0;
}
// Is there snow lying anywhere on the land? (It melts away over some eleven minutes after a full cover once winter is over: SNOW_MELT.)
// Useful for whatever should wait for the thaw: creatures that keep out of the winter, travellers, events.
function snowLies() { return env.snowCover > SNOW_SHOWS; }
function wintry() { return env.season === 3 || snowLies(); }
// Move the clock on to the start of a season (0 spring .. 3 winter), at the hour it is now. The land is dressed as that season
// would leave it: snow lying in winter, the ground as wet as the season keeps it.
function setSeason(s) {
  const yr = 4 * SEASON_DAYS * DAYLEN, tod = env.clock % DAYLEN; let c = Math.floor(env.clock / yr) * yr + s * SEASON_DAYS * DAYLEN + tod; if (c < env.clock) c += yr;
  env.clock = c; env.day = Math.floor(c / DAYLEN); env.season = s;
  env.snowCover = s === 3 ? 0.18 : 0; env.wet = [0.3, 0.2, 0.45, 0.4][s];
  if (s === 3 && (env.weather === 'rain' || env.weather === 'storm')) setWeather('snow');
  if (s !== 3 && env.weather === 'snow') setWeather('clear');
}
