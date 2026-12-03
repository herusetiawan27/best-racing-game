// config.js — AURORA DRIFT constants: sizes, palette, physics, track, roster.
// Everything tunable lives here so the rest of the code stays declarative.

export const VIEW_W = 960;
export const VIEW_H = 600;

export const WORLD_W = 2400;
export const WORLD_H = 1600;

export const PALETTE = {
  night: "#070b1e",        // deep indigo night sky / page background
  nightSoft: "#0d1430",
  auroraTeal: "#2ee6a8",
  auroraGreen: "#57f7c0",
  auroraViolet: "#8b7cf6",
  auroraPink: "#e08bf0",
  ice: "#cfe9f7",          // pale ice road surface
  icePolished: "#a8cfe8",  // darker polished racing band
  icePatch: "#5d84ad",     // dark low-grip ice patches
  snow: "#eef4fb",         // snow white ground
  snowShadow: "#d7e4f2",
  lake: "#9fc6e2",         // frozen lake infield
  lakeDeep: "#7fb0d4",
  pine: "#0e3b34",         // dark teal pines
  pineSnow: "#f4f9ff",
  amber: "#ffb347",        // warm amber headlights / accents
  amberSoft: "#ffd28a",
  bank: "#ffffff",         // snowbank rim
  text: "#f2f7ff",
  textDim: "#9fb4d8",
  danger: "#ff5d6c",
  gold: "#ffd166",
};

// --- Physics tuning (arcade, deliberately slippery) -------------------------
export const PHYSICS = {
  engineAccel: 260,        // px/s^2 at full throttle
  brakeDecel: 420,
  reverseAccel: 130,
  maxReverse: 90,
  drag: 0.35,              // quadratic-ish air/rolling drag coefficient use
  rollingDrag: 0.55,       // linear velocity damping per second on ice road
  lateralGripIce: 2.9,     // how fast lateral slide is killed on the road (low!)
  lateralGripPatch: 1.15,  // dark ice patches: even less grip
  lateralGripSnow: 6.5,    // snow grabs sideways but drags hard
  snowDrag: 2.6,           // extra linear damping in snow
  steerRate: 2.35,         // rad/s at full lock (scaled by speed in cars.js)
  handbrakeGripMul: 0.32,  // handbrake multiplies lateral grip by this
  handbrakeYawMul: 1.55,   // ...and sharpens yaw by this
  carRadius: 15,
  carHalfLen: 17,
  carHalfWid: 9,
};

// --- Race settings -----------------------------------------------------------
export const RACE = {
  laps: 3,
  cars: 6,
  countdownSeconds: 3,
  roadHalfWidth: 62,       // half-width of the ice road
  sectors: 4,
};

// --- Track centreline control points ----------------------------------------
// Clockwise loop, y grows downward (canvas coords).
// South main straight -> east sweep -> north hairpin -> west S-curve -> home.
export const TRACK_POINTS = [
  { x: 420,  y: 1330 },  // 0  start/finish, west end of south straight
  { x: 900,  y: 1360 },  // 1  south straight
  { x: 1400, y: 1360 },  // 2  south straight continues
  { x: 1830, y: 1300 },  // 3  south-east rise
  { x: 2070, y: 1080 },  // 4  east sweep, climbing
  { x: 2140, y: 780 },   // 5  east curve apex
  { x: 2030, y: 480 },   // 6  north-east approach
  { x: 1760, y: 300 },   // 7  into the hairpin zone
  { x: 1520, y: 235 },   // 8  hairpin entry
  { x: 1330, y: 330 },   // 9  hairpin apex (tight, north)
  { x: 1240, y: 520 },   // 10 hairpin exit, dropping south
  { x: 1010, y: 470 },   // 11 north-west plateau
  { x: 760,  y: 560 },   // 12 S-curve first bend
  { x: 620,  y: 800 },   // 13 S-curve second bend
  { x: 560,  y: 1050 },  // 14 west descent
  { x: 430,  y: 1180 },  // 15 south-west corner back to the straight
];

// --- Car roster ---------------------------------------------------------------
export const ROSTER = [
  { name: "YOU",     color: "#ffb347", stripe: "#fff3d6", skill: 1.0,  topMul: 1.0 },
  { name: "SVALBARD", color: "#57f7c0", stripe: "#06231a", skill: 0.97, topMul: 0.99 },
  { name: "NOCTUA",  color: "#8b7cf6", stripe: "#171238", skill: 0.95, topMul: 0.985 },
  { name: "KETTIL",  color: "#4db2ff", stripe: "#0a2438", skill: 0.93, topMul: 0.975 },
  { name: "AURORA-9", color: "#ff7ba9", stripe: "#38091d", skill: 0.91, topMul: 0.965 },
  { name: "BJORN",   color: "#e8ecf4", stripe: "#39415a", skill: 0.89, topMul: 0.955 },
];

export const MAX_SPEED = 330; // px/s reference top speed before per-car multiplier
