"use strict";
// config.js — levels (with per-level modifiers), palette and tuning. One job: the numbers.
// Loaded first; every other file reads these constants. Classic script, no modules (file://).
const LEVELS = [
  { name: "Mist over the Pier", en: "Mist over the Pier", w: 31, h: 21, seed: 1201, oil: 84, flasks: 4, beasts: 0, currents: 0, tideGate: false, par: 150, relics: 2, modifier: "Calm pier — learn the lamp" },
  { name: "Tidewater Lane", en: "Tidewater Lane", w: 33, h: 23, seed: 2407, oil: 82, flasks: 5, beasts: 1, currents: 4, tideGate: false, par: 115, relics: 2, modifier: "The first fog beast stirs" },
  { name: "Wreck Cove", en: "Wreck Cove", w: 35, h: 23, seed: 3611, oil: 80, flasks: 5, beasts: 1, currents: 5, tideGate: true, par: 130, relics: 3, modifier: "The tide gate wakes" },
  { name: "Lantern Steps", en: "Lantern Steps", w: 37, h: 25, seed: 4421, oil: 78, flasks: 6, beasts: 2, currents: 6, tideGate: true, par: 150, relics: 3, modifier: "Twin beasts on the steps" },
  { name: "The Fog Beast's Nest", en: "The Fog Beast's Nest", w: 39, h: 27, seed: 4813, oil: 76, flasks: 6, beasts: 2, currents: 7, tideGate: true, par: 170, relics: 3, modifier: "The nest — beasts hunt farther", chase: 16 },
  { name: "Sunken Bell Yard", en: "Sunken Bell Yard", w: 41, h: 27, seed: 5429, oil: 74, flasks: 7, beasts: 3, currents: 8, tideGate: true, par: 190, relics: 3, modifier: "Sunken bell — echoes cost less oil", pingOil: 3 },
  { name: "Blackwater Reach", en: "Blackwater Reach", w: 43, h: 29, seed: 6029, oil: 72, flasks: 7, beasts: 3, currents: 9, tideGate: true, par: 215, relics: 4, modifier: "Blackwater — oil burns faster", drainMul: 1.18 },
  { name: "Heart of the Lighthouse", en: "Heart of the Lighthouse", w: 45, h: 31, seed: 7247, oil: 70, flasks: 8, beasts: 4, currents: 10, tideGate: true, par: 240, relics: 4, modifier: "The heart — beasts run swift", beastMs: 322 },
];
const PALETTE = {
  deep: "#071c2a", water: "#0d3348", waterHi: "#17506b",
  floor: "#2b4a52", floorAlt: "#33565c", plank: "#3d5c55",
  wallTop: "#5d7d84", wallTopHi: "#7fa0a3", wallSide: "#233f4a", wallDark: "#162c38",
  moss: "#5f9e7a", sand: "#c9b083",
  lamp: "#ffb84d", lampHi: "#ffe29a", coral: "#ff7a5c",
  mist: "#cfe8e2", ink: "#e8f4ef", beast: "#ff4d4d", key: "#ffe98a",
};
// Whole-game counts, shown in the HUD, title card and README so depth reads at a glance:
// 8 mazes, 24 relics, 16 fog beasts, 48 oil flasks, 49 tide currents.
const TOTALS = {
  mazes: LEVELS.length,
  relics: LEVELS.reduce((n, l) => n + l.relics, 0),
  beasts: LEVELS.reduce((n, l) => n + l.beasts, 0),
  flasks: LEVELS.reduce((n, l) => n + l.flasks, 0),
  currents: LEVELS.reduce((n, l) => n + l.currents, 0),
};
const TUNING = {
  walkMs: 148, hurryMs: 96, oilPerStep: 0.19, oilPerSecond: 0.38, hurryOil: 2.3,
  flaskOil: 26, pingOil: 5, pingRadius: 5, pingCooldownMs: 1600,
  beastStepMs: 380, beastDrain: 15, tideGateMs: 5200,
  scoreFlask: 60, scoreKey: 120, scorePingReveal: 2, scoreLevel: 500,
  scoreRelic: 250, relicOil: 6, shortcutAt: 0.30, // shortcut gate opens at 30% of lanes explored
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
function formatTime(seconds) {
  const m = Math.floor(seconds / 60), s = seconds - m * 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
}
function rankFor(score, steps, par) {
  if (score >= 5200 && steps <= par * 1.6) return "S · Keeper of the Light";
  if (score >= 4200) return "A · Mistbreaker";
  if (score >= 3000) return "B · Harbor Warden";
  return "C · Shell Gatherer";
}
