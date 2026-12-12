// config.js — levels, palette and tuning for Fog Harbor Lighthouse. One job: the numbers.
export const LEVELS = [
  { name: "雾起码头", en: "Mist over the Pier", w: 19, h: 13, seed: 1201, oil: 100, flasks: 3, beasts: 0, currents: 0, tideGate: false, par: 46 },
  { name: "潮汐巷", en: "Tidewater Lane", w: 21, h: 15, seed: 2407, oil: 96, flasks: 4, beasts: 1, currents: 3, tideGate: false, par: 62 },
  { name: "沉船湾", en: "Wreck Cove", w: 23, h: 15, seed: 3611, oil: 92, flasks: 4, beasts: 1, currents: 4, tideGate: true, par: 78 },
  { name: "雾兽巢", en: "The Fog Beast's Nest", w: 25, h: 17, seed: 4813, oil: 90, flasks: 5, beasts: 2, currents: 5, tideGate: true, par: 96 },
  { name: "灯塔之心", en: "Heart of the Lighthouse", w: 27, h: 17, seed: 6029, oil: 88, flasks: 5, beasts: 2, currents: 6, tideGate: true, par: 112 },
];
export const PALETTE = {
  deep: "#071c2a", water: "#0d3348", waterHi: "#17506b",
  floor: "#2b4a52", floorAlt: "#33565c", plank: "#3d5c55",
  wallTop: "#5d7d84", wallTopHi: "#7fa0a3", wallSide: "#233f4a", wallDark: "#162c38",
  moss: "#5f9e7a", sand: "#c9b083",
  lamp: "#ffb84d", lampHi: "#ffe29a", coral: "#ff7a5c",
  mist: "#cfe8e2", ink: "#e8f4ef", beast: "#b48ce8", key: "#ffe98a",
};
export const TUNING = {
  walkMs: 148, hurryMs: 96, oilPerStep: 0.16, oilPerSecond: 0.32, hurryOil: 2.1,
  flaskOil: 34, pingOil: 4, pingRadius: 6, pingCooldownMs: 1600,
  beastStepMs: 430, beastDrain: 13, tideGateMs: 6000,
  scoreFlask: 60, scoreKey: 120, scorePingReveal: 2, scoreLevel: 500,
};
// Deterministic seeded RNG (mulberry32) so every level is the same fair maze for every player.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function formatTime(seconds) {
  const m = Math.floor(seconds / 60), s = seconds - m * 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
}
export function rankFor(score, steps, par) {
  if (score >= 2600 && steps <= par * 1.6) return "S · 守灯人 Keeper of the Light";
  if (score >= 1900) return "A · 破雾者 Mistbreaker";
  if (score >= 1200) return "B · 巡港人 Harbor Warden";
  return "C · 拾贝人 Shell Gatherer";
}
