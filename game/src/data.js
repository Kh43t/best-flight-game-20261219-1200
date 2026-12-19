// Mission board, weather zones, refits and feats for the dawn patrol.
export const HOME_FIELD = { name: "Pakem Relief Strip", x: 0, z: -2150, heading: 0 };

export const VILLAGES = [
  { name: "Kaliurang", x: -650, z: 900, houses: 26 },
  { name: "Cangkringan", x: 820, z: 650, houses: 22 },
  { name: "Pakem", x: -420, z: -1250, houses: 30 },
  { name: "Turi", x: -1150, z: -350, houses: 20 },
  { name: "Dukun", x: -1250, z: 1250, houses: 18 },
  { name: "Selo", x: -350, z: 2950, houses: 16 },
  { name: "Boyolali Road", x: 1350, z: 2150, houses: 24 },
  { name: "Muntilan", x: -1550, z: -1150, houses: 28 },
  { name: "Prambanan Road", x: 1500, z: -950, houses: 21 },
  { name: "Sleman Fields", x: 650, z: -1750, houses: 17 },
];

export const ASH_ZONES = [
  { name: "Clear Dawn", wind: 2, gust: 0.4, murk: 0.05, tint: "rgba(255,190,120,0.05)", note: "Clean air over the south fields." },
  { name: "Ash Drift East", wind: 7, gust: 1.4, murk: 0.34, tint: "rgba(120,105,95,0.20)", note: "Grey ash sliding off the eastern flank." },
  { name: "Selo Crosswind", wind: 11, gust: 2.6, murk: 0.18, tint: "rgba(150,140,160,0.14)", note: "A hard side wind through the northern saddle." },
  { name: "Boyolali Storm Cell", wind: 15, gust: 4.2, murk: 0.46, tint: "rgba(70,75,105,0.26)", note: "Rain, lightning and a shaking airframe." },
];

const M = (name, kind, place, x, z, zone, par, pay, brief) =>
  ({ name, kind, place, x, z, zone, par, pay, brief });

export const SORTIES = [
  M("First Smoke", "water", "Kaliurang", -650, 900, 0, 150, 120,
    "A grass fire is chewing toward Kaliurang. Put one water load on the flames."),
  M("Grandmother's Roof", "evac", "Cangkringan", 820, 650, 0, 190, 150,
    "Land slow beside the Cangkringan pad, take the family aboard, bring them home."),
  M("Medicine for Dukun", "cargo", "Dukun", -1250, 1250, 1, 180, 170,
    "Drop the medicine crate inside the ring at Dukun. Low and slow wins."),
  M("Ash Survey Line", "rings", "East Flank", 1050, 1450, 1, 170, 180,
    "Thread three survey rings along the ash plume so the scientists can map it."),
  M("Turi Firebreak", "water", "Turi", -1150, -350, 1, 160, 190,
    "Fire is running through the salak groves at Turi. Drown the head of it."),
  M("Night Bus Survivors", "evac", "Boyolali Road", 1350, 2150, 2, 220, 230,
    "A bus is stranded on the Boyolali road. Pick up its passengers in the crosswind."),
  M("Generator Drop", "cargo", "Selo", -350, 2950, 2, 210, 240,
    "Selo's clinic needs a generator. Drop it gently through the saddle wind."),
  M("Crater Rim Pass", "rings", "Crater Rim", 0, 2350, 2, 190, 260,
    "Three rings over the crater rim. Respect the stall, respect the mountain."),
  M("Muntilan Blaze", "water", "Muntilan", -1550, -1150, 1, 170, 250,
    "A warehouse fire at Muntilan is throwing sparks over the rooftops."),
  M("Schoolyard Lift", "evac", "Prambanan Road", 1500, -950, 3, 230, 300,
    "Children are waiting on the Prambanan road schoolyard. Storm cell overhead."),
  M("Last Water for Pakem", "water", "Pakem", -420, -1250, 3, 180, 320,
    "Fire has jumped the river toward Pakem itself. One perfect drop, pilot."),
  M("Dawn Over Merapi", "rings", "Summit", 0, 2400, 3, 240, 420,
    "Final survey: four rings around the summit at first light. Bring her home."),
];

export const REFITS = [
  { id: "tank", name: "Belly Tank +40%", note: "Carry far more fuel on every sortie.", cost: 140 },
  { id: "filters", name: "Ash Filters", note: "Ash and storm murk hurt the engine far less.", cost: 120 },
  { id: "belly", name: "Reinforced Belly", note: "Hard landings and scrapes cost less hull.", cost: 130 },
  { id: "turbo", name: "Turbo Prop", note: "More thrust, faster climb, higher top speed.", cost: 170 },
  { id: "scoop", name: "Wide Scoop", note: "Water and cargo drops score in a wider ring.", cost: 110 },
  { id: "lamps", name: "Dawn Lamps", note: "Brighter beacons and a clearer target ring.", cost: 90 },
];

export const FEATS = [
  { id: "first", name: "First Light", note: "Finish your first sortie." },
  { id: "silk", name: "Silk Landing", note: "Land with an S grade." },
  { id: "deadeye", name: "Deadeye Drop", note: "Score a drop within 40 m of centre." },
  { id: "stall", name: "Stall Tamer", note: "Recover from a full stall." },
  { id: "storm", name: "Storm Rider", note: "Finish a sortie in the storm cell." },
  { id: "frugal", name: "Fuel Miser", note: "Land home with half your fuel left." },
  { id: "untouched", name: "Untouched", note: "Finish a sortie with a perfect hull." },
  { id: "dawn", name: "Dawn Patrol", note: "Complete all 12 sorties." },
];

export const KIND_LABEL = {
  water: "WATER BOMBING",
  evac: "EVACUATION",
  cargo: "CARGO DROP",
  rings: "SURVEY RINGS",
};
