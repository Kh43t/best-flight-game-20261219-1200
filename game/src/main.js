// Merapi Dawn Patrol — twelve rescue sorties over an erupting volcano.
// Fly water, medicine and people through ash, crosswind and storm,
// then bring the old SAR plane home and land her like you mean it.
import { ASH_ZONES, FEATS, HOME_FIELD, KIND_LABEL, REFITS, SORTIES } from "./data.js";
import { freshPlane, gradeLanding, stepFlight } from "./flight.js";
import { H, W, drawHud, drawWorld, panel, text } from "./render.js";
import { groundHeight, surveyRings, wrapAngle } from "./world.js";
import { DawnAudio } from "./audio.js";

const canvas = document.getElementById("sky");
const ctx = canvas.getContext("2d");
const audio = new DawnAudio();
const params = new URLSearchParams(location.search);

const save = loadSave();
const game = {
  screen: "title",
  sortieIndex: Math.min(save.sortie || 0, SORTIES.length - 1),
  completed: save.completed || 0,
  score: save.score || 0,
  points: save.points || 120,
  refits: save.refits || {},
  feats: new Set(save.feats || []),
  best: save.best || 0,
  plane: null,
  objective: null,
  rings: null,
  fire: null,
  phase: "target",
  timer: 0,
  message: "",
  messageUntil: 0,
  banner: "",
  assist: false,
  loaded: true,
  refillAt: 0,
  dropScore: 0,
  landing: null,
  debrief: null,
  newFeats: [],
  alarmAt: 0,
  time: 0,
};
const keys = new Set();
const held = new Set();
let dragSteer = null;

function loadSave() {
  try {
    return JSON.parse(localStorage.getItem("merapi-dawn-patrol") || "{}");
  } catch {
    return {};
  }
}

function persist() {
  try {
    localStorage.setItem("merapi-dawn-patrol", JSON.stringify({
      sortie: game.sortieIndex,
      completed: game.completed,
      score: game.score,
      points: game.points,
      refits: game.refits,
      feats: [...game.feats],
      best: game.best,
    }));
  } catch { /* private mode: fly anyway */ }
}

function sortie() {
  return SORTIES[game.sortieIndex];
}

function say(message, seconds = 4) {
  game.message = message;
  game.messageUntil = game.time + seconds;
}

function unlock(id) {
  if (game.feats.has(id)) return;
  game.feats.add(id);
  game.newFeats.push(FEATS.find((f) => f.id === id));
}

function titlePlane() {
  const plane = freshPlane(game.refits);
  plane.x = -900;
  plane.z = -500;
  plane.y = groundHeight(plane.x, plane.z) + 430;
  plane.heading = 0.42;
  plane.pitch = 0.05;
  plane.roll = -0.22;
  plane.speed = 58;
  plane.throttle = 0.72;
  plane.gear = false;
  plane.onGround = false;
  plane.fuel = plane.fuelMax * 0.82;
  return plane;
}

function startSortie(index = game.sortieIndex) {
  game.sortieIndex = index;
  const s = sortie();
  game.plane = freshPlane(game.refits);
  game.phase = "target";
  game.timer = 0;
  game.loaded = true;
  game.dropScore = 0;
  game.landing = null;
  game.debrief = null;
  game.newFeats = [];
  game.assist = false;
  game.rings = s.kind === "rings" ? surveyRings(s) : null;
  game.fire = s.kind === "water" ? { x: s.x, z: s.z, intensity: 1 } : null;
  game.objective = objectiveFor(s);
  game.screen = "fly";
  game.banner = `SORTIE ${index + 1} · ${s.name.toUpperCase()}`;
  say(s.brief, 7);
  audio.wake();
}

function objectiveFor(s) {
  if (s.kind === "water") {
    return { x: s.x, z: s.z, label: `FIRE AT ${s.place.toUpperCase()}`, hint: "SPACE drops water over the ring" };
  }
  if (s.kind === "cargo") {
    return { x: s.x, z: s.z, label: `DROP ZONE · ${s.place.toUpperCase()}`, hint: "SPACE releases the crate" };
  }
  if (s.kind === "evac") {
    return { x: s.x, z: s.z, label: `PICKUP PAD · ${s.place.toUpperCase()}`, hint: "land slow beside the ring, stop to load" };
  }
  const next = game.rings.find((r) => !r.taken);
  return next
    ? { x: next.x, z: next.z, y: next.y, label: "SURVEY RING", hint: "fly straight through the gold ring" }
    : homeObjective();
}

function homeObjective() {
  return {
    x: HOME_FIELD.x, z: HOME_FIELD.z,
    label: "RETURN · PAKEM STRIP",
    hint: "gear down, slow, land on the strip",
  };
}

function objectiveDone(bonusText) {
  game.phase = "home";
  game.objective = homeObjective();
  say(`${bonusText} Now bring her home to Pakem Strip.`, 6);
  audio.chime(true);
}

function doAction() {
  if (game.screen !== "fly" || game.phase !== "target") return;
  const s = sortie();
  const plane = game.plane;
  if (s.kind !== "water" && s.kind !== "cargo") {
    say(s.kind === "evac" ? "Land slow beside the pad and stop to load." : "Thread the gold ring.", 3);
    return;
  }
  if (!game.loaded) {
    say("Tank is refilling — hold on a few seconds.", 3);
    return;
  }
  game.loaded = false;
  game.refillAt = game.timer + 7;
  if (s.kind === "water") plane.spray = 1.6;
  const dist = Math.hypot(s.x - plane.x, s.z - plane.z);
  const agl = plane.y - groundHeight(plane.x, plane.z);
  const reach = (game.refits.scoop ? 215 : 175) + Math.max(0, agl - 160) * 0.22;
  if (dist <= reach && agl < 460) {
    const accuracy = Math.max(0, 1 - dist / reach);
    game.dropScore = Math.round(240 + accuracy * 420);
    if (dist < 40) unlock("deadeye");
    if (game.fire) game.fire.intensity = 0.12;
    audio.splash();
    objectiveDone(s.kind === "water"
      ? `Direct hit — the fire is drowned. +${game.dropScore}.`
      : `Crate away, dead in the ring. +${game.dropScore}.`);
  } else {
    audio.chime(false);
    say(dist > reach
      ? `Missed by ${Math.round(dist - reach)} m. Tank refills in 7 s — come round again.`
      : "Too high — the load scattered. Get below 460 m AGL.", 5);
  }
}

function finishSortie() {
  const s = sortie();
  const plane = game.plane;
  const landing = game.landing || { grade: "C", score: 50 };
  const timeBonus = Math.max(0, Math.round((s.par - game.timer) * 2));
  const fuelBonus = Math.round(plane.fuel * 1.6);
  const hullBonus = Math.round(plane.hull * 2.2);
  const earned = s.pay + landing.score * 2 + timeBonus;
  const gained = game.dropScore + landing.score * 6 + timeBonus + fuelBonus + hullBonus + 300;
  game.score += gained;
  game.points += earned;
  game.completed = Math.max(game.completed, game.sortieIndex + 1);
  unlock("first");
  if (landing.grade === "S") unlock("silk");
  if (s.zone === 3) unlock("storm");
  if (plane.fuel > plane.fuelMax * 0.5) unlock("frugal");
  if (plane.hull >= 99) unlock("untouched");
  if (game.sortieIndex === SORTIES.length - 1) unlock("dawn");
  game.best = Math.max(game.best, game.score);
  game.debrief = {
    title: s.name, gained, earned, timeBonus, fuelBonus, hullBonus,
    landing, time: game.timer, par: s.par,
    fuel: Math.round(plane.fuel), hull: Math.round(plane.hull),
  };
  game.screen = "debrief";
  persist();
  audio.chime(true);
}

function crash(reason) {
  game.debrief = { title: sortie().name, reason, time: game.timer };
  game.screen = "defeat";
  audio.thud(true);
  persist();
}

function readInput() {
  const input = {
    left: keys.has("arrowleft") || keys.has("a") || held.has("left"),
    right: keys.has("arrowright") || keys.has("d") || held.has("right"),
    climb: keys.has("arrowup") || held.has("climb"),
    sink: keys.has("arrowdown") || held.has("sink"),
    power: keys.has("w") || keys.has("shift") || held.has("power"),
    idle: keys.has("s") || keys.has("control") || held.has("idle"),
  };
  if (dragSteer) {
    if (dragSteer.dx < -24) input.left = true;
    if (dragSteer.dx > 24) input.right = true;
    if (dragSteer.dy < -24) input.climb = true;
    if (dragSteer.dy > 24) input.sink = true;
  }
  if (game.assist && game.objective && game.screen === "fly") {
    const plane = game.plane;
    const want = Math.atan2(game.objective.x - plane.x, game.objective.z - plane.z);
    const err = wrapAngle(want - plane.heading);
    if (err > 0.06) input.right = true;
    if (err < -0.06) input.left = true;
    const ground = groundHeight(plane.x, plane.z);
    const objDist = Math.hypot(game.objective.x - plane.x, game.objective.z - plane.z);
    const landingRun = (game.phase === "home" || sortie().kind === "evac") && objDist < 1500 && !plane.onGround;
    const agl = plane.y - ground;
    if (landingRun && objDist < 650 && Math.abs(err) > 1.9) {
      // overshot the strip: go around and come back lined up
      input.climb = plane.speed > 38;
      input.power = true;
    } else if (landingRun) {
      if (agl > 18) input.sink = true;
      else if (agl < 7 && plane.speed > 40) input.climb = true;
      if (plane.throttle > 0.34) input.idle = true;
      else if (plane.throttle < 0.24) input.power = true;
      plane.flaps = true;
    } else {
      const targetAlt = Math.max(ground + 240, (game.objective.y || 0));
      if (plane.y < targetAlt - 18 && plane.speed > 40) input.climb = true;
      if (plane.y > targetAlt + 42) input.sink = true;
      if (plane.onGround && game.phase === "target" && sortie().kind !== "evac") {
        input.power = true;
        if (plane.speed > 34) input.climb = true;
      } else if (plane.onGround && objDist < 260) {
        input.idle = true; // roll to a stop on the pad or strip
      } else if (plane.throttle < 0.72) {
        input.power = true;
      }
    }
    if (game.phase === "home") plane.gear = true;
  }
  return input;
}

function updateFly(dt) {
  const plane = game.plane;
  const s = sortie();
  game.timer += dt;
  if (!game.loaded && game.timer >= game.refillAt && game.phase === "target") {
    game.loaded = true;
    say(s.kind === "water" ? "Water tank full again." : "Spare crate rigged and ready.", 3);
  }
  const { touchdown, recovered } = stepFlight(plane, readInput(), s.zone, game.refits, dt, game.time);
  if (recovered) {
    unlock("stall");
    say("Stall recovered. Nice hands, pilot.", 3);
  }
  if (plane.stalled && game.time > game.alarmAt) {
    game.alarmAt = game.time + 0.9;
    audio.alarm();
  }
  if (touchdown) {
    const stripDist = Math.hypot(plane.x - HOME_FIELD.x, plane.z - HOME_FIELD.z);
    const padDist = Math.hypot(plane.x - s.x, plane.z - s.z);
    const nearStrip = stripDist < 430;
    const judged = gradeLanding(touchdown, nearStrip || (s.kind === "evac" && padDist < 220), game.refits);
    plane.hull = Math.max(0, plane.hull - judged.damage);
    audio.thud(judged.damage > 14);
    if (nearStrip) game.landing = judged;
    if (touchdown.sink > 15 || plane.hull <= 0) {
      crash(touchdown.sink > 15
        ? "She hit far too hard and the gear folded."
        : "The airframe gave up. The mountain keeps this one.");
      return;
    }
    if (judged.damage > 4) {
      say(`Hard arrival — hull ${Math.round(plane.hull)}%. ${judged.grade}-grade touchdown.`, 4);
    } else if (!plane.onGround) {
      say("Touchdown.", 2);
    }
  }
  if (plane.hull <= 0) {
    crash("Ash and damage finished the engine.");
    return;
  }
  // objective checks
  if (game.phase === "target" && s.kind === "rings") {
    const ring = game.rings.find((r) => !r.taken);
    if (ring && Math.hypot(ring.x - plane.x, ring.z - plane.z, ring.y - plane.y) < 95) {
      ring.taken = true;
      game.dropScore += 180;
      audio.chime(true);
      const left = game.rings.filter((r) => !r.taken).length;
      if (left === 0) objectiveDone("Survey complete — every ring threaded.");
      else {
        game.objective = objectiveFor(s);
        say(`Ring threaded. ${left} to go.`, 3);
      }
    }
  }
  if (game.phase === "target" && s.kind === "evac" && plane.onGround && plane.speed < 3) {
    const padDist = Math.hypot(plane.x - s.x, plane.z - s.z);
    if (padDist < 230) {
      game.dropScore = 380;
      objectiveDone("Family aboard, doors shut, hearts pounding.");
    }
  }
  if (game.phase === "home" && plane.onGround && plane.speed < 7) {
    const stripDist = Math.hypot(plane.x - HOME_FIELD.x, plane.z - HOME_FIELD.z);
    if (stripDist < 460) {
      finishSortie();
      return;
    }
  }
  if (plane.fuel <= 0 && plane.onGround && plane.speed < 2) {
    crash("Out of fuel, down in the fields. A tractor will come at dawn.");
  }
}

function refitOffers() {
  const start = game.sortieIndex % REFITS.length;
  return [0, 1, 2].map((i) => REFITS[(start + i * 2) % REFITS.length]);
}

function chooseRefit(choice) {
  if (choice >= 0) {
    const offer = refitOffers()[choice];
    if (game.refits[offer.id]) {
      say("Already fitted.", 2);
      return;
    }
    if (game.points < offer.cost) {
      say(`Not enough points — ${offer.name} costs ${offer.cost}.`, 3);
      return;
    }
    game.points -= offer.cost;
    game.refits[offer.id] = true;
  }
  if (game.sortieIndex >= SORTIES.length - 1) {
    game.screen = "victory";
  } else {
    game.sortieIndex += 1;
    game.screen = "board";
  }
  persist();
}

function resetCampaign() {
  game.sortieIndex = 0;
  game.completed = 0;
  game.score = 0;
  game.points = 120;
  game.refits = {};
  game.feats = new Set();
  persist();
  game.screen = "board";
}

// ---------- screens ----------
function drawTitle() {
  panel(ctx, 190, 86, 900, 300, "rgba(16,10,26,0.68)");
  text(ctx, "MERAPI", W / 2, 158, 92, "#ffd166", "center", 900);
  text(ctx, "DAWN PATROL", W / 2, 238, 76, "#ffffff", "center", 900);
  text(ctx, "12 rescue sorties · 4 ash zones · 6 refits · 8 feats", W / 2, 306, 25, "#7dffb0", "center");
  text(ctx, "Water-bomb the fires, lift families off the slopes,", W / 2, 344, 21, "#fff3d6", "center", 400);
  text(ctx, "and land her home through ash, crosswind and storm.", W / 2, 372, 21, "#fff3d6", "center", 400);
  panel(ctx, 390, 452, 500, 150, "rgba(16,10,26,0.78)");
  text(ctx, game.completed > 0 ? `ENTER — continue sortie ${Math.min(game.completed + 1, 12)} of 12` : "ENTER — open the mission board", W / 2, 492, 23, "#ffffff", "center");
  text(ctx, "H — how to fly        N — new campaign", W / 2, 532, 19, "#ffd9a0", "center");
  text(ctx, `best score ${game.best} · feats ${game.feats.size}/8 · M sound ${audio.muted ? "off" : "on"}`, W / 2, 568, 17, "#cbb8dd", "center");
}

function drawBoard() {
  panel(ctx, 120, 42, 1040, 636, "rgba(14,9,24,0.9)");
  text(ctx, "MISSION BOARD — PAKEM RELIEF STRIP", W / 2, 82, 31, "#ffd166", "center", 900);
  text(ctx, `score ${game.score} · refit points ${game.points} · feats ${game.feats.size}/8`, W / 2, 116, 18, "#cbb8dd", "center");
  SORTIES.forEach((s, i) => {
    const col = i < 6 ? 0 : 1;
    const row = i % 6;
    const x = 168 + col * 512;
    const y = 158 + row * 66;
    const state = i < game.completed ? "done" : i === game.sortieIndex ? "next" : "locked";
    panel(ctx, x, y, 472, 56,
      state === "next" ? "rgba(94,52,22,0.92)" : "rgba(34,26,50,0.85)");
    text(ctx, `${i + 1}. ${s.name}`, x + 16, y + 19, 19,
      state === "locked" ? "#8d7fa5" : "#ffffff", "left");
    text(ctx, `${KIND_LABEL[s.kind]} · ${s.place} · ${ASH_ZONES[s.zone].name}`,
      x + 16, y + 41, 14, state === "locked" ? "#6f6288" : "#ffd9a0", "left", 400);
    text(ctx, state === "done" ? "✓ FLOWN" : state === "next" ? "▶ FLY" : "—",
      x + 452, y + 28, 16, state === "done" ? "#7dffb0" : "#ffd166", "right");
  });
  const s = sortie();
  text(ctx, `Next: ${s.brief}`, W / 2, 586, 18, "#fff3d6", "center", 400);
  text(ctx, "ENTER — take off      H — how to fly      ESC — title", W / 2, 624, 20, "#ffffff", "center");
}

function drawHelp() {
  panel(ctx, 230, 58, 820, 604, "rgba(14,9,24,0.92)");
  text(ctx, "HOW TO FLY HER", W / 2, 104, 36, "#ffd166", "center", 900);
  const lines = [
    ["W / S", "throttle up / down — she needs speed to climb"],
    ["← → or A D", "bank to turn (mouse drag and touch also steer)"],
    ["↑ / ↓", "climb / sink — too slow and steep and she stalls"],
    ["SPACE", "drop water or the cargo crate over the green ring"],
    ["G", "landing gear up / down"],
    ["F", "flaps — slower, safer landings and pickups"],
    ["T", "approach assist — she steers, you manage power"],
    ["P / ESC", "pause        M — sound on / off"],
    ["", ""],
    ["", "Every sortie: do the job, then land back on Pakem Strip."],
    ["", "Evacuation: land slow beside the pad and stop to load."],
    ["", "Ash eats the hull, storms shake her, fuel is decisions."],
    ["", "Landing grades run S (silk) to D (tractor required)."],
  ];
  lines.forEach(([key, note], i) => {
    const y = 156 + i * 34;
    text(ctx, key, 470, y, 19, "#7dffb0", "right");
    text(ctx, note, 492, y, 19, "#fff3d6", "left", 400);
  });
  text(ctx, "ENTER / ESC — back", W / 2, 626, 20, "#ffffff", "center");
}

function drawPause() {
  panel(ctx, 440, 230, 400, 240, "rgba(14,9,24,0.92)");
  text(ctx, "PAUSED", W / 2, 292, 42, "#ffd166", "center", 900);
  text(ctx, "P / ESC — keep flying", W / 2, 356, 20, "#ffffff", "center");
  text(ctx, "Q — abandon sortie to the board", W / 2, 396, 18, "#ffd9a0", "center");
}

function drawDebrief() {
  const d = game.debrief;
  panel(ctx, 330, 92, 620, 520, "rgba(14,9,24,0.92)");
  text(ctx, "DEBRIEF", W / 2, 142, 40, "#ffd166", "center", 900);
  text(ctx, d.title, W / 2, 188, 24, "#ffffff", "center");
  ctx.beginPath();
  ctx.arc(W / 2, 268, 52, 0, Math.PI * 2);
  ctx.fillStyle = d.landing.grade === "S" ? "#2e7d4f" : "#8a5a22";
  ctx.fill();
  ctx.strokeStyle = "#ffd166";
  ctx.lineWidth = 4;
  ctx.stroke();
  text(ctx, d.landing.grade, W / 2, 270, 56, "#ffffff", "center", 900);
  text(ctx, `landing ${d.landing.score}/100`, W / 2, 338, 18, "#ffd9a0", "center");
  const rows = [
    ["Sortie time", `${Math.round(d.time)} s (par ${d.par} s)`, `+${d.timeBonus}`],
    ["Fuel remaining", `${d.fuel}`, `+${d.fuelBonus}`],
    ["Hull remaining", `${d.hull}%`, `+${d.hullBonus}`],
    ["Refit points earned", "", `+${d.earned}`],
    ["TOTAL SCORE GAINED", "", `+${d.gained}`],
  ];
  rows.forEach(([a, b, c], i) => {
    const y = 384 + i * 34;
    text(ctx, a, 410, y, 19, i === 4 ? "#7dffb0" : "#fff3d6", "left", i === 4 ? 900 : 400);
    text(ctx, b, 700, y, 17, "#cbb8dd", "center", 400);
    text(ctx, c, 872, y, 19, "#ffd166", "right");
  });
  if (game.newFeats.length) {
    text(ctx, `Feat unlocked: ${game.newFeats.map((f) => f.name).join(" · ")}`,
      W / 2, 566, 18, "#7dffb0", "center");
  }
  text(ctx, "ENTER — refit hangar", W / 2, 596, 20, "#ffffff", "center");
}

function drawRefit() {
  panel(ctx, 170, 110, 940, 470, "rgba(14,9,24,0.92)");
  text(ctx, "REFIT HANGAR", W / 2, 162, 38, "#ffd166", "center", 900);
  text(ctx, `points ${game.points} — choose one fitting before the next sortie`, W / 2, 204, 19, "#cbb8dd", "center");
  refitOffers().forEach((offer, i) => {
    const x = 216 + i * 296;
    const owned = game.refits[offer.id];
    panel(ctx, x, 244, 268, 210, owned ? "rgba(30,60,44,0.92)" : "rgba(44,32,64,0.95)");
    text(ctx, String(i + 1), x + 134, 282, 34, "#ffd166", "center", 900);
    text(ctx, offer.name, x + 134, 330, 21, "#ffffff", "center");
    wrapText(offer.note, x + 134, 368, 226, 17, "#fff3d6");
    text(ctx, owned ? "FITTED ✓" : `${offer.cost} points`, x + 134, 424, 19,
      owned ? "#7dffb0" : game.points >= offer.cost ? "#ffd166" : "#ff8a7a", "center");
  });
  text(ctx, "1 / 2 / 3 — fit it        0 — fly as she is", W / 2, 524, 20, "#ffffff", "center");
}

function wrapText(str, cx, y, maxWidth, size, color) {
  ctx.font = `400 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  const words = str.split(" ");
  let line = "";
  let row = 0;
  for (const word of words) {
    if (ctx.measureText(`${line} ${word}`).width > maxWidth && line) {
      text(ctx, line, cx, y + row * 23, size, color, "center", 400);
      line = word;
      row += 1;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) text(ctx, line, cx, y + row * 23, size, color, "center", 400);
}

function drawVictory() {
  panel(ctx, 260, 120, 760, 440, "rgba(14,9,24,0.9)");
  text(ctx, "DAWN PATROL COMPLETE", W / 2, 196, 44, "#ffd166", "center", 900);
  text(ctx, "All 12 sorties flown. The villages below are waking up", W / 2, 262, 21, "#fff3d6", "center", 400);
  text(ctx, "to clear fields, full clinics and their families home.", W / 2, 294, 21, "#fff3d6", "center", 400);
  text(ctx, `final score ${game.score}`, W / 2, 356, 30, "#7dffb0", "center", 900);
  text(ctx, `feats ${game.feats.size}/8 — ${FEATS.filter((f) => game.feats.has(f.id)).map((f) => f.name).join(" · ") || "none yet"}`,
    W / 2, 402, 17, "#cbb8dd", "center");
  text(ctx, "N — new campaign        ENTER — mission board", W / 2, 478, 20, "#ffffff", "center");
}

function drawDefeat() {
  panel(ctx, 300, 170, 680, 360, "rgba(30,10,16,0.92)");
  text(ctx, "SORTIE LOST", W / 2, 238, 44, "#ff8a7a", "center", 900);
  wrapText(game.debrief.reason || "She did not come home.", W / 2, 306, 560, 21, "#fff3d6");
  text(ctx, "The patrol flies again at first light.", W / 2, 384, 19, "#cbb8dd", "center", 400);
  text(ctx, "ENTER — fly this sortie again      Q — board", W / 2, 452, 20, "#ffffff", "center");
}

function drawMessage() {
  if (game.screen !== "fly") return;
  if (game.time < 5.2 && game.banner) {
    panel(ctx, W / 2 - 330, 424, 660, 54, "rgba(16,10,26,0.72)");
    text(ctx, game.banner, W / 2, 451, 25, "#ffd166", "center", 900);
  }
  if (game.message && game.time < game.messageUntil) {
    panel(ctx, W / 2 - 340, 116, 680, 44, "rgba(16,10,26,0.74)");
    text(ctx, game.message, W / 2, 138, 18, "#ffffff", "center", 400);
  }
  const s = sortie();
  text(ctx, `sortie ${game.sortieIndex + 1}/12 · ${Math.floor(game.timer / 60)}:${String(Math.floor(game.timer % 60)).padStart(2, "0")} · par ${s.par}s`,
    112, 128, 15, "rgba(255,243,214,0.9)", "left");
}

// ---------- input ----------
function press(key) {
  audio.wake();
  if (key === "m") {
    audio.setMuted(!audio.muted);
    say(`Sound ${audio.muted ? "off" : "on"}.`, 2);
    return;
  }
  switch (game.screen) {
    case "title":
      if (key === "enter") game.screen = "board";
      else if (key === "h") game.screen = "help";
      else if (key === "n") resetCampaign();
      break;
    case "help":
      if (key === "enter" || key === "escape") game.screen = "title";
      break;
    case "board":
      if (key === "enter") startSortie();
      else if (key === "h") game.screen = "help";
      else if (key === "escape") game.screen = "title";
      break;
    case "fly":
      if (key === " " || key === "x") doAction();
      else if (key === "g") {
        game.plane.gear = !game.plane.gear;
        say(`Gear ${game.plane.gear ? "down" : "up"}.`, 2);
      } else if (key === "f") {
        game.plane.flaps = !game.plane.flaps;
        say(`Flaps ${game.plane.flaps ? "set — slower and steadier" : "raised"}.`, 2);
      } else if (key === "t") {
        game.assist = !game.assist;
        say(`Approach assist ${game.assist ? "on — she steers, you fly power" : "off — all yours"}.`, 3);
      } else if (key === "p" || key === "escape") game.screen = "pause";
      break;
    case "pause":
      if (key === "p" || key === "escape" || key === "enter") game.screen = "fly";
      else if (key === "q") game.screen = "board";
      break;
    case "debrief":
      if (key === "enter" || key === " ") game.screen = "refit";
      break;
    case "refit":
      if (["1", "2", "3"].includes(key)) chooseRefit(Number(key) - 1);
      else if (key === "0" || key === "enter") chooseRefit(-1);
      break;
    case "victory":
      if (key === "n") resetCampaign();
      else if (key === "enter") game.screen = "board";
      break;
    case "defeat":
      if (key === "enter") startSortie();
      else if (key === "q" || key === "escape") game.screen = "board";
      break;
    default:
      break;
  }
}

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
  if (!event.repeat) press(key);
  keys.add(key);
});
window.addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));
canvas.addEventListener("pointerdown", (event) => {
  audio.wake();
  dragSteer = { x: event.clientX, y: event.clientY, dx: 0, dy: 0 };
  if (game.screen === "title" || game.screen === "board") press("enter");
});
canvas.addEventListener("pointermove", (event) => {
  if (!dragSteer) return;
  dragSteer.dx = event.clientX - dragSteer.x;
  dragSteer.dy = event.clientY - dragSteer.y;
});
window.addEventListener("pointerup", () => { dragSteer = null; });
document.querySelectorAll("#touchpad button").forEach((button) => {
  const hold = button.dataset.hold;
  const tap = button.dataset.tap;
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    audio.wake();
    if (hold) held.add(hold);
    if (tap === "action") doAction();
    if (tap === "assist") press("t");
  });
  const release = () => { if (hold) held.delete(hold); };
  button.addEventListener("pointerup", release);
  button.addEventListener("pointerleave", release);
});

// ---------- screenshot staging ----------
function stageShot(name) {
  if (name === "cover") {
    game.refits = {};
    game.feats = new Set();
    startSortie(0);
    const plane = game.plane;
    plane.x = -1380;
    plane.z = -300;
    plane.y = groundHeight(plane.x, plane.z) + 340;
    plane.heading = 0.78;
    plane.pitch = 0.04;
    plane.roll = -0.18;
    plane.speed = 63;
    plane.throttle = 0.74;
    plane.gear = false;
    plane.onGround = false;
    plane.fuel = plane.fuelMax * 0.78;
    plane.hull = 93;
    plane.spray = 1.2;
    game.timer = 64;
    game.score = 1240;
    game.banner = "";
    say("Fire at Kaliurang ahead — line up the green ring, SPACE to drop.", 99);
  } else if (name === "title") {
    game.completed = 0;
    game.best = 0;
    game.feats = new Set();
    game.screen = "title";
  } else if (name === "board") {
    game.completed = 4;
    game.sortieIndex = 4;
    game.score = 5210;
    game.points = 340;
    game.screen = "board";
  } else if (name === "refit") {
    game.sortieIndex = 2;
    game.points = 420;
    game.screen = "refit";
  } else if (name === "debrief") {
    game.debrief = {
      title: "Medicine for Dukun", gained: 1612, earned: 384,
      timeBonus: 96, fuelBonus: 118, hullBonus: 204,
      landing: { grade: "S", score: 93 }, time: 132, par: 180, fuel: 74, hull: 93,
    };
    game.newFeats = [FEATS[1]];
    game.screen = "debrief";
  } else if (name === "storm") {
    startSortie(9);
    const plane = game.plane;
    plane.x = 700;
    plane.z = -1500;
    plane.y = groundHeight(plane.x, plane.z) + 380;
    plane.heading = 0.9;
    plane.roll = 0.3;
    plane.speed = 66;
    plane.throttle = 0.8;
    plane.gear = false;
    plane.onGround = false;
    game.timer = 88;
    game.banner = "";
    say("Storm cell over the schoolyard — keep her steady.", 99);
  }
}

// ---------- main loop ----------
game.plane = titlePlane();
if (params.get("shot")) stageShot(params.get("shot"));
window.__patrol = { game, startSortie, press, doAction };

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.time += dt;
  if (game.screen === "fly") {
    updateFly(dt);
  } else if (game.screen === "title" || game.screen === "victory") {
    const plane = game.plane && game.screen === "title" ? game.plane : titlePlane();
    game.plane = plane;
    plane.heading = wrapAngle(plane.heading + dt * 0.045);
    plane.roll = -0.2 + Math.sin(game.time * 0.5) * 0.05;
    plane.x += Math.sin(plane.heading) * plane.speed * dt;
    plane.z += Math.cos(plane.heading) * plane.speed * dt;
    plane.prop += dt * 38;
    if (Math.hypot(plane.x, plane.z - 600) > 2600) game.plane = titlePlane();
  }
  const state = {
    plane: game.plane,
    sortie: game.screen === "title" ? SORTIES[0] : sortie(),
    objective: game.screen === "fly" || game.screen === "pause" ? game.objective : null,
    rings: game.screen === "fly" || game.screen === "pause" ? game.rings : null,
    fire: game.screen === "fly" || game.screen === "pause" ? game.fire : { x: -650, z: 900, intensity: 0.9 },
    refits: game.refits,
    score: game.score,
    assist: game.assist,
  };
  drawWorld(ctx, state, game.time);
  if (game.screen === "fly" || game.screen === "pause") drawHud(ctx, state);
  if (game.screen === "title") drawTitle();
  else if (game.screen === "board") drawBoard();
  else if (game.screen === "help") drawHelp();
  else if (game.screen === "pause") drawPause();
  else if (game.screen === "debrief") drawDebrief();
  else if (game.screen === "refit") drawRefit();
  else if (game.screen === "victory") drawVictory();
  else if (game.screen === "defeat") drawDefeat();
  drawMessage();
  audio.update(game.plane, game.screen === "fly", dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
