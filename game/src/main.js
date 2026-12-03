// main.js — AURORA DRIFT game entry point.
// States: TITLE -> COUNTDOWN -> RACING -> FINISHED, with P to pause.
// Physics runs on a fixed timestep with substeps so the ice slide feels the
// same on every display. Lap counting is sector-gated: a lap only counts
// after the car passes all four sector gates in order and crosses the line.

import { VIEW_W, VIEW_H, PALETTE, RACE, ROSTER } from "./config.js";
import { buildTrack, sampleAt, nearestOnTrack, sectorAt, startPose } from "./world.js";
import { createCar, stepCar, aiControl, collideCars, speedOf, forwardSpeed } from "./cars.js";
import { createCamera, updateCamera, snapCamera, drawScene, drawMinimap, Effects } from "./render.js";
import { Input } from "./input.js";
import { TouchControls } from "./touch.js";
import { GameAudio } from "./audio.js";
import { makeRng, clamp, angleDelta } from "./random.js";
import { parseShotParams, setupShot } from "./shots.js";

const canvas = document.getElementById("game");
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext("2d");

const shotInfo = parseShotParams();
const seed = shotInfo ? shotInfo.seed : 7;

const game = {
  track: buildTrack(seed),
  cars: [],
  effects: new Effects(),
  cam: createCamera(),
  state: "title",
  paused: false,
  raceTime: 0,
  countdownT: 0,
  lastCountdownNum: -1,
  focusCar: null,
  shotMode: shotInfo !== null,
  sessionBest: null, // best lap persists across restarts within the session
};

const input = new Input(window);
// On touch devices this adds on-screen pedals/buttons that feed the same
// input state; on desktop (and in shot mode) it stays completely inert.
const touch = new TouchControls(input, canvas, () => game.state, game.shotMode);
const audio = new GameAudio();
const sprayRng = makeRng(seed * 31 + 3);

function resetRace() {
  game.cars = ROSTER.map((entry, i) => {
    const pose = startPose(game.track, i);
    const car = createCar(entry, pose, i === 0, i);
    const near = nearestOnTrack(game.track, car.x, car.y);
    car.lastS = near.s;
    car.nextSector = (sectorAt(game.track, near.s) + 1) % RACE.sectors;
    car.progress = near.s - game.track.totalLength; // grid sits behind the line
    return car;
  });
  game.effects = new Effects();
  game.raceTime = 0;
  game.countdownT = RACE.countdownSeconds;
  game.lastCountdownNum = -1;
  game.paused = false;
  game.focusCar = game.cars[0];
  snapCamera(game.cam, game.cars[0]);
}

resetRace();
if (game.shotMode) {
  setupShot(game, shotInfo.name);
  snapCamera(game.cam, game.focusCar ?? game.cars[0]);
}

// --- Race progress / lap validation ---------------------------------------------
function updateProgress(car, raceTimeNow) {
  const near = nearestOnTrack(game.track, car.x, car.y);
  const total = game.track.totalLength;
  let d = near.s - car.lastS;
  if (d > total / 2) d -= total;
  if (d < -total / 2) d += total;
  if (Math.abs(d) < 60) car.progress += d;
  car.lastS = near.s;

  const sector = sectorAt(game.track, near.s);
  if (sector === car.nextSector) {
    if (sector === 0 && !car.finished) {
      // Crossed the start line with every gate passed in order: lap done.
      const lapTime = raceTimeNow - car.lapStart;
      if (car.lap >= 1 && raceTimeNow > 5) {
        car.lastLap = lapTime;
        if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
        if (car.isPlayer && (game.sessionBest === null || lapTime < game.sessionBest)) {
          game.sessionBest = car.bestLap;
        }
      }
      car.lapStart = raceTimeNow;
      if (car.lap >= RACE.laps) {
        car.finished = true;
        car.finishTime = raceTimeNow;
        if (car.isPlayer) finishRace();
      } else {
        car.lap += 1;
      }
    }
    car.nextSector = (car.nextSector + 1) % RACE.sectors;
  }

  // Wrong way: heading strongly against the centreline direction at speed.
  const diff = Math.abs(angleDelta(car.angle, near.angle));
  car.wrongWay = diff > 2.25 && speedOf(car) > 26;
}

function standings() {
  return [...game.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

function playerPosition() {
  return standings().findIndex((c) => c.isPlayer) + 1;
}

function finishRace() {
  game.state = "finished";
  audio.finishJingle();
}

// --- Simulation -------------------------------------------------------------------
const STEP = 1 / 120;

function simulate(dt) {
  const player = game.cars[0];

  if (game.state === "countdown") {
    game.countdownT -= dt;
    const num = Math.ceil(game.countdownT);
    if (num !== game.lastCountdownNum && num >= 1) {
      game.lastCountdownNum = num;
      audio.countdownBeep(false);
    }
    if (game.countdownT <= 0) {
      game.state = "racing";
      audio.countdownBeep(true);
    }
    return;
  }
  if (game.state !== "racing") return;

  game.raceTime += dt;

  const steps = Math.max(1, Math.round(dt / STEP));
  const sub = dt / steps;
  for (let s = 0; s < steps; s++) {
    for (const car of game.cars) {
      if (car.finished && !car.isPlayer) {
        // Finished AI cars cruise gently so the scene stays alive.
        stepCar(car, { throttle: 0.4, brake: 0, steer: 0, handbrake: false }, sub, game.track);
        continue;
      }
      const ctrl = car.isPlayer
        ? { throttle: input.throttle, brake: input.brake, steer: input.steer, handbrake: input.handbrake }
        : aiControl(car, sub, game.track, game.cars, game.raceTime);
      stepCar(car, ctrl, sub, game.track);
    }
    collideCars(game.cars);
  }

  for (const car of game.cars) updateProgress(car, game.raceTime);

  // Spray + skids.
  for (const car of game.cars) {
    const sp = speedOf(car);
    if ((car.sliding || car.offTrack) && sp > 42) {
      game.effects.spawnSpray(car, sprayRng, car.offTrack ? 3 : 1);
    }
    if (car.sliding && car.surface !== "snow" && sp > 50) {
      game.effects.addSkid(car);
    } else {
      game.effects.clearSkid(car);
    }
  }
  game.effects.update(dt);

  // Safety net: if every AI finished long ago and the player is still out,
  // the race still ends when the player crosses (handled in updateProgress).
  void player;
}

// --- HUD + screens ------------------------------------------------------------------
function fmtTime(t) {
  if (t === null || t === undefined || !Number.isFinite(t)) return "--:--.--";
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

function panel(x, y, w, h) {
  ctx.fillStyle = "rgba(7, 11, 30, 0.72)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = "rgba(87, 247, 192, 0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.stroke();
}

function drawHUD() {
  const player = game.cars[0];
  // Top-left race panel.
  panel(14, 14, 218, 124);
  ctx.fillStyle = PALETTE.text;
  ctx.font = "bold 21px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(`LAP ${Math.min(player.lap, RACE.laps)}/${RACE.laps}`, 26, 24);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(`POS ${playerPosition()}/${RACE.cars}`, 128, 24);
  ctx.font = "14px system-ui, sans-serif";
  ctx.fillStyle = PALETTE.textDim;
  ctx.fillText(`TIME  ${fmtTime(game.raceTime)}`, 26, 56);
  ctx.fillText(`LAST  ${fmtTime(player.lastLap)}`, 26, 76);
  ctx.fillStyle = PALETTE.auroraGreen;
  ctx.fillText(`BEST  ${fmtTime(game.sessionBest ?? player.bestLap)}`, 26, 96);

  // Minimap top-right.
  drawMinimap(ctx, game.track, game.cars, VIEW_W - 224, 14, 210, 140);

  // Big speed readout bottom-right.
  const kmh = Math.round(Math.abs(forwardSpeed(player)) * 0.62);
  panel(VIEW_W - 196, VIEW_H - 92, 182, 78);
  ctx.fillStyle = PALETTE.text;
  ctx.font = "bold 40px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(String(kmh), VIEW_W - 62, VIEW_H - 84);
  ctx.font = "bold 14px system-ui, sans-serif";
  ctx.fillStyle = PALETTE.textDim;
  ctx.textAlign = "left";
  ctx.fillText("km/h", VIEW_W - 56, VIEW_H - 62);
  if (player.offTrack) {
    // Dark backing pill: the pale amber text alone vanished against snow.
    ctx.font = "bold 13px system-ui, sans-serif";
    const label = "SNOW — SLOW!";
    const w = ctx.measureText(label).width;
    ctx.fillStyle = "rgba(7, 11, 30, 0.85)";
    ctx.beginPath();
    ctx.roundRect(VIEW_W - 36 - w, VIEW_H - 109, w + 24, 24, 12);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 179, 71, 0.65)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = PALETTE.amber;
    ctx.textAlign = "right";
    ctx.fillText(label, VIEW_W - 24, VIEW_H - 104);
  }

  if (player.wrongWay && game.state === "racing") {
    // Same dark-pill treatment as the snow warning, for readability.
    ctx.font = "bold 30px system-ui, sans-serif";
    const label = "WRONG WAY!";
    const w = ctx.measureText(label).width;
    ctx.fillStyle = "rgba(7, 11, 30, 0.85)";
    ctx.beginPath();
    ctx.roundRect(VIEW_W / 2 - w / 2 - 18, 110, w + 36, 48, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.danger;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = PALETTE.danger;
    ctx.textAlign = "center";
    ctx.fillText(label, VIEW_W / 2, 120);
  }
  if (audio.muted) {
    ctx.fillStyle = PALETTE.textDim;
    ctx.font = "12px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("MUTED (M)", 16, VIEW_H - 24);
  }
}

function drawCountdown() {
  const n = Math.ceil(game.countdownT);
  ctx.fillStyle = "rgba(7, 11, 30, 0.35)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = PALETTE.amber;
  ctx.font = "bold 110px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(n >= 1 ? String(n) : "GO!", VIEW_W / 2, VIEW_H / 2 - 30);
}

function drawTitle() {
  ctx.fillStyle = "rgba(5, 8, 24, 0.62)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "center";
  ctx.fillStyle = PALETTE.auroraGreen;
  ctx.font = "bold 58px system-ui, sans-serif";
  ctx.fillText("AURORA DRIFT", VIEW_W / 2, 120);
  ctx.fillStyle = PALETTE.text;
  ctx.font = "19px system-ui, sans-serif";
  ctx.fillText("Ice Circuit Grand Prix — a frozen-lake racer under the northern lights.", VIEW_W / 2, 162);
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.font = "16px system-ui, sans-serif";
  ctx.fillText("The ice is real: every corner is a controlled slide. Feather the throttle, catch the drift.", VIEW_W / 2, 190);

  panel(VIEW_W / 2 - 215, 232, 430, 192);
  ctx.fillStyle = PALETTE.text;
  ctx.font = "bold 16px system-ui, sans-serif";
  ctx.fillText("CONTROLS", VIEW_W / 2, 250);
  ctx.font = "15px system-ui, sans-serif";
  ctx.fillStyle = PALETTE.textDim;
  const lines = [
    "Drive — Arrow keys or W A S D",
    "Handbrake drift — SPACE",
    "Pause — P      Mute — M",
    "Restart race — R",
    "Touch — on-screen pedals & buttons on phones & tablets",
    `${RACE.laps} laps · ${RACE.cars} cars · first across the line wins`,
  ];
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 280 + i * 24));

  ctx.fillStyle = PALETTE.amber;
  ctx.font = "bold 22px system-ui, sans-serif";
  const blink = Math.floor(performance.now() / 550) % 2 === 0;
  if (blink || game.shotMode) ctx.fillText("PRESS ENTER TO RACE", VIEW_W / 2, 452);
}

function drawFinished() {
  ctx.fillStyle = "rgba(5, 8, 24, 0.68)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "center";
  ctx.fillStyle = PALETTE.auroraGreen;
  ctx.font = "bold 40px system-ui, sans-serif";
  ctx.fillText("FINISH — FINAL STANDINGS", VIEW_W / 2, 84);

  const rows = standings();
  panel(VIEW_W / 2 - 260, 116, 520, 252);
  ctx.font = "16px system-ui, sans-serif";
  rows.forEach((car, i) => {
    const y = 138 + i * 38;
    if (car.isPlayer) {
      ctx.fillStyle = "rgba(255, 179, 71, 0.16)";
      ctx.fillRect(VIEW_W / 2 - 248, y - 4, 496, 30);
    }
    ctx.fillStyle = car.isPlayer ? PALETTE.amber : PALETTE.text;
    ctx.textAlign = "left";
    ctx.fillText(`${i + 1}.`, VIEW_W / 2 - 236, y);
    ctx.fillStyle = car.color;
    ctx.fillRect(VIEW_W / 2 - 204, y + 2, 16, 12);
    ctx.fillStyle = car.isPlayer ? PALETTE.amber : PALETTE.text;
    ctx.fillText(car.name, VIEW_W / 2 - 178, y);
    ctx.textAlign = "right";
    ctx.fillStyle = PALETTE.textDim;
    ctx.fillText(car.finished ? fmtTime(car.finishTime) : "DNF", VIEW_W / 2 + 130, y);
    ctx.fillText(`best ${fmtTime(car.bestLap)}`, VIEW_W / 2 + 236, y);
  });

  const player = game.cars[0];
  ctx.textAlign = "center";
  ctx.fillStyle = PALETTE.text;
  ctx.font = "bold 19px system-ui, sans-serif";
  ctx.fillText(`Your time ${fmtTime(player.finishTime)} · Best lap ${fmtTime(player.bestLap)} · Position ${playerPosition()}/${RACE.cars}`, VIEW_W / 2, 404);
  ctx.fillStyle = PALETTE.amber;
  ctx.font = "bold 21px system-ui, sans-serif";
  ctx.fillText("PRESS R TO RACE AGAIN", VIEW_W / 2, 444);
}

function drawPaused() {
  ctx.fillStyle = "rgba(5, 8, 24, 0.55)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = PALETTE.text;
  ctx.font = "bold 42px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("PAUSED", VIEW_W / 2, VIEW_H / 2 - 10);
  ctx.font = "16px system-ui, sans-serif";
  ctx.fillStyle = PALETTE.textDim;
  ctx.fillText("Press P to resume", VIEW_W / 2, VIEW_H / 2 + 26);
}

// --- Frame loop -----------------------------------------------------------------------
let lastTs = 0;
let accumulator = 0;

function frame(ts) {
  requestAnimationFrame(frame);
  const now = ts / 1000;
  if (!lastTs) lastTs = now;
  let dt = Math.min(now - lastTs, 0.06);
  lastTs = now;

  // Global keys.
  if (input.tap("KeyM")) audio.toggleMute();
  if (!game.shotMode) {
    if (game.state === "title" && input.tap("Enter")) {
      audio.ensure();
      resetRace();
      game.state = "countdown";
    } else if (game.state === "racing" || game.state === "countdown") {
      if (input.tap("KeyP")) game.paused = !game.paused;
      if (input.tap("KeyR")) { resetRace(); game.state = "countdown"; }
    } else if (game.state === "finished" && input.tap("KeyR")) {
      resetRace();
      game.state = "countdown";
    }
  }

  if (!game.shotMode && !game.paused) {
    accumulator += dt;
    const frameStep = 1 / 60;
    while (accumulator >= frameStep) {
      simulate(frameStep);
      accumulator -= frameStep;
    }
    const focus = game.focusCar ?? game.cars[0];
    updateCamera(game.cam, focus, dt);
  }

  const renderTime = game.shotMode ? now : game.raceTime;
  drawScene(ctx, { track: game.track, cars: game.cars, cam: game.cam, time: now, effects: game.effects });

  if (game.state === "title") {
    drawTitle();
  } else {
    drawHUD();
    if (game.state === "countdown") drawCountdown();
    if (game.state === "finished") drawFinished();
  }
  if (game.paused) drawPaused();

  const player = game.cars[0];
  audio.setEngine(clamp(Math.abs(forwardSpeed(player)) / 300, 0, 1), game.state === "racing" && !game.paused);
  touch.refresh();
  input.endFrame();
  void renderTime;
}

canvas.addEventListener("pointerdown", () => audio.ensure());
requestAnimationFrame(frame);
