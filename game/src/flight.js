// Airframe and air: throttle, bank, pitch, stall, fuel, ash and damage.
import { ASH_ZONES } from "./data.js";
import { groundHeight, wrapAngle } from "./world.js";

export function freshPlane(refits) {
  const tank = refits.tank ? 1.4 : 1;
  return {
    x: 0, z: -2620, y: groundHeight(0, -2620) + 2,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0, vy: 0,
    fuel: 100 * tank, fuelMax: 100 * tank,
    hull: 100, gear: true, flaps: false,
    stalled: false, onGround: true, crashed: false,
    spray: 0, shake: 0, prop: 0,
  };
}

export function stepFlight(plane, input, zone, refits, dt, time) {
  const weather = ASH_ZONES[zone];
  const murkBite = refits.filters ? 0.35 : 1;
  const thrust = refits.turbo ? 1.22 : 1;

  if (input.power) plane.throttle = Math.min(1, plane.throttle + dt * 0.55);
  if (input.idle) plane.throttle = Math.max(0, plane.throttle - dt * 0.7);

  const targetRoll = (input.right ? 0.85 : 0) - (input.left ? 0.85 : 0);
  plane.roll += (targetRoll - plane.roll) * Math.min(1, dt * 3.4);
  const targetPitch = (input.climb ? 0.34 : 0) - (input.sink ? 0.38 : 0);
  plane.pitch += (targetPitch - plane.pitch) * Math.min(1, dt * 2.6);

  const maxSpeed = (plane.flaps ? 62 : 88) * thrust;
  const drag = plane.gear ? 0.9 : 1;
  const wanted = plane.throttle * maxSpeed * drag
    - Math.sin(plane.pitch) * 34
    - weather.murk * 7 * murkBite;
  const accel = plane.onGround ? 11 * thrust : 7.5;
  plane.speed += Math.max(-accel * dt, Math.min(accel * dt, wanted - plane.speed));
  plane.speed = Math.max(0, plane.speed);

  const liftSpeed = plane.flaps ? 24 : 31;
  const wasStalled = plane.stalled;
  plane.stalled = !plane.onGround && plane.speed < liftSpeed && plane.pitch > 0.05;
  if (plane.stalled) {
    plane.pitch = Math.max(-0.42, plane.pitch - dt * 0.9);
    plane.shake = Math.min(1, plane.shake + dt * 2.2);
  } else {
    plane.shake = Math.max(0, plane.shake - dt * 1.8);
  }
  const recovered = wasStalled && !plane.stalled && plane.speed > liftSpeed + 6;

  if (!plane.onGround) {
    const turnRate = Math.sin(plane.roll) * 0.62 * Math.min(1, plane.speed / 46);
    plane.heading = wrapAngle(plane.heading + turnRate * dt);
  }

  const climb = Math.sin(plane.pitch) * plane.speed * 0.82
    - (plane.stalled ? 13 : 0)
    - Math.abs(Math.sin(plane.roll)) * 2.4;
  if (plane.onGround && plane.speed > liftSpeed && plane.pitch > 0.07) {
    plane.onGround = false; // rotation: she leaves the strip
  }
  plane.vy = plane.onGround ? 0 : climb;
  const gust = Math.sin(time * 1.7 + plane.x * 0.002) * weather.gust;
  const windPush = weather.wind * 0.16;
  plane.x += (Math.sin(plane.heading) * plane.speed + windPush + gust) * dt;
  plane.z += Math.cos(plane.heading) * plane.speed * dt;
  plane.y += plane.vy * dt;
  plane.prop += dt * (4 + plane.throttle * 46);
  plane.spray = Math.max(0, plane.spray - dt);

  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - dt * (0.07 + plane.throttle * 0.33));
  } else {
    plane.throttle = Math.max(0, plane.throttle - dt * 0.5);
  }
  if (weather.murk > 0.25 && !plane.onGround) {
    plane.hull = Math.max(0, plane.hull - dt * weather.murk * 0.55 * murkBite);
  }

  const ground = groundHeight(plane.x, plane.z);
  let touchdown = null;
  if (plane.y <= ground + 2) {
    plane.y = ground + 2;
    if (!plane.onGround) {
      touchdown = {
        sink: -plane.vy,
        speed: plane.speed,
        bank: Math.abs(plane.roll),
        gear: plane.gear,
      };
    }
    plane.onGround = true;
    plane.vy = 0;
    if (plane.pitch < 0.12 && plane.speed < liftSpeed) plane.pitch *= 0.8;
    if (plane.speed > 4 && plane.throttle < 0.25) {
      plane.speed = Math.max(0, plane.speed - dt * 9);
    }
  } else if (plane.y > ground + 7 && plane.speed > liftSpeed - 4) {
    plane.onGround = false;
  }
  return { touchdown, recovered };
}

export function gradeLanding(touch, nearStrip, refits) {
  const armour = refits.belly ? 0.45 : 1;
  let score = 100;
  score -= Math.max(0, touch.sink - 2.2) * 9;
  score -= Math.max(0, touch.speed - 42) * 1.5;
  score -= touch.bank * 42;
  if (!touch.gear) score -= 46;
  if (!nearStrip) score -= 18;
  score = Math.max(0, Math.min(100, score));
  const damage = Math.max(0, (62 - score)) * 0.55 * armour
    + (touch.gear ? 0 : 16 * armour);
  const grade = score >= 88 ? "S" : score >= 74 ? "A" : score >= 56 ? "B"
    : score >= 38 ? "C" : "D";
  return { score: Math.round(score), grade, damage: Math.round(damage) };
}
