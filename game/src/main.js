// Ember Peak Rescue — game shell: mission board, arcade flight model,
// objectives for all five modes, landing grades, campaign credits/unlocks,
// keyboard + mouse + touch, synthesized WebAudio, and deterministic
// screenshot scenes (?shot=approach|cockpit|fire|race).

import { AIRCRAFT, MISSIONS, WEATHERS, BIOMES, countsLine } from './data.js';
import { Renderer } from './render.js';
import { terrainHeight, RUNWAY, FIRE_FRONT, clamp } from './world.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = new Renderer(canvas);
const ctx = canvas.getContext('2d');
let W = 1280, H = 720;

function fitCanvas() {
  W = window.innerWidth;
  H = window.innerHeight;
  renderer.resize(W, H);
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

const store = {
  read() {
    try { return JSON.parse(localStorage.getItem('ember-peak-rescue') || '{}'); }
    catch { return {}; }
  },
  write(v) {
    try { localStorage.setItem('ember-peak-rescue', JSON.stringify(v)); } catch { /* private mode */ }
  },
};
const saved = store.read();
const progress = {
  credits: saved.credits ?? 650,
  owned: new Set(saved.owned || ['kestrel']),
  done: new Set(saved.done || []),
  bestGrade: saved.bestGrade || '—',
};
function saveProgress() {
  store.write({
    credits: progress.credits,
    owned: [...progress.owned],
    done: [...progress.done],
    bestGrade: progress.bestGrade,
  });
}

const game = {
  screen: 'board',           // board | fly | pause | help | debrief
  missionIdx: 2,
  aircraftIdx: 0,
  boardScroll: 0,
  time: 0,
  message: '',
  messageUntil: 0,
  result: null,
  muted: false,
  shot: null,
};

const plane = {
  x: 0, y: RUNWAY.elev + 2.4, z: 360,
  heading: 0, pitch: 0, roll: 0,
  speed: 0, vs: 0, throttle: 0,
  gear: 1, gearTarget: 1, flaps: 0,
  camera: 'chase', airborne: false, crashed: false,
};

let mission = MISSIONS[game.missionIdx];
let aircraft = AIRCRAFT[game.aircraftIdx];
let weather = mission.weather;
let biome = mission.biome;
let rings = [];
let activeRing = 0;
let phase = 'outbound';      // outbound | return
let missionClock = 0;
let particles = [];
let dropCooldown = 0;
let fireOut = false;
const keys = new Set();
const hitboxes = [];
let touchStick = null;
let touchThrottle = null;

function say(text, seconds = 3.2) {
  game.message = text;
  game.messageUntil = game.time + seconds;
  statusEl.textContent = text;
}

// ---- synthesized audio ----------------------------------------------------

const audio = {
  ctx: null, engine: null, engineGain: null, windGain: null, unlocked: false,
  start() {
    if (this.ctx || game.muted || !this.unlocked) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 62;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      osc.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
      osc.start();
      this.engine = osc;
      const len = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 900;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      noise.connect(band).connect(this.windGain).connect(this.ctx.destination);
      noise.start();
    } catch { this.ctx = null; }
  },
  update() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engine.frequency.setTargetAtTime(52 + plane.throttle * 96 + plane.speed * 0.35, t, 0.08);
    this.engineGain.gain.setTargetAtTime(game.muted ? 0 : 0.015 + plane.throttle * 0.05, t, 0.1);
    this.windGain.gain.setTargetAtTime(game.muted ? 0 : clamp(plane.speed / 900, 0, 0.09), t, 0.15);
  },
  beep(freq = 880, dur = 0.12, type = 'sine', gain = 0.08) {
    if (!this.ctx || game.muted) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  },
  chord() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.beep(f, 0.34, 'triangle', 0.09), i * 110)); },
};

// ---- mission setup --------------------------------------------------------

function buildRings(m) {
  const list = [];
  const n = m.rings;
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / (n + 1);
    list.push({
      x: Math.sin(t * Math.PI * 1.15) * 420 + m.target.x * t * t,
      y: 150 + Math.sin(t * Math.PI) * 190 + t * (m.target.alt - 150),
      z: 240 - t * (240 - m.target.z) * 0.92,
      r: 44 - i * 1.6,
      done: false,
    });
  }
  return list;
}

function startMission(idx, shotPreset = null) {
  game.missionIdx = idx;
  mission = MISSIONS[idx];
  aircraft = AIRCRAFT[game.aircraftIdx];
  weather = mission.weather;
  biome = mission.biome;
  rings = mission.mode === 'race' ? buildRings(mission) : [];
  activeRing = 0;
  phase = 'outbound';
  missionClock = 0;
  particles = [];
  fireOut = false;
  dropCooldown = 0;
  Object.assign(plane, {
    x: 0, y: RUNWAY.elev + 2.4, z: 360, heading: 0, pitch: 0, roll: 0,
    speed: 0, vs: 0, throttle: 0, gear: 1, gearTarget: 1, flaps: 0,
    camera: 'chase', airborne: false, crashed: false,
  });
  game.screen = 'fly';
  game.result = null;
  if (shotPreset) applyShot(shotPreset);
  else say(`${mission.title} — ${mission.verb}. Throttle up (SHIFT) and rotate at 65 kt.`, 5);
  audio.start();
}

function applyShot(name) {
  game.shot = name;
  const presets = {
    approach: {
      mission: 12, aircraft: 0, weather: WEATHERS[0],
      plane: { x: 16, y: 104, z: 772, heading: -0.025, pitch: -0.075, roll: 0.1, speed: 46, vs: -3.1, throttle: 0.42, gear: 1, gearTarget: 1, flaps: 0.6, camera: 'chase' },
    },
    cockpit: {
      mission: 12, aircraft: 0, weather: WEATHERS[1],
      plane: { x: 5, y: 94, z: 712, heading: -0.01, pitch: -0.065, roll: 0.03, speed: 44, vs: -2.8, throttle: 0.38, gear: 1, gearTarget: 1, flaps: 0.6, camera: 'cockpit' },
    },
    fire: {
      mission: 1, aircraft: 1, weather: WEATHERS[9],
      plane: { x: -238, y: 448, z: -1428, heading: -0.72, pitch: 0.03, roll: -0.42, speed: 53, vs: 2.4, throttle: 0.78, gear: 0, gearTarget: 0, flaps: 0, camera: 'chase' },
    },
    race: {
      mission: 18, aircraft: 2, weather: WEATHERS[2],
      plane: { x: 505, y: 205, z: 575, heading: 0.24, pitch: 0.045, roll: 0.46, speed: 79, vs: 3.6, throttle: 0.96, gear: 0, gearTarget: 0, flaps: 0, camera: 'chase' },
    },
  };
  const p = presets[name] || presets.approach;
  mission = MISSIONS[p.mission];
  game.missionIdx = p.mission;
  game.aircraftIdx = p.aircraft;
  aircraft = AIRCRAFT[p.aircraft];
  weather = p.weather;
  biome = mission.biome;
  Object.assign(plane, p.plane, { airborne: true, crashed: false });
  if (name === 'race') {
    rings = [
      { x: 585, y: 228, z: 305, r: 47, done: false },
      { x: 690, y: 262, z: -60, r: 44, done: false },
      { x: 770, y: 236, z: -450, r: 42, done: false },
      { x: 730, y: 290, z: -840, r: 40, done: false },
    ];
    activeRing = 0;
  } else if (name === 'fire') {
    rings = [];
    seedFireParticles(340);
  } else {
    rings = [];
    phase = 'return'; // final approach: the runway itself is the objective
  }
  missionClock = name === 'race' ? 38.4 : 74;
  game.message = '';
  game.messageUntil = 0;
}

function seedFireParticles(count) {
  for (let i = 0; i < count; i++) {
    const f = FIRE_FRONT[i % FIRE_FRONT.length];
    const kind = i % 3 === 0 ? 'smoke' : 'flame';
    particles.push({
      x: f.x + (Math.random() - 0.5) * 46,
      y: f.h + Math.random() * (kind === 'smoke' ? 150 : 42),
      z: f.z + (Math.random() - 0.5) * 46,
      vx: 4 + Math.random() * 5, vy: kind === 'smoke' ? 13 : 9, vz: -2,
      life: 1 + Math.random() * 3, max: 4, size: kind === 'smoke' ? 26 : 8,
      kind, tone: Math.random(),
    });
  }
}

function finishMission(success, headline, detail, grade = null) {
  if (game.screen === 'debrief') return;
  const timeBonus = success ? Math.max(0, Math.round((mission.par - missionClock) * 2)) : 0;
  const earned = success ? mission.reward + timeBonus : Math.round(mission.reward * 0.12);
  progress.credits += earned;
  if (success) progress.done.add(mission.id);
  if (grade && (progress.bestGrade === '—' || grade < progress.bestGrade)) progress.bestGrade = grade;
  saveProgress();
  game.result = { success, headline, detail, grade, earned, time: missionClock };
  game.screen = 'debrief';
  if (success) audio.chord(); else audio.beep(196, 0.5, 'triangle', 0.1);
}

// ---- flight model + objectives -------------------------------------------

function objectiveTarget() {
  if (mission.mode === 'race') return rings[activeRing] ? { ...rings[activeRing], alt: rings[activeRing].y } : null;
  if (phase === 'return') return { x: RUNWAY.x, z: -40, alt: RUNWAY.elev };
  if (mission.mode === 'fire') return { x: -850, z: -1930, alt: 430 }; // the fire front itself
  return mission.target;
}

function dropPayload() {
  if (dropCooldown > 0 || !plane.airborne) return;
  dropCooldown = 1.2;
  const kind = mission.mode === 'fire' ? 'spray' : 'spark';
  for (let i = 0; i < 90; i++) {
    particles.push({
      x: plane.x + (Math.random() - 0.5) * 8, y: plane.y - 3, z: plane.z + (Math.random() - 0.5) * 8,
      vx: (Math.random() - 0.5) * 7, vy: -7 - Math.random() * 8, vz: (Math.random() - 0.5) * 7,
      life: 1.6 + Math.random(), max: 2.4, size: 4.5, kind, tone: Math.random(),
    });
  }
  audio.beep(660, 0.16, 'sine', 0.07);
  const t = mission.target;
  const dist = Math.hypot(plane.x - t.x, plane.z - t.z);
  if ((mission.mode === 'rescue' || mission.mode === 'fire') && phase === 'outbound') {
    if (dist < 230) {
      if (mission.mode === 'fire') fireOut = true;
      phase = 'return';
      say(mission.mode === 'fire'
        ? 'Direct hit — the fire front collapses in steam. Return and land on runway 36.'
        : 'Supplies away, beacon crew waving. Return and land on runway 36.', 5);
      audio.chord();
    } else {
      say(`Drop missed by ${Math.round(dist)} m — circle back over the gold ring.`, 3.5);
    }
  }
}

function gradeLanding() {
  const centre = Math.abs(plane.x - RUNWAY.x);
  const sink = Math.abs(plane.vs);
  if (sink < 1.6 && centre < 9) return 'S';
  if (sink < 2.6 && centre < 16) return 'A';
  if (sink < 4 && centre < 24) return 'B';
  return 'C';
}

function updateFlight(dt) {
  missionClock += dt;
  dropCooldown = Math.max(0, dropCooldown - dt);
  const topMs = aircraft.topSpeed / 1.94;
  const stallMs = aircraft.stall / 1.94 * (1 - plane.flaps * 0.22);

  // Controls: keys, mouse-drag stick and touch stick all feed one vector.
  let pitchIn = 0, rollIn = 0;
  if (keys.has('arrowup')) pitchIn -= 1;
  if (keys.has('arrowdown')) pitchIn += 1;
  if (keys.has('a') || keys.has('arrowleft')) rollIn -= 1;
  if (keys.has('d') || keys.has('arrowright')) rollIn += 1;
  if (touchStick) { pitchIn += touchStick.y; rollIn += touchStick.x; }
  if (mouseStick) { pitchIn += mouseStick.y; rollIn += mouseStick.x; }
  if (keys.has('shift')) plane.throttle = clamp(plane.throttle + dt * 0.55, 0, 1);
  if (keys.has('control')) plane.throttle = clamp(plane.throttle - dt * 0.65, 0, 1);
  if (touchThrottle !== null) plane.throttle = touchThrottle;

  const authority = clamp(plane.speed / 34, 0.25, 1.15) * aircraft.agility;
  plane.roll += (clamp(rollIn, -1, 1) * 0.92 - plane.roll) * Math.min(1, dt * 3.4 * authority);
  if (!rollIn) plane.roll *= Math.pow(0.45, dt);
  // Pitch is a trim rate: tap to set a climb/descent attitude and it holds,
  // easing only very gently back toward level hands-off.
  plane.pitch = clamp(plane.pitch + clamp(pitchIn, -1, 1) * 0.5 * authority * dt, -0.46, 0.46);
  if (!pitchIn) plane.pitch *= Math.pow(0.965, dt);
  plane.heading += Math.sin(plane.roll) * 0.52 * authority * dt * clamp(plane.speed / 46, 0.4, 1.3);
  if (keys.has('q')) plane.heading -= 0.24 * dt;
  if (keys.has('e')) plane.heading += 0.24 * dt;

  // Weather: gusts shove the nose, turbulence rattles the airframe.
  const gust = Math.sin(game.time * 1.7) * weather.gust;
  plane.roll += Math.sin(game.time * 7.3) * weather.turb * 0.0016;
  plane.pitch += Math.sin(game.time * 6.1 + 2) * weather.turb * 0.0012;

  // Energy: thrust, drag (gear/flaps/turn), gravity along the flight path.
  const drag = 0.011 * plane.speed + plane.gear * 1.5 + plane.flaps * 2.1 + Math.abs(Math.sin(plane.roll)) * 1.8;
  plane.speed += (plane.throttle * (topMs * 0.16 + 6) - drag - Math.sin(plane.pitch) * 9.4) * dt;
  plane.speed = clamp(plane.speed, 0, topMs * 1.18);

  const ground = terrainHeight(plane.x, plane.z);
  const liftOk = plane.speed > stallMs;
  let vy = Math.sin(plane.pitch) * plane.speed * (liftOk ? 0.92 : 0.25);
  if (!liftOk && plane.airborne) vy -= (stallMs - plane.speed) * 0.55;
  vy += aircraft.climb * plane.throttle * 0.14 * clamp(plane.speed / 44, 0, 1);
  plane.vs += (vy - plane.vs) * Math.min(1, dt * 2.2);

  const windX = weather.wind * 0.32 + gust;
  plane.x += (Math.sin(plane.heading) * plane.speed + windX * 0.4) * dt;
  plane.z += (-Math.cos(plane.heading) * plane.speed) * dt;
  plane.y += plane.vs * dt;
  plane.gear += clamp(plane.gearTarget - plane.gear, -dt * 0.55, dt * 0.55);
  plane.y = Math.min(plane.y, 1150);

  // Ground contact: takeoff, landing grade, or a very bad day.
  const floor = ground + 2.4;
  if (plane.y <= floor) {
    const onRunway = Math.abs(plane.x - RUNWAY.x) < RUNWAY.halfWidth
      && plane.z < RUNWAY.zSouth && plane.z > RUNWAY.zNorth;
    if (!plane.airborne) {
      plane.y = floor;
      plane.vs = Math.max(plane.vs, 0);
      if (plane.speed > stallMs * 1.12 && plane.pitch > 0.05) {
        plane.airborne = true;
        say('Airborne. Gear up (G), climb to the gold ring.', 3.4);
        audio.beep(740, 0.14);
      } else if (plane.z < RUNWAY.zNorth - 30 && plane.speed > 24) {
        finishMission(false, 'Ran out of runway', 'Rotate earlier — full throttle, gentle pull at 65 kt.');
      }
    } else if (onRunway && plane.gear > 0.85) {
      const grade = gradeLanding();
      if (phase === 'return' || mission.mode === 'cargo' || mission.mode === 'night') {
        finishMission(true, `Touchdown — grade ${grade}`,
          `${mission.title} complete in ${Math.round(missionClock)} s (par ${mission.par} s). Sink ${Math.abs(Math.round(plane.vs * 197))} fpm, ${Math.round(Math.abs(plane.x))} m off centreline.`,
          grade);
      } else {
        plane.airborne = false;
        plane.y = floor;
        plane.vs = 0;
        say('Back on the strip — but the objective is still out there. Take off again.', 4);
      }
    } else if (plane.vs < -7.5 || plane.speed > 62 || plane.gear < 0.5) {
      plane.crashed = true;
      for (let i = 0; i < 130; i++) {
        particles.push({
          x: plane.x, y: plane.y + 2, z: plane.z,
          vx: (Math.random() - 0.5) * 30, vy: Math.random() * 22, vz: (Math.random() - 0.5) * 30,
          life: 1 + Math.random() * 2, max: 3, size: 5,
          kind: i % 3 ? 'flame' : 'smoke', tone: Math.random(),
        });
      }
      finishMission(false, 'Airframe bent', onRunway
        ? 'Gear was not down and locked. G before the threshold, every time.'
        : 'That was terrain, not a runway. The gold ring marks the way home.');
    } else {
      plane.airborne = false;
      plane.y = floor;
      plane.vs = 0;
      say('Rough-field landing. Throttle up and climb away if you can.', 4);
    }
  } else if (plane.y > floor + 6) {
    plane.airborne = true;
  }

  // Objectives.
  if (mission.mode === 'race' && rings[activeRing]) {
    const r = rings[activeRing];
    if (Math.hypot(plane.x - r.x, plane.y - r.y, plane.z - r.z) < r.r + 14) {
      r.done = true;
      activeRing++;
      audio.beep(880 + activeRing * 60, 0.14);
      if (activeRing >= rings.length) {
        phase = 'return';
        say('All rings threaded. Bring her home to runway 36 for the grade.', 4.5);
      } else {
        say(`Ring ${activeRing} of ${rings.length} — next gate lit gold.`, 2.4);
      }
    }
  }
  if ((mission.mode === 'cargo' || mission.mode === 'night') && phase === 'outbound') {
    const t = mission.target;
    if (Math.hypot(plane.x - t.x, plane.z - t.z) < 240 && Math.abs(plane.y - t.alt) < 190) {
      phase = 'return';
      say(mission.mode === 'cargo'
        ? 'Crate checked in at the beacon. Return and land on runway 36.'
        : 'Beacon overflown. Now the lit approach — land on runway 36.', 4.5);
      audio.beep(990, 0.16);
    }
  }
  if (missionClock > mission.par * 3.2) {
    finishMission(false, 'Out of daylight', 'The mission window closed. Shorter lines, earlier turns.');
  }
}

function updateParticles(dt) {
  // Volcano smoke + fire-front flames keep breathing in every scene.
  const fireScene = !fireOut && (mission.mode === 'fire' || game.shot === 'fire');
  if (Math.random() < 0.75) {
    particles.push({
      x: -1050 + (Math.random() - 0.5) * 90, y: terrainHeight(-1050, -2250) + 30,
      z: -2250 + (Math.random() - 0.5) * 90,
      vx: 6, vy: 17 + Math.random() * 8, vz: -3,
      life: 5 + Math.random() * 3, max: 8, size: 20, kind: 'smoke', tone: Math.random(),
    });
  }
  if (fireScene) {
    for (let i = 0; i < 3; i++) {
      const f = FIRE_FRONT[Math.floor(Math.random() * FIRE_FRONT.length)];
      particles.push({
        x: f.x + (Math.random() - 0.5) * 34, y: f.h + 6, z: f.z + (Math.random() - 0.5) * 34,
        vx: 5, vy: 11 + Math.random() * 7, vz: -2,
        life: 1.4 + Math.random() * 1.6, max: 3, size: 6.5,
        kind: Math.random() < 0.42 ? 'smoke' : 'flame', tone: Math.random(),
      });
    }
  }
  // Contrail wisps at speed + exhaust puffs at full throttle.
  if (plane.airborne && plane.speed > 52 && Math.random() < 0.55) {
    const side = Math.random() < 0.5 ? -1 : 1;
    particles.push({
      x: plane.x - Math.sin(plane.heading) * 7 + Math.cos(plane.heading) * side * 4.6,
      y: plane.y - 0.4,
      z: plane.z + Math.cos(plane.heading) * 7 + Math.sin(plane.heading) * side * 4.6,
      vx: 0, vy: -0.6, vz: 0, life: 0.9, max: 0.9, size: 0.34, kind: 'spray', tone: 1,
    });
  }
  for (const pt of particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.z += pt.vz * dt;
    if (pt.kind === 'spray' || pt.kind === 'spark') pt.vy -= 6.5 * dt;
  }
  particles = particles.filter((pt) => pt.life > 0).slice(-900);
}

// ---- HUD + screens --------------------------------------------------------

let mouseStick = null;

function panel(x, y, w, h, alpha = 0.58) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fillStyle = `rgba(8,14,24,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,200,235,0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function text(str, x, y, size, color = '#ffffff', weight = 700, align = 'left') {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function headingDeg() {
  return ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
}

function drawHud() {
  const kt = Math.round(plane.speed * 1.94);
  const ft = Math.round(plane.y * 3.28);
  const fpm = Math.round(plane.vs * 197);
  const hdg = Math.round(headingDeg());

  // Mission card, top-left: objective + catalogue counts, clear of the rest.
  panel(16, 14, 398, 92);
  text('EMBER PEAK RESCUE', 30, 38, 15, '#ffd23f', 900);
  text(mission.title, 30, 60, 17, '#ffffff', 800);
  const t = objectiveTarget();
  const distTxt = t ? `${Math.round(Math.hypot(plane.x - t.x, plane.z - t.z))} m to ${phase === 'return' ? 'runway 36' : 'objective'}` : '';
  text(`${mission.modeName} · ${weather.name} · ${distTxt}`, 30, 80, 13, '#bfe0f2', 600);
  text(countsLine(), 30, 98, 12.5, '#8fd8c8', 700);

  // Heading tape, top-centre.
  const tapeW = Math.min(380, W * 0.32);
  const tx = (W - tapeW) / 2;
  panel(tx, 14, tapeW, 46);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(tx + 4, 16, tapeW - 8, 42, 10); ctx.clip();
  const firstTick = Math.ceil((hdg - 62) / 10) * 10;
  for (let tick = firstTick; tick <= hdg + 62; tick += 10) {
    const deg = ((tick % 360) + 360) % 360;
    const x = W / 2 + (tick - hdg) * (tapeW / 130);
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? '#ffffff' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x, 20);
    ctx.lineTo(x, major ? 34 : 29);
    ctx.stroke();
    if (major) {
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10).padStart(2, '0');
      text(label, x, 52, 14, deg === 0 ? '#ffd23f' : '#dceef8', 800, 'center');
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, 12); ctx.lineTo(W / 2 + 8, 12); ctx.lineTo(W / 2, 24);
  ctx.closePath(); ctx.fill();
  panel(W / 2 - 44, 62, 88, 34, 0.72);
  text(`HDG ${String(hdg).padStart(3, '0')}°`, W / 2, 85, 17, '#ffffff', 900, 'center');

  if (plane.camera !== 'cockpit') {
    // Airspeed tape, left.
    panel(16, H * 0.34, 104, 168);
    text('SPEED', 68, H * 0.34 + 24, 12, '#8fc3dd', 800, 'center');
    text(String(kt), 68, H * 0.34 + 66, 38, '#ffffff', 900, 'center');
    text('KT', 68, H * 0.34 + 88, 13, '#8fc3dd', 800, 'center');
    const stallKt = Math.round(aircraft.stall * (1 - plane.flaps * 0.22));
    text(`STALL ${stallKt}`, 68, H * 0.34 + 116, 12.5, kt < stallKt + 12 ? '#ff7a6b' : '#9fd8b4', 800, 'center');
    text(aircraft.name, 68, H * 0.34 + 142, 12, '#dceef8', 700, 'center');
    // Altitude + vertical speed, right.
    panel(W - 136, H * 0.34, 120, 168);
    text('ALTITUDE', W - 76, H * 0.34 + 24, 12, '#8fc3dd', 800, 'center');
    text(ft.toLocaleString('en-US'), W - 76, H * 0.34 + 66, 34, '#ffffff', 900, 'center');
    text('FT', W - 76, H * 0.34 + 88, 13, '#8fc3dd', 800, 'center');
    const vsCol = fpm > 60 ? '#57e389' : fpm < -60 ? '#ffb347' : '#dceef8';
    text(`${fpm > 0 ? '+' : ''}${fpm}`, W - 76, H * 0.34 + 122, 21, vsCol, 900, 'center');
    text('FT / MIN', W - 76, H * 0.34 + 142, 12, '#8fc3dd', 800, 'center');
  }

  // Throttle / configuration, bottom-left (the cockpit panel shows these
  // on its own gauges and lamps, so the HUD copies stand down there).
  if (plane.camera !== 'cockpit') {
  panel(16, H - 104, 196, 88);
  text('THROTTLE', 30, H - 78, 12, '#8fc3dd', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(30, H - 68, 150, 13, 6); ctx.fill();
  ctx.fillStyle = plane.throttle > 0.88 ? '#ff7a1e' : '#ffd23f';
  ctx.beginPath(); ctx.roundRect(30, H - 68, 150 * plane.throttle, 13, 6); ctx.fill();
  text(`${Math.round(plane.throttle * 100)}%`, 188, H - 57, 13, '#ffffff', 800, 'right');
  text(`GEAR ${plane.gear > 0.9 ? 'DOWN' : plane.gear < 0.1 ? 'UP' : '···'}`, 30, H - 34, 13, plane.gear > 0.9 ? '#57e389' : '#ffb347', 800);
  text(`FLAP ${Math.round(plane.flaps * 100)}%`, 118, H - 34, 13, '#dceef8', 800);
  text(`${Math.floor(missionClock / 60)}:${String(Math.floor(missionClock % 60)).padStart(2, '0')} / par ${mission.par}s`, 30, H - 14, 12, '#8fc3dd', 700);
  }

  if (plane.camera !== 'cockpit') drawMinimap();
  drawTouchControls();

  if (game.message && game.time < game.messageUntil) {
    const w = Math.min(W * 0.72, 760);
    panel((W - w) / 2, H - 66, w, 42, 0.72);
    text(game.message, W / 2, H - 39, 16, '#ffffff', 700, 'center');
  } else if (!game.shot) {
    text('SHIFT/CTRL throttle · arrows pitch · A/D bank · SPACE drop · G gear · F flaps · C camera · P pause · H help',
      W / 2, H - 14, 12.5, 'rgba(230,242,250,0.85)', 600, 'center');
  }
}

function drawMinimap() {
  const size = 148;
  const x = W - size - 16, y = H - size - 16;
  panel(x, y, size, size, 0.62);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 10); ctx.clip();
  ctx.fillStyle = 'rgba(74,116,62,0.85)';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = 'rgba(90,84,80,0.9)';
  ctx.beginPath(); ctx.arc(x + size * 0.31, y + size * 0.1, size * 0.17, 0, Math.PI * 2); ctx.fill();
  const toMap = (wx, wz) => [
    x + size / 2 + (wx / 3450) * size * 0.92,
    y + size / 2 + (wz / 3450) * size * 0.92,
  ];
  // Coast + volcano + runway glyphs.
  ctx.fillStyle = 'rgba(63,143,196,0.55)';
  ctx.beginPath();
  ctx.moveTo(...toMap(680, -2600));
  ctx.lineTo(x + size - 6, y + 6);
  ctx.lineTo(x + size - 6, y + size - 6);
  ctx.lineTo(...toMap(760, 1800));
  ctx.closePath(); ctx.fill();
  const [vx, vy] = toMap(-1050, -2250);
  ctx.fillStyle = '#ff7a1e';
  ctx.beginPath(); ctx.arc(vx, vy, 5, 0, Math.PI * 2); ctx.fill();
  const [rx0, ry0] = toMap(0, RUNWAY.zSouth);
  const [rx1, ry1] = toMap(0, RUNWAY.zNorth);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(rx0, ry0); ctx.lineTo(rx1, ry1); ctx.stroke();
  const t = objectiveTarget();
  if (t) {
    const [ox, oy] = toMap(t.x, t.z);
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(ox, oy, 7 + Math.sin(game.time * 4) * 1.6, 0, Math.PI * 2); ctx.stroke();
  }
  const [px, py] = toMap(plane.x, plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  text('RWY 36', x + size / 2 - 8, y + size - 10, 10.5, '#ffffff', 800, 'center');
  text('N', x + size - 16, y + 20, 13, '#ffffff', 900, 'center');
  ctx.restore();
}

function button(x, y, w, h, label, action, accent = false) {
  hitboxes.push({ x, y, w, h, action });
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fillStyle = accent ? '#e8442e' : 'rgba(16,28,44,0.88)';
  ctx.fill();
  ctx.strokeStyle = accent ? '#ffd23f' : 'rgba(140,200,235,0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 6, 16, '#ffffff', 800, 'center');
}

function drawBoard() {
  hitboxes.length = 0;
  const pw = Math.min(600, W * 0.52);
  panel(24, 24, pw, H - 48, 0.78);
  text('EMBER PEAK RESCUE', 48, 74, 36, '#ffd23f', 900);
  text('Volcano · coast · harbour city — rescue, fire-drop and ring-race flying', 48, 100, 15, '#bfe0f2', 600);
  text(countsLine(), 48, 124, 14, '#8fd8c8', 800);
  text(`Credits ${progress.credits} · missions done ${progress.done.size}/40 · best landing ${progress.bestGrade}`, 48, 148, 14, '#ffffff', 700);

  const listY = 168;
  const rowH = 34;
  const visible = Math.floor((H - 420) / rowH);
  game.boardScroll = clamp(game.boardScroll, 0, Math.max(0, MISSIONS.length - visible));
  for (let i = 0; i < visible; i++) {
    const idx = game.boardScroll + i;
    const m = MISSIONS[idx];
    const y = listY + i * rowH;
    const selected = idx === game.missionIdx;
    hitboxes.push({ x: 40, y: y - 22, w: pw - 32, h: rowH - 3, action: () => { game.missionIdx = idx; } });
    if (selected) {
      ctx.beginPath(); ctx.roundRect(40, y - 22, pw - 32, rowH - 3, 8);
      ctx.fillStyle = 'rgba(232,68,46,0.85)'; ctx.fill();
    }
    const done = progress.done.has(m.id) ? '✓ ' : '';
    text(`${done}${idx + 1}. ${m.title}`, 54, y, 15.5, '#ffffff', selected ? 900 : 650);
    text(`${m.weather.name} · ${m.reward} cr`, pw - 6, y, 13, selected ? '#ffe9a8' : '#8fc3dd', 700, 'right');
  }
  text('Up/Down choose mission · Left/Right choose aircraft · ENTER fly', 48, listY + visible * rowH + 8, 13, '#8fc3dd', 700);

  const ay = H - 196;
  const ac = AIRCRAFT[game.aircraftIdx];
  panel(40, ay, pw - 32, 86, 0.65);
  text(`◀  ${ac.name}  ▶`, 56, ay + 32, 21, '#ffffff', 900);
  const owned = progress.owned.has(ac.id);
  text(`${ac.role} · top ${ac.topSpeed} kt · stall ${ac.stall} kt · ${owned ? 'in your hangar' : `${ac.price} credits to unlock`}`,
    56, ay + 58, 14, owned ? '#9fd8b4' : '#ffb347', 700);
  ctx.fillStyle = ac.paint;
  ctx.beginPath(); ctx.roundRect(pw - 118, ay + 16, 62, 26, 7); ctx.fill();
  ctx.fillStyle = ac.accent;
  ctx.fillRect(pw - 118, ay + 32, 62, 6);

  const label = progress.owned.has(ac.id) ? 'FLY THIS MISSION' : `UNLOCK FOR ${ac.price} CR`;
  button(40, H - 96, pw - 32, 52, label, () => confirmBoard(), true);
}

function confirmBoard() {
  const ac = AIRCRAFT[game.aircraftIdx];
  if (!progress.owned.has(ac.id)) {
    if (progress.credits >= ac.price) {
      progress.credits -= ac.price;
      progress.owned.add(ac.id);
      saveProgress();
      audio.start();
      audio.chord();
    } else {
      say('Not enough credits yet — fly a few missions first.', 3);
      return;
    }
  }
  startMission(game.missionIdx);
}

function drawDebrief() {
  hitboxes.length = 0;
  const r = game.result;
  const w = Math.min(620, W * 0.8);
  const x = (W - w) / 2, y = H * 0.2;
  panel(x, y, w, 330, 0.86);
  text(r.success ? 'MISSION COMPLETE' : 'MISSION FAILED', W / 2, y + 58, 34, r.success ? '#57e389' : '#ff7a6b', 900, 'center');
  text(r.headline, W / 2, y + 98, 22, '#ffffff', 800, 'center');
  // Wrapped detail.
  const words = r.detail.split(' ');
  let line = '', ly = y + 134;
  for (const word of words) {
    if ((line + word).length > 62) { text(line, W / 2, ly, 16, '#bfe0f2', 600, 'center'); ly += 24; line = ''; }
    line += `${word} `;
  }
  if (line) text(line, W / 2, ly, 16, '#bfe0f2', 600, 'center');
  text(`+${r.earned} credits · balance ${progress.credits} · campaign ${progress.done.size}/40 missions`,
    W / 2, y + 216, 16, '#ffd23f', 800, 'center');
  if (progress.done.size >= 40) {
    text('CAMPAIGN WON — Ember Peak is safe, every beacon answered.', W / 2, y + 246, 17, '#57e389', 900, 'center');
  } else if (progress.done.size >= 20) {
    text('Half the board cleared — the volcano is watching you back.', W / 2, y + 246, 15, '#8fd8c8', 700, 'center');
  }
  button(x + 40, y + 262, w / 2 - 56, 48, 'FLY AGAIN', () => startMission(game.missionIdx), true);
  button(x + w / 2 + 16, y + 262, w / 2 - 56, 48, 'MISSION BOARD', () => { game.screen = 'board'; });
}

function drawHelp() {
  hitboxes.length = 0;
  const w = Math.min(640, W * 0.86);
  const x = (W - w) / 2, y = H * 0.12;
  panel(x, y, w, H * 0.72, 0.88);
  text('HOW TO FLY', W / 2, y + 52, 30, '#ffd23f', 900, 'center');
  const lines = [
    'SHIFT / CTRL — throttle up / down        Mouse wheel — throttle',
    '↑ / ↓ — nose down / pull up (climb)       Drag mouse — stick',
    'A / D or ← / → — bank left / right        Q / E — rudder',
    'SPACE — drop supplies / water             G — landing gear',
    'F — flaps cycle                           C — chase / cockpit / orbit camera',
    'P or ESC — pause                          M — mute',
    '',
    'Take off north on runway 36, fly to the gold ring, do the job,',
    'then return and land. Slow + centred + gentle sink = grade S.',
    'Touch: left thumbstick steers, right slider is the throttle.',
  ];
  lines.forEach((l, i) => text(l, x + 44, y + 100 + i * 32, 16.5, '#e6f2fa', 600));
  button(W / 2 - 110, y + H * 0.72 - 72, 220, 48, 'BACK', () => { game.screen = game.result ? 'debrief' : 'fly'; }, true);
}

function drawTouchControls() {
  if (!('ontouchstart' in window)) return;
  ctx.beginPath(); ctx.arc(92, H - 190, 56, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,18,30,0.4)'; ctx.fill();
  ctx.strokeStyle = 'rgba(160,210,240,0.6)'; ctx.stroke();
  const sx = 92 + (touchStick ? touchStick.x * 34 : 0);
  const sy = H - 190 + (touchStick ? touchStick.y * 34 : 0);
  ctx.beginPath(); ctx.arc(sx, sy, 24, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,210,63,0.75)'; ctx.fill();
  ctx.fillStyle = 'rgba(10,18,30,0.4)';
  ctx.beginPath(); ctx.roundRect(W - 64, H - 330, 34, 170, 14); ctx.fill();
  ctx.fillStyle = '#ffd23f';
  const th = plane.throttle * 158;
  ctx.beginPath(); ctx.roundRect(W - 58, H - 166 - th, 22, th + 6, 9); ctx.fill();
}

// ---- input ----------------------------------------------------------------

window.addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) ev.preventDefault();
  keys.add(k === ' ' ? 'space' : k);
  audio.unlocked = true;
  audio.start();
  if (game.screen === 'board') {
    if (k === 'arrowdown') { game.missionIdx = Math.min(MISSIONS.length - 1, game.missionIdx + 1); game.boardScroll = Math.max(game.boardScroll, game.missionIdx - 6); }
    if (k === 'arrowup') { game.missionIdx = Math.max(0, game.missionIdx - 1); game.boardScroll = Math.min(game.boardScroll, game.missionIdx); }
    if (k === 'arrowright') game.aircraftIdx = (game.aircraftIdx + 1) % AIRCRAFT.length;
    if (k === 'arrowleft') game.aircraftIdx = (game.aircraftIdx + AIRCRAFT.length - 1) % AIRCRAFT.length;
    if (k === 'enter') confirmBoard();
    if (k === 'h') game.screen = 'help';
    return;
  }
  if (k === 'm') { game.muted = !game.muted; say(game.muted ? 'Sound off.' : 'Sound on.', 1.6); }
  if (game.screen === 'fly') {
    if (k === ' ') dropPayload();
    if (k === 'g') { plane.gearTarget = plane.gearTarget > 0.5 ? 0 : 1; audio.beep(520, 0.1); }
    if (k === 'f') { plane.flaps = plane.flaps >= 0.99 ? 0 : plane.flaps + 0.5; say(`Flaps ${Math.round(plane.flaps * 100)}%.`, 1.6); }
    if (k === 'c') {
      plane.camera = plane.camera === 'chase' ? 'cockpit' : plane.camera === 'cockpit' ? 'orbit' : 'chase';
      say(`${plane.camera} camera.`, 1.4);
    }
    if (k === 'p' || k === 'escape') game.screen = 'pause';
    if (k === 'h') game.screen = 'help';
  } else if (game.screen === 'pause' && (k === 'p' || k === 'escape' || k === 'enter')) {
    game.screen = 'fly';
  } else if (game.screen === 'debrief' && k === 'enter') {
    game.screen = 'board';
  } else if (game.screen === 'help' && (k === 'h' || k === 'escape')) {
    game.screen = 'fly';
  }
});
window.addEventListener('keyup', (ev) => {
  const k = ev.key.toLowerCase();
  keys.delete(k === ' ' ? 'space' : k);
});

let dragStart = null;
canvas.addEventListener('pointerdown', (ev) => {
  audio.unlocked = true;
  audio.start();
  const hit = hitboxes.find((b) => ev.clientX >= b.x && ev.clientX <= b.x + b.w && ev.clientY >= b.y && ev.clientY <= b.y + b.h);
  if (hit && game.screen !== 'fly') { hit.action(); return; }
  if (ev.pointerType === 'touch') {
    if (ev.clientX < W * 0.4 && ev.clientY > H * 0.45) touchStick = { x: 0, y: 0, id: ev.pointerId, ox: ev.clientX, oy: ev.clientY };
    else if (ev.clientX > W - 90) touchThrottle = clamp(1 - (ev.clientY - (H - 330)) / 170, 0, 1);
    return;
  }
  dragStart = { x: ev.clientX, y: ev.clientY };
  mouseStick = { x: 0, y: 0 };
});
canvas.addEventListener('pointermove', (ev) => {
  if (touchStick && ev.pointerId === touchStick.id) {
    touchStick.x = clamp((ev.clientX - touchStick.ox) / 70, -1, 1);
    touchStick.y = clamp((ev.clientY - touchStick.oy) / 70, -1, 1);
    return;
  }
  if (touchThrottle !== null && ev.pointerType === 'touch' && ev.clientX > W - 90) {
    touchThrottle = clamp(1 - (ev.clientY - (H - 330)) / 170, 0, 1);
    return;
  }
  if (dragStart) {
    mouseStick = {
      x: clamp((ev.clientX - dragStart.x) / 160, -1, 1),
      y: clamp((ev.clientY - dragStart.y) / 160, -1, 1),
    };
  }
});
const endPointer = (ev) => {
  if (touchStick && ev.pointerId === touchStick.id) touchStick = null;
  if (ev.pointerType === 'touch') touchThrottle = null;
  dragStart = null;
  mouseStick = null;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  if (game.screen === 'board') {
    game.boardScroll = clamp(game.boardScroll + Math.sign(ev.deltaY), 0, MISSIONS.length - 8);
  } else if (game.screen === 'fly') {
    plane.throttle = clamp(plane.throttle - Math.sign(ev.deltaY) * 0.07, 0, 1);
  }
}, { passive: false });

// ---- frame loop -----------------------------------------------------------

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
if (shotName) {
  startMission(12, shotName);
} else {
  // Board backdrop: the dawn approach scene, frozen behind the panel.
  startMission(12, 'approach');
  game.shot = null;
  game.missionIdx = 2;
  game.boardScroll = 0;
  game.screen = 'board';
  game.message = '';
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.time += dt;
  if (game.screen === 'fly' && !game.shot) updateFlight(dt);
  if (game.screen === 'fly' || game.screen === 'board' || game.screen === 'debrief') updateParticles(dt);
  audio.update();

  renderer.drawScene({
    plane, aircraft, weather, biome,
    time: game.time,
    camera: plane.camera,
    rings,
    activeRing,
    target: mission.mode === 'race' || phase === 'return' ? null : objectiveTarget(),
    fireActive: !fireOut && (mission.mode === 'fire' || game.shot === 'fire'),
    particles,
  });

  hitboxes.length = game.screen === 'fly' ? 0 : hitboxes.length;
  if (game.screen === 'board') drawBoard();
  else if (game.screen === 'debrief') { drawHud(); drawDebrief(); }
  else if (game.screen === 'help') drawHelp();
  else {
    drawHud();
    if (game.screen === 'pause') {
      panel(W / 2 - 190, H / 2 - 86, 380, 172, 0.85);
      text('PAUSED', W / 2, H / 2 - 26, 34, '#ffd23f', 900, 'center');
      text('P to resume · H for help', W / 2, H / 2 + 12, 16, '#ffffff', 700, 'center');
      button(W / 2 - 110, H / 2 + 32, 220, 44, 'MISSION BOARD', () => { game.screen = 'board'; });
    }
  }
}
requestAnimationFrame(frame);

// Small handle for automated play-testing in a real browser.
window.__ember = {
  game, plane, startMission, dropPayload,
  get mission() { return mission; },
  get phase() { return phase; },
  setPhase(v) { phase = v; },
  counts: countsLine(),
};
