// Chase view over the volcano: projected terrain mesh, villages, river,
// runway, plume, the aircraft herself, and a lit instrument panel.
import { ASH_ZONES, HOME_FIELD, KIND_LABEL, VILLAGES } from "./data.js";
import { ALL_HOUSES, RIVER, VOLCANO, compassName, groundHeight, slopeShade, surfaceKind, wrapAngle } from "./world.js";

export const W = 1280;
export const H = 720;

const SURFACE = {
  lava: [58, 34, 34], ashpeak: [112, 96, 92], ashslope: [96, 88, 74],
  pine: [46, 84, 58], rice: [88, 138, 72], field: [122, 118, 68], grass: [74, 118, 64],
};

export function panel(ctx, x, y, w, h, fill = "rgba(18,12,28,0.82)") {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 16);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,209,102,0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function text(ctx, str, x, y, size, color = "#fff3d6", align = "left", weight = 700) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function projector(plane, time) {
  const shakeX = plane.shake > 0 ? Math.sin(time * 47) * plane.shake * 5 : 0;
  const shakeY = plane.shake > 0 ? Math.cos(time * 39) * plane.shake * 4 : 0;
  const camX = plane.x - Math.sin(plane.heading) * 42;
  const camZ = plane.z - Math.cos(plane.heading) * 42;
  const camY = plane.y + 15;
  const sinH = Math.sin(plane.heading);
  const cosH = Math.cos(plane.heading);
  const horizon = H * 0.46 + plane.pitch * 300 + shakeY;
  const rollTilt = -plane.roll * 0.5;
  return (x, y, z) => {
    const dx = x - camX;
    const dz = z - camZ;
    const fwd = dx * sinH + dz * cosH;
    if (fwd < 8) return null;
    const right = dx * cosH - dz * sinH;
    const focal = 640;
    let sx = W / 2 + (right / fwd) * focal + shakeX;
    let sy = horizon - ((y - camY) / fwd) * focal;
    const cx = sx - W / 2;
    const cy = sy - H / 2;
    sx = W / 2 + cx * Math.cos(rollTilt) - cy * Math.sin(rollTilt);
    sy = H / 2 + cx * Math.sin(rollTilt) + cy * Math.cos(rollTilt);
    return { x: sx, y: sy, fwd, scale: focal / fwd };
  };
}

function drawSky(ctx, plane, zone, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  grad.addColorStop(0, "#2c2350");
  grad.addColorStop(0.42, "#7a4468");
  grad.addColorStop(0.72, "#e8763f");
  grad.addColorStop(1, "#ffc46b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  const sunBearing = wrapAngle(1.25 - plane.heading);
  if (Math.abs(sunBearing) < 1.5) {
    const sx = W / 2 + Math.tan(sunBearing) * 640;
    const sy = H * 0.40 + plane.pitch * 300;
    const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 210);
    glow.addColorStop(0, "rgba(255,236,170,0.95)");
    glow.addColorStop(0.18, "rgba(255,190,90,0.55)");
    glow.addColorStop(1, "rgba(255,160,70,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 220, sy - 220, 440, 440);
    ctx.beginPath();
    ctx.arc(sx, sy, 34, 0, Math.PI * 2);
    ctx.fillStyle = "#ffe9a8";
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,235,200,0.8)";
  for (let i = 0; i < 46; i++) {
    const x = ((i * 173) % W + W) % W;
    const y = (i * 61) % 190;
    ctx.globalAlpha = 0.25 + ((i * 7) % 10) / 16;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
  // drifting dawn clouds and ash streaks
  for (let i = 0; i < 15; i++) {
    const drift = ((i * 331 + time * (5 + zone * 4)) % (W + 420)) - 210;
    const y = 56 + (i * 53) % 230 + plane.pitch * 190;
    const w = 130 + (i % 5) * 46;
    ctx.beginPath();
    ctx.ellipse(drift, y, w, 13 + (i % 3) * 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = zone >= 2 ? "rgba(88,82,105,0.5)" : "rgba(255,196,150,0.42)";
    ctx.fill();
  }
  if (zone === 3 && Math.sin(time * 0.7) > 0.985) {
    ctx.fillStyle = "rgba(230,235,255,0.35)";
    ctx.fillRect(0, 0, W, H);
  }
}

function terrainColor(kind, shade, fwd, zone) {
  const base = SURFACE[kind] || SURFACE.grass;
  const light = 0.78 + shade * 0.38;
  const fog = Math.min(0.72, fwd / 5200);
  const fogRgb = zone >= 2 ? [128, 112, 118] : [238, 164, 104];
  const mix = (c, f) => Math.round(c * light * (1 - fog) + f * fog);
  return `rgb(${mix(base[0], fogRgb[0])},${mix(base[1], fogRgb[1])},${mix(base[2], fogRgb[2])})`;
}

function drawTerrain(ctx, plane, project, zone) {
  const rows = [];
  let d = 55;
  while (d < 4600) { rows.push(d); d *= 1.24; }
  const cols = [];
  for (let i = -15; i <= 15; i++) cols.push(i);
  const sinH = Math.sin(plane.heading);
  const cosH = Math.cos(plane.heading);
  const grid = rows.map((fwd) => cols.map((c) => {
    const lat = c * Math.max(46, fwd * 0.085);
    const x = plane.x + sinH * fwd + cosH * lat;
    const z = plane.z + cosH * fwd - sinH * lat;
    const h = groundHeight(x, z);
    return { x, z, h, p: project(x, h, z) };
  }));
  for (let r = rows.length - 2; r >= 0; r--) {
    for (let c = 0; c < cols.length - 1; c++) {
      const a = grid[r][c], b = grid[r][c + 1], e = grid[r + 1][c + 1], f = grid[r + 1][c];
      if (!a.p || !b.p || !e.p || !f.p) continue;
      const mx = (a.x + e.x) / 2, mz = (a.z + e.z) / 2;
      const mh = (a.h + e.h) / 2;
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y);
      ctx.lineTo(b.p.x, b.p.y);
      ctx.lineTo(e.p.x, e.p.y);
      ctx.lineTo(f.p.x, f.p.y);
      ctx.closePath();
      ctx.fillStyle = terrainColor(surfaceKind(mx, mz, mh), slopeShade(mx, mz), rows[r], zone);
      ctx.fill();
    }
  }
}

function poly(ctx, points, fill) {
  if (points.some((p) => !p)) return false;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  return true;
}

function drawFeatures(ctx, state, project, time) {
  const { plane } = state;
  // river
  ctx.lineCap = "round";
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [x1, z1] = RIVER[i];
    const [x2, z2] = RIVER[i + 1];
    const a = project(x1, groundHeight(x1, z1) + 3, z1);
    const b = project(x2, groundHeight(x2, z2) + 3, z2);
    if (!a || !b || a.fwd > 4200) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = "rgba(120,200,225,0.85)";
    ctx.lineWidth = Math.max(1.5, 15 * a.scale);
    ctx.stroke();
  }
  // home strip
  const sx = HOME_FIELD.x, sz = HOME_FIELD.z;
  const stripY = groundHeight(sx, sz) + 2;
  poly(ctx, [
    project(sx - 34, stripY, sz - 330), project(sx + 34, stripY, sz - 330),
    project(sx + 34, stripY, sz + 330), project(sx - 34, stripY, sz + 330),
  ], "#3d3a44");
  for (let i = -4; i <= 4; i++) {
    const a = project(sx, stripY + 1, sz + i * 68 - 22);
    const b = project(sx, stripY + 1, sz + i * 68 + 22);
    if (!a || !b) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = "#ffe9bd";
    ctx.lineWidth = Math.max(1, 5 * a.scale);
    ctx.stroke();
  }
  const stripLabel = project(sx + 90, stripY + 26, sz);
  if (stripLabel && stripLabel.fwd < 2600) {
    text(ctx, "PAKEM STRIP", stripLabel.x, stripLabel.y, 17, "#ffe9bd", "center");
  }
  // houses
  for (const house of ALL_HOUSES) {
    const dist = Math.hypot(house.x - plane.x, house.z - plane.z);
    if (dist > 2400) continue;
    const base = groundHeight(house.x, house.z);
    const p = project(house.x, base, house.z);
    if (!p) continue;
    const w = Math.max(2, house.w * p.scale);
    const h = Math.max(2, house.tall * p.scale);
    ctx.fillStyle = house.warm > 0.5 ? "#e8d3ae" : "#cdb49a";
    ctx.fillRect(p.x - w / 2, p.y - h, w, h);
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.62, p.y - h);
    ctx.lineTo(p.x, p.y - h - w * 0.34);
    ctx.lineTo(p.x + w * 0.62, p.y - h);
    ctx.closePath();
    ctx.fillStyle = "#8a4432";
    ctx.fill();
    if (dist < 1300) {
      ctx.fillStyle = "rgba(255,214,120,0.95)";
      ctx.fillRect(p.x - w * 0.16, p.y - h * 0.62, Math.max(1.5, w * 0.3), Math.max(1.5, h * 0.3));
    }
  }
  for (const v of VILLAGES) {
    const dist = Math.hypot(v.x - plane.x, v.z - plane.z);
    if (dist > 3000 || dist < 240) continue;
    const p = project(v.x, groundHeight(v.x, v.z) + 95, v.z);
    if (p) text(ctx, v.name.toUpperCase(), p.x, p.y, 15, "rgba(255,240,210,0.88)", "center");
  }
  // volcano plume and lava glow
  const summitY = groundHeight(VOLCANO.x, VOLCANO.z);
  const crater = project(VOLCANO.x, summitY + 12, VOLCANO.z);
  if (crater) {
    const r = Math.max(5, 120 * crater.scale);
    const glow = ctx.createRadialGradient(crater.x, crater.y, 2, crater.x, crater.y, r * 2.2);
    glow.addColorStop(0, "rgba(255,120,40,0.9)");
    glow.addColorStop(1, "rgba(255,80,30,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(crater.x - r * 2.2, crater.y - r * 2.2, r * 4.4, r * 4.4);
    for (let i = 0; i < 26; i++) {
      const life = ((time * 0.07 + i / 26) % 1);
      const px = VOLCANO.x + life * 620 + Math.sin(i * 7.3 + time * 0.4) * 60;
      const pz = VOLCANO.z + life * 260;
      const py = summitY + 60 + life * 620;
      const p = project(px, py, pz);
      if (!p) continue;
      const pr = Math.max(3, (46 + life * 210) * p.scale);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, pr, pr * 0.55, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(74,64,78,${0.52 * (1 - life * 0.5)})`;
      ctx.fill();
    }
  }
}

function drawObjective(ctx, state, project, time) {
  const { objective, rings, fire, refits } = state;
  if (fire && fire.intensity > 0) {
    const base = groundHeight(fire.x, fire.z);
    for (let i = 0; i < 30; i++) {
      const a = i * 2.399;
      const r = 26 + (i % 7) * 17;
      const fx = fire.x + Math.cos(a) * r;
      const fz = fire.z + Math.sin(a) * r;
      const p = project(fx, groundHeight(fx, fz), fz);
      if (!p || p.fwd > 3400) continue;
      const flick = 0.75 + Math.sin(time * 9 + i * 2.7) * 0.25;
      const fh = Math.max(3, 58 * fire.intensity * flick * p.scale);
      const fw = Math.max(2, 17 * p.scale);
      ctx.beginPath();
      ctx.moveTo(p.x - fw, p.y);
      ctx.quadraticCurveTo(p.x, p.y - fh * 1.25, p.x + fw, p.y);
      ctx.closePath();
      ctx.fillStyle = i % 3 ? "rgba(255,112,32,0.88)" : "rgba(255,190,64,0.92)";
      ctx.fill();
      const smoke = project(fx, groundHeight(fx, fz) + 130 + (i % 5) * 34, fz);
      if (smoke) {
        ctx.beginPath();
        ctx.ellipse(smoke.x, smoke.y, Math.max(3, 44 * smoke.scale), Math.max(2, 20 * smoke.scale), 0, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(70,62,70,0.34)";
        ctx.fill();
      }
    }
  }
  if (rings) {
    for (const ring of rings) {
      const p = project(ring.x, ring.y, ring.z);
      if (!p) continue;
      const r = Math.max(7, 62 * p.scale);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = ring.taken ? "rgba(140,255,170,0.9)" : "#ffd166";
      ctx.lineWidth = Math.max(2, 6 * p.scale);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.72, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.lineWidth = Math.max(1, 2.5 * p.scale);
      ctx.stroke();
    }
  }
  if (!objective) return;
  const gy = objective.y ?? groundHeight(objective.x, objective.z);
  const centre = project(objective.x, gy + 4, objective.z);
  if (!centre) return;
  const ringR = (refits.scoop ? 150 : 118);
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const px = objective.x + Math.cos(a) * ringR;
    const pz = objective.z + Math.sin(a) * ringR;
    const p = project(px, groundHeight(px, pz) + 5, pz);
    if (!p) continue;
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = "#7dffb0";
  ctx.lineWidth = 4;
  ctx.stroke();
  const top = project(objective.x, gy + 330, objective.z);
  if (top) {
    const beam = ctx.createLinearGradient(0, top.y, 0, centre.y);
    beam.addColorStop(0, "rgba(125,255,176,0)");
    beam.addColorStop(1, "rgba(125,255,176,0.5)");
    ctx.fillStyle = beam;
    const bw = Math.max(5, 30 * centre.scale);
    ctx.fillRect(centre.x - bw / 2, top.y, bw, centre.y - top.y);
    const pulse = 1 + Math.sin(time * 4) * 0.12;
    ctx.beginPath();
    ctx.arc(top.x, top.y, 13 * pulse, 0, Math.PI * 2);
    ctx.fillStyle = "#7dffb0";
    ctx.fill();
    text(ctx, objective.label, top.x, top.y - 30, 19, "#d8ffe4", "center");
  }
}

function drawAircraft(ctx, plane, time) {
  const cx = W / 2;
  const cy = H * 0.66 - plane.pitch * 90;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.92);
  const bob = Math.sin(time * 2.2) * 2.5;
  ctx.translate(0, bob);
  // spray behind the belly tank
  if (plane.spray > 0) {
    for (let i = 0; i < 42; i++) {
      const t = i / 42;
      const spread = Math.sin(i * 12.9) * (16 + t * 120);
      ctx.beginPath();
      ctx.arc(spread, 34 + t * 190, 3 + t * 13, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(170,225,255,${0.5 * (1 - t)})`;
      ctx.fill();
    }
  }
  // main wing
  const wing = ctx.createLinearGradient(-300, 0, 300, 0);
  wing.addColorStop(0, "#c94f24");
  wing.addColorStop(0.5, "#f6e3c2");
  wing.addColorStop(1, "#c94f24");
  ctx.beginPath();
  ctx.moveTo(-308, 26);
  ctx.quadraticCurveTo(-150, -8, -34, 2);
  ctx.lineTo(34, 2);
  ctx.quadraticCurveTo(150, -8, 308, 26);
  ctx.lineTo(292, 48);
  ctx.quadraticCurveTo(120, 30, 0, 34);
  ctx.quadraticCurveTo(-120, 30, -292, 48);
  ctx.closePath();
  ctx.fillStyle = wing;
  ctx.fill();
  ctx.strokeStyle = "rgba(70,30,20,0.65)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#20506e";
  ctx.fillRect(-308, 22, 54, 24);
  ctx.fillRect(254, 22, 54, 24);
  // tailplane and fin
  ctx.beginPath();
  ctx.moveTo(-96, 96);
  ctx.lineTo(96, 96);
  ctx.lineTo(78, 116);
  ctx.lineTo(-78, 116);
  ctx.closePath();
  ctx.fillStyle = "#e8763f";
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-7, 104);
  ctx.lineTo(0, 34);
  ctx.lineTo(9, 104);
  ctx.closePath();
  ctx.fillStyle = "#20506e";
  ctx.fill();
  // fuselage seen from behind and slightly above
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, "#b8a888");
  body.addColorStop(0.42, "#fff1d4");
  body.addColorStop(1, "#a8946f");
  ctx.beginPath();
  ctx.moveTo(0, -104);
  ctx.quadraticCurveTo(42, -72, 44, 6);
  ctx.quadraticCurveTo(42, 84, 16, 112);
  ctx.lineTo(-16, 112);
  ctx.quadraticCurveTo(-42, 84, -44, 6);
  ctx.quadraticCurveTo(-42, -72, 0, -104);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = "rgba(80,55,30,0.55)";
  ctx.stroke();
  // canopy glass with dawn reflection
  ctx.beginPath();
  ctx.ellipse(0, -44, 27, 46, 0, 0, Math.PI * 2);
  const glass = ctx.createLinearGradient(-24, -88, 24, 0);
  glass.addColorStop(0, "#bfe8ff");
  glass.addColorStop(0.55, "#2d6d8f");
  glass.addColorStop(1, "#173d57");
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-9, -62, 8, 24, -0.35, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.fill();
  // rescue stripes and belly tank
  ctx.fillStyle = "#d94f26";
  ctx.fillRect(-44, 30, 88, 13);
  ctx.beginPath();
  ctx.ellipse(0, 66, 30, 34, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#2e7fa8";
  ctx.fill();
  text(ctx, "SAR", 0, 66, 19, "#ffffff", "center");
  // propeller blur at the nose
  ctx.save();
  ctx.translate(0, -108);
  ctx.rotate(plane.prop);
  ctx.beginPath();
  ctx.ellipse(0, 0, 96, 13, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(40,34,40,0.34)";
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(0, -108, 13, 0, Math.PI * 2);
  ctx.fillStyle = "#33303c";
  ctx.fill();
  if (plane.gear) {
    ctx.strokeStyle = "#2b2833";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-30, 74); ctx.lineTo(-52, 126);
    ctx.moveTo(30, 74); ctx.lineTo(52, 126);
    ctx.stroke();
    ctx.fillStyle = "#191722";
    ctx.beginPath(); ctx.ellipse(-56, 132, 15, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(56, 132, 15, 10, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function gauge(ctx, x, y, r, label, value, frac, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = "#141021";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,209,102,0.75)";
  ctx.lineWidth = 3;
  ctx.stroke();
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 9), y + Math.sin(a) * (r - 9));
    ctx.lineTo(x + Math.cos(a) * (r - 3), y + Math.sin(a) * (r - 3));
    ctx.strokeStyle = "#ffe9bd";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  const needle = Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(needle) * (r - 12), y + Math.sin(needle) * (r - 12));
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#ffd166";
  ctx.fill();
  text(ctx, value, x, y + r * 0.48, 19, "#ffffff", "center");
  text(ctx, label, x, y - r - 13, 13, "#ffd9a0", "center");
}

function bar(ctx, x, y, w, label, frac, color) {
  text(ctx, label, x, y - 12, 13, "#ffd9a0", "left");
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.beginPath(); ctx.roundRect(x, y, w, 14, 7); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(0, w * Math.min(1, frac)), 14, 7); ctx.fill();
}

function drawPanel(ctx, state) {
  const { plane, sortie, objective, score, assist } = state;
  // cockpit pillars
  ctx.fillStyle = "rgba(16,11,24,0.9)";
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(74, 0); ctx.lineTo(28, H); ctx.lineTo(0, H);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, 0); ctx.lineTo(W - 74, 0); ctx.lineTo(W - 28, H); ctx.lineTo(W, H);
  ctx.closePath(); ctx.fill();
  const dash = ctx.createLinearGradient(0, H - 168, 0, H);
  dash.addColorStop(0, "rgba(24,17,36,0.94)");
  dash.addColorStop(1, "rgba(10,7,18,0.98)");
  ctx.fillStyle = dash;
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H - 118);
  ctx.quadraticCurveTo(W / 2, H - 196, W, H - 118);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,209,102,0.5)";
  ctx.lineWidth = 2;
  ctx.stroke();

  const knots = Math.round(plane.speed * 1.944);
  const altM = Math.max(0, Math.round(plane.y - groundHeight(plane.x, plane.z)));
  gauge(ctx, 150, H - 78, 52, "AIRSPEED KT", String(knots), plane.speed / 95, "#7dffb0");
  gauge(ctx, 292, H - 78, 52, "ALTITUDE M AGL", String(altM), altM / 900, "#8fd8ff");
  gauge(ctx, 434, H - 78, 52, "VERTICAL M/S", String(Math.round(plane.vy)), (plane.vy + 22) / 44, "#ffd166");

  bar(ctx, 540, H - 118, 190, `FUEL ${Math.round(plane.fuel)}`, plane.fuel / plane.fuelMax,
    plane.fuel < 22 ? "#ff6b5e" : "#ffb84d");
  bar(ctx, 540, H - 76, 190, `HULL ${Math.round(plane.hull)}%`, plane.hull / 100,
    plane.hull < 35 ? "#ff6b5e" : "#7dffb0");
  bar(ctx, 540, H - 34, 190, `THROTTLE ${Math.round(plane.throttle * 100)}%`, plane.throttle, "#8fd8ff");

  // attitude ball
  ctx.save();
  ctx.beginPath();
  ctx.arc(812, H - 78, 52, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(812, H - 78);
  ctx.rotate(-plane.roll);
  ctx.fillStyle = "#4d7fb8";
  ctx.fillRect(-70, -70 + plane.pitch * 90, 140, 70);
  ctx.fillStyle = "#7a5230";
  ctx.fillRect(-70, plane.pitch * 90, 140, 80);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-70, plane.pitch * 90 - 2, 140, 4);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(812, H - 78, 52, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255,209,102,0.75)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = "#ffd166";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(778, H - 78); ctx.lineTo(800, H - 78);
  ctx.moveTo(824, H - 78); ctx.lineTo(846, H - 78);
  ctx.stroke();
  text(ctx, "ATTITUDE", 812, H - 143, 13, "#ffd9a0", "center");

  const lamp = (x, label, on, color) => {
    ctx.beginPath();
    ctx.arc(x, H - 112, 10, 0, Math.PI * 2);
    ctx.fillStyle = on ? color : "rgba(255,255,255,0.14)";
    ctx.fill();
    text(ctx, label, x, H - 82, 13, on ? "#ffffff" : "#9b8fae", "center");
  };
  lamp(930, "GEAR", plane.gear, "#7dffb0");
  lamp(1006, "FLAPS", plane.flaps, "#8fd8ff");
  lamp(1082, "ASSIST", assist, "#ffd166");
  text(ctx, `SCORE ${score}`, 1006, H - 40, 21, "#ffe9bd", "center");
  text(ctx, sortie ? `${KIND_LABEL[sortie.kind]} · ${sortie.place}` : "", 1006, H - 14, 14, "#cbb8dd", "center");

  // compass tape
  panel(ctx, W / 2 - 140, 16, 350, 46, "rgba(18,12,28,0.72)");
  const deg = ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
  for (let d = -60; d <= 60; d += 15) {
    const shown = ((Math.round(deg / 15) * 15 + d) % 360 + 360) % 360;
    const x = W / 2 + 35 + (d - (deg % 15)) * 3.4;
    const label = shown % 90 === 0 ? ["N", "E", "S", "W"][shown / 90] : String(Math.round(shown / 10)).padStart(2, "0");
    text(ctx, label, x, 39, shown % 90 === 0 ? 20 : 14, shown % 90 === 0 ? "#ffd166" : "#e8ddf2", "center");
  }
  ctx.beginPath();
  ctx.moveTo(W / 2 + 35, 62);
  ctx.lineTo(W / 2 + 26, 76);
  ctx.lineTo(W / 2 + 44, 76);
  ctx.closePath();
  ctx.fillStyle = "#7dffb0";
  ctx.fill();
  text(ctx, `${compassName(plane.heading)} ${String(Math.round(deg)).padStart(3, "0")}°`, W / 2 + 35, 92, 17, "#ffffff", "center");

  if (objective) {
    const dist = Math.hypot(objective.x - plane.x, objective.z - plane.z);
    panel(ctx, 84, 16, 348, 92, "rgba(18,12,28,0.76)");
    text(ctx, objective.label, 102, 42, 20, "#7dffb0", "left");
    text(ctx, `${Math.round(dist)} m · ${objective.hint}`, 102, 72, 15, "#fff3d6", "left");
    const rel = wrapAngle(Math.atan2(objective.x - plane.x, objective.z - plane.z) - plane.heading);
    ctx.save();
    ctx.translate(398, 62);
    ctx.rotate(rel);
    ctx.beginPath();
    ctx.moveTo(0, -19); ctx.lineTo(11, 13); ctx.lineTo(0, 6); ctx.lineTo(-11, 13);
    ctx.closePath();
    ctx.fillStyle = "#7dffb0";
    ctx.fill();
    ctx.restore();
  }
  drawMinimap(ctx, state);
  if (plane.stalled) {
    panel(ctx, W / 2 - 150, 118, 300, 52, "rgba(120,20,16,0.88)");
    text(ctx, "⚠ STALL — NOSE DOWN, POWER UP", W / 2, 144, 19, "#ffffff", "center");
  } else if (plane.fuel < 18) {
    panel(ctx, W / 2 - 130, 118, 260, 46, "rgba(120,64,10,0.88)");
    text(ctx, "LOW FUEL — HEAD HOME", W / 2, 141, 18, "#ffffff", "center");
  }
}

function drawMinimap(ctx, state) {
  const { plane, objective, sortie } = state;
  const cx = W - 168, cy = 128, r = 86;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(20,26,34,0.86)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,209,102,0.7)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
  ctx.clip();
  const scale = r / 3300;
  const plot = (x, z) => [cx + (x - plane.x) * scale, cy - (z - plane.z) * scale];
  const [vx, vz] = plot(VOLCANO.x, VOLCANO.z);
  ctx.beginPath();
  ctx.arc(vx, vz, 2350 * scale, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(150,110,80,0.5)";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(vx, vz, 330 * scale, 0, Math.PI * 2);
  ctx.fillStyle = "#ff7a33";
  ctx.fill();
  ctx.strokeStyle = "rgba(120,200,225,0.9)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  RIVER.forEach(([x, z], i) => {
    const [px, py] = plot(x, z);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.stroke();
  const [hx, hy] = plot(HOME_FIELD.x, HOME_FIELD.z);
  ctx.fillStyle = "#ffe9bd";
  ctx.fillRect(hx - 3, hy - 12, 6, 24);
  for (const v of VILLAGES) {
    const [px, py] = plot(v.x, v.z);
    ctx.beginPath();
    ctx.arc(px, py, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffd9a0";
    ctx.fill();
  }
  if (objective) {
    const [ox, oy] = plot(objective.x, objective.z);
    ctx.beginPath();
    ctx.arc(ox, oy, 9, 0, Math.PI * 2);
    ctx.strokeStyle = "#7dffb0";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -14); ctx.lineTo(9, 11); ctx.lineTo(0, 5); ctx.lineTo(-9, 11);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
  text(ctx, "N", cx, cy - r - 13, 15, "#ffd166", "center");
  text(ctx, ASH_ZONES[sortie ? sortie.zone : 0].name.toUpperCase(), cx, cy + r + 17, 14, "#ffe9bd", "center");
}

export function drawWorld(ctx, state, time) {
  const { plane, sortie } = state;
  const zone = sortie ? sortie.zone : 0;
  drawSky(ctx, plane, zone, time);
  const project = projector(plane, time);
  drawTerrain(ctx, plane, project, zone);
  drawFeatures(ctx, state, project, time);
  drawObjective(ctx, state, project, time);
  ctx.fillStyle = ASH_ZONES[zone].tint;
  ctx.fillRect(0, 0, W, H);
  drawAircraft(ctx, plane, time);
}

export function drawHud(ctx, state) {
  drawPanel(ctx, state);
}
