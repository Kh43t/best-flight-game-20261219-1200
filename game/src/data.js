// Ember Peak Rescue — catalogue: every aircraft, weather system, biome and
// mission the board offers is declared here and flown by the engine.

export const AIRCRAFT = [
  { id: 'kestrel',  name: 'Kestrel R-2',     role: 'Rescue scout',    topSpeed: 118, climb: 15, agility: 1.15, stall: 34, price: 0,    paint: '#e8442e', accent: '#ffd23f', wing: 11.4 },
  { id: 'albatros', name: 'Albatros W-9',    role: 'Water bomber',    topSpeed: 104, climb: 12, agility: 0.82, stall: 38, price: 900,  paint: '#f2f4f6', accent: '#e8442e', wing: 15.8 },
  { id: 'viper',    name: 'Viper Sprint X',  role: 'Air racer',       topSpeed: 168, climb: 24, agility: 1.45, stall: 46, price: 2400, paint: '#31406e', accent: '#37e0c8', wing: 9.2 },
  { id: 'bison',    name: 'Bison Hauler',    role: 'Cargo lifter',    topSpeed: 96,  climb: 10, agility: 0.68, stall: 36, price: 1400, paint: '#5b7a4e', accent: '#f4e3b2', wing: 16.6 },
  { id: 'nocturne', name: 'Nocturne N-7',    role: 'Night courier',   topSpeed: 132, climb: 18, agility: 1.02, stall: 40, price: 1800, paint: '#2b2350', accent: '#ffb347', wing: 12.6 },
  { id: 'pelican',  name: 'Pelican SAR',     role: 'Sea rescue',      topSpeed: 110, climb: 13, agility: 0.9,  stall: 33, price: 700,  paint: '#ff8c42', accent: '#123c5e', wing: 14.2 },
  { id: 'falcon',   name: 'Falcon Ridge',    role: 'Mountain patrol', topSpeed: 146, climb: 21, agility: 1.28, stall: 43, price: 2000, paint: '#c8d2dc', accent: '#b51f2d', wing: 10.6 },
  { id: 'ember',    name: 'Ember Queen',     role: 'Fire command',    topSpeed: 138, climb: 20, agility: 1.1,  stall: 39, price: 3200, paint: '#8f1d22', accent: '#ffd23f', wing: 13.4 },
];

export const WEATHERS = [
  { id: 'dawn',    name: 'Dawn calm',       wind: 2,  gust: 0.2, fog: 5200, turb: 0.1, sky: ['#2e4a7a', '#7fb2d9', '#ffd9a0'], sun: '#fff3c4', sunPos: [0.78, 0.30], dark: 0.08 },
  { id: 'noon',    name: 'Clear noon',      wind: 4,  gust: 0.3, fog: 7000, turb: 0.15, sky: ['#1d5fae', '#5ea9dd', '#cfeaf7'], sun: '#ffffff', sunPos: [0.72, 0.16], dark: 0 },
  { id: 'golden',  name: 'Golden hour',     wind: 5,  gust: 0.4, fog: 5600, turb: 0.2, sky: ['#3a3f7d', '#c65d7b', '#ffb36b'], sun: '#ffd9a0', sunPos: [0.16, 0.34], dark: 0.18 },
  { id: 'overcast',name: 'Overcast deck',   wind: 7,  gust: 0.7, fog: 3800, turb: 0.45, sky: ['#46586a', '#7d93a6', '#c3cfd4'], sun: '#e8eef2', sunPos: [0.6, 0.2], dark: 0.3 },
  { id: 'storm',   name: 'Coastal storm',   wind: 14, gust: 1.6, fog: 2600, turb: 1.0, sky: ['#232c3d', '#42536b', '#7d8ea3'], sun: '#cfd8e2', sunPos: [0.7, 0.18], dark: 0.45 },
  { id: 'ashfall', name: 'Volcanic ashfall',wind: 9,  gust: 0.9, fog: 2400, turb: 0.7, sky: ['#3d2c33', '#7a4a3a', '#d98a5a'], sun: '#ffb37a', sunPos: [0.24, 0.3], dark: 0.42 },
  { id: 'mist',    name: 'Sea mist',        wind: 3,  gust: 0.25, fog: 1900, turb: 0.12, sky: ['#5a7a8c', '#9db8c4', '#e3ecec'], sun: '#fff6dd', sunPos: [0.8, 0.26], dark: 0.12 },
  { id: 'night',   name: 'Starlit night',   wind: 4,  gust: 0.3, fog: 4600, turb: 0.18, sky: ['#050a1e', '#12244d', '#2b3f6e'], sun: '#eaf0ff', sunPos: [0.82, 0.18], dark: 0.78 },
  { id: 'snow',    name: 'Alpine snow',     wind: 8,  gust: 0.8, fog: 3000, turb: 0.55, sky: ['#5d7fa3', '#a8c4dc', '#eef4f8'], sun: '#ffffff', sunPos: [0.66, 0.22], dark: 0.1 },
  { id: 'emberdusk',name: 'Ember dusk',     wind: 6,  gust: 0.5, fog: 4200, turb: 0.35, sky: ['#2a2148', '#8a3b5e', '#ff9a56'], sun: '#ffc98a', sunPos: [0.14, 0.4], dark: 0.34 },
];

export const BIOMES = [
  { id: 'volcano', name: 'Ember volcano',   grass: '#5d7a3c', forest: '#2e5d33', rock: '#6b5a52', sand: '#c9b083' },
  { id: 'coast',   name: 'Sapphire coast',  grass: '#6f9a4a', forest: '#33704a', rock: '#7a7f85', sand: '#e8d9a8' },
  { id: 'city',    name: 'Harbour city',    grass: '#7a9a58', forest: '#3d6b40', rock: '#8a8f96', sand: '#d9c9a0' },
  { id: 'alpine',  name: 'Snowcap alpine',  grass: '#7d9a72', forest: '#2c5240', rock: '#6e7683', sand: '#cfd6d4' },
  { id: 'canyon',  name: 'Copper canyon',   grass: '#a8834f', forest: '#5d7038', rock: '#9a5f3d', sand: '#dfb47c' },
  { id: 'forest',  name: 'Mistwood forest', grass: '#4e7d3a', forest: '#1f4d2a', rock: '#5f665f', sand: '#b7a87e' },
];

export const MODES = [
  { id: 'rescue', name: 'Rescue drop',   verb: 'Drop supplies (SPACE) inside the beacon ring' },
  { id: 'fire',   name: 'Fire drop',     verb: 'Drop water (SPACE) over the fire front' },
  { id: 'cargo',  name: 'Cargo run',     verb: 'Carry the crate and land back on runway 36' },
  { id: 'race',   name: 'Ring race',     verb: 'Thread every ring in order against the clock' },
  { id: 'night',  name: 'Night landing', verb: 'Fly the lit approach and grease the landing' },
];

const PLACES = [
  { name: 'Ember Caldera',   x: -1050, z: -2250, alt: 780, biome: 0 },
  { name: 'Sapphire Bay',    x: 980,   z: -1150, alt: 210, biome: 1 },
  { name: 'Harbour City',    x: 430,   z: -260,  alt: 250, biome: 2 },
  { name: 'Snowcap Ridge',   x: -1450, z: -1450, alt: 660, biome: 3 },
  { name: 'Copper Canyon',   x: -1250, z: 420,   alt: 330, biome: 4 },
  { name: 'Mistwood',        x: -780,  z: -820,  alt: 380, biome: 5 },
  { name: 'Lighthouse Point',x: 760,   z: 760,   alt: 220, biome: 1 },
  { name: 'Ashen Slope',     x: -620,  z: -1750, alt: 520, biome: 0 },
];

// 8 places x 5 modes = 40 flyable missions, each with its own weather,
// reward, par time and target. Nothing here is a label without a flight.
export const MISSIONS = [];
PLACES.forEach((place, pi) => {
  MODES.forEach((mode, mi) => {
    const n = pi * MODES.length + mi;
    MISSIONS.push({
      id: n,
      title: `${place.name} ${mode.name}`,
      mode: mode.id,
      modeName: mode.name,
      verb: mode.verb,
      biome: BIOMES[place.biome],
      weather: WEATHERS[(n * 3 + mi) % WEATHERS.length],
      target: { x: place.x, z: place.z, alt: place.alt },
      reward: 220 + ((n * 137) % 640),
      par: 95 + ((n * 29) % 130),
      rings: 5 + (n % 4),
      unlockAt: Math.floor(n / 6),
    });
  });
});

export const COUNTS = {
  missions: MISSIONS.length,
  aircraft: AIRCRAFT.length,
  weathers: WEATHERS.length,
  biomes: BIOMES.length,
  modes: MODES.length,
};

export function countsLine() {
  return `${COUNTS.missions} missions · ${COUNTS.aircraft} aircraft · ${COUNTS.weathers} weather · ${COUNTS.biomes} biomes · ${COUNTS.modes} modes`;
}
