// cars.js — car physics and AI drivers for AURORA DRIFT.
// Arcade model: each car has a heading and a free velocity vector. Every step
// the velocity is split into forward and lateral parts relative to the
// heading; the lateral part is damped by the surface grip. On ice that grip
// is LOW, so the car keeps sliding sideways — that slide is the whole game.

import { PHYSICS, MAX_SPEED } from "./config.js";
import { sampleAt, nearestOnTrack, surfaceAt } from "./world.js";
import { clamp, angleDelta } from "./random.js";

export function createCar(rosterEntry, pose, isPlayer, index) {
  return {
    name: rosterEntry.name,
    color: rosterEntry.color,
    stripe: rosterEntry.stripe,
    skill: rosterEntry.skill,
    topMul: rosterEntry.topMul,
    isPlayer,
    index,
    x: pose.x,
    y: pose.y,
    angle: pose.angle,
    vx: 0,
    vy: 0,
    // Race progress bookkeeping (maintained by main.js).
    lap: 1,
    nextSector: 1,
    progress: 0,       // total arc distance travelled along the lap sequence
    lastS: 0,
    finished: false,
    finishTime: null,
    lapStart: 0,
    lastLap: null,
    bestLap: null,
    offTrack: false,
    surface: "road",
    sliding: false,
    wrongWay: false,
  };
}

export function speedOf(car) {
  return Math.hypot(car.vx, car.vy);
}

export function forwardSpeed(car) {
  return car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
}

// One physics step. `ctrl` = { throttle, brake, steer, handbrake }.
export function stepCar(car, ctrl, dt, track) {
  const surface = surfaceAt(track, car.x, car.y);
  car.surface = surface;
  car.offTrack = surface === "snow";

  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const lx = -fy;
  const ly = fx;

  let vFwd = car.vx * fx + car.vy * fy;
  let vLat = car.vx * lx + car.vy * ly;

  // --- Steering: scaled by speed so the car is calm at a crawl and at pace.
  const speed = Math.hypot(car.vx, car.vy);
  const steerAuthority = clamp(Math.abs(vFwd) / 60, 0, 1) * clamp(1.25 - Math.abs(vFwd) / 620, 0.45, 1);
  const yawMul = ctrl.handbrake ? PHYSICS.handbrakeYawMul : 1;
  car.angle += ctrl.steer * PHYSICS.steerRate * steerAuthority * yawMul * dt * (vFwd < 0 ? -1 : 1);

  // Recompute axes after yaw.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nlx = -nfy;
  const nly = nfx;
  vFwd = car.vx * nfx + car.vy * nfy;
  vLat = car.vx * nlx + car.vy * nly;

  // --- Longitudinal forces.
  const topSpeed = MAX_SPEED * car.topMul;
  if (ctrl.throttle > 0) {
    const fade = clamp(1 - vFwd / topSpeed, 0, 1);
    vFwd += PHYSICS.engineAccel * fade * ctrl.throttle * dt;
  }
  if (ctrl.brake > 0) {
    if (vFwd > 12) {
      vFwd -= PHYSICS.brakeDecel * ctrl.brake * dt;
    } else {
      vFwd -= PHYSICS.reverseAccel * ctrl.brake * dt;
      if (vFwd < -PHYSICS.maxReverse) vFwd = -PHYSICS.maxReverse;
    }
  }

  // --- Grip: kill lateral velocity at a surface-dependent rate.
  let grip = PHYSICS.lateralGripIce;
  if (surface === "patch") grip = PHYSICS.lateralGripPatch;
  if (surface === "snow") grip = PHYSICS.lateralGripSnow;
  if (ctrl.handbrake) grip *= PHYSICS.handbrakeGripMul;
  const latKeep = Math.exp(-grip * dt);
  vLat *= latKeep;
  car.sliding = Math.abs(vLat) > 34;

  // --- Drag.
  let damp = PHYSICS.rollingDrag + speed * PHYSICS.drag * 0.0016;
  if (surface === "snow") damp += PHYSICS.snowDrag;
  if (ctrl.handbrake) damp += 0.5;
  const keep = Math.exp(-damp * dt);
  vFwd *= keep;
  vLat *= keep;

  car.vx = nfx * vFwd + nlx * vLat;
  car.vy = nfy * vFwd + nly * vLat;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Keep cars inside the world bounds with a soft snowbank stop.
  const m = 24;
  if (car.x < m) { car.x = m; car.vx = Math.abs(car.vx) * 0.4; }
  if (car.y < m) { car.y = m; car.vy = Math.abs(car.vy) * 0.4; }
  if (car.x > 2400 - m) { car.x = 2400 - m; car.vx = -Math.abs(car.vx) * 0.4; }
  if (car.y > 1600 - m) { car.y = 1600 - m; car.vy = -Math.abs(car.vy) * 0.4; }
}

// --- AI -----------------------------------------------------------------------
// AI follows a lookahead point on the centreline, aims slightly inside the
// racing line, brakes for curvature, lifts on dark patches and in snow, and
// steers around a slower car directly ahead. Rubber-banding is gentle: a car
// far behind the player gains a few percent, a car far ahead loses a few.
export function aiControl(car, dt, track, cars, raceTime) {
  const near = nearestOnTrack(track, car.x, car.y);
  const speed = speedOf(car);
  const lookahead = 40 + speed * 0.55;
  const target = sampleAt(track, near.s + lookahead);

  // Aim at the lookahead point, pulled back toward the centreline.
  const aimX = target.x - Math.sin(target.angle) * near.lateral * 0.35;
  const aimY = target.y + Math.cos(target.angle) * near.lateral * 0.35;
  const desired = Math.atan2(aimY - car.y, aimX - car.x);
  const err = angleDelta(car.angle, desired);
  let steer = clamp(err * 2.3, -1, 1);

  // Curvature ahead: sample a second, further point and measure the bend.
  const far = sampleAt(track, near.s + lookahead + 130);
  const bend = Math.abs(angleDelta(target.angle, far.angle));
  let targetSpeed = MAX_SPEED * car.topMul * car.skill;
  if (bend > 0.55) targetSpeed *= 0.52;
  else if (bend > 0.32) targetSpeed *= 0.68;
  else if (bend > 0.16) targetSpeed *= 0.84;
  if (car.surface === "patch") targetSpeed *= 0.8;
  if (car.surface === "snow") targetSpeed *= 0.45;

  // Rubber-banding relative to the player (index 0), capped tight.
  const player = cars[0];
  if (player && player !== car) {
    const gap = player.progress - car.progress;
    const mul = clamp(1 + gap * 0.000012, 0.96, 1.045);
    targetSpeed *= mul;
  }

  // Avoidance: a car close ahead in our lane -> lift and offset the aim.
  let throttle = 1;
  let brake = 0;
  for (const other of cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < 68 * 68) {
      const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
      const side = -dx * Math.sin(car.angle) + dy * Math.cos(car.angle);
      if (ahead > 0 && Math.abs(side) < 26) {
        if (speedOf(other) < speed - 8) throttle = 0.15;
        steer += side > 0 ? -0.35 : 0.35;
      }
    }
  }

  const fwd = forwardSpeed(car);
  if (fwd > targetSpeed) {
    throttle = 0;
    if (fwd > targetSpeed + 42) brake = 1;
  }
  // Handbrake the tightest bends when arriving hot — AI drifts too.
  const handbrake = bend > 0.5 && fwd > 150;

  return { throttle, brake, steer: clamp(steer, -1, 1), handbrake };
}

// Soft circle collision between every pair: push apart, exchange a little
// of the closing speed. Keeps the pack honest without pinball chaos.
export function collideCars(cars) {
  const minDist = PHYSICS.carRadius * 2;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minDist * minDist || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const push = (minDist - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -rel * 0.35;
        a.vx -= nx * impulse;
        a.vy -= ny * impulse;
        b.vx += nx * impulse;
        b.vy += ny * impulse;
      }
    }
  }
}
