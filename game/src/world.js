// Ember Peak world geometry: an analytic heightfield (volcano cone, snowcap
// ridge, copper canyon, harbour flat, sapphire coast) plus seeded forests,
// a lit harbour city and the runway complex. Pure data + maths, no drawing.

export function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const RUNWAY = { x: 0, zSouth: 430, zNorth: -520, halfWidth: 31, elev: 14 };
export const VOLCANO = { x: -1050, z: -2250, peak: 470, radius: 980 };
export const SNOWCAP = { x: -1500, z: -1400, peak: 400, radius: 760 };

function cone(x, z, c) {
  const d = Math.hypot(x - c.x, z - c.z);
  if (d >= c.radius) return 0;
  const t = 1 - d / c.radius;
  return c.peak * Math.pow(t, 1.55);
}

export function terrainHeight(x, z) {
  // Rolling foothills from layered sine ridges.
  let h = 34
    + 26 * Math.sin(x * 0.0016 + 1.7) * Math.cos(z * 0.0013 - 0.6)
    + 15 * Math.sin(x * 0.0041 - z * 0.0027)
    + 7 * Math.sin(x * 0.011 + z * 0.009);
  // Northern mountain wall.
  h += 210 * smooth(-1750, -3100, z) * (0.72 + 0.28 * Math.sin(x * 0.0011));
  // Western highlands.
  h += 130 * smooth(-950, -2100, x) * (0.7 + 0.3 * Math.cos(z * 0.0014));
  // The two signature peaks.
  h += cone(x, z, VOLCANO);
  h += cone(x, z, SNOWCAP);
  // Copper canyon carved into the south-west.
  const canyonLine = Math.abs((z - 420) - 0.42 * (x + 1250));
  h -= 74 * Math.exp(-(canyonLine * canyonLine) / (2 * 150 * 150)) * smooth(-2600, -1500, x) * smooth(1500, 500, z);
  // Coast: land falls away east into the bay.
  const coast = smooth(620, 1180, x + 160 * Math.sin(z * 0.0012));
  h = h * (1 - coast) + (-16) * coast;
  // Harbour flat around runway + city so buildings and tarmac sit level.
  const flat = smooth(980, 520, Math.hypot(x - 120, z + 40));
  h = h * (1 - flat) + RUNWAY.elev * flat;
  // Runway strip itself, dead level with a graded shoulder.
  const strip = smooth(150, 58, Math.abs(x - RUNWAY.x)) * smooth(760, 560, Math.abs(z + 45));
  h = h * (1 - strip) + RUNWAY.elev * strip;
  return h;
}

export function biomeAt(x, z, h) {
  if (h < 2.5) return 'sand';
  if (h > 300) return 'snow';
  const dVolc = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  if (dVolc < 560 && h > 150) return 'ash';
  if (x < -760 && z > -60) return 'canyon';
  if (Math.hypot(x - 430, z + 60) < 520) return 'urban';
  const n = hash2(Math.floor(x / 130), Math.floor(z / 130));
  if (n > 0.42 && h < 240) return 'forest';
  return 'grass';
}

// ---- seeded scenery -------------------------------------------------------

function buildTrees() {
  const rnd = seeded(20261220);
  const trees = [];
  for (let i = 0; i < 2600 && trees.length < 1150; i++) {
    const x = -2300 + rnd() * 3300;
    const z = -3200 + rnd() * 4600;
    const h = terrainHeight(x, z);
    if (h < 6 || h > 265 || x > 615) continue;
    if (Math.abs(x) < 170 && z > -750 && z < 780) continue;      // runway clearway
    if (Math.hypot(x - 430, z + 60) < 470) continue;              // city blocks
    if (biomeAt(x, z, h) !== 'forest' && rnd() > 0.22) continue;
    trees.push({ x, z, h, s: 0.75 + rnd() * 0.9, tone: rnd() });
  }
  return trees;
}

function buildCity() {
  const rnd = seeded(987123);
  const blocks = [];
  // Harbour city east of the runway: a street grid of lit towers.
  for (let gx = 0; gx < 7; gx++) {
    for (let gz = 0; gz < 13; gz++) {
      if (rnd() < 0.14) continue;
      const x = 255 + gx * 64 + (rnd() - 0.5) * 14;
      const z = -620 + gz * 96 + (rnd() - 0.5) * 20;
      const tall = Math.max(0, 1 - Math.hypot(gx - 3, gz - 6) / 6);
      blocks.push({
        x, z, w: 34 + rnd() * 20, d: 34 + rnd() * 22,
        h: 26 + tall * 105 + rnd() * 42,
        tone: rnd(), lit: 0.35 + rnd() * 0.6, seed: Math.floor(rnd() * 1e9),
      });
    }
  }
  // West village: low houses with pitched roofs near the threshold.
  for (let i = 0; i < 46; i++) {
    const x = -260 - rnd() * 330;
    const z = -420 + rnd() * 980;
    blocks.push({
      x, z, w: 20 + rnd() * 14, d: 18 + rnd() * 12, h: 9 + rnd() * 8,
      tone: rnd(), lit: 0.5 + rnd() * 0.5, seed: Math.floor(rnd() * 1e9), house: true,
    });
  }
  return blocks;
}

function buildClouds() {
  const rnd = seeded(55501);
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: -2600 + rnd() * 5200,
      y: 620 + rnd() * 420,
      z: -3600 + rnd() * 5200,
      s: 130 + rnd() * 260,
      puffs: 4 + Math.floor(rnd() * 4),
      seed: rnd() * 100,
    });
  }
  return clouds;
}

export const TREES = buildTrees();
export const CITY = buildCity();
export const CLOUDS = buildClouds();

// Fire front on the volcano's south-east flank: anchor points the particle
// system and the fire-drop objective both use.
export const FIRE_FRONT = (() => {
  const pts = [];
  for (let i = 0; i < 26; i++) {
    const a = 0.55 + i * 0.045;
    const r = 430 + Math.sin(i * 1.7) * 60;
    const x = VOLCANO.x + Math.cos(a) * r;
    const z = VOLCANO.z + Math.sin(a) * r;
    pts.push({ x, z, h: terrainHeight(x, z), s: 0.7 + hash2(i, 7) * 0.8 });
  }
  return pts;
})();

// ---- colour helpers -------------------------------------------------------

export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}

export function mixHex(a, b, t) {
  const na = parseInt(a.slice(1), 16);
  const nb = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((na >> s) & 255) * (1 - t) + ((nb >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

export function fogBlend(rgb, fogRgb, t) {
  const p = rgb.match(/\d+/g).map(Number);
  const q = fogRgb.match(/\d+/g).map(Number);
  const c = p.map((v, i) => Math.round(v * (1 - t) + q[i] * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export { clamp, smooth };
