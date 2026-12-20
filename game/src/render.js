// Ember Peak renderer: a hand-built software 3D pipeline on Canvas2D.
// Analytic terrain mesh with per-vertex sun shading and atmospheric fog,
// projected city towers with lit windows, instanced pine forest, a marked
// runway with PAPI + approach sequencer, layered clouds, target rings,
// fire/smoke particles and a shaded low-wing aircraft model.

import { terrainHeight, biomeAt, RUNWAY, VOLCANO, TREES, CITY, CLOUDS, FIRE_FRONT, shade, mixHex, fogBlend, clamp, hash2 } from './world.js';

const TAU = Math.PI * 2;

function vecSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vecDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vecCross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function vecNorm(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

export function planeBasis(heading, pitch, roll) {
  const fwd = [
    Math.sin(heading) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(heading) * Math.cos(pitch),
  ];
  let right = vecNorm(vecCross(fwd, [0, 1, 0]));
  let up = vecCross(right, fwd);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const r2 = right.map((v, i) => v * cr + up[i] * sr);
  const u2 = up.map((v, i) => v * cr - right[i] * sr);
  right = r2; up = u2;
  return { fwd, right, up };
}

// Precomputed terrain grid: heights, sun shading and biome per vertex.
const GRID = (() => {
  const step = 82;
  const xs = [], zs = [];
  for (let x = -2420; x <= 2200; x += step) xs.push(x);
  for (let z = -3520; z <= 1760; z += step) zs.push(z);
  const h = zs.map((z) => xs.map((x) => terrainHeight(x, z)));
  return { step, xs, zs, h };
})();

const GROUND_TONES = {
  grass: '#69924a', forest: '#3d6b35', rock: '#77685e', ash: '#4c403c',
  snow: '#eef3f7', sand: '#dcc491', canyon: '#a06a42', urban: '#7e8a72',
};

export class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 1280; this.H = 720;
    this.cam = { pos: [0, 200, 1200], right: [1, 0, 0], up: [0, 1, 0], fwd: [0, 0, -1] };
    this.focal = 620;
  }

  resize(w, h) {
    this.W = w; this.H = h;
    this.cv.width = w; this.cv.height = h;
    this.focal = (h / 2) / Math.tan(0.545); // ~62 degree vertical field
  }

  setCamera(pos, lookAt, rollHint = 0) {
    const fwd = vecNorm(vecSub(lookAt, pos));
    let right = vecNorm(vecCross(fwd, [0, 1, 0]));
    let up = vecCross(right, fwd);
    if (rollHint) {
      const c = Math.cos(rollHint), s = Math.sin(rollHint);
      const r2 = right.map((v, i) => v * c + up[i] * s);
      const u2 = up.map((v, i) => v * c - right[i] * s);
      right = r2; up = u2;
    }
    this.cam = { pos, right, up, fwd };
  }

  project(p) {
    const rel = vecSub(p, this.cam.pos);
    const z = vecDot(rel, this.cam.fwd);
    if (z < 2) return null;
    const x = vecDot(rel, this.cam.right);
    const y = vecDot(rel, this.cam.up);
    return {
      x: this.W / 2 + (this.focal * x) / z,
      y: this.H / 2 - (this.focal * y) / z,
      z, scale: this.focal / z,
    };
  }

  poly(points, fill, alpha = 1) {
    const ctx = this.ctx;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  line(a, b, stroke, width = 1, alpha = 1) {
    const ctx = this.ctx;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  drawSky(weather, time) {
    const ctx = this.ctx, { W, H } = this;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, weather.sky[0]);
    grad.addColorStop(0.52, weather.sky[1]);
    grad.addColorStop(0.78, weather.sky[2]);
    grad.addColorStop(1, weather.sky[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // Sun / moon glow.
    const sx = weather.sunPos[0] * W, sy = weather.sunPos[1] * H;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, H * 0.55);
    glow.addColorStop(0, weather.sun);
    glow.addColorStop(0.08, weather.sun + 'cc');
    glow.addColorStop(0.35, weather.sun + '33');
    glow.addColorStop(1, weather.sun + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.beginPath();
    ctx.arc(sx, sy, weather.dark > 0.6 ? 17 : 26, 0, TAU);
    ctx.fillStyle = weather.sun;
    ctx.fill();
    // Stars when it is properly dark.
    if (weather.dark > 0.55) {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 170; i++) {
        const x = hash2(i, 31) * W, y = hash2(i, 77) * H * 0.55;
        ctx.globalAlpha = 0.35 + 0.65 * hash2(i, 9);
        ctx.fillRect(x, y, 1.6, 1.6);
      }
      ctx.globalAlpha = 1;
    }
    void time;
  }

  fogColor(weather) {
    return mixHex(weather.sky[2], weather.sky[1], 0.35);
  }

  drawTerrain(weather, biome) {
    const { xs, zs, h } = GRID;
    const fog = this.fogColor(weather);
    const sunDir = vecNorm([-0.55, 0.8, -0.3]);
    const quads = [];
    for (let j = 0; j < zs.length - 1; j++) {
      for (let i = 0; i < xs.length - 1; i++) {
        const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
        const dist = Math.hypot(cx - this.cam.pos[0], cz - this.cam.pos[2]);
        if (dist > weather.fog * 1.25) continue;
        quads.push({ i, j, dist });
      }
    }
    quads.sort((a, b) => b.dist - a.dist);
    for (const q of quads) {
      const { i, j } = q;
      const corners = [
        [xs[i], h[j][i], zs[j]], [xs[i + 1], h[j][i + 1], zs[j]],
        [xs[i + 1], h[j + 1][i + 1], zs[j + 1]], [xs[i], h[j + 1][i], zs[j + 1]],
      ];
      const pts = corners.map((c) => this.project(c));
      if (pts.some((p) => !p)) continue;
      if (pts.every((p) => p.x < -80 || p.x > this.W + 80) || pts.every((p) => p.y < -80 || p.y > this.H + 80)) continue;
      const midH = (h[j][i] + h[j + 1][i + 1]) / 2;
      const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
      let kind = biomeAt(cx, cz, midH);
      const slope = Math.abs(h[j][i + 1] - h[j][i]) + Math.abs(h[j + 1][i] - h[j][i]);
      if (slope > 52 && kind !== 'snow') kind = 'rock';
      // Surface normal from the height gradient -> true sun shading.
      const dhx = (h[j][i + 1] - h[j][i]) / GRID.step;
      const dhz = (h[j + 1][i] - h[j][i]) / GRID.step;
      const n = vecNorm([-dhx, 1, -dhz]);
      const lit = 0.52 + 0.62 * Math.max(0, vecDot(n, sunDir));
      let base = GROUND_TONES[kind] || biome.grass;
      if (kind === 'grass') base = biome.grass;
      if (kind === 'forest') base = biome.forest;
      if (kind === 'canyon') base = biome.rock;
      const checker = 0.985 + 0.03 * hash2(i * 3, j * 5);
      let col = shade(base, lit * checker * (1 - weather.dark * 0.72));
      const fogT = clamp(Math.pow(q.dist / weather.fog, 1.6), 0, 0.92);
      if (fogT > 0.02) col = fogBlend(col, fog, fogT);
      this.poly(pts, col);
      // Seal antialias seams between neighbouring quads.
      const ctx = this.ctx;
      ctx.beginPath();
      pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  drawWater(weather, time) {
    const ctx = this.ctx;
    const deep = shade('#14507e', 1 - weather.dark * 0.6);
    const lite = shade('#3f8fc4', 1 - weather.dark * 0.45);
    // Bay surface as a strip grid so cells behind the camera simply drop out
    // instead of taking the whole sea with them.
    for (let gz = -3600; gz < 2200; gz += 290) {
      for (let gx = 520; gx < 2800; gx += 285) {
        const pts = [[gx, 1, gz], [gx + 285, 1, gz], [gx + 285, 1, gz + 290], [gx, 1, gz + 290]]
          .map((c) => this.project(c));
        if (pts.some((p) => !p)) continue;
        const dist = pts[0].z;
        const col = fogBlend(dist > 1600 ? lite : deep, this.fogColor(weather),
          clamp(Math.pow(dist / weather.fog, 1.6), 0, 0.9));
        this.poly(pts, col, 0.95);
        ctx.beginPath();
        pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
    // Sun glitter: short bright strokes scattered on the bay.
    ctx.strokeStyle = weather.sun;
    for (let i = 0; i < 90; i++) {
      const x = 700 + hash2(i, 41) * 1500;
      const z = -2600 + hash2(i, 53) * 3800;
      const a = this.project([x, 2, z]);
      const b = this.project([x + 26 + 30 * hash2(i, 3), 2, z]);
      if (!a || !b || a.z > weather.fog) continue;
      ctx.globalAlpha = 0.10 + 0.22 * Math.abs(Math.sin(time * 1.4 + i));
      ctx.lineWidth = Math.max(1, a.scale * 1.6);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Foam along the shoreline curve.
    ctx.strokeStyle = '#ffffff';
    let prev = null;
    for (let z = -2400; z <= 1600; z += 90) {
      const x = 700 + 160 * Math.sin(z * 0.0012) + 26 * Math.sin(z * 0.01 + time * 0.7);
      const p = this.project([x, 2.5, z]);
      if (p && prev) {
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = Math.max(1, p.scale * 2.4);
        ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
      prev = p;
    }
    ctx.globalAlpha = 1;
  }

  drawClouds(weather, time) {
    const ctx = this.ctx;
    const sorted = CLOUDS
      .map((c) => ({ c, p: this.project([c.x + time * 6 % 400, c.y, c.z]) }))
      .filter((o) => o.p && o.p.z > 500)
      .sort((a, b) => b.p.z - a.p.z);
    for (const { c, p } of sorted) {
      const s = c.s * p.scale * 0.52;
      if (s < 6 || p.x < -s * 2 || p.x > this.W + s * 2) continue;
      const fogT = clamp(p.z / weather.fog, 0, 0.85);
      const top = fogBlend(shade('#ffffff', 1 - weather.dark * 0.75), this.fogColor(weather), fogT);
      const belly = fogBlend(shade('#8fa5ba', 1 - weather.dark * 0.7), this.fogColor(weather), fogT);
      for (let k = 0; k < c.puffs; k++) {
        const ox = (hash2(c.seed, k) - 0.5) * s * 1.7;
        const oy = (hash2(k, c.seed) - 0.5) * s * 0.34;
        const r = s * (0.34 + 0.3 * hash2(k * 7, c.seed));
        ctx.globalAlpha = 0.62;
        ctx.beginPath();
        ctx.ellipse(p.x + ox, p.y + oy + r * 0.28, r * 1.25, r * 0.52, 0, 0, TAU);
        ctx.fillStyle = belly;
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(p.x + ox, p.y + oy, r * 1.18, r * 0.58, 0, 0, TAU);
        ctx.fillStyle = top;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  groundQuad(x0, z0, x1, z1, y, fill, alpha = 1) {
    const pts = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]]
      .map((c) => this.project(c));
    if (pts.some((p) => !p)) return null;
    this.poly(pts, fill, alpha);
    return pts;
  }

  drawRunway(weather, time, planeY) {
    const ctx = this.ctx;
    const { x, zSouth, zNorth, halfWidth, elev } = RUNWAY;
    const y = elev + 0.6;
    // Harbour roads: city avenue, village lane and the coast road, drawn as
    // ribbon segments so they hug the terrain and vanish behind the camera.
    const road = (pts, width) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz) || 1;
        const nx = (-dz / len) * width, nz = (dx / len) * width;
        const quad = [
          [ax + nx, terrainHeight(ax, az) + 0.7, az + nz],
          [ax - nx, terrainHeight(ax, az) + 0.7, az - nz],
          [bx - nx, terrainHeight(bx, bz) + 0.7, bz - nz],
          [bx + nx, terrainHeight(bx, bz) + 0.7, bz + nz],
        ].map((c) => this.project(c));
        if (quad.some((p) => !p)) continue;
        this.poly(quad, shade('#4c5257', 1 - weather.dark * 0.45));
        const midA = this.project([ax, terrainHeight(ax, az) + 0.9, az]);
        const midB = this.project([bx, terrainHeight(bx, bz) + 0.9, bz]);
        if (midA && midB && i % 2 === 0) {
          this.line(midA, midB, '#f2d98c', Math.max(1, midA.scale * 0.7), 0.8);
        }
      }
    };
    const avenue = [];
    for (let z = 980; z >= -980; z -= 140) avenue.push([212 + Math.sin(z * 0.002) * 18, z]);
    road(avenue, 8);
    const lane = [];
    for (let z = 860; z >= -760; z -= 140) lane.push([-218 + Math.cos(z * 0.0024) * 22, z]);
    road(lane, 6.5);
    const coastRoad = [];
    for (let z = 1200; z >= -1600; z -= 160) coastRoad.push([618 + Math.sin(z * 0.0012) * 60, z]);
    road(coastRoad, 7.5);
    // Apron + taxiway east, graded shoulder, asphalt strip.
    this.groundQuad(x + halfWidth, -260, x + 190, 240, elev + 0.3, shade('#5d646c', 1 - weather.dark * 0.5));
    this.groundQuad(x - halfWidth - 26, zNorth - 40, x + halfWidth + 26, zSouth + 40, elev + 0.35, shade('#8b9078', 1 - weather.dark * 0.5));
    const strip = this.groundQuad(x - halfWidth, zNorth, x + halfWidth, zSouth, y, shade('#33373d', 1 - weather.dark * 0.35));
    if (!strip) return;
    // Rubber-darkened touchdown zone.
    this.groundQuad(x - halfWidth + 6, zSouth - 260, x + halfWidth - 6, zSouth - 60, y + 0.05, '#26292e', 0.55);
    const mark = weather.dark > 0.5 ? '#e8ecf2' : '#f7f9fb';
    // Edge lines.
    for (const sx of [-halfWidth + 2.5, halfWidth - 2.5]) {
      const a = this.project([x + sx, y + 0.1, zSouth]);
      const b = this.project([x + sx, y + 0.1, zNorth]);
      if (a && b) this.line(a, b, mark, Math.max(1, a.scale * 1.1), 0.9);
    }
    // Threshold piano keys, both ends.
    for (const endZ of [zSouth, zNorth]) {
      const dir = endZ === zSouth ? -1 : 1;
      for (let k = 0; k < 8; k++) {
        const kx = x - halfWidth + 6 + k * ((halfWidth * 2 - 12) / 8);
        this.groundQuad(kx, endZ, kx + 4.6, endZ + dir * 42, y + 0.12, mark, 0.95);
      }
    }
    // Centreline dashes + touchdown bars.
    for (let z = zSouth - 70; z > zNorth + 60; z -= 64) {
      this.groundQuad(x - 1.1, z, x + 1.1, z - 34, y + 0.12, mark, 0.95);
    }
    for (const dz of [150, 210]) {
      this.groundQuad(x - 13, zSouth - dz, x - 6, zSouth - dz - 26, y + 0.12, mark, 0.9);
      this.groundQuad(x + 6, zSouth - dz, x + 13, zSouth - dz - 26, y + 0.12, mark, 0.9);
    }
    // Runway designator, laid flat on the asphalt.
    const numAt = this.project([x, y + 0.2, zSouth - 118]);
    const numDir = this.project([x, y + 0.2, zSouth - 190]);
    if (numAt && numDir) {
      ctx.save();
      ctx.translate(numAt.x, numAt.y);
      ctx.rotate(Math.atan2(numDir.y - numAt.y, numDir.x - numAt.x) + Math.PI / 2);
      ctx.scale(1, 0.42);
      ctx.font = `900 ${Math.max(9, numAt.scale * 30)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = mark;
      ctx.globalAlpha = 0.95;
      ctx.fillText('36', 0, 0);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    // Edge lights + threshold greens, glowing after dark.
    const glow = 0.35 + weather.dark;
    for (let z = zSouth; z >= zNorth; z -= 79) {
      for (const sx of [-halfWidth - 4, halfWidth + 4]) {
        const p = this.project([x + sx, y + 1.2, z]);
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.2, p.scale * 1.5), 0, TAU);
        ctx.fillStyle = '#ffe9a8';
        ctx.globalAlpha = clamp(glow, 0, 1);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // PAPI: four boxes left of the aiming point, red/white by glide path.
    const glide = planeY !== undefined ? (planeY - elev) : 120;
    const whites = clamp(Math.round(glide / 42), 0, 4);
    for (let k = 0; k < 4; k++) {
      const p = this.project([x - halfWidth - 16 - k * 7, y + 1.6, zSouth - 190]);
      if (!p) continue;
      const r = Math.max(1.6, p.scale * 1.7);
      const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.6);
      const col = k < whites ? '#ffffff' : '#ff3b30';
      halo.addColorStop(0, col);
      halo.addColorStop(1, col + '00');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.2, 0, TAU); ctx.fill();
    }
    // Approach light sequencer: bars racing toward the threshold.
    for (let k = 0; k < 6; k++) {
      const z = zSouth + 46 + k * 52;
      const a = this.project([x - 9, elev + 3.4, z]);
      const b = this.project([x + 9, elev + 3.4, z]);
      const c = this.project([x, elev + 3.4, z]);
      if (!a || !b || !c) continue;
      const flash = (Math.floor(time * 2.4) % 6) === (5 - k);
      this.line(a, b, '#ffd98a', Math.max(1.2, c.scale * 1.2), flash ? 1 : 0.55);
      if (flash) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, Math.max(2, c.scale * 2.1), 0, TAU);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
    }
    // Control tower + hangars west of the strip.
    this.drawBox({ x: x - 150, z: 90, w: 22, d: 22, h: 58, tone: 0.4, lit: 0.9, seed: 42 }, weather);
    const cab = this.project([x - 150, elev + 64, 90]);
    if (cab) {
      ctx.fillStyle = '#9fd8ef';
      const s = Math.max(3, cab.scale * 15);
      ctx.fillRect(cab.x - s / 2, cab.y - s * 0.32, s, s * 0.64);
    }
    for (let k = 0; k < 3; k++) {
      this.drawBox({ x: x - 165, z: -190 - k * 95, w: 64, d: 52, h: 17, tone: 0.65, lit: 0.25, seed: 90 + k }, weather);
    }
  }

  drawBox(b, weather) {
    const ctx = this.ctx;
    const base = terrainHeight(b.x, b.z);
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2;
    const z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
    const y0 = base - 2, y1 = base + b.h;
    const corner = (x, y, z) => this.project([x, y, z]);
    const faces = [
      { pts: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], f: 1.18, roof: true },
      { pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], f: 0.94, win: 's' },
      { pts: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], f: 0.74, win: 'e' },
      { pts: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], f: 0.84, win: 'w' },
      { pts: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], f: 0.64, win: 'n' },
    ];
    const wallTones = ['#b8b0a4', '#9aa5b1', '#c4a58a', '#8d99ae', '#b08968', '#a8b5a0'];
    const wall = b.house ? '#e6d7bd' : wallTones[Math.floor(b.tone * wallTones.length) % wallTones.length];
    const fog = this.fogColor(weather);
    const dist = Math.hypot(b.x - this.cam.pos[0], b.z - this.cam.pos[2]);
    const fogT = clamp(Math.pow(dist / weather.fog, 1.6), 0, 0.9);
    for (const face of faces) {
      const centre = face.pts.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4, a[2] + p[2] / 4], [0, 0, 0]);
      const toCam = vecSub(this.cam.pos, centre);
      const n = vecCross(vecSub(face.pts[1], face.pts[0]), vecSub(face.pts[3], face.pts[0]));
      if (vecDot(n, toCam) <= 0 && !face.roof) continue;
      if (face.roof && this.cam.pos[1] < y1) continue;
      const pts = face.pts.map((p) => corner(p[0], p[1], p[2]));
      if (pts.some((p) => !p)) continue;
      let col;
      if (face.roof) col = shade(b.house ? '#9a4a38' : '#4a5058', face.f * (1 - weather.dark * 0.55));
      else col = shade(wall, face.f * (1 - weather.dark * 0.62));
      if (fogT > 0.02) col = fogBlend(col, fog, fogT);
      this.poly(pts, col);
      // Lit windows interpolated across the wall face.
      if (face.win && dist < 2400 && b.h > 13) {
        const cols = Math.max(2, Math.round(b.w / 11));
        const rows = Math.max(2, Math.round(b.h / 13));
        for (let r = 0; r < rows; r++) {
          for (let cix = 0; cix < cols; cix++) {
            const u = (cix + 0.5) / cols, v = (r + 0.5) / rows;
            const top = [pts[3].x + (pts[2].x - pts[3].x) * u, pts[3].y + (pts[2].y - pts[3].y) * u];
            const bot = [pts[0].x + (pts[1].x - pts[0].x) * u, pts[0].y + (pts[1].y - pts[0].y) * u];
            const wx = bot[0] + (top[0] - bot[0]) * v;
            const wy = bot[1] + (top[1] - bot[1]) * v;
            const on = hash2(b.seed + r * 31, cix * 17) < b.lit * (0.35 + weather.dark);
            const s = clamp(pts[0].scale * 3.4, 1, 7);
            ctx.fillStyle = on ? '#ffd98a' : shade('#33506b', 1 - weather.dark * 0.4);
            ctx.globalAlpha = on ? 0.95 : 0.75;
            ctx.fillRect(wx - s / 2, wy - s * 0.62, s, s * 1.24);
          }
        }
        ctx.globalAlpha = 1;
      }
    }
  }

  drawScenery(weather) {
    const items = [];
    for (const b of CITY) {
      const d = Math.hypot(b.x - this.cam.pos[0], b.z - this.cam.pos[2]);
      if (d < weather.fog * 1.1) items.push({ d, b });
    }
    for (const t of TREES) {
      const d = Math.hypot(t.x - this.cam.pos[0], t.z - this.cam.pos[2]);
      if (d < 2700) items.push({ d, t });
    }
    items.sort((a, b) => b.d - a.d);
    const ctx = this.ctx;
    for (const it of items) {
      if (it.b) { this.drawBox(it.b, weather); continue; }
      const t = it.t;
      const base = this.project([t.x, t.h - 1, t.z]);
      const top = this.project([t.x, t.h + 17 * t.s, t.z]);
      if (!base || !top) continue;
      const w = Math.max(1.4, base.scale * 6.4 * t.s);
      const tone = 0.72 + t.tone * 0.55;
      const dark = 1 - weather.dark * 0.68;
      const fogT = clamp(Math.pow(it.d / weather.fog, 1.6), 0, 0.9);
      let col = shade('#24512e', tone * dark);
      if (fogT > 0.02) col = fogBlend(col, this.fogColor(weather), fogT);
      ctx.strokeStyle = shade('#4a3524', dark);
      ctx.lineWidth = Math.max(1, base.scale * 1.1);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x, base.y - (base.y - top.y) * 0.24); ctx.stroke();
      for (let tier = 0; tier < 3; tier++) {
        const ty = base.y - (base.y - top.y) * (0.16 + tier * 0.3);
        const tw = w * (1 - tier * 0.27);
        const th = (base.y - top.y) * 0.42;
        ctx.beginPath();
        ctx.moveTo(base.x - tw, ty);
        ctx.lineTo(base.x + tw, ty);
        ctx.lineTo(base.x, ty - th);
        ctx.closePath();
        ctx.fillStyle = tier === 2 ? shade('#2f6b3a', tone * dark) : col;
        ctx.fill();
      }
    }
  }

  drawRing(ring, time, active) {
    const ctx = this.ctx;
    const pts = [];
    for (let k = 0; k <= 40; k++) {
      const a = (k / 40) * TAU;
      const p = this.project([
        ring.x + Math.cos(a) * ring.r,
        ring.y + Math.sin(a) * ring.r,
        ring.z,
      ]);
      if (!p) return;
      pts.push(p);
    }
    const centre = this.project([ring.x, ring.y, ring.z]);
    if (!centre) return;
    const col = ring.done ? '#57e389' : active ? '#ffd23f' : '#37e0c8';
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.globalAlpha = active ? 0.13 + 0.05 * Math.sin(time * 4) : 0.07;
    ctx.fill();
    ctx.globalAlpha = 1;
    for (const [width, alpha] of [[13, 0.22], [6.5, 0.95]]) {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.6, centre.scale * width * 0.32);
      ctx.globalAlpha = alpha;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Chevron ticks pointing into the gate.
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + Math.PI / 4;
      const outer = this.project([ring.x + Math.cos(a) * ring.r * 1.16, ring.y + Math.sin(a) * ring.r * 1.16, ring.z]);
      const inner = this.project([ring.x + Math.cos(a) * ring.r * 0.9, ring.y + Math.sin(a) * ring.r * 0.9, ring.z]);
      if (outer && inner) this.line(outer, inner, col, Math.max(2, centre.scale * 2.2), 0.95);
    }
  }

  drawVolcanoGlow(weather, time, fireActive) {
    const ctx = this.ctx;
    // Lava rivulets down the cone: emissive polylines hugging the slope.
    for (let s = 0; s < 5; s++) {
      const a0 = 0.35 + s * 0.32;
      let prev = null;
      for (let k = 0; k <= 12; k++) {
        const r = 90 + k * 42;
        const a = a0 + Math.sin(k * 1.3 + s) * 0.05;
        const x = VOLCANO.x + Math.cos(a) * r;
        const z = VOLCANO.z + Math.sin(a) * r;
        const p = this.project([x, terrainHeight(x, z) + 3, z]);
        if (p && prev) {
          ctx.strokeStyle = k % 3 ? '#ff6a26' : '#ffb03a';
          ctx.globalAlpha = 0.75;
          ctx.lineWidth = Math.max(1.4, p.scale * (5.5 - k * 0.28));
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(p.x, p.y); ctx.stroke();
        }
        prev = p;
      }
    }
    ctx.globalAlpha = 1;
    // Crater glow + smoke column base.
    const crater = this.project([VOLCANO.x, terrainHeight(VOLCANO.x, VOLCANO.z) + 16, VOLCANO.z]);
    if (crater) {
      const r = Math.max(8, crater.scale * 90);
      const g = ctx.createRadialGradient(crater.x, crater.y, 0, crater.x, crater.y, r);
      g.addColorStop(0, 'rgba(255,150,60,0.85)');
      g.addColorStop(0.4, 'rgba(255,90,30,0.35)');
      g.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(crater.x, crater.y, r, 0, TAU); ctx.fill();
    }
    if (!fireActive) return;
    // Fire front: layered flame tongues on the flank.
    for (let i = 0; i < FIRE_FRONT.length; i++) {
      const f = FIRE_FRONT[i];
      const base = this.project([f.x, f.h + 2, f.z]);
      if (!base) continue;
      const flick = 0.82 + 0.3 * Math.sin(time * 9 + i * 2.4);
      const fh = base.scale * 34 * f.s * flick;
      const fw = base.scale * 15 * f.s;
      if (fh < 2) continue;
      for (const [wf, hf, col, alpha] of [
        [1, 1, '#e63d12', 0.85], [0.68, 0.78, '#ff7a1e', 0.92], [0.38, 0.52, '#ffd23f', 0.96],
      ]) {
        ctx.beginPath();
        ctx.moveTo(base.x - fw * wf, base.y);
        ctx.quadraticCurveTo(base.x - fw * wf * 0.4, base.y - fh * hf * 0.6, base.x + Math.sin(time * 6 + i) * fw * 0.3, base.y - fh * hf);
        ctx.quadraticCurveTo(base.x + fw * wf * 0.5, base.y - fh * hf * 0.55, base.x + fw * wf, base.y);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.globalAlpha = alpha;
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    void weather;
  }

  drawParticles(particles) {
    const ctx = this.ctx;
    const sorted = particles
      .map((pt) => ({ pt, p: this.project([pt.x, pt.y, pt.z]) }))
      .filter((o) => o.p)
      .sort((a, b) => b.p.z - a.p.z);
    for (const { pt, p } of sorted) {
      const lifeT = clamp(pt.life / pt.max, 0, 1);
      const r = Math.max(1, p.scale * pt.size * (pt.kind === 'smoke' ? (1.7 - lifeT) : 1));
      if (pt.kind === 'smoke') {
        ctx.globalAlpha = 0.30 * lifeT;
        ctx.fillStyle = pt.tone > 0.5 ? '#5a5560' : '#8b8794';
      } else if (pt.kind === 'spray') {
        ctx.globalAlpha = 0.42 * lifeT;
        ctx.fillStyle = '#eaf6ff';
      } else if (pt.kind === 'spark') {
        ctx.globalAlpha = lifeT;
        ctx.fillStyle = '#ffd23f';
      } else { // flame
        ctx.globalAlpha = 0.85 * lifeT;
        ctx.fillStyle = lifeT > 0.66 ? '#ffd23f' : lifeT > 0.33 ? '#ff7a1e' : '#e63d12';
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawShadow(plane) {
    const gy = terrainHeight(plane.x, plane.z);
    const alt = Math.max(0, plane.y - gy);
    const p = this.project([plane.x + alt * 0.18, gy + 1.5, plane.z - alt * 0.1]);
    if (!p) return;
    const ctx = this.ctx;
    const r = clamp(p.scale * 13 * clamp(1 - alt / 900, 0.35, 1), 3, 86);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 1.5, r * 0.42, -plane.heading * 0.4, 0, TAU);
    ctx.fillStyle = '#10160f';
    ctx.globalAlpha = clamp(0.42 - alt / 1600, 0.06, 0.42);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // The aircraft: tapered octagonal fuselage rings, glass canopy, airfoil
  // wing with winglets + nav lights, tail feathers, spinning prop disc,
  // retractable gear and a painted cheatline. Local axes: x right, y up,
  // z toward the nose.
  drawAircraft(plane, aircraft, time, weather) {
    const ctx = this.ctx;
    const basis = planeBasis(plane.heading, plane.pitch, plane.roll);
    const origin = [plane.x, plane.y, plane.z];
    const local = (lx, ly, lz) => [
      origin[0] + basis.right[0] * lx + basis.up[0] * ly + basis.fwd[0] * lz,
      origin[1] + basis.right[1] * lx + basis.up[1] * ly + basis.fwd[1] * lz,
      origin[2] + basis.right[2] * lx + basis.up[2] * ly + basis.fwd[2] * lz,
    ];
    const P = (lx, ly, lz) => this.project(local(lx, ly, lz));
    const dark = 1 - weather.dark * 0.45;
    const faces = [];
    const pushFace = (pts3, fill, alpha = 1) => {
      const pts = pts3.map((p) => P(p[0], p[1], p[2]));
      if (pts.some((p) => !p)) return;
      const depth = pts.reduce((a, p) => a + p.z, 0) / pts.length;
      faces.push({ pts, fill, alpha, depth });
    };

    // Fuselage rings from tail cone to spinner backplate.
    const rings = [
      [-6.4, 0.32, 0.55], [-5.2, 0.72, 0.42], [-3.4, 1.02, 0.3], [-1.2, 1.22, 0.18],
      [0.9, 1.28, 0.12], [2.6, 1.18, 0.08], [4.1, 0.98, 0.02], [5.3, 0.74, -0.04], [6.2, 0.42, -0.06],
    ];
    const sides = 10;
    const ringPoint = (ring, k) => {
      const a = (k / sides) * TAU;
      return [Math.cos(a) * ring[1], Math.sin(a) * ring[1] * 1.08 + ring[2], ring[0]];
    };
    for (let r = 0; r < rings.length - 1; r++) {
      for (let k = 0; k < sides; k++) {
        const k2 = (k + 1) % sides;
        const midA = ((k + 0.5) / sides) * TAU;
        const sunFace = 0.58 + 0.5 * Math.max(0, Math.sin(midA) * 0.85 - Math.cos(midA) * 0.35);
        let col = shade(aircraft.paint, sunFace * dark);
        // Cheatline stripe along both flanks.
        if ((k === 0 || k === sides - 1 || k === 4 || k === 5) && r >= 1 && r <= 6) {
          col = shade(aircraft.accent, sunFace * dark);
        }
        if (Math.sin(midA) < -0.55) col = shade(aircraft.paint, 0.42 * dark); // belly shade
        pushFace([ringPoint(rings[r], k), ringPoint(rings[r], k2), ringPoint(rings[r + 1], k2), ringPoint(rings[r + 1], k)], col);
      }
    }
    // Glass canopy: faceted bubble with a bright sky reflection.
    const canopy = [
      [0, 1.62, 3.3], [0.72, 1.28, 2.5], [0.86, 0.95, 1.2], [0.7, 1.05, 0.1],
      [0, 1.5, -0.5], [-0.7, 1.05, 0.1], [-0.86, 0.95, 1.2], [-0.72, 1.28, 2.5],
    ];
    const canopyTop = [0, 1.78, 1.35];
    for (let k = 0; k < canopy.length; k++) {
      const k2 = (k + 1) % canopy.length;
      const glass = k % 2 ? '#7fc4e8' : '#3d7ea6';
      pushFace([canopy[k], canopy[k2], canopyTop], shade(glass, (0.75 + 0.45 * Math.sin(k)) * (1 - weather.dark * 0.3)), 0.94);
    }
    // Main wing: tapered, slight dihedral, airfoil thickness, accent tips.
    const halfWing = aircraft.wing / 2;
    for (const sgn of [-1, 1]) {
      const rootLead = [sgn * 0.7, -0.28, 1.85], rootTrail = [sgn * 0.7, -0.34, -0.75];
      const tipLead = [sgn * halfWing, 0.32, 1.05], tipTrail = [sgn * halfWing, 0.26, -0.28];
      const thick = 0.17;
      const up = (p) => [p[0], p[1] + thick, p[2]];
      const dn = (p) => [p[0], p[1] - thick * 0.7, p[2]];
      pushFace([up(rootLead), up(tipLead), up(tipTrail), up(rootTrail)], shade(aircraft.paint, 1.02 * dark));
      pushFace([dn(rootTrail), dn(tipTrail), dn(tipLead), dn(rootLead)], shade(aircraft.paint, 0.5 * dark));
      pushFace([up(rootLead), dn(rootLead), dn(tipLead), up(tipLead)], shade(aircraft.accent, 0.92 * dark));
      pushFace([up(tipLead), dn(tipLead), dn(tipTrail), up(tipTrail)], shade(aircraft.accent, 0.85 * dark));
      // Winglet sweeping up at the tip.
      pushFace([
        [sgn * halfWing, 0.3, 1.0], [sgn * halfWing, 0.3, -0.25],
        [sgn * (halfWing - 0.12), 1.45, -0.55], [sgn * (halfWing - 0.12), 1.45, 0.35],
      ], shade(aircraft.accent, 0.95 * dark));
      // Aileron hinge line hint on the upper surface.
      pushFace([
        [sgn * halfWing * 0.55, 0.12, -0.32], [sgn * halfWing * 0.97, 0.44, -0.2],
        [sgn * halfWing * 0.97, 0.46, -0.34], [sgn * halfWing * 0.55, 0.14, -0.46],
      ], shade(aircraft.paint, 0.72 * dark));
    }
    // Tailplane + fin with accent flash.
    for (const sgn of [-1, 1]) {
      pushFace([
        [sgn * 0.3, 0.62, -5.1], [sgn * 3.1, 0.86, -5.55],
        [sgn * 3.1, 0.86, -6.35], [sgn * 0.3, 0.62, -6.5],
      ], shade(aircraft.paint, 0.95 * dark));
    }
    pushFace([[0, 0.7, -4.6], [0, 2.75, -5.9], [0, 2.75, -6.7], [0, 0.7, -6.6]], shade(aircraft.accent, 0.92 * dark));
    pushFace([[0.06, 1.5, -5.6], [0.06, 2.5, -6.05], [0.06, 2.5, -6.55], [0.06, 1.5, -6.45]], shade(aircraft.paint, 1.0 * dark));
    // Engine intakes + exhaust stubs.
    for (const sgn of [-1, 1]) {
      pushFace([
        [sgn * 0.55, -0.15, 5.6], [sgn * 0.95, -0.3, 4.9],
        [sgn * 0.95, -0.75, 4.9], [sgn * 0.5, -0.62, 5.55],
      ], shade('#22262c', dark));
    }

    faces.sort((a, b) => b.depth - a.depth);
    for (const f of faces) this.poly(f.pts, f.fill, f.alpha);

    // Landing gear: struts, spats and wheels with hubs.
    if (plane.gear > 0.05) {
      const drop = plane.gear;
      const gearPts = [
        [-2.5, -2.35, 0.9], [2.5, -2.35, 0.9], [0, -2.0, 4.6],
      ];
      for (const gp of gearPts) {
        const top = P(gp[0] * 0.55, -0.75, gp[2]);
        const foot = P(gp[0], gp[1] * drop - 0.4, gp[2]);
        if (!top || !foot) continue;
        this.line(top, foot, shade('#c9d2da', dark), Math.max(2, foot.scale * 0.32));
        ctx.beginPath();
        ctx.ellipse(foot.x, foot.y, Math.max(2.5, foot.scale * 0.52), Math.max(3.5, foot.scale * 0.72), 0, 0, TAU);
        ctx.fillStyle = '#17191d';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(foot.x, foot.y, Math.max(1.2, foot.scale * 0.24), 0, TAU);
        ctx.fillStyle = '#d7dee6';
        ctx.fill();
      }
    }

    // Propeller: translucent blur disc, three blades, polished spinner.
    const hub = P(0, -0.06, 6.55);
    if (hub) {
      const discR = hub.scale * 2.55;
      ctx.beginPath();
      ctx.ellipse(hub.x, hub.y, discR * 0.96, discR, -plane.roll * 0.7, 0, TAU);
      ctx.fillStyle = '#dfe9f2';
      ctx.globalAlpha = 0.16 + clamp(plane.throttle, 0, 1) * 0.14;
      ctx.fill();
      ctx.strokeStyle = '#eef5fa';
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = Math.max(1.4, hub.scale * 0.16);
      ctx.stroke();
      ctx.globalAlpha = 1;
      const spin = time * (14 + plane.throttle * 46);
      for (let b = 0; b < 3; b++) {
        const a = spin + (b / 3) * TAU;
        const tip = P(Math.cos(a) * 2.45, Math.sin(a) * 2.45 - 0.06, 6.5);
        if (tip) this.line(hub, tip, 'rgba(28,30,36,0.72)', Math.max(2.4, hub.scale * 0.42));
      }
      ctx.beginPath();
      ctx.arc(hub.x, hub.y, Math.max(2.6, hub.scale * 0.5), 0, TAU);
      ctx.fillStyle = shade(aircraft.accent, 1.05 * dark);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(hub.x - hub.scale * 0.16, hub.y - hub.scale * 0.18, Math.max(1, hub.scale * 0.17), 0, TAU);
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.85;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Nav lights + strobe + tail beacon.
    const strobe = (time % 1.1) < 0.07;
    const lights = [
      { p: P(-halfWing, 0.42, 0.4), col: '#ff3b30', on: true },
      { p: P(halfWing, 0.42, 0.4), col: '#2ee66b', on: true },
      { p: P(0, 2.8, -6.2), col: '#ffffff', on: strobe },
      { p: P(0, 1.15, -6.55), col: '#ff3b30', on: (time % 1.4) < 0.5 },
    ];
    for (const l of lights) {
      if (!l.p || !l.on) continue;
      const r = Math.max(2.2, l.p.scale * 0.3);
      const g = ctx.createRadialGradient(l.p.x, l.p.y, 0, l.p.x, l.p.y, r * 4);
      g.addColorStop(0, l.col);
      g.addColorStop(1, l.col + '00');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(l.p.x, l.p.y, r * 4, 0, TAU); ctx.fill();
    }
  }

  drawCockpit(plane, aircraft, time) {
    const ctx = this.ctx, { W, H } = this;
    const dashY = H * 0.735;
    // Windshield pillars + glareshield.
    ctx.fillStyle = '#14181f';
    ctx.beginPath();
    ctx.moveTo(0, H); ctx.lineTo(0, H * 0.16); ctx.lineTo(W * 0.085, H * 0.3);
    ctx.lineTo(W * 0.13, dashY); ctx.lineTo(0, H); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(W, H); ctx.lineTo(W, H * 0.16); ctx.lineTo(W * 0.915, H * 0.3);
    ctx.lineTo(W * 0.87, dashY); ctx.lineTo(W, H); ctx.fill();
    // Slim centre post — the runway stays in full view either side of it.
    ctx.fillRect(W / 2 - 4, 0, 8, dashY * 0.6);
    // Nose cowling hint below the windshield centre.
    ctx.beginPath();
    ctx.ellipse(W / 2, dashY + H * 0.035, W * 0.16, H * 0.075, 0, Math.PI, TAU);
    ctx.fillStyle = shade(aircraft.paint, 0.82);
    ctx.fill();
    // Main panel with stitched leather top roll.
    const panel = ctx.createLinearGradient(0, dashY, 0, H);
    panel.addColorStop(0, '#2a3038');
    panel.addColorStop(0.14, '#1c2129');
    panel.addColorStop(1, '#10141a');
    ctx.fillStyle = panel;
    ctx.beginPath();
    ctx.moveTo(W * 0.045, H);
    ctx.lineTo(W * 0.075, dashY + H * 0.02);
    ctx.quadraticCurveTo(W / 2, dashY - H * 0.045, W * 0.925, dashY + H * 0.02);
    ctx.lineTo(W * 0.955, H);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = shade(aircraft.accent, 0.9);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W * 0.085, dashY + H * 0.028);
    ctx.quadraticCurveTo(W / 2, dashY - H * 0.034, W * 0.915, dashY + H * 0.028);
    ctx.stroke();

    const gauge = (cx, cy, r, label, value, min, max, unit, warn) => {
      ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, TAU);
      ctx.fillStyle = '#39424e'; ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
      const face = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
      face.addColorStop(0, '#232c38');
      face.addColorStop(1, '#0c1118');
      ctx.fillStyle = face; ctx.fill();
      for (let k = 0; k <= 10; k++) {
        const a = Math.PI * 0.75 + (k / 10) * Math.PI * 1.5;
        const inner = k % 5 === 0 ? 0.72 : 0.82;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r * inner, cy + Math.sin(a) * r * inner);
        ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
        ctx.strokeStyle = warn && k >= 8 ? '#ff5a4e' : '#cfe3f2';
        ctx.lineWidth = k % 5 === 0 ? 3 : 1.6;
        ctx.stroke();
      }
      const t = clamp((value - min) / (max - min), 0, 1);
      const na = Math.PI * 0.75 + t * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(na) * r * 0.18, cy - Math.sin(na) * r * 0.18);
      ctx.lineTo(cx + Math.cos(na) * r * 0.82, cy + Math.sin(na) * r * 0.82);
      ctx.strokeStyle = '#ffb347';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, r * 0.11, 0, TAU);
      ctx.fillStyle = '#e8eef4'; ctx.fill();
      ctx.fillStyle = '#9fc3dd';
      ctx.font = `700 ${Math.max(11, r * 0.3)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, cy + r * 0.52);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.max(13, r * 0.4)}px system-ui, sans-serif`;
      ctx.fillText(`${Math.round(value)}${unit}`, cx, cy - r * 0.34);
    };

    const gy = dashY + H * 0.118;
    const gr = H * 0.074;
    gauge(W * 0.185, gy, gr, 'AIRSPEED KT', plane.speed * 1.94, 0, 320, '', true);
    gauge(W * 0.325, gy, gr, 'ALTITUDE FT', plane.y * 3.28, 0, 6000, '', false);
    // Attitude indicator with a moving horizon.
    const ax = W * 0.465, ay = gy, ar = gr * 1.06;
    ctx.save();
    ctx.beginPath(); ctx.arc(ax, ay, ar, 0, TAU); ctx.clip();
    ctx.translate(ax, ay);
    ctx.rotate(-plane.roll);
    const pitchPx = clamp(plane.pitch, -0.6, 0.6) * ar * 1.5;
    ctx.fillStyle = '#3d8fd1';
    ctx.fillRect(-ar * 1.6, -ar * 1.6 + pitchPx, ar * 3.2, ar * 1.6);
    ctx.fillStyle = '#8a5f3d';
    ctx.fillRect(-ar * 1.6, pitchPx, ar * 3.2, ar * 1.6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-ar * 1.6, pitchPx - 1.5, ar * 3.2, 3);
    ctx.restore();
    ctx.beginPath(); ctx.arc(ax, ay, ar + 5, 0, TAU);
    ctx.strokeStyle = '#39424e'; ctx.lineWidth = 7; ctx.stroke();
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax - ar * 0.62, ay); ctx.lineTo(ax - ar * 0.2, ay);
    ctx.lineTo(ax - ar * 0.2, ay + ar * 0.14);
    ctx.moveTo(ax + ar * 0.62, ay); ctx.lineTo(ax + ar * 0.2, ay);
    ctx.lineTo(ax + ar * 0.2, ay + ar * 0.14);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(ax, ay, 4.5, 0, TAU);
    ctx.fillStyle = '#ffd23f'; ctx.fill();
    gauge(W * 0.605, gy, gr, 'VERT FT/MIN', plane.vs * 197, -2000, 2000, '', false);
    gauge(W * 0.745, gy, gr, 'RPM x100', 6 + plane.throttle * 19, 0, 30, '', true);
    // Glass GPS map on the right of the panel.
    const mx = W * 0.845, my = dashY + H * 0.045, mw = W * 0.115, mh = H * 0.185;
    ctx.fillStyle = '#0a1a26';
    ctx.strokeStyle = '#39424e'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.roundRect(mx, my, mw, mh, 10); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#1f6f8b'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx + mw * 0.72, my);
    ctx.quadraticCurveTo(mx + mw * 0.55, my + mh * 0.5, mx + mw * 0.8, my + mh);
    ctx.stroke();
    ctx.fillStyle = '#57e389';
    ctx.fillRect(mx + mw * 0.3, my + mh * 0.22, mw * 0.1, mh * 0.56);
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.arc(mx + mw * 0.35, my + mh * 0.78, 5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#9fe8ff';
    ctx.font = `700 ${Math.max(11, H * 0.02)}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('EMBER GPS', mx + 10, my + 22);
    // Warning / status lamps row.
    const lamps = [
      ['GEAR', plane.gear > 0.9 ? '#2ee66b' : plane.gear > 0.1 ? '#ffb347' : '#3a3f47'],
      ['FLAP', plane.flaps > 0.1 ? '#ffb347' : '#3a3f47'],
      ['STALL', plane.speed < 40 && plane.y > 60 ? ((time % 0.6) < 0.3 ? '#ff3b30' : '#5e1a16') : '#3a3f47'],
      ['FUEL', '#2ee66b'],
    ];
    lamps.forEach(([label, col], i) => {
      const lx = W * 0.16 + i * W * 0.072, ly = H * 0.965;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.roundRect(lx, ly - 13, W * 0.058, 24, 5); ctx.fill();
      ctx.fillStyle = '#0c1118';
      ctx.font = `800 ${Math.max(11, H * 0.019)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(label, lx + W * 0.029, ly + 4);
    });
    // Yoke.
    ctx.strokeStyle = '#20262f';
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(W * 0.465, H * 1.02);
    ctx.lineTo(W * 0.465, H * 0.93);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(W * 0.405, H * 0.915);
    ctx.quadraticCurveTo(W * 0.465, H * 0.885, W * 0.525, H * 0.915);
    ctx.stroke();
  }

  // Full frame: sky, terrain, water, clouds, runway, scenery, rings,
  // particles, aircraft (or cockpit), in painter's order.
  drawScene(state) {
    const { plane, aircraft, weather, biome, time } = state;
    const basis = planeBasis(plane.heading, plane.pitch, plane.roll);
    if (state.camera === 'cockpit') {
      const eye = [
        plane.x + basis.fwd[0] * 2.2 + basis.up[0] * 1.7,
        plane.y + basis.fwd[1] * 2.2 + basis.up[1] * 1.7,
        plane.z + basis.fwd[2] * 2.2 + basis.up[2] * 1.7,
      ];
      const look = [
        eye[0] + basis.fwd[0] * 400,
        eye[1] + basis.fwd[1] * 400 - 14,
        eye[2] + basis.fwd[2] * 400,
      ];
      this.setCamera(eye, look, -plane.roll * 0.85);
    } else {
      const back = state.camera === 'orbit' ? 40 : 23.5;
      const side = state.camera === 'orbit' ? 20 : 4.2;
      const lift = state.camera === 'orbit' ? 12 : 6.4;
      const fh = [Math.sin(plane.heading), 0, -Math.cos(plane.heading)];
      const rh = [Math.cos(plane.heading), 0, Math.sin(plane.heading)];
      const eye = [
        plane.x - fh[0] * back + rh[0] * side,
        plane.y + lift,
        plane.z - fh[2] * back + rh[2] * side,
      ];
      const look = [
        plane.x + fh[0] * 130,
        plane.y + 3 + Math.sin(plane.pitch) * 60,
        plane.z + fh[2] * 130,
      ];
      this.setCamera(eye, look, -plane.roll * 0.32);
    }
    this.drawSky(weather, time);
    this.drawTerrain(weather, biome);
    this.drawWater(weather, time);
    this.drawClouds(weather, time);
    this.drawShadow(plane);
    this.drawRunway(weather, time, plane.y);
    this.drawScenery(weather);
    this.drawVolcanoGlow(weather, time, state.fireActive);
    (state.rings || []).forEach((ring, i) => this.drawRing(ring, time, i === state.activeRing));
    if (state.target) {
      this.drawRing(
        { x: state.target.x, y: state.target.alt, z: state.target.z, r: 46, done: false },
        time, true,
      );
    }
    this.drawParticles(state.particles || []);
    if (state.camera === 'cockpit') this.drawCockpit(plane, aircraft, time);
    else this.drawAircraft(plane, aircraft, time, weather);
  }
}
