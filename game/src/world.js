// world.js — track geometry for the frozen-lake circuit.
// Builds a smooth closed Catmull-Rom loop through the control points in
// config.js, resamples it by arc length, and answers the spatial questions
// the physics, AI, renderer and lap logic all need.

import { TRACK_POINTS, RACE, WORLD_W, WORLD_H } from "./config.js";
import { makeRng, clamp } from "./random.js";

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

export function buildTrack(seed = 7) {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const SAMPLES_PER_SEG = 28;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEG; j++) {
      raw.push(catmullRom(p0, p1, p2, p3, j / SAMPLES_PER_SEG));
    }
  }
  // Cumulative arc length + heading per sample.
  const samples = [];
  let total = 0;
  for (let i = 0; i < raw.length; i++) {
    const cur = raw[i];
    const nxt = raw[(i + 1) % raw.length];
    const dx = nxt.x - cur.x;
    const dy = nxt.y - cur.y;
    const segLen = Math.hypot(dx, dy);
    samples.push({ x: cur.x, y: cur.y, angle: Math.atan2(dy, dx), s: total, segLen });
    total += segLen;
  }

  const track = {
    samples,
    totalLength: total,
    roadHalf: RACE.roadHalfWidth,
    patches: [],
    trees: [],
    poles: [],
  };

  // Dark ice patches: fixed fractions along the lap, deterministic offsets.
  const rng = makeRng(seed * 131 + 17);
  const patchFracs = [0.13, 0.31, 0.47, 0.58, 0.74, 0.88];
  for (const f of patchFracs) {
    const c = sampleAt(track, f * total);
    const lat = rng.range(-26, 26);
    const nx = -Math.sin(c.angle);
    const ny = Math.cos(c.angle);
    track.patches.push({
      x: c.x + nx * lat,
      y: c.y + ny * lat,
      rx: rng.range(52, 84),
      ry: rng.range(30, 46),
      rot: c.angle + rng.range(-0.3, 0.3),
    });
  }

  // Trackside marker poles every ~180px of arc length.
  for (let s = 0; s < total; s += 180) {
    const c = sampleAt(track, s);
    const nx = -Math.sin(c.angle);
    const ny = Math.cos(c.angle);
    const side = (Math.round(s / 180) % 2 === 0) ? 1 : -1;
    track.poles.push({
      x: c.x + nx * (RACE.roadHalfWidth + 16) * side,
      y: c.y + ny * (RACE.roadHalfWidth + 16) * side,
      side,
    });
  }

  // Pine forest scatter: deterministic, kept clear of the road.
  const treeRng = makeRng(seed * 977 + 5);
  let attempts = 0;
  while (track.trees.length < 340 && attempts < 6000) {
    attempts++;
    const x = treeRng.range(30, WORLD_W - 30);
    const y = treeRng.range(30, WORLD_H - 30);
    const near = nearestOnTrack(track, x, y);
    if (Math.abs(near.lateral) < RACE.roadHalfWidth + 46) continue;
    track.trees.push({ x, y, s: treeRng.range(0.7, 1.5), shade: treeRng.range(0, 1) });
  }

  return track;
}

// Interpolated centreline pose at arc distance s (wraps around the loop).
export function sampleAt(track, s) {
  const total = track.totalLength;
  let d = s % total;
  if (d < 0) d += total;
  const samples = track.samples;
  // Binary search for the segment containing d.
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= d) lo = mid; else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % samples.length];
  const segLen = a.segLen || 1;
  const t = clamp((d - a.s) / segLen, 0, 1);
  let angDiff = b.angle - a.angle;
  while (angDiff > Math.PI) angDiff -= Math.PI * 2;
  while (angDiff < -Math.PI) angDiff += Math.PI * 2;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle + angDiff * t,
    s: d,
  };
}

// Nearest centreline sample to a point. Coarse scan then local refinement
// keeps this cheap enough to call for every car every physics substep.
export function nearestOnTrack(track, x, y) {
  const samples = track.samples;
  let best = 0;
  let bestD2 = Infinity;
  for (let i = 0; i < samples.length; i += 4) {
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  }
  let idx = best;
  bestD2 = Infinity;
  for (let k = -5; k <= 5; k++) {
    const i = (best + k + samples.length) % samples.length;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; idx = i; }
  }
  const sm = samples[idx];
  // Lateral offset: positive = left of travel direction.
  const nx = -Math.sin(sm.angle);
  const ny = Math.cos(sm.angle);
  const lateral = (x - sm.x) * nx + (y - sm.y) * ny;
  return { index: idx, s: sm.s, lateral, dist: Math.sqrt(bestD2), point: sm, angle: sm.angle };
}

export function surfaceAt(track, x, y) {
  const near = nearestOnTrack(track, x, y);
  if (Math.abs(near.lateral) > track.roadHalf) return "snow";
  for (const p of track.patches) {
    const dx = x - p.x;
    const dy = y - p.y;
    const cos = Math.cos(-p.rot);
    const sin = Math.sin(-p.rot);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    if ((lx * lx) / (p.rx * p.rx) + (ly * ly) / (p.ry * p.ry) <= 1) return "patch";
  }
  return "road";
}

// Sector (0..3) for an arc distance.
export function sectorAt(track, s) {
  const frac = (((s % track.totalLength) + track.totalLength) % track.totalLength) / track.totalLength;
  return Math.floor(frac * RACE.sectors) % RACE.sectors;
}

// Grid pose for a starting slot: two columns behind the start line.
export function startPose(track, slot) {
  const back = 46 + Math.floor(slot / 2) * 52;
  const lat = (slot % 2 === 0 ? -1 : 1) * 26;
  const c = sampleAt(track, -back);
  const nx = -Math.sin(c.angle);
  const ny = Math.cos(c.angle);
  return { x: c.x + nx * lat, y: c.y + ny * lat, angle: c.angle };
}
