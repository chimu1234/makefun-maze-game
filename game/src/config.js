"use strict";
// config.js — 124 seeded mazes in 8 acts (with per-level modifiers), the 8 keeper tools,
// palette and tuning. One job: the numbers. Loaded first; every other file reads these
// constants. Classic script, no modules (file://).
const ACTS = ["Act I · The Pier", "Act II · Wreckwater", "Act III · Sunken Bell", "Act IV · Heart of Fog",
  "Act V · Mirror Shoals", "Act VI · Shrine Reefs", "Act VII · Beastwater", "Act VIII · Last Light"];
const HAND_LEVELS = [
  // Act I · The Pier — learn the lamp, meet the first beast and the tide gate.
  { act: 0, name: "Mist over the Pier", w: 31, h: 21, seed: 1201, oil: 84, flasks: 4, beasts: 0, currents: 0, tideGate: false, par: 155, relics: 2, modifier: "Calm pier — learn the lamp" },
  { act: 0, name: "Tidewater Lane", w: 33, h: 23, seed: 2407, oil: 82, flasks: 5, beasts: 1, currents: 4, tideGate: false, par: 345, relics: 2, modifier: "The first fog beast stirs" },
  { act: 0, name: "Gullwing Alley", w: 29, h: 21, seed: 3109, oil: 84, flasks: 4, beasts: 1, currents: 3, tideGate: false, par: 115, relics: 2, modifier: "Narrow lanes — chalk-mark your turns" },
  { act: 0, name: "Wreck Cove", w: 35, h: 23, seed: 3611, oil: 80, flasks: 5, beasts: 1, currents: 5, tideGate: true, par: 210, relics: 3, modifier: "The tide gate wakes" },
  { act: 0, name: "Lantern Steps", w: 37, h: 25, seed: 4421, oil: 78, flasks: 6, beasts: 2, currents: 6, tideGate: true, par: 200, relics: 3, modifier: "Twin beasts on the steps" },
  { act: 0, name: "Pierhead Bell", w: 33, h: 25, seed: 5123, oil: 80, flasks: 5, beasts: 2, currents: 6, tideGate: true, par: 185, relics: 3, modifier: "Pierhead bell — echoes cost less oil", pingOil: 3 },
  // Act II · Wreckwater — currents, wider hunts, the nest.
  { act: 1, name: "Cargo Hulk", w: 39, h: 25, seed: 6101, oil: 78, flasks: 6, beasts: 2, currents: 7, tideGate: true, par: 145, relics: 3, modifier: "Cargo hulk — ride the currents" },
  { act: 1, name: "Drowned Market", w: 37, h: 27, seed: 7027, oil: 76, flasks: 6, beasts: 2, currents: 8, tideGate: true, par: 215, relics: 3, modifier: "Drowned market — oil burns faster", drainMul: 1.1 },
  { act: 1, name: "Ropewalk Deep", w: 41, h: 27, seed: 8111, oil: 76, flasks: 7, beasts: 3, currents: 8, tideGate: true, par: 185, relics: 3, modifier: "Ropewalk — beasts hunt farther", chase: 15 },
  { act: 1, name: "Keelbreaker Yard", w: 35, h: 25, seed: 9029, oil: 78, flasks: 6, beasts: 3, currents: 9, tideGate: true, par: 200, relics: 3, modifier: "Keelbreaker — beasts run swift", beastMs: 340 },
  { act: 1, name: "Shattered Quay", w: 43, h: 27, seed: 10007, oil: 74, flasks: 7, beasts: 3, currents: 9, tideGate: true, par: 270, relics: 4, modifier: "Shattered quay — echoes cost less", pingOil: 3 },
  { act: 1, name: "The Fog Beast's Nest", w: 39, h: 27, seed: 4813, oil: 74, flasks: 6, beasts: 3, currents: 8, tideGate: true, par: 195, relics: 3, modifier: "The nest — beasts hunt farther", chase: 16 },
  // Act III · Sunken Bell — cheap echoes, fast oil, long hunts.
  { act: 2, name: "Bellfoundry Lane", w: 41, h: 29, seed: 11027, oil: 74, flasks: 7, beasts: 3, currents: 10, tideGate: true, par: 290, relics: 3, modifier: "Bellfoundry — ten tide currents" },
  { act: 2, name: "Choir of Buoys", w: 37, h: 27, seed: 12007, oil: 76, flasks: 7, beasts: 3, currents: 8, tideGate: true, par: 235, relics: 4, modifier: "Buoy choir — echoes almost free", pingOil: 2 },
  { act: 2, name: "Glasswater Vault", w: 45, h: 29, seed: 13001, oil: 72, flasks: 8, beasts: 4, currents: 10, tideGate: true, par: 245, relics: 4, modifier: "Glasswater — oil burns faster", drainMul: 1.12 },
  { act: 2, name: "Sunken Bell Yard", w: 41, h: 27, seed: 5429, oil: 74, flasks: 7, beasts: 3, currents: 8, tideGate: true, par: 200, relics: 3, modifier: "Sunken bell — echoes cost less oil", pingOil: 3 },
  { act: 2, name: "Anchor Graveyard", w: 43, h: 31, seed: 14009, oil: 72, flasks: 8, beasts: 4, currents: 11, tideGate: true, par: 240, relics: 4, portals: 2, shrines: 1, dens: 1, modifier: "Anchor graves — beasts hunt far", chase: 16 },
  { act: 2, name: "Tolling Deep", w: 39, h: 29, seed: 15013, oil: 74, flasks: 7, beasts: 4, currents: 10, tideGate: true, par: 190, relics: 3, modifier: "Tolling deep — beasts run swift", beastMs: 330 },
  // Act IV · Heart of Fog — the biggest mazes, five beasts, the lighthouse heart.
  { act: 3, name: "Blackwater Reach", w: 43, h: 29, seed: 6029, oil: 72, flasks: 7, beasts: 4, currents: 9, tideGate: true, par: 270, relics: 4, modifier: "Blackwater — oil burns faster", drainMul: 1.18 },
  { act: 3, name: "Widow's Lantern", w: 45, h: 31, seed: 16001, oil: 70, flasks: 8, beasts: 4, currents: 11, tideGate: true, par: 270, relics: 4, modifier: "Widow's lantern — four hunters" },
  { act: 3, name: "The Drowned Stair", w: 41, h: 31, seed: 17011, oil: 72, flasks: 8, beasts: 5, currents: 11, tideGate: true, par: 195, relics: 4, modifier: "Drowned stair — beasts hunt farthest", chase: 17 },
  { act: 3, name: "Moonless Channel", w: 47, h: 31, seed: 18013, oil: 70, flasks: 9, beasts: 5, currents: 12, tideGate: true, par: 295, relics: 4, modifier: "Moonless — oil burns faster", drainMul: 1.15 },
  { act: 3, name: "Keeper's Trial", w: 45, h: 33, seed: 19009, oil: 70, flasks: 9, beasts: 5, currents: 12, tideGate: true, par: 450, relics: 5, modifier: "Keeper's trial — beasts run swiftest", beastMs: 320 },
  { act: 3, name: "Heart of the Lighthouse", w: 49, h: 33, seed: 7247, oil: 70, flasks: 9, beasts: 5, currents: 12, tideGate: true, par: 310, relics: 5, modifier: "The heart — five swift hunters", beastMs: 322, chase: 17 },
];
// Acts V-VIII: 100 more seeded mazes (25 per act), generated from act templates so every
// one is a real, distinct, solvable level with escalating size, beasts, currents and the
// three new mechanics: mirror portals, shrine choices and beast dens. Names are built
// from harbor word-lists (unique per level); seeds are fixed, so the 124-maze campaign is
// identical for every keeper. Hand levels above also gain the new mechanics gradually:
// shrines from level 5, mirror portals from level 9, beast dens from level 13.
// Act balance (v12): acts I-IV are 6 hand-built floors each (24), acts V-VIII are 25
// seeded floors each (100) — the title card, act rail, level grid and depth bar all say
// so with these real counts. Floor 25 eases a step from Act IV's peak (39-45 wide,
// 3-4 beasts, 74-76 oil against Act IV's 41-49, 4-5, 70-72) while the three new
// mechanics take over, then size, beasts, hunt speed/range and oil ramp past Act IV
// to the 55x39 finale. Verified by the all-124 oil simulation (optimal route and
// 1.6x exploration both finish with oil to spare on every floor).
HAND_LEVELS.forEach((l, i) => {
  l.shrines = i >= 4 ? 1 : 0;
  l.portals = i >= 8 ? 1 : 0;      // portal pairs
  l.dens = i >= 12 ? 1 : 0;
});
const NAME_A = ["Mirror", "Shrine", "Beast", "Lantern", "Tide", "Fog", "Bell", "Anchor", "Moon", "Salt",
  "Copper", "Glass", "Ember", "Harbor", "Wreck", "Gull", "Keel", "Rope", "Storm", "Pearl",
  "Coral", "Drowned", "Silent", "Golden", "Iron"];
const NAME_B = ["Shoal", "Reef", "Channel", "Stair", "Vault", "Yard", "Lane", "Gate", "Deep", "Steps",
  "Market", "Cove", "Alley", "Reach", "Hollow", "Spire", "Basin", "Causeway", "Watch", "Garden"];
// Every floor modifier has a coded effect in main.js — none is flavour text:
// portalOil (oil back per portal step), shrineOil (extra shrine oil), denMs
// (den hatch interval), currentBoost (currents push a second lane), plus the
// drainMul / beastMs / chase / pingOil fields the hand floors already used.
const MODS = [
  { modifier: "Mirror portals hum — +4 oil per portal step", portalOil: 4 },
  { modifier: "Shrine choices — +12 bonus shrine oil, cheap echoes", pingOil: 3, shrineOil: 12 },
  { modifier: "Beast dens stir — dens hatch every 11s", chase: 15, denMs: 11000 },
  { modifier: "Oil burns faster here", drainMul: 1.12 },
  { modifier: "Beasts run swift", beastMs: 332 },
  { modifier: "Echoes cost less oil", pingOil: 2 },
  { modifier: "Beasts hunt far", chase: 17 },
  { modifier: "Twin currents — currents push two lanes", currentBoost: true },
];
// One tint per act wing: walls, lanes and water shift hue as you descend, so
// depth reads at a glance (render.js actTint). Daily/endless cycle the list.
const ACT_TINTS = [
  { wall: "#4d828a", wallAlt: "#41737e", lane: "#d3ba8a", laneAlt: "#bfa473", water: "#0d3348" }, // I Pier sand
  { wall: "#4a7d7a", wallAlt: "#3a6b68", lane: "#cbb489", laneAlt: "#b39a6d", water: "#0c3038" }, // II Wreckwater
  { wall: "#527a8c", wallAlt: "#40687e", lane: "#c9b48f", laneAlt: "#ad9a74", water: "#0d2c44" }, // III Sunken Bell
  { wall: "#46586e", wallAlt: "#37485e", lane: "#bfae8d", laneAlt: "#a08e6f", water: "#0a2438" }, // IV Heart of Fog
  { wall: "#5d6f9e", wallAlt: "#4a5a8a", lane: "#c4b294", laneAlt: "#a69377", water: "#122a4a" }, // V Mirror Shoals violet
  { wall: "#4f8474", wallAlt: "#3e6f60", lane: "#d0bc8e", laneAlt: "#b39f72", water: "#0b322e" }, // VI Shrine Reefs jade
  { wall: "#6e5a6e", wallAlt: "#58475c", lane: "#c2a98b", laneAlt: "#a38a6c", water: "#1c2438" }, // VII Beastwater mauve
  { wall: "#7a6a52", wallAlt: "#63553f", lane: "#d8c096", laneAlt: "#bfa87c", water: "#14283a" }, // VIII Last Light brass
];
function generatedLevels() {
  const out = [];
  for (let act = 4; act < 8; act++) {
    for (let i = 0; i < 25; i++) {
      const n = (act - 4) * 25 + i;                 // 0..99
      const tier = act - 4 + i / 25;                // 0..~4 escalation
      const t = n / 99;                             // 0..1 across the seeded half
      // Size continues from Act IV instead of resetting: 41x29 growing to 53x37
      // (finale 55x39), with a +-2 lane variation so neighbours never feel stamped.
      const w = Math.min(53, Math.max(39, 41 + Math.round(t * 6) * 2 + ((n * 7) % 3 - 1) * 2));
      const h = Math.min(37, Math.max(27, 29 + Math.round(t * 4) * 2 + ((n * 5) % 3 - 1) * 2));
      const mod = MODS[n % MODS.length];
      out.push({
        act, name: `${NAME_A[n % 25]} ${NAME_B[Math.floor(n / 25) + (n % 5) * 4]}`,
        w, h,
        seed: 30000 + n * 7919 + act * 104729,
        oil: Math.round(76 - t * 8),                // 76 -> 68, continuing Act IV's 70-72
        flasks: 6 + Math.floor(tier) + (n % 3),
        beasts: Math.min(7, 3 + Math.floor(t * 3.2) + (n % 2)), // 3-4 in V up to 6-7 in VIII
        beastMs: Math.round(372 - t * 36),          // hunters quicken 372ms -> 336ms (mods can override)
        chase: 13 + Math.round(t * 4),              // hunt range 13 -> 17 lanes (mods can override)
        currents: 7 + Math.floor(tier * 1.5) + (n % 4),
        tideGate: true, relics: 3 + (n % 3),
        portals: 1 + (n % 3),                       // 1-3 mirror portal pairs
        shrines: 1 + (n % 2),                       // 1-2 shrine choices
        dens: Math.min(3, Math.floor(tier) + (n % 2)), // 0-3 beast dens
        par: Math.round((w * h) / 4.6),
        ...mod,
      });
    }
  }
  // Finale: level 124 is the biggest, densest maze of the campaign.
  Object.assign(out[99], { name: "Last Light of the Fog Harbor", w: 55, h: 39, oil: 70,
    flasks: 11, beasts: 7, currents: 15, relics: 6, portals: 3, shrines: 2, dens: 3,
    par: 470, modifier: "The last light — every fog trick at once", beastMs: 318, chase: 17 });
  return out;
}
const LEVELS = [...HAND_LEVELS, ...generatedLevels()]; // 24 + 100 = 124 mazes
// Floor structure (v11): every maze is one FLOOR of the fog harbor. The 8 acts are
// wings stacked as floors — clear a floor, descend the stair at the lighthouse door
// to the next floor down. floorOf() gives the real floor counters shown in the HUD.
function floorOf(idx) {
  const act = LEVELS[idx].act;
  const inAct = LEVELS.filter(l => l.act === act);
  return { floor: idx + 1, floors: LEVELS.length,
    floorInAct: LEVELS.slice(0, idx + 1).filter(l => l.act === act).length,
    floorsInAct: inAct.length, act };
}
// Per-act presentation data, derived from LEVELS so the title card, act rail, level
// grid and depth bar can never drift from the real campaign: acts I-IV hold 6
// hand-built floors each, acts V-VIII hold 25 seeded floors each (24 + 100 = 124).
const ACT_META = ACTS.map((name, act) => {
  const lv = LEVELS.map((l, i) => ({ l, i })).filter(({ l }) => l.act === act);
  const range = (fn) => [Math.min(...lv.map(({ l }) => fn(l))), Math.max(...lv.map(({ l }) => fn(l)))];
  return {
    act, name, floors: lv.length, kind: act < 4 ? "hand-built" : "seeded",
    firstFloor: lv[0].i + 1, lastFloor: lv[lv.length - 1].i + 1,
    w: range(l => l.w), h: range(l => l.h), beasts: range(l => l.beasts), oil: range(l => l.oil),
    relics: lv.reduce((n, { l }) => n + l.relics, 0),
  };
});
// The 8 keeper tools. Every one has a real, coded effect in main.js (see useTool there):
// echo route, hurry, flare stun+reveal, chalk breadcrumbs, focus beam, reserve oil,
// salt ward, restart. TOTALS.tools counts this list, so the claim can never drift.
const TOOLS = [
  { id: "ping", name: "Echo ping", key: "Space", effect: "gold route + reveal, costs oil" },
  { id: "hurry", name: "Hurry", key: "Shift", effect: "faster steps, faster oil burn" },
  { id: "flare", name: "Flare", key: "F", effect: "wide reveal, stuns beasts 4s" },
  { id: "chalk", name: "Chalk mark", key: "C", effect: "breadcrumb on this lane" },
  { id: "focus", name: "Focus beam", key: "Q", effect: "wider light, faster oil burn" },
  { id: "reserve", name: "Reserve flask", key: "G", effect: "+18 oil, 2 per maze" },
  { id: "ward", name: "Salt ward", key: "V", effect: "beasts flee, no drain 6s" },
  { id: "restart", name: "Restart", key: "R", effect: "fresh lamp, same maze" },
];
const PALETTE = {
  deep: "#071c2a", water: "#0d3348", waterHi: "#17506b",
  floor: "#2b4a52", floorAlt: "#33565c", plank: "#3d5c55",
  wallTop: "#5d7d84", wallTopHi: "#7fa0a3", wallSide: "#233f4a", wallDark: "#162c38",
  moss: "#5f9e7a", sand: "#c9b083",
  lamp: "#ffb84d", lampHi: "#ffe29a", coral: "#ff7a5c",
  mist: "#cfe8e2", ink: "#e8f4ef", beast: "#ff4d4d", key: "#ffe98a",
};
// Whole-game counts, derived from the data above and shown in the HUD, title card and
// README so depth reads at a glance. maze.js placement fallbacks guarantee every one of
// these is really placed in its maze (verified by the seed sweep over all 124 levels).
const TOTALS = {
  mazes: LEVELS.length,
  floors: LEVELS.length, // one floor per maze, descended in order
  acts: ACTS.length,
  tools: TOOLS.length,
  relics: LEVELS.reduce((n, l) => n + l.relics, 0),
  beasts: LEVELS.reduce((n, l) => n + l.beasts, 0),
  flasks: LEVELS.reduce((n, l) => n + l.flasks, 0),
  currents: LEVELS.reduce((n, l) => n + l.currents, 0),
  portals: LEVELS.reduce((n, l) => n + (l.portals || 0), 0),
  shrines: LEVELS.reduce((n, l) => n + (l.shrines || 0), 0),
  dens: LEVELS.reduce((n, l) => n + (l.dens || 0), 0),
  par: LEVELS.reduce((n, l) => n + l.par, 0),
};
const TUNING = {
  walkMs: 148, hurryMs: 96, oilPerStep: 0.19, oilPerSecond: 0.38, hurryOil: 2.3,
  flaskOil: 26, pingOil: 5, pingRadius: 5, pingCooldownMs: 1600,
  beastStepMs: 380, beastDrain: 12, beastImmuneMs: 2600, tideGateMs: 5200,
  scoreFlask: 60, scoreKey: 120, scorePingReveal: 2, scoreLevel: 500,
  scoreRelic: 250, relicOil: 6, shortcutAt: 0.30, // shortcut gate opens at 30% of lanes explored
  // The new tools (v9): each number below is spent/earned exactly as the hotbar says.
  flareOil: 8, flareRadius: 9, flareStunMs: 4000, flareCooldownMs: 9000,
  chalkMax: 40, focusDrainMul: 1.6, focusLightCells: 1.7,
  reserveCharges: 2, reserveOil: 18,
  wardOil: 6, wardMs: 6000, wardCooldownMs: 12000,
};
// Deterministic seeded RNG (mulberry32) so every level is the same fair maze for every player.
function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Daily seed: one shared maze per calendar day, derived only from the date (YYYY-MM-DD),
// so every keeper who plays today walks the identical fog. Shown on the title card.
function dailyLevel(date = new Date()) {
  const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  let seed = 2166136261;
  for (const ch of stamp) { seed ^= ch.charCodeAt(0); seed = Math.imul(seed, 16777619); }
  return {
    act: -1, name: `Daily Fog ${stamp}`, dailyStamp: stamp, w: 41, h: 29,
    seed: seed >>> 0, oil: 76, flasks: 7, beasts: 3, currents: 9, tideGate: true,
    par: 240, relics: 4, portals: 2, shrines: 1, dens: 1, modifier: `Daily seed ${stamp} — same fog for every keeper today`,
  };
}
// Endless fog: depth d generates a fresh seeded maze; size, beasts and currents scale
// with depth and cap where the lanes stay readable (49x33, cell >= 16px on stage).
function endlessLevel(depth, baseSeed = 987654321) {
  const w = Math.min(49, 33 + depth * 2), h = Math.min(33, 23 + depth);
  return {
    act: -1, name: `Endless Fog · Depth ${depth}`, depth,
    w: w % 2 ? w : w + 1, h: h % 2 ? h : h + 1,
    seed: (baseSeed + depth * 2654435761) >>> 0,
    oil: Math.max(62, 80 - depth), flasks: Math.min(10, 5 + Math.ceil(depth / 2)),
    beasts: Math.min(6, 1 + Math.ceil(depth / 2)), currents: Math.min(14, 4 + depth),
    tideGate: depth >= 2, par: 150 + depth * 18, relics: Math.min(6, 2 + Math.ceil(depth / 2)),
    portals: Math.min(3, 1 + Math.floor(depth / 3)), shrines: 1, dens: Math.min(3, Math.floor(depth / 2)),
    modifier: `Endless depth ${depth} — clear it and the fog deepens`,
    beastMs: Math.max(300, 380 - depth * 8), chase: Math.min(18, 12 + depth),
  };
}
// Tiny guarded storage for the campaign continue point and keeper preferences
// (mute, camera zoom). file:// pages may deny localStorage, so every access is
// wrapped: the game simply plays without persistence where storage is refused.
function storeGet(key) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; }
  catch { return null; }
}
function storeSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* play on */ }
}
function formatTime(seconds) {
  const m = Math.floor(seconds / 60), s = seconds - m * 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
}
function rankFor(score, steps, par) {
  if (score >= 105000 && steps <= par * 1.35) return "S · Keeper of the Light";
  if (score >= 80000) return "A · Mistbreaker";
  if (score >= 52000) return "B · Harbor Warden";
  return "C · Shell Gatherer";
}
