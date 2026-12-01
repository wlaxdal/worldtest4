'use strict';
// ---------- tuning ----------
// The clock
const DAYLEN = 960;            // seconds in a full day at 1x
const SEASON_DAYS = 2;         // days per season: a year is eight days, a little over two hours
const SEASON_NAMES = ['Spring', 'Summer', 'Autumn', 'Winter'];
// Snow lying on the land in winter, when it has snowed (see env.js and drawSnowGround)
const SNOW_EDGE = 2;           // how wide the edge of a patch of lying snow is, in cells
const SNOW_LAY = 0.0013, SNOW_MELT = 0.0015; // how fast lying snow deepens while snow falls, and how fast it melts out of winter (share of full cover a second)
const SNOW_SHOWS = 0.012;      // the depth of snow above which any of it is to be seen
const BLIZZARD = 0.3;          // the share of snowfalls that are blizzards

// The world: a square of WS x WS cells, about a metre and a half each, a person about one cell. One land, ringed by sea, grown from the
// seed: lowland and hills, and ranges of mountains with bare rock on their peaks. The only water is the sea. There are no biomes: what
// covers the ground at a place follows from how high, how steep and how wet it is there (see classify, in world.js).
const WS = 1024, WS2 = WS * WS, HS = WS >> 1;
const LAND = 0.5;              // about the share of the map that is land (the rest is sea)
const MOUNTAINS = 1;           // how much of the land the mountain ranges take up (0 none, 1 usual, 2 a great deal)

// The camera, in css pixels to a cell: from CAM_FAR (as far out as the wheel goes) to CAM_NEAR, starting at CAM_START
const CAM_FAR = 9, CAM_NEAR = 64, CAM_START = 26;
const PAN_SPEED = 420;         // how fast the keys move the camera, in css pixels a second (so the same speed on the screen at any zoom)
