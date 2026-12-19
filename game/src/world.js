// The mountain and everything nailed to it: terrain height, the strip,
// villages, the river and the ring positions a survey sortie asks for.
import { HOME_FIELD, VILLAGES } from "./data.js";

export const VOLCANO = { x: 0, z: 2400, peak: 980, radius: 2350 };

function ridgeNoise(x, z) {
  return Math.sin(x * 0.0016 + z * 0.0009) * 26
    + Math.sin(x * -0.0007 + z * 0.0021) * 19
    + Math.sin((x + z) * 0.0042) * 6;
}

export function groundHeight(x, z) {
  const dx = x - VOLCANO.x;
  const dz = z - VOLCANO.z;
  const dist = Math.hypot(dx, dz);
  let h = 34 + ridgeNoise(x, z);
  if (dist < VOLCANO.radius) {
    const t = 1 - dist / VOLCANO.radius;
    h += VOLCANO.peak * Math.pow(t, 1.72);
    const gully = Math.sin(Math.atan2(dz, dx) * 9 + dist * 0.004) * 34 * t;
    h += gully;
    if (dist < 260) h -= (260 - dist) * 0.55; // crater bowl
  }
  const west = Math.max(0, (-x - 1500) / 900);
  const east = Math.max(0, (x - 1700) / 900);
  h += Math.min(1, west) * 210 + Math.min(1, east) * 260;
  const stripDist = Math.hypot(x - HOME_FIELD.x, z - HOME_FIELD.z);
  if (stripDist < 620) {
    const flat = 46;
    const blend = Math.max(0, 1 - stripDist / 620);
    h = h * (1 - blend) + flat * blend;
  }
  return Math.max(8, h);
}

export function slopeShade(x, z) {
  const e = 26;
  const gx = groundHeight(x + e, z) - groundHeight(x - e, z);
  const gz = groundHeight(x, z + e) - groundHeight(x, z - e);
  return Math.max(-1, Math.min(1, (gx * 0.7 - gz * 0.5) / 46));
}

export function surfaceKind(x, z, h) {
  const dist = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  if (dist < 330) return "lava";
  if (h > 640) return "ashpeak";
  if (h > 430) return "ashslope";
  if (h > 250) return "pine";
  const field = Math.sin(x * 0.0038 + 1.7) * Math.cos(z * 0.0031);
  if (field > 0.42) return "rice";
  if (field < -0.48) return "field";
  return "grass";
}

export const RIVER = [
  [-350, 2900], [-520, 2250], [-430, 1600], [-650, 950], [-520, 350],
  [-700, -250], [-560, -900], [-760, -1500], [-620, -2200], [-820, -2900],
];

export function villageHouses(village) {
  const houses = [];
  let seed = Math.abs(Math.round(village.x * 7 + village.z * 13)) + 17;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < village.houses; i++) {
    const a = rand() * Math.PI * 2;
    const r = 24 + rand() * 150;
    houses.push({
      x: village.x + Math.cos(a) * r,
      z: village.z + Math.sin(a) * r * 0.72,
      w: 13 + rand() * 12,
      tall: 8 + rand() * 13,
      warm: rand(),
    });
  }
  return houses;
}

export const ALL_HOUSES = VILLAGES.flatMap((v) => villageHouses(v));

export function surveyRings(sortie) {
  const count = sortie.name.includes("Dawn Over") ? 4 : 3;
  const rings = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.6;
    const r = sortie.place === "East Flank" ? 420 : 560;
    rings.push({
      x: sortie.x + Math.cos(a) * r,
      z: sortie.z + Math.sin(a) * r,
      y: groundHeight(sortie.x + Math.cos(a) * r, sortie.z + Math.sin(a) * r) + 190 + (i % 2) * 70,
      taken: false,
    });
  }
  return rings;
}

export function bearingTo(fromX, fromZ, toX, toZ) {
  return Math.atan2(toX - fromX, toZ - fromZ);
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function compassName(heading) {
  const names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const deg = ((heading * 180 / Math.PI) % 360 + 360) % 360;
  return names[Math.round(deg / 45) % 8];
}
