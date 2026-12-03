// shots.js — deterministic screenshot scenes for AURORA DRIFT.
// When the URL carries ?shot=<name>&seed=<n>, main.js calls setupShot()
// once; the simulation then stays frozen (rendering continues so the aurora
// still shimmers) and every car holds the pose set here.

import { sampleAt, startPose } from "./world.js";
import { makeRng } from "./random.js";

export function parseShotParams() {
  const q = new URLSearchParams(window.location.search);
  const shot = q.get("shot");
  if (!shot) return null;
  const seed = Number.parseInt(q.get("seed") ?? "7", 10);
  return { name: shot, seed: Number.isFinite(seed) ? seed : 7 };
}

function placeOnTrack(game, car, sDist, lateral, opts = {}) {
  const track = game.track;
  const c = sampleAt(track, sDist);
  const nx = -Math.sin(c.angle);
  const ny = Math.cos(c.angle);
  car.x = c.x + nx * lateral;
  car.y = c.y + ny * lateral;
  car.angle = c.angle + (opts.angleOffset ?? 0);
  const speed = opts.speed ?? 0;
  const velAng = c.angle + (opts.velOffset ?? 0);
  car.vx = Math.cos(velAng) * speed;
  car.vy = Math.sin(velAng) * speed;
  car.lastS = ((sDist % track.totalLength) + track.totalLength) % track.totalLength;
  car.progress = (car.lap - 1) * track.totalLength + car.lastS;
  car.nextSector = (Math.floor((car.lastS / track.totalLength) * 4) + 1) % 4;
  if (car.nextSector === 0) car.nextSector = 0;
}

export function setupShot(game, name) {
  const track = game.track;
  const total = track.totalLength;
  const cars = game.cars;
  const player = cars[0];
  const rng = makeRng(7);

  if (name === "start") {
    cars.forEach((car, i) => {
      const pose = startPose(track, i);
      car.x = pose.x;
      car.y = pose.y;
      car.angle = pose.angle;
      car.vx = 0;
      car.vy = 0;
    });
    game.state = "title";
    game.focusCar = player;
    return;
  }

  if (name === "play") {
    // Mid-race: player mid-pack, lap 2, at speed on the east curve (~38%).
    const base = total * 0.38;
    const order = [
      { car: cars[3], ds: 150, lat: -14 },
      { car: cars[1], ds: 82, lat: 16 },
      { car: player, ds: 0, lat: -6 },
      { car: cars[2], ds: -88, lat: 12 },
      { car: cars[5], ds: -170, lat: -18 },
      { car: cars[4], ds: -265, lat: 4 },
    ];
    for (const o of order) {
      o.car.lap = 2;
      placeOnTrack(game, o.car, base + o.ds, o.lat, { speed: 235 });
    }
    game.state = "racing";
    game.raceTime = 74.3;
    player.lapStart = 38.1;
    player.lastLap = 71.84;
    player.bestLap = 71.84;
    game.focusCar = player;
    return;
  }

  if (name === "drift") {
    // Player sliding through the north hairpin (~55%): heading points well
    // inside the velocity direction, spray flying, skid marks already laid.
    const base = total * 0.55;
    player.lap = 2;
    placeOnTrack(game, player, base, 10, { speed: 168, angleOffset: 0.52, velOffset: 0.08 });
    player.sliding = true;
    cars[4].lap = 2;
    placeOnTrack(game, cars[4], base - 118, -16, { speed: 178 });
    cars[1].lap = 2;
    placeOnTrack(game, cars[1], base + 210, 0, { speed: 196 });
    cars[2].lap = 1;
    placeOnTrack(game, cars[2], base - 420, 8, { speed: 205 });
    cars[3].lap = 1;
    placeOnTrack(game, cars[3], base - 700, -10, { speed: 210 });
    cars[5].lap = 1;
    placeOnTrack(game, cars[5], base + 520, -6, { speed: 188 });
    // Pre-laid skid arc behind the player.
    for (let i = 0; i < 22; i++) {
      const s0 = base - 12 - i * 7;
      const a = sampleAt(track, s0);
      const b = sampleAt(track, s0 - 7);
      const off = 10 - i * 0.35;
      const nx = -Math.sin(a.angle);
      const ny = Math.cos(a.angle);
      const mx = -Math.sin(b.angle);
      const my = Math.cos(b.angle);
      for (const side of [-7, 7]) {
        game.effects.skids.push({
          x1: b.x + mx * (off + side), y1: b.y + my * (off + side),
          x2: a.x + nx * (off + side), y2: a.y + ny * (off + side),
          a: 0.5 - i * 0.012,
        });
      }
    }
    game.effects.spawnSpray(player, rng, 42);
    game.state = "racing";
    game.raceTime = 96.2;
    player.lapStart = 52.4;
    player.lastLap = 73.1;
    player.bestLap = 73.1;
    game.focusCar = player;
    return;
  }

  if (name === "end") {
    // Race over: everyone parked past the line, standings filled in.
    const times = [212.44, 214.02, 216.37, 219.85, 223.4, 228.12];
    const finishOrder = [player, cars[2], cars[1], cars[4], cars[3], cars[5]];
    finishOrder.forEach((car, rank) => {
      car.lap = 3;
      car.finished = true;
      car.finishTime = times[rank];
      car.bestLap = 69.4 + rank * 1.15;
      car.lastLap = car.bestLap + 1.3;
      placeOnTrack(game, car, 120 + rank * 64, (rank % 2 === 0 ? -1 : 1) * 18, { speed: 0 });
    });
    player.bestLap = 69.42;
    game.state = "finished";
    game.raceTime = times[0];
    game.focusCar = player;
    return;
  }

  // Unknown shot name: fall back to the title grid.
  game.state = "title";
  game.focusCar = player;
}
