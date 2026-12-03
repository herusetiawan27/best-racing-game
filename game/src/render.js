// render.js — all drawing for AURORA DRIFT. Everything is code-drawn on
// canvas: no images, no assets. World rendering happens under a camera
// transform; aurora ribbons and vignette are drawn in screen space.

import { PALETTE, VIEW_W, VIEW_H, WORLD_W, WORLD_H, RACE } from "./config.js";
import { makeRng, clamp } from "./random.js";

// --- Camera -------------------------------------------------------------------
export function createCamera() {
  return { x: 0, y: 0 };
}

export function updateCamera(cam, car, dt) {
  // Look ahead along the player's velocity so corners arrive early.
  const lookX = car.x + car.vx * 0.45 - VIEW_W / 2;
  const lookY = car.y + car.vy * 0.45 - VIEW_H / 2;
  const k = 1 - Math.exp(-5 * dt);
  cam.x += (lookX - cam.x) * k;
  cam.y += (lookY - cam.y) * k;
  cam.x = clamp(cam.x, 0, Math.max(0, WORLD_W - VIEW_W));
  cam.y = clamp(cam.y, 0, Math.max(0, WORLD_H - VIEW_H));
}

export function snapCamera(cam, car) {
  cam.x = clamp(car.x - VIEW_W / 2, 0, Math.max(0, WORLD_W - VIEW_W));
  cam.y = clamp(car.y - VIEW_H / 2, 0, Math.max(0, WORLD_H - VIEW_H));
}

// --- Effects: skid marks + snow spray ------------------------------------------
export class Effects {
  constructor() {
    this.skids = [];     // {x1,y1,x2,y2,a}
    this.parts = [];     // {x,y,vx,vy,life,max,size}
    this.lastSkid = new Map();
  }

  addSkid(car) {
    const backX = car.x - Math.cos(car.angle) * 12;
    const backY = car.y - Math.sin(car.angle) * 12;
    const px = -Math.sin(car.angle);
    const py = Math.cos(car.angle);
    for (const side of [-7, 7]) {
      const key = car.index * 2 + (side > 0 ? 1 : 0);
      const x = backX + px * side;
      const y = backY + py * side;
      const prev = this.lastSkid.get(key);
      if (prev) {
        this.skids.push({ x1: prev.x, y1: prev.y, x2: x, y2: y, a: 0.5 });
        if (this.skids.length > 900) this.skids.splice(0, this.skids.length - 900);
      }
      this.lastSkid.set(key, { x, y });
    }
  }

  clearSkid(car) {
    this.lastSkid.delete(car.index * 2);
    this.lastSkid.delete(car.index * 2 + 1);
  }

  spawnSpray(car, rng, amount) {
    for (let i = 0; i < amount; i++) {
      const back = car.angle + Math.PI + rng.range(-0.7, 0.7);
      const sp = rng.range(20, 90);
      this.parts.push({
        x: car.x - Math.cos(car.angle) * 10 + rng.range(-6, 6),
        y: car.y - Math.sin(car.angle) * 10 + rng.range(-6, 6),
        vx: Math.cos(back) * sp + car.vx * 0.25,
        vy: Math.sin(back) * sp + car.vy * 0.25,
        life: 0,
        max: rng.range(0.3, 0.8),
        size: rng.range(1.5, 4),
      });
    }
    if (this.parts.length > 500) this.parts.splice(0, this.parts.length - 500);
  }

  update(dt) {
    for (const s of this.skids) s.a -= dt * 0.012;
    this.skids = this.skids.filter((s) => s.a > 0.03);
    for (const p of this.parts) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-2.2 * dt);
      p.vy *= Math.exp(-2.2 * dt);
    }
    this.parts = this.parts.filter((p) => p.life < p.max);
  }

  drawSkids(ctx) {
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (const s of this.skids) {
      ctx.strokeStyle = `rgba(70, 95, 125, ${s.a.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
  }

  drawParticles(ctx) {
    for (const p of this.parts) {
      const t = 1 - p.life / p.max;
      ctx.fillStyle = `rgba(240, 248, 255, ${(0.75 * t).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - t * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// --- Pre-rendered snow texture --------------------------------------------------
let snowPattern = null;
function getSnowPattern(ctx) {
  if (snowPattern) return snowPattern;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = PALETTE.snow;
  g.fillRect(0, 0, 256, 256);
  const rng = makeRng(4242);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rng.chance(0.5) ? "rgba(190, 208, 232, 0.25)" : "rgba(255,255,255,0.5)";
    g.fillRect(rng.range(0, 256), rng.range(0, 256), rng.range(1, 3), rng.range(1, 3));
  }
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = "rgba(178, 198, 224, 0.18)";
    g.beginPath();
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    g.moveTo(x, y);
    g.lineTo(x + rng.range(-30, 30), y + rng.range(-8, 8));
    g.stroke();
  }
  snowPattern = ctx.createPattern(c, "repeat");
  return snowPattern;
}

function trackPath(ctx, track) {
  const s = track.samples;
  ctx.beginPath();
  ctx.moveTo(s[0].x, s[0].y);
  for (let i = 1; i < s.length; i++) ctx.lineTo(s[i].x, s[i].y);
  ctx.closePath();
}

// --- Main scene ------------------------------------------------------------------
export function drawScene(ctx, opts) {
  const { track, cars, cam, time } = opts;
  const effects = opts.effects;

  ctx.fillStyle = PALETTE.night;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  ctx.save();
  ctx.translate(-Math.round(cam.x), -Math.round(cam.y));

  // Snow ground.
  ctx.fillStyle = getSnowPattern(ctx);
  ctx.fillRect(cam.x - 20, cam.y - 20, VIEW_W + 40, VIEW_H + 40);

  drawLake(ctx, track);
  drawRoad(ctx, track);
  drawPatches(ctx, track);
  drawStartLine(ctx, track);
  if (effects) effects.drawSkids(ctx);
  drawPoles(ctx, track, cam);
  drawTrees(ctx, track, cam);
  if (effects) effects.drawParticles(ctx);
  for (const car of cars) drawHeadlights(ctx, car);
  for (const car of cars) drawCar(ctx, car);

  ctx.restore();

  drawAurora(ctx, time);
  drawGantryLabel(ctx, track, cam);
}

function drawLake(ctx, track) {
  // Frozen lake infield: centreline samples pulled toward the centroid.
  const s = track.samples;
  let cx = 0;
  let cy = 0;
  for (const p of s) { cx += p.x; cy += p.y; }
  cx /= s.length;
  cy /= s.length;
  ctx.beginPath();
  for (let i = 0; i < s.length; i += 3) {
    const p = s[i];
    const x = cx + (p.x - cx) * 0.62;
    const y = cy + (p.y - cy) * 0.62;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = PALETTE.lake;
  ctx.fill();
  // Ice cracks on the lake.
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1;
  const rng = makeRng(99);
  for (let i = 0; i < 22; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r0 = rng.range(20, 90);
    const x0 = cx + Math.cos(a) * r0;
    const y0 = cy + Math.sin(a) * r0 * 0.7;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    let x = x0;
    let y = y0;
    for (let j = 0; j < 4; j++) {
      x += rng.range(-46, 46);
      y += rng.range(-30, 30);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function drawRoad(ctx, track) {
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // Snowbank rim.
  ctx.strokeStyle = PALETTE.bank;
  trackPath(ctx, track);
  ctx.lineWidth = RACE.roadHalfWidth * 2 + 30;
  ctx.stroke();
  // Pale ice surface.
  ctx.strokeStyle = PALETTE.ice;
  trackPath(ctx, track);
  ctx.lineWidth = RACE.roadHalfWidth * 2 + 8;
  ctx.stroke();
  // Polished racing band.
  ctx.strokeStyle = PALETTE.icePolished;
  trackPath(ctx, track);
  ctx.lineWidth = RACE.roadHalfWidth * 1.15;
  ctx.globalAlpha = 0.55;
  ctx.stroke();
  ctx.globalAlpha = 1;
  // Edge lines.
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    const s = track.samples;
    for (let i = 0; i < s.length; i += 2) {
      const p = s[i];
      const x = p.x - Math.sin(p.angle) * RACE.roadHalfWidth * side;
      const y = p.y + Math.cos(p.angle) * RACE.roadHalfWidth * side;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
}

function drawPatches(ctx, track) {
  for (const p of track.patches) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = PALETTE.icePatch;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = "#dcefff";
    ctx.beginPath();
    ctx.ellipse(-p.rx * 0.2, -p.ry * 0.25, p.rx * 0.5, p.ry * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

function drawStartLine(ctx, track) {
  const s0 = track.samples[0];
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(s0.angle);
  const sq = 10;
  const rows = 2;
  const cols = Math.floor((RACE.roadHalfWidth * 2) / sq);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? "#10131f" : "#f6f9ff";
      ctx.fillRect(-sq + r * sq, -RACE.roadHalfWidth + c * sq, sq, sq);
    }
  }
  ctx.restore();
}

// Gantry banner: drawn in screen space when the start line is on screen.
function drawGantryLabel(ctx, track, cam) {
  const s0 = track.samples[0];
  const sx = s0.x - cam.x;
  const sy = s0.y - cam.y;
  if (sx < -140 || sx > VIEW_W + 140 || sy < -80 || sy > VIEW_H + 80) return;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(0);
  ctx.fillStyle = "rgba(7, 11, 30, 0.88)";
  ctx.fillRect(-86, -118, 172, 30);
  ctx.strokeStyle = PALETTE.auroraTeal;
  ctx.lineWidth = 2;
  ctx.strokeRect(-86, -118, 172, 30);
  ctx.fillStyle = PALETTE.auroraGreen;
  ctx.font = "bold 17px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("AURORA DRIFT", 0, -102);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillRect(-86, -118, 5, 30);
  ctx.fillRect(81, -118, 5, 30);
  ctx.restore();
}

function drawPoles(ctx, track, cam) {
  for (const p of track.poles) {
    if (p.x < cam.x - 30 || p.x > cam.x + VIEW_W + 30 || p.y < cam.y - 30 || p.y > cam.y + VIEW_H + 30) continue;
    ctx.fillStyle = p.side > 0 ? PALETTE.auroraTeal : PALETTE.amber;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(10, 16, 36, 0.8)";
    ctx.fillRect(p.x - 1, p.y, 2, 7);
  }
}

function drawTrees(ctx, track, cam) {
  for (const t of track.trees) {
    if (t.x < cam.x - 40 || t.x > cam.x + VIEW_W + 40 || t.y < cam.y - 40 || t.y > cam.y + VIEW_H + 40) continue;
    const s = t.s;
    ctx.fillStyle = "rgba(30, 50, 80, 0.25)";
    ctx.beginPath();
    ctx.ellipse(t.x + 3, t.y + 4, 13 * s, 5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.pine;
    ctx.beginPath();
    ctx.moveTo(t.x, t.y - 17 * s);
    ctx.lineTo(t.x - 11 * s, t.y + 8 * s);
    ctx.lineTo(t.x + 11 * s, t.y + 8 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.pineSnow;
    ctx.beginPath();
    ctx.moveTo(t.x, t.y - 17 * s);
    ctx.lineTo(t.x - 5 * s, t.y - 6 * s);
    ctx.lineTo(t.x + 5 * s, t.y - 6 * s);
    ctx.closePath();
    ctx.fill();
  }
}

function drawHeadlights(ctx, car) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const grad = ctx.createRadialGradient(
    car.x + fx * 16, car.y + fy * 16, 4,
    car.x + fx * 62, car.y + fy * 62, 66
  );
  grad.addColorStop(0, "rgba(255, 179, 71, 0.30)");
  grad.addColorStop(1, "rgba(255, 179, 71, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(car.x + fx * 14 - fy * 8, car.y + fy * 14 + fx * 8);
  ctx.lineTo(car.x + fx * 86 - fy * 30, car.y + fy * 86 + fx * 30);
  ctx.lineTo(car.x + fx * 86 + fy * 30, car.y + fy * 86 - fx * 30);
  ctx.lineTo(car.x + fx * 14 + fy * 8, car.y + fy * 14 - fx * 8);
  ctx.closePath();
  ctx.fill();
}

function drawCar(ctx, car) {
  // Visual slide angle: body lags the velocity direction a little, which
  // sells the drift without changing the physics heading.
  const velAng = Math.atan2(car.vy, car.vx);
  const speed = Math.hypot(car.vx, car.vy);
  let visual = car.angle;
  if (speed > 24) {
    let d = velAng - car.angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    visual = car.angle + d * 0.22;
  }
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(visual);
  // Shadow.
  ctx.fillStyle = "rgba(15, 25, 48, 0.35)";
  ctx.beginPath();
  ctx.ellipse(2, 3, 19, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -17, -9, 34, 18, 6);
  ctx.fill();
  // Nose taper.
  ctx.beginPath();
  ctx.moveTo(17, -6);
  ctx.lineTo(23, 0);
  ctx.lineTo(17, 6);
  ctx.closePath();
  ctx.fill();
  // Stripe.
  ctx.fillStyle = car.stripe;
  ctx.fillRect(-15, -2.5, 30, 5);
  // Cockpit.
  ctx.fillStyle = "#10182e";
  roundRect(ctx, -4, -6, 12, 12, 4);
  ctx.fill();
  // Wheels.
  ctx.fillStyle = "#0a0d16";
  for (const [wx, wy] of [[11, -10], [11, 10], [-12, -10], [-12, 10]]) {
    ctx.fillRect(wx - 3.5, wy - 2, 7, 4);
  }
  // Number.
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 9px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(car.index + 1), -10, 0.5);
  ctx.restore();

  // Player marker: a small amber triangle floating above the player's car.
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - 26);
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.lineTo(-6, -3);
    ctx.lineTo(6, -3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Aurora ribbons: slow translucent gradient bands drifting across the scene.
function drawAurora(ctx, time) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const bands = [
    { hue: PALETTE.auroraTeal, yBase: 40, amp: 26, speed: 0.11, alpha: 0.10, width: 90 },
    { hue: PALETTE.auroraGreen, yBase: 95, amp: 34, speed: 0.07, alpha: 0.08, width: 120 },
    { hue: PALETTE.auroraViolet, yBase: 150, amp: 22, speed: 0.05, alpha: 0.06, width: 150 },
  ];
  for (const b of bands) {
    const grad = ctx.createLinearGradient(0, b.yBase - b.width / 2, 0, b.yBase + b.width);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(0.5, hexA(b.hue, b.alpha));
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-20, b.yBase + Math.sin(time * b.speed) * b.amp);
    for (let x = 0; x <= VIEW_W + 40; x += 60) {
      const y = b.yBase + Math.sin(time * b.speed + x * 0.004 + b.yBase) * b.amp + Math.sin(x * 0.011 + time * b.speed * 1.7) * 10;
      ctx.lineTo(x - 20, y);
    }
    for (let x = VIEW_W + 40; x >= -20; x -= 60) {
      const y = b.yBase + b.width + Math.sin(time * b.speed + x * 0.004 + b.yBase) * b.amp;
      ctx.lineTo(x - 20, y);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function hexA(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// --- Minimap ----------------------------------------------------------------------
export function drawMinimap(ctx, track, cars, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = "rgba(7, 11, 30, 0.78)";
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = "rgba(87, 247, 192, 0.5)";
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 8);
  ctx.stroke();
  const sx = (v) => x + 10 + (v / WORLD_W) * (w - 20);
  const sy = (v) => y + 10 + (v / WORLD_H) * (h - 20);
  ctx.strokeStyle = PALETTE.ice;
  ctx.lineWidth = 3;
  ctx.beginPath();
  const s = track.samples;
  for (let i = 0; i < s.length; i += 4) {
    if (i === 0) ctx.moveTo(sx(s[i].x), sy(s[i].y)); else ctx.lineTo(sx(s[i].x), sy(s[i].y));
  }
  ctx.closePath();
  ctx.stroke();
  for (const car of cars) {
    ctx.fillStyle = car.isPlayer ? PALETTE.amber : car.color;
    ctx.beginPath();
    ctx.arc(sx(car.x), sy(car.y), car.isPlayer ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
