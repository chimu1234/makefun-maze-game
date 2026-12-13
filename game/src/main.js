"use strict";
// main.js — game state, rules, HUD and screenshot staging. Input lives in input.js.
// Fog Harbor Lighthouse: carry a shrinking lamp through 124 seeded fog mazes in 8 acts
// to the lit door — plus a daily-seed maze and endless fog. 8 keeper tools (echo ping,
// hurry, flare, chalk, focus beam, reserve flask, salt ward, restart), relics, shortcut
// gate that opens as the map fills, per-level modifiers, New Game+.

const $ = (id) => document.getElementById(id);
const stage = $("stage"), ctx = stage.getContext("2d");
const mapCtx = $("minimap").getContext("2d");
const params = new URLSearchParams(location.search);
const shotMode = params.get("shot"); // screenshot staging: cover | map | levels | win

const state = {
  levelIdx: 0, level: LEVELS[0], maze: null,
  player: { x: 1, y: 1, px: 1, py: 1, face: 1 },
  explored: new Set(), oil: 100, time: 0, steps: 0, score: 0,
  hasKey: false, keyTaken: false, playing: false, moving: false, paused: false,
  queue: [], moveAnim: null, held: new Set(), hurry: false, hurryToggle: false, hurryShift: false,
  pingFx: null, lastPing: -100000, pausedAt: 0, bannerUntil: 0, currentLock: false, currentLockUntil: 0, shake: 0, hurtFlash: 0, beastTimer: 0, tideTimer: 0,
  totalTime: 0, totalSteps: 0, lowOilWarned: false, finished: false, heartTimer: 0, beastWarnAt: 0,
  relicsGot: 0, totalRelics: 0, floorTotal: 1, fade: 0, landSquash: 0, hitStop: 0, ngPlus: 0,
  routeCells: null, routeUntil: 0, // gold route lit by echo ping
  mode: "campaign", depth: 0, levelLabel: "", // campaign | daily | endless
  chalk: new Set(), focus: false, reserve: 0, // tool state, reset per maze
  wardUntil: 0, wardReadyAt: 0, flareReadyAt: 0,
  pendingShrine: null, portalReadyAt: 0, denTimer: 0, shrinesUsed: 0, portalsUsed: 0,
  lastDir: null, bumpAt: 0, bumpDx: 0, bumpDy: 0, // input buffer + bump nudge (feel)
};
let bannerTimer = null, lastFrame = performance.now(), hudTick = 0;

function showBanner(text, ms = 2400) {
  const b = $("banner"); b.textContent = text; b.hidden = false;
  state.bannerUntil = performance.now() + ms; // pause freezes/re-arms this (input.js)
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => { b.hidden = true; }, ms);
}
function cellCenterPx(x, y) {
  const L = layout(state.maze, state);
  return { x: L.ox + (x + 0.5) * L.cell, y: L.oy + (y + 0.5) * L.cell };
}
function exploreAround(cx, cy, radius) {
  let fresh = 0;
  for (let y = cy - radius; y <= cy + radius; y++) for (let x = cx - radius; x <= cx + radius; x++) {
    if (x < 0 || y < 0 || x >= state.maze.w || y >= state.maze.h) continue;
    if (Math.hypot(x - cx, y - cy) > radius + 0.4) continue;
    const k = `${x},${y}`;
    if (!state.explored.has(k)) {
      state.explored.add(k); fresh++;
      if (state.maze.grid[y][x] === FLOOR) state.exploredFloorCount++;
    }
  }
  return fresh;
}
function startLevel(idx, keepScore = true, levelOverride = null) {
  state.levelIdx = idx; state.level = levelOverride || LEVELS[idx];
  const fl = state.mode === "campaign" ? floorOf(idx) : null;
  state.floor = fl;
  state.levelLabel = state.mode === "daily" ? state.level.name
    : state.mode === "endless" ? `Endless Fog · Depth ${state.depth} · Floor ${state.depth}`
    : `${ACTS[state.level.act].split(" · ")[0]} · Floor ${fl.floorInAct}/${fl.floorsInAct} · Depth ${fl.floor}/${fl.floors} · ${state.level.name}`;
  state.maze = generateMaze(state.level);
  snapCamera(); // zoom camera starts on the keeper, never mid-pan from the last floor
  if (state.level.act >= 4 || state.mode !== "campaign") { // par from the real optimal route (playtest v11)
    const route = pathForPlayer(state.maze, state.maze.start, state.maze.brassKey, { hasKey: false }).length
      + pathForPlayer(state.maze, state.maze.brassKey, state.maze.door, { hasKey: true }).length
      + pathForPlayer(state.maze, state.maze.door, state.maze.exit, { hasKey: true }).length;
    state.level = { ...state.level, par: Math.round(route / 0.72) };
  }
  if (state.restarting) { state.score = state.levelStartScore ?? state.score; state.totalRelics = state.levelStartRelics ?? state.totalRelics; state.restarting = false; }
  else { state.levelStartScore = keepScore ? state.score : 0; state.levelStartRelics = state.totalRelics; }
  state.player = { x: state.maze.start.x, y: state.maze.start.y, px: state.maze.start.x, py: state.maze.start.y, face: 1 };
  state.explored = new Set(); state.exploredFloorCount = 0;
  exploreAround(state.player.x, state.player.y, 2);
  state.oil = state.level.oil; state.time = 0; state.steps = 0;
  if (!keepScore) { state.score = 0; state.totalTime = 0; state.totalSteps = 0; }
  state.hasKey = false; state.keyTaken = false; state.queue = []; state.moveAnim = null; state.moving = false;
  state.paused = false; state.held.clear(); state.lastDir = null; // no input bleeds across floors
  state.beastTimer = 0; state.tideTimer = 0; state.lowOilWarned = false; state.finished = false;
  state.heartTimer = 0; state.beastWarnAt = 0; setMusicUrgency(0);
  state.relicsGot = 0; state.fade = 1; state.landSquash = 0; state.hitStop = 0;
  state.chalk = new Set(); state.focus = false; state.reserve = TUNING.reserveCharges;
  state.wardUntil = 0; state.wardReadyAt = 0; state.flareReadyAt = 0; state.routeCells = null;
  state.pendingShrine = null; state.portalReadyAt = 0; state.denTimer = 0; state.shrinesUsed = 0; state.portalsUsed = 0;
  // No stale effects bleed into the new floor: ping ring, current lock, beast
  // i-frames, hurt flash and last floor's particles all end at the stair.
  state.pingFx = null; state.currentLock = false; state.currentLockUntil = 0; state.beastImmuneUntil = 0;
  state.lastPing = -100000; // echo cooldown resets per floor, like flare/ward
  state.hurtFlash = 0; state.shake = 0;
  particles.length = 0; floaters.length = 0; rings.length = 0;
  state.floorTotal = state.maze.grid.flat().filter(v => v === FLOOR).length;
  if (state.ngPlus > 0) state.oil = Math.max(46, state.oil - state.ngPlus * 9); // NG+: thinner oil
  $("levelName").textContent = state.levelLabel;
  // Depth bar: real progress through the 124 floors, ticks at each act wing.
  const depthPct = state.mode === "campaign" ? ((idx + 1) / TOTALS.floors) * 100
    : state.mode === "endless" ? Math.min(100, state.depth * 4) : 4;
  $("depthFill").style.width = `${depthPct}%`;
  $("depthBar").title = state.mode === "campaign"
    ? `Depth ${fl.floor} of ${fl.floors} floors · Act ${fl.act + 1} of ${TOTALS.acts}` : state.levelLabel;
  const objectiveEl = $("objective");
  if (objectiveEl) objectiveEl.textContent =
    `Objective: key -> door -> stair down (EXIT)` +
    ((state.level.portals || 0) ? ` · ${state.level.portals} portals` : "") +
    ((state.level.shrines || 0) ? ` · ${state.level.shrines} shrines` : "") +
    ((state.level.dens || 0) ? ` · ${state.level.dens} dens` : "");
  // Campaign continue point: floor, score and relics as they stood at the
  // stair, so a reload resumes the descent instead of losing 124 floors of
  // progress. Boot and screenshot staging (not playing) never overwrite it.
  if (state.mode === "campaign" && state.playing && !shotMode)
    storeSet("fogHarborSave", { idx, score: state.levelStartScore ?? state.score,
      relics: state.levelStartRelics ?? state.totalRelics, ngPlus: state.ngPlus });
  updateHud(true);
}
function beginRun(idx = 0) {
  ensureAudio();
  $("overlay").hidden = true;
  state.playing = true;
  state.mode = "campaign"; state.depth = 0;
  state.ngPlus = 0;
  state.totalRelics = 0;
  startLevel(idx, false);
  showBanner(`${state.levelLabel} — ${state.level.modifier}`, 3000);
}
function savedRun() { // validated continue point, or null (see startLevel save)
  const s = storeGet("fogHarborSave");
  if (!s || !Number.isInteger(s.idx) || s.idx < 0 || s.idx >= LEVELS.length) return null;
  // Caps keep a corrupt/hand-edited save from minting an astronomical score
  // multiplier; both sit far above anything a real descent can reach.
  const ngPlus = Math.min(99, Math.max(0, Math.floor(s.ngPlus) || 0));
  if (s.idx === 0 && ngPlus === 0) return null; // floor 1 alone is just a fresh start;
  // floor 1 with NG+ is a real continue point (reload during NG+ floor 1)
  return { idx: s.idx, score: Math.min(99999999, Math.max(0, Math.floor(s.score) || 0)),
    relics: Math.min(TOTALS.relics, Math.max(0, Math.floor(s.relics) || 0)),
    ngPlus };
}
function beginContinue() { // resume the descent at the saved floor, score intact
  const s = savedRun(); if (!s) { beginRun(0); return; }
  ensureAudio();
  $("overlay").hidden = true;
  state.playing = true;
  state.mode = "campaign"; state.depth = 0; state.ngPlus = s.ngPlus;
  state.totalRelics = s.relics; state.score = s.score;
  state.totalTime = 0; state.totalSteps = 0; // time/steps restart; score and relics carry
  startLevel(s.idx, true);
  state.levelStartScore = s.score; state.levelStartRelics = s.relics;
  showBanner(`${state.levelLabel} — welcome back, keeper.`, 3000);
}
function beginDaily() { // one shared seeded maze per calendar day (see dailyLevel)
  ensureAudio();
  $("overlay").hidden = true;
  state.playing = true;
  state.mode = "daily"; state.depth = 0; state.ngPlus = 0; state.totalRelics = 0;
  startLevel(0, false, dailyLevel());
  showBanner(`${state.level.name} — same fog for every keeper today`, 3200);
}
function beginEndless(depth = 1, keepScore = false) { // clear a depth, the fog deepens
  ensureAudio();
  $("overlay").hidden = true;
  state.playing = true;
  state.mode = "endless"; state.depth = depth;
  if (!keepScore) { state.ngPlus = 0; state.totalRelics = 0; }
  startLevel(0, keepScore, endlessLevel(depth));
  showBanner(`Endless Fog · Depth ${depth} — ${state.level.modifier}`, 3000);
}
function restartLevel() { // fresh lamp, same maze — score restored to level start (no flask farming)
  state.restarting = true;
  // Daily restart reuses today's level object: restarting after midnight must
  // retry the same fog, not silently swap in tomorrow's seed.
  if (state.mode === "daily") startLevel(0, true, state.level);
  else if (state.mode === "endless") startLevel(0, true, endlessLevel(state.depth));
  else startLevel(state.levelIdx, true);
  showBanner("Restarted — fresh lamp, same floor.");
}
// Level select: all 124 mazes in 8 acts, with size, relic and beast counts — depth up front.
function buildLevelGrid() {
  const grid = $("levelGrid");
  if (!grid) return;
  // Act headers carry the real structure: 6 hand-built floors in acts I-IV,
  // 25 seeded floors in acts V-VIII, with each act's true size/beast ranges.
  grid.innerHTML = ACT_META.map(m =>
    `<p class="actHead">${m.name} — floors ${m.firstFloor}-${m.lastFloor} · ${m.floors} ${m.kind} floors · ${m.w[0]}-${m.w[1]} wide · ${m.beasts[0]}-${m.beasts[1]} beasts</p>` +
    LEVELS.map((l, i) => l.act !== m.act ? "" :
      `<button class="levelTile" data-level="${i}" title="${l.modifier}"><b>Floor ${i + 1} · ${l.name}</b>` +
      `<span>${l.w}×${l.h} · ${l.relics} relics · ${l.beasts} beasts${l.portals ? ` · ${l.portals} portals` : ""}${l.shrines ? ` · ${l.shrines} shrine${l.shrines > 1 ? "s" : ""}` : ""}${l.dens ? ` · ${l.dens} den${l.dens > 1 ? "s" : ""}` : ""}</span></button>`).join("")
  ).join("");
  const rail = document.querySelector(".actRail");
  if (rail) rail.innerHTML = ACT_META.map(m =>
    `<span>${m.name.replace("Act ", "")} · ${m.floors} ${m.kind}</span>`).join("");
  // Depth-bar ticks at the real act boundaries (6/12/18/24/49/74/99 of 124),
  // not equal eighths: the bar shows the campaign's true shape.
  const ticks = $("depthTicks");
  if (ticks) {
    const stops = ACT_META.slice(0, -1).map(m => {
      const pct = (m.lastFloor / TOTALS.floors) * 100;
      return `transparent ${pct}%, rgba(6,26,36,0.9) ${pct}%, rgba(6,26,36,0.9) calc(${pct}% + 2px), transparent calc(${pct}% + 2px)`;
    });
    ticks.style.background = `linear-gradient(90deg, ${stops.join(", ")})`;
  }
  grid.querySelectorAll(".levelTile").forEach(btn =>
    btn.addEventListener("click", () => beginRun(Number(btn.dataset.level))));
  const cont = shotMode ? null : savedRun(); // staging shots stay save-free
  const continueBtn = $("continueBtn");
  if (continueBtn && cont) {
    continueBtn.hidden = false;
    continueBtn.innerHTML = `<b>Continue — Floor ${cont.idx + 1}/124</b>` +
      `<span>${LEVELS[cont.idx].name} · score ${cont.score} · ${cont.relics} relics${cont.ngPlus ? ` · NG+${cont.ngPlus}` : ""}</span>`;
  }
  const daily = dailyLevel();
  const dailyBtn = $("dailyBtn");
  if (dailyBtn) dailyBtn.innerHTML =
    `<b>Daily seed — ${daily.dailyStamp}</b><span>41×29 · ✦4 relics · 3 beasts · 2 portals · shrine · den · same fog today</span>`;
}
// Gold route to the current objective (key, then door, then EXIT), lit by echo ping.
function refreshGoldRoute(seconds = 7) {
  const maze = state.maze;
  const target = maze.door.open ? maze.exit : state.hasKey ? maze.door : maze.brassKey;
  let cells = pathForPlayer(maze, state.player, target, state);
  if (!maze.door.open && !state.hasKey && cells.length) { // show the whole chain: key → door → EXIT
    const leg2 = pathForPlayer(maze, maze.brassKey, maze.door, { hasKey: true });
    const leg3 = pathForPlayer(maze, maze.door, maze.exit, { hasKey: true });
    cells = [...cells, ...leg2.slice(1), ...leg3.slice(1)];
  } else if (!maze.door.open && state.hasKey && cells.length) {
    cells = [...cells, ...pathForPlayer(maze, maze.door, maze.exit, { hasKey: true }).slice(1)];
  }
  state.routeCells = cells.length > 1 ? cells : null;
  state.routeUntil = performance.now() + seconds * 1000;
  return !!state.routeCells;
}
function exploredFloorPct() { // counted incrementally in exploreAround
  return (state.exploredFloorCount || 0) / Math.max(1, state.floorTotal);
}
function checkShortcut() {
  const gate = state.maze.shortcut;
  if (!gate || gate.open) return;
  if (exploredFloorPct() >= TUNING.shortcutAt) {
    gate.open = true; sfx.shortcut(); state.shake = Math.max(state.shake, 4);
    exploreAround(gate.x, gate.y, 2);
    const c = cellCenterPx(gate.x, gate.y);
    spawnBurst(c.x, c.y, "#ffd76e", 30, 3.2); spawnRing(c.x, c.y, "#ffd76e", 92);
    spawnFloater(c.x, c.y - 28, "SHORTCUT OPEN!", "#ffe9b0");
    showBanner("The shortcut gate grinds open — the map rewarded your exploring!", 2800);
  }
}
function tryStep(dir) {
  if (!state.playing || state.moveAnim) return false;
  const nx = state.player.x + dir.x, ny = state.player.y + dir.y;
  const door = state.maze.door;
  if (door.x === nx && door.y === ny && !door.open) {
    if (state.hasKey) {
      door.open = true; door.openAt = performance.now(); state.hasKey = false; sfx.door(); state.shake = 5;
      const c = cellCenterPx(nx, ny);
      spawnBurst(c.x, c.y, "#ffd98f", 26, 3); spawnFloater(c.x, c.y - 26, "Door open!");
      showBanner("The copper door is open — the stair down to the next floor is clear!");
    } else {
      // Throttled like a wall bump: holding into the locked door must not
      // fire the thud/banner 60 times a second.
      const nowMs = performance.now();
      if (nowMs - state.bumpAt > 180) {
        sfx.bump(); state.shake = 4;
        showBanner("Locked — find the brass key first!", 1800);
      }
      state.bumpAt = nowMs; state.bumpDx = dir.x; state.bumpDy = dir.y;
      return false;
    }
  }
  if (!isOpen(state.maze, nx, ny, state)) { // dead end you can feel: nudge + throttled thud
    const nowMs = performance.now();
    if (nowMs - state.bumpAt > 180) { sfx.bump(); state.shake = Math.max(state.shake, 2.6); }
    state.bumpAt = nowMs; state.bumpDx = dir.x; state.bumpDy = dir.y;
    return false;
  }
  const dur = state.hurry ? TUNING.hurryMs : TUNING.walkMs;
  if (state.pendingShrine && (state.pendingShrine.x !== nx || state.pendingShrine.y !== ny)) state.pendingShrine = null; // blessing only at the altar
  state.moveAnim = { fromX: state.player.x, fromY: state.player.y, toX: nx, toY: ny, t: 0, dur };
  state.player.x = nx; state.player.y = ny;
  if (dir.x) state.player.face = dir.x;
  state.steps++; state.totalSteps++;
  state.oil = Math.max(0, state.oil - TUNING.oilPerStep * (state.hurry ? TUNING.hurryOil : 1));
  sfx.step();
  return true;
}
function onArrive() {
  const { x, y } = state.player, maze = state.maze;
  state.landSquash = 1; // landing squash, decays in update()
  { const dc = cellCenterPx(x, y); spawnBurst(dc.x, dc.y + 8, "rgba(220,200,160,0.8)", 3, 0.9); } // footstep dust
  exploreAround(x, y, 2);
  checkShortcut();
  for (const r of maze.relics || []) {
    if (!r.taken && r.x === x && r.y === y) {
      r.taken = true; state.relicsGot++; state.totalRelics++;
      state.oil = Math.min(100, state.oil + TUNING.relicOil);
      state.score += TUNING.scoreRelic; sfx.relic();
      const c = cellCenterPx(x, y);
      spawnBurst(c.x, c.y, "#ffd76e", 34, 3.4); spawnRing(c.x, c.y, "#ffd76e", 78);
      spawnFloater(c.x, c.y - 28, `RELIC +${TUNING.scoreRelic}`, "#ffe9b0");
      showBanner(`Harbor relic claimed (${state.relicsGot}/${maze.relics.length}) — +${TUNING.scoreRelic} score!`, 2100);
    }
  }
  for (const f of maze.flasks) {
    if (!f.taken && f.x === x && f.y === y) {
      f.taken = true;
      const gained = Math.min(TUNING.flaskOil, 100 - state.oil);
      state.oil += gained;
      state.score += TUNING.scoreFlask; sfx.flask();
      const c = cellCenterPx(x, y);
      spawnBurst(c.x, c.y, "#ffb84d", 22, 2.8); spawnRing(c.x, c.y, "#ffb84d", 56);
      spawnFloater(c.x, c.y - 24, `OIL +${Math.round(gained)}`);
      showBanner("Oil flask — lamp refilled!", 1500);
    }
  }
  if (maze.brassKey && !state.keyTaken && maze.brassKey.x === x && maze.brassKey.y === y) {
    state.keyTaken = true; state.hasKey = true; state.score += TUNING.scoreKey; sfx.key();
    const c = cellCenterPx(x, y);
    spawnBurst(c.x, c.y, "#ffe98a", 30, 3.2); spawnFloater(c.x, c.y - 26, "BRASS KEY!");
    showBanner("Brass key found — now open the copper door!", 2200);
  }
  const current = maze.currents.find(cu => cu.x === x && cu.y === y);
  // Bracing (v12 playtest): holding/queueing against the push resists it, so a
  // current can never soft-lock a chokepoint lane against the keeper's intent.
  const intended = state.queue[0] ||
    (state.lastDir && state.held.has(state.lastDir) ? DIRS.find(d => d.name === state.lastDir) : null);
  const braced = current && intended &&
    intended.x === -current.dir.x && intended.y === -current.dir.y;
  if (braced) {
    const c = cellCenterPx(x, y);
    spawnFloater(c.x, c.y - 24, "Braced against the tide", "#bdf3ff");
  } else if (current && !state.currentLock) {
    const nx = x + current.dir.x, ny = y + current.dir.y;
    if (isOpen(maze, nx, ny, state)) {
      state.currentLock = true; state.currentLockUntil = performance.now() + 420; sfx.current();
      const c = cellCenterPx(x, y);
      spawnBurst(c.x, c.y, "#9fe8ff", 18, 2.6); spawnFloater(c.x, c.y - 24, `Tide ${current.dir.arrow} push!`, "#bdf3ff");
      state.queue.unshift(current.dir);
      // Twin-currents floor modifier: the tide pushes a second lane when open.
      if (state.level.currentBoost && isOpen(maze, nx + current.dir.x, ny + current.dir.y, state))
        state.queue.splice(1, 0, current.dir);
      // Lock expiry is a deadline cleared in update(), not a setTimeout, so
      // pausing (or hiding the tab) cannot let it lapse mid-push.
    }
  }
  // Mirror portal: step in one gate, step out its twin across the maze.
  for (const pair of maze.portals || []) {
    const here = (pair.a.x === x && pair.a.y === y) ? pair.b
      : (pair.b.x === x && pair.b.y === y) ? pair.a : null;
    if (here && performance.now() < state.portalReadyAt) {
      // Stepped back in before the mirror settled: say so instead of a dead gate.
      const c = cellCenterPx(x, y);
      spawnFloater(c.x, c.y - 26,
        `Portal recharging ${Math.ceil((state.portalReadyAt - performance.now()) / 1000)}s`, "#e3d4ff");
    } else if (here) {
      state.portalReadyAt = performance.now() + 1600; state.portalsUsed++;
      if (state.level.portalOil) state.oil = Math.min(100, state.oil + state.level.portalOil); // portal-hum floor
      state.queue = []; state.routeCells = null; // the echo route no longer describes this place
      sfx.portal();
      const from = cellCenterPx(x, y);
      spawnBurst(from.x, from.y, "#c9a7ff", 36, 3.6); spawnRing(from.x, from.y, "#c9a7ff", 96);
      state.player.x = here.x; state.player.y = here.y;
      state.player.px = here.x; state.player.py = here.y;
      snapCamera(); // the fog folded: camera cuts with the keeper, no pan across the maze
      exploreAround(here.x, here.y, 2); checkShortcut();
      const to = cellCenterPx(here.x, here.y);
      spawnBurst(to.x, to.y, "#9fe8ff", 36, 3.6); spawnRing(to.x, to.y, "#9fe8ff", 96);
      spawnFloater(to.x, to.y - 30, "MIRROR PORTAL!", "#e3d4ff");
      showBanner("Mirror portal — the fog folded, and you stepped out elsewhere.", 2000);
      beastContact(); // a hunter may be waiting at the twin gate
      updateHud(true);
      return;
    }
  }
  // Shrine: a choice of blessing, made with keys 1 / 2 / 3 (see chooseShrine).
  for (const shrine of maze.shrines || []) {
    if (!shrine.used && shrine.x === x && shrine.y === y && !state.pendingShrine) {
      state.pendingShrine = shrine; sfx.shrine();
      const c = cellCenterPx(x, y);
      spawnBurst(c.x, c.y, "#ffe9b0", 30, 3); spawnRing(c.x, c.y, "#ffe9b0", 88);
      spawnFloater(c.x, c.y - 34, "SHRINE — CHOOSE!", "#ffe9b0");
      showBanner("Shrine blessing: 1 Oil · 2 Glory & reveal · 3 Salt ward 8s (keys or tap)", 5200);
    }
  }
  if (!(x === maze.exit.x && y === maze.exit.y)) beastContact(); // stepped onto a hunter
  if (x === maze.exit.x && y === maze.exit.y) {
    // The lighthouse door is barred by the copper-door mechanism: the key is never optional,
    // even where a braided loop lets you slip around the gate itself.
    if (maze.door.open) levelCleared();
    else { sfx.bump(); state.shake = 4; showBanner("The lighthouse door is sealed — open the copper door with the brass key first!", 2400); }
  }
  updateHud(true);
}
function levelCleared() {
  state.playing = false; state.finished = true;
  if (state.mode !== "campaign" || state.levelIdx >= LEVELS.length - 1) sfx.fanfare(); else sfx.win();
  const timeBonus = Math.max(0, Math.round(520 - state.time * 3));
  const stepBonus = Math.max(0, Math.round((state.level.par * 1.8 - state.steps) * 2));
  const oilBonus = Math.round(state.oil * 2);
  const gained = Math.round((TUNING.scoreLevel + timeBonus + stepBonus + oilBonus) *
    (1 + state.ngPlus * 0.5)); // NG+ score multiplier
  state.score += gained; state.totalTime += state.time;
  const c = cellCenterPx(state.maze.exit.x, state.maze.exit.y), clearedMaze = state.maze;
  for (let i = 0; i < 5; i++) setTimeout(() => { // never burst over the next floor
    if (state.maze !== clearedMaze) return;
    spawnBurst(c.x + (Math.random() - 0.5) * 160, c.y - 60 - Math.random() * 90,
      ["#ffd98f", "#9fe8d8", "#ff9a7a", "#ffe98a"][i % 4], 30, 3.6);
  }, i * 170);
  state.shake = 3;
  const last = state.mode === "campaign" && state.levelIdx >= LEVELS.length - 1;
  const card = document.querySelector(".card");
  if (state.mode === "daily" || state.mode === "endless") {
    const endless = state.mode === "endless";
    card.innerHTML = `<p class="kicker">${endless ? "DEPTH CLEARED" : "DAILY FOG CLEARED"}</p><h1>✦ ${state.level.name}</h1>
      <p class="sub">${endless ? `DEPTH ${state.depth} · THE FOG DEEPENS` : "SAME FOG FOR EVERY KEEPER TODAY"}</p>
      <p class="story">Time <b>${formatTime(state.time)}</b> · Steps <b>${state.steps}</b> (par ${state.level.par}) ·
      Relics <b>${state.relicsGot}/${state.maze.relics.length}</b><br>
      Clear +${TUNING.scoreLevel} · Speed +${timeBonus} · Steps +${stepBonus} · Oil +${oilBonus}<br>
      Bonus <b>+${gained}</b> · Score <b>${state.score}</b></p>
      <button id="startBtn">${endless ? `Descend to Depth ${state.depth + 1} →` : "Play the 124-floor campaign"}</button>
      <button id="ngBtn">${endless ? "Back to the campaign" : "Try endless fog"}</button>
      <p class="tiny">${endless ? "Bigger floors, more beasts, thinner oil — how deep can the lamp go?" : "Come back tomorrow for a new daily seed."}</p>`;
  } else if (last) {
    card.innerHTML = `<p class="kicker">THE LIGHT BURNS AGAIN</p><h1>You made it!</h1>
      <p class="sub">YOU LIT THE FOG HARBOR</p>
      <p class="story">All ${TOTALS.floors}/${TOTALS.floors} floors in ${TOTALS.acts} acts descended in the dark — the bell rings over calm water.</p>
      <div class="winTiles">
        <div><label>TOTAL TIME</label><b>${formatTime(state.totalTime)}</b></div>
        <div><label>TOTAL STEPS</label><b>${state.totalSteps}</b></div>
        <div><label>RELICS</label><b>${state.totalRelics}/${TOTALS.relics}</b></div>
        <div><label>SCORE</label><b>${state.score}</b></div>
      </div>
      <p class="rankLine">Rank <b>${rankFor(state.score, state.totalSteps, TOTALS.par)}</b></p>
      <button id="startBtn">Play again</button>
      <button id="ngBtn">New Game+ ${state.ngPlus + 1} — thinner oil, swifter beasts, +50% score</button>
      <button id="endlessBtn">Endless fog — depth after depth, no shore</button>
      <p class="tiny">Try for S rank: fewer steps, more oil left, every relic claimed.</p>`;
  } else {
    card.innerHTML = `<p class="kicker">FLOOR CLEAR - STAIR DOWN</p><h1>✦ ${state.level.name}</h1>
      <p class="sub">${ACTS[state.level.act].toUpperCase()} · FLOOR ${state.floor.floorInAct}/${state.floor.floorsInAct} · DEPTH ${state.floor.floor}/${state.floor.floors} CLEARED</p>
      <p class="story">Time <b>${formatTime(state.time)}</b> · Steps <b>${state.steps}</b> (par ${state.level.par})<br>
      Clear +${TUNING.scoreLevel} · Speed +${timeBonus} · Steps +${stepBonus} · Oil +${oilBonus}<br>
      Floor bonus <b>+${gained}</b> · Score <b>${state.score}</b></p>
      <button id="startBtn">Descend the stair → Floor ${state.levelIdx + 2} · ${LEVELS[state.levelIdx + 1].name}</button>
      <p class="tiny">The mist thickens. The fog beast is listening for your lamp.</p>`;
  }
  $("overlay").hidden = false;
  $("startBtn").addEventListener("click", () => {
    if (state.mode === "endless") { beginEndless(state.depth + 1, true); return; }
    if (state.mode === "daily") { beginRun(0); return; }
    ensureAudio(); $("overlay").hidden = true; state.playing = true;
    if (last) { state.ngPlus = 0; state.totalRelics = 0; startLevel(0, false); }
    else startLevel(state.levelIdx + 1, true);
    showBanner(`${state.levelLabel} — ${state.level.modifier}`, 3000);
  });
  const ngBtn = $("ngBtn");
  if (ngBtn) ngBtn.addEventListener("click", () => {
    if (state.mode === "endless") { beginRun(0); return; }
    if (state.mode === "daily") { beginEndless(1); return; }
    ensureAudio(); $("overlay").hidden = true; state.playing = true;
    state.ngPlus++; state.totalRelics = 0; startLevel(0, false);
    showBanner(`New Game+ ${state.ngPlus} — the fog is thicker, the lamp thinner.`, 3200);
  });
  const endlessBtn = $("endlessBtn");
  if (endlessBtn) endlessBtn.addEventListener("click", () => beginEndless(1));
  updateHud(true);
}
function lampOut() {
  state.playing = false; sfx.lose(); state.shake = 6;
  const card = document.querySelector(".card");
  card.innerHTML = `<p class="kicker">THE LAMP WENT OUT</p><h1>The fog took you</h1>
    <p class="sub">THE MIST KEEPS THIS NIGHT</p>
    <p class="story">Your oil ran dry in ${state.level.name} after ${formatTime(state.time)} and ${state.steps} steps.
    Echo pings and hurrying burn oil — oil flasks and shorter routes keep the light alive.</p>
    <button id="startBtn">Retry — ${state.levelLabel}</button>
    <p class="tiny">Score returns to ${state.levelStartScore ?? state.score}, as at the stair. The lighthouse is still waiting.</p>`;
  $("overlay").hidden = false;
  $("startBtn").addEventListener("click", () => {
    ensureAudio(); $("overlay").hidden = true; state.playing = true;
    restartLevel(); showBanner("Relit — watch the oil this time.");
  });
}
function chooseShrine(n) { // the shrine choice: oil, glory+reveal, or protection
  const shrine = state.pendingShrine;
  if (!state.playing || !shrine || shrine.used ||
      state.player.x !== shrine.x || state.player.y !== shrine.y) { state.pendingShrine = null; return; }
  shrine.used = true; state.pendingShrine = null; state.shrinesUsed++;
  const c = cellCenterPx(state.player.x, state.player.y);
  if (n === 1) {
    const gain = Math.min(30 + (state.level.shrineOil || 0), 100 - state.oil); // shrine-reef modifier
    state.oil += gain;
    spawnFloater(c.x, c.y - 32, `SHRINE: +${Math.round(gain)} OIL`, "#ffb84d");
    showBanner(`The shrine refills your lamp (+${Math.round(gain)} oil).`, 2000);
  } else if (n === 2) {
    state.score += 400;
    const fresh = exploreAround(state.player.x, state.player.y, 7);
    checkShortcut();
    spawnFloater(c.x, c.y - 32, `SHRINE: +400 GLORY · +${fresh} tiles`, "#ffe9b0");
    showBanner("The shrine sings your name (+400 score, fog revealed).", 2000);
  } else {
    state.wardUntil = Math.max(state.wardUntil, performance.now() + 8000);
    spawnFloater(c.x, c.y - 32, "SHRINE: SALT WARD 8s", "#ffffff");
    showBanner("The shrine salts your shadow — beasts flee for 8 seconds.", 2000);
  }
  sfx.shrine(); spawnBurst(c.x, c.y, "#ffe9b0", 40, 3.6); spawnRing(c.x, c.y, "#ffe9b0", 120);
  updateHud(true);
}
function hatchDens(dtMs) { // beast dens hatch a fresh hunter while you linger nearby
  const dens = state.maze.dens || [];
  if (!dens.length || !state.playing) return;
  state.denTimer += dtMs;
  if (state.denTimer < (state.level.denMs || 16000)) return; // beastwater floors hatch faster
  state.denTimer = 0;
  const cap = state.level.beasts + dens.length;
  if (state.maze.beasts.length >= cap) return;
  // The least-hatched den in range stirs, so dens take turns instead of the
  // first in the list hatching every time while its neighbours stay silent.
  const den = dens
    .filter(d => Math.abs(d.x - state.player.x) + Math.abs(d.y - state.player.y) <= 16)
    .sort((a, b) => a.hatched - b.hatched)[0];
  if (!den) return;
  den.hatched++;
  state.maze.beasts.push({ x: den.x, y: den.y, px: den.x, py: den.y,
    home: { x: den.x, y: den.y }, phase: Math.random() * 6.28, stunnedUntil: 0 });
  sfx.den(); state.shake = Math.max(state.shake, 3);
  const c = cellCenterPx(den.x, den.y);
  spawnBurst(c.x, c.y, "#ff7a5c", 30, 3.2);
  spawnFloater(c.x, c.y - 28, "A BEAST HATCHED!", "#ff9a7a");
  showBanner("A beast den hatched — a new hunter joins the fog!", 2200);
  beastContact(); // hatched underfoot counts as contact
  updateHud(true);
}
function echoPing() {
  if (!state.playing) return;
  const now = performance.now();
  if (now - state.lastPing < TUNING.pingCooldownMs) {
    showBanner(`Echo still ringing — ${Math.ceil((TUNING.pingCooldownMs - (now - state.lastPing)) / 1000)}s`, 1100);
    return;
  }
  const pingCost = state.level.pingOil ?? TUNING.pingOil; // Sunken Bell modifier
  if (state.oil <= pingCost) { showBanner("Not enough oil for an echo ping!", 1400); return; }
  state.lastPing = now; state.oil -= pingCost; sfx.ping();
  if (!refreshGoldRoute(7)) // tide gate shut across the only lane: say so
    showBanner("The echo found no open lane — wait for the tide gate.", 2000);
  const fresh = exploreAround(state.player.x, state.player.y, TUNING.pingRadius);
  checkShortcut();
  state.score += fresh * TUNING.scorePingReveal;
  state.pingFx = { x: state.player.x, y: state.player.y, at: now };
  const c = cellCenterPx(state.player.x, state.player.y);
  spawnFloater(c.x, c.y - 30, `Echo +${fresh} tiles`, "#bdf3e8");
  updateHud(true);
}
// --- Keeper tools (v9): flare, chalk, focus beam, reserve flask, salt ward. ---
// With echo ping, hurry and restart these are the 8 tools on the hotbar (see TOOLS).
function useFlare() { // -8 oil: reveal radius 9 and stun every beast for 4s
  if (!state.playing) return;
  const now = performance.now();
  if (now < state.flareReadyAt) { showBanner(`Flare reloading — ${Math.ceil((state.flareReadyAt - now) / 1000)}s`, 1200); return; }
  if (state.oil <= TUNING.flareOil) { showBanner("Not enough oil for a flare!", 1400); return; }
  state.flareReadyAt = now + TUNING.flareCooldownMs;
  state.oil -= TUNING.flareOil; sfx.flare();
  const fresh = exploreAround(state.player.x, state.player.y, TUNING.flareRadius);
  checkShortcut();
  let stunned = 0;
  for (const beast of state.maze.beasts) {
    if (Math.hypot(beast.x - state.player.x, beast.y - state.player.y) <= TUNING.flareRadius + 2) {
      beast.stunnedUntil = now + TUNING.flareStunMs; stunned++;
    }
  }
  state.score += fresh * TUNING.scorePingReveal;
  const c = cellCenterPx(state.player.x, state.player.y);
  spawnBurst(c.x, c.y, "#fff3cf", 42, 4.2); spawnRing(c.x, c.y, "#ffe9b0", 190);
  spawnFloater(c.x, c.y - 34, `FLARE +${fresh} tiles · ${stunned} beast${stunned === 1 ? "" : "s"} stunned`, "#fff3cf");
  state.shake = Math.max(state.shake, 3);
  updateHud(true);
}
function useChalk() { // breadcrumb on this lane; press again on the mark to rub it out
  if (!state.playing) return;
  const k = `${state.player.x},${state.player.y}`;
  const c = cellCenterPx(state.player.x, state.player.y);
  if (state.chalk.has(k)) {
    state.chalk.delete(k); sfx.chalk();
    spawnFloater(c.x, c.y - 26, "Chalk rubbed out", "#e8f4ef");
  } else if (state.chalk.size >= TUNING.chalkMax) {
    showBanner(`Chalk pouch empty — ${TUNING.chalkMax} marks max, rub one out first.`, 1800); return;
  } else {
    state.chalk.add(k); sfx.chalk();
    spawnBurst(c.x, c.y, "#ffffff", 8, 1.6);
    spawnFloater(c.x, c.y - 26, `Chalk mark ${state.chalk.size}/${TUNING.chalkMax}`, "#ffffff");
  }
  updateHud(true);
}
function toggleFocus() { // wider light pool while on, oil drains 1.6x (see update/render)
  if (!state.playing) return;
  state.focus = !state.focus; sfx.focus(state.focus);
  const c = cellCenterPx(state.player.x, state.player.y);
  spawnRing(c.x, c.y, state.focus ? "#ffd76e" : "#9fd8c8", state.focus ? 120 : 64);
  spawnFloater(c.x, c.y - 30, state.focus ? "Focus beam ON — wider light, faster burn" : "Focus beam off", "#ffe9b0");
  updateHud(true);
}
function useReserve() { // +18 oil from the reserve flask, 2 charges per maze
  if (!state.playing) return;
  if (state.reserve <= 0) { showBanner("Reserve flask empty — find an oil flask in the lanes.", 1600); return; }
  if (state.oil > 92) { showBanner("Lamp nearly full — save the reserve.", 1400); return; }
  state.reserve--;
  const gained = Math.min(TUNING.reserveOil, 100 - state.oil);
  state.oil += gained; sfx.reserve();
  const c = cellCenterPx(state.player.x, state.player.y);
  spawnBurst(c.x, c.y, "#ffb84d", 26, 3); spawnRing(c.x, c.y, "#ffb84d", 72);
  spawnFloater(c.x, c.y - 30, `RESERVE +${Math.round(gained)} oil (${state.reserve} left)`);
  updateHud(true);
}
function useWard() { // -6 oil: 6s salt ward — beasts flee and cannot drain the lamp
  if (!state.playing) return;
  const now = performance.now();
  if (now < state.wardUntil) { // never spend oil to shorten a shrine's longer ward
    showBanner(`Salt ward already up — ${Math.ceil((state.wardUntil - now) / 1000)}s left`, 1300);
    return;
  }
  if (now < state.wardReadyAt) { showBanner(`Salt ward recharging — ${Math.ceil((state.wardReadyAt - now) / 1000)}s`, 1200); return; }
  if (state.oil <= TUNING.wardOil) { showBanner("Not enough oil for a salt ward!", 1400); return; }
  state.wardReadyAt = now + TUNING.wardCooldownMs;
  state.wardUntil = now + TUNING.wardMs;
  state.oil -= TUNING.wardOil; sfx.ward();
  const c = cellCenterPx(state.player.x, state.player.y);
  spawnBurst(c.x, c.y, "#e8f4ef", 34, 3.2); spawnRing(c.x, c.y, "#ffffff", 110);
  spawnFloater(c.x, c.y - 34, "SALT WARD — beasts flee!", "#ffffff");
  updateHud(true);
}
// Contact drains the lamp whichever side stepped in: beast onto keeper,
// keeper onto beast, portal twin, or a den hatching underfoot. Ward, flare
// stun and post-drain i-frames all protect; the hunter then slinks home.
function beastContact() {
  if (!state.playing || performance.now() < state.wardUntil ||
      performance.now() < (state.beastImmuneUntil || 0)) return false;
  const beast = state.maze.beasts.find(b => b.x === state.player.x && b.y === state.player.y &&
    performance.now() >= (b.stunnedUntil || 0));
  if (!beast) return false;
  state.beastImmuneUntil = performance.now() + TUNING.beastImmuneMs;
  state.oil = Math.max(0, state.oil - TUNING.beastDrain);
  state.hurtFlash = 1; state.shake = 9; state.hitStop = 90; sfx.beast(); // hit-stop punch
  const c = cellCenterPx(state.player.x, state.player.y);
  spawnBurst(c.x, c.y, "#b48ce8", 30, 3.4);
  spawnFloater(c.x, c.y - 30, `Fog beast drained oil -${TUNING.beastDrain}!`, "#d9c2ff");
  showBanner("The fog beast lunged — it drank your lamp oil!", 1900);
  beast.x = beast.home.x; beast.y = beast.home.y; beast.px = beast.x; beast.py = beast.y;
  updateHud(true);
  return true;
}
function moveBeasts(dt) {
  state.beastTimer += dt;
  const beastMs = (state.level.beastMs ?? TUNING.beastStepMs) * (state.ngPlus > 0 ? 0.86 : 1);
  if (state.beastTimer < beastMs) return;
  state.beastTimer = 0;
  const wardOn = performance.now() < state.wardUntil;
  for (const beast of state.maze.beasts) {
    if (performance.now() < (beast.stunnedUntil || 0)) continue; // flare-stunned: frozen
    if (wardOn) { // salt ward: the beast flees to the lane farthest from the lamp
      const options = DIRS.map(d => ({ x: beast.x + d.x, y: beast.y + d.y }))
        .filter(p => isOpen(state.maze, p.x, p.y, { hasKey: true }));
      if (options.length) {
        options.sort((a, b) =>
          (Math.abs(b.x - state.player.x) + Math.abs(b.y - state.player.y)) -
          (Math.abs(a.x - state.player.x) + Math.abs(a.y - state.player.y)));
        beast.x = options[0].x; beast.y = options[0].y;
      }
      continue;
    }
    const path = pathForPlayer(state.maze, beast, state.player, { hasKey: true });
    const chase = path.length > 1 && path.length <= (state.level.chase ?? 12);
    let next = null;
    if (chase) next = path[1];
    else {
      const options = DIRS.map(d => ({ x: beast.x + d.x, y: beast.y + d.y }))
        .filter(p => isOpen(state.maze, p.x, p.y, { hasKey: true }));
      if (options.length) next = options[Math.floor(Math.random() * options.length)];
    }
    if (next) {
      beast.x = next.x; beast.y = next.y;
      const bc = cellCenterPx(beast.x, beast.y);
      spawnBurst(bc.x, bc.y, "rgba(255,90,77,0.85)", 2, 1.1); // ember trail as it hunts
    }
    const beastDist = Math.abs(beast.x - state.player.x) + Math.abs(beast.y - state.player.y);
    if (state.playing && beastDist >= 2 && beastDist <= 5 && performance.now() - state.beastWarnAt > 2600) {
      state.beastWarnAt = performance.now();
      sfx.beastNear(0.028 + (5 - beastDist) * 0.014);
    }
    if (beast.x === state.player.x && beast.y === state.player.y) beastContact();
  }
}
function update(dtMs) {
  if (state.frozen || state.paused) return; // staging / pause: oil, beasts, dens all hold still
  if (state.currentLock && performance.now() >= state.currentLockUntil) state.currentLock = false;
  state.fade = Math.max(0, state.fade - dtMs / 620);
  state.landSquash = Math.max(0, state.landSquash - dtMs / 190);
  if (state.hitStop > 0) { state.hitStop -= dtMs; state.shake *= 0.8; return; } // impact freeze
  state.shake *= 0.86; if (state.shake < 0.05) state.shake = 0;
  state.hurtFlash = Math.max(0, state.hurtFlash - dtMs / 480);
  for (const beast of state.maze?.beasts ?? []) {
    beast.px += (beast.x - beast.px) * Math.min(1, dtMs / 190);
    beast.py += (beast.y - beast.py) * Math.min(1, dtMs / 190);
  }
  if (!state.playing) return;
  state.time += dtMs / 1000;
  state.oil = Math.max(0, state.oil - TUNING.oilPerSecond * (state.level.drainMul ?? 1) *
    dtMs / 1000 * (state.hurry && state.moving ? TUNING.hurryOil : 1) *
    (state.focus ? TUNING.focusDrainMul : 1)); // focus beam: wider light, faster burn
  if (state.oil > 30) state.lowOilWarned = false; // refilled: warn again next time it falls
  if (state.oil < 24 && !state.lowOilWarned) { state.lowOilWarned = true; sfx.lowOil(); showBanner("Low oil — find an oil flask!", 2100); }
  // Arrival grace: a step already in flight lands first — the flask or stair
  // it reaches can still save the lamp instead of dying mid-lane.
  if (state.oil <= 0 && !state.moveAnim) { setMusicUrgency(0); lampOut(); return; }
  if (state.oil <= 10) { // last 10%: heartbeat + ticking, accelerating as oil falls
    const urgency = (10 - state.oil) / 10;
    setMusicUrgency(urgency);
    state.heartTimer += dtMs;
    const beatMs = 920 - urgency * 500; // 920ms -> 420ms
    if (state.heartTimer >= beatMs) {
      state.heartTimer = 0;
      sfx.heartbeat(urgency, beatMs / 2000);
    }
  } else if (musicUrgency > 0) setMusicUrgency(0);
  // Tide gate breathes open and shut.
  if (state.maze.tideGate) {
    state.tideTimer += dtMs;
    if (state.tideTimer >= TUNING.tideGateMs) {
      state.tideTimer = 0;
      const gate = state.maze.tideGate;
      if (!(gate.x === state.player.x && gate.y === state.player.y)) {
        gate.open = !gate.open; sfx.tideGate();
        const c = cellCenterPx(gate.x, gate.y);
        spawnFloater(c.x, c.y - 24, gate.open ? "Tide gate open" : "Tide gate shut", "#bdf3ff");
      }
    }
  }
  moveBeasts(dtMs);
  hatchDens(dtMs);
  if (state.moveAnim) {
    const a = state.moveAnim; a.t += dtMs;
    const k = Math.min(1, a.t / a.dur), ease = 1 - Math.pow(1 - k, 3);
    state.player.px = a.fromX + (a.toX - a.fromX) * ease;
    state.player.py = a.fromY + (a.toY - a.fromY) * ease;
    state.moving = true;
    if (k >= 1) { state.moveAnim = null; state.moving = false; onArrive(); }
  } else {
    state.moving = false;
    let dir = state.queue.shift();
    // Buffered turn: the last direction pressed wins, so a tap mid-step still turns.
    if (!dir && state.held.size)
      dir = DIRS.find(d => d.name === state.lastDir && state.held.has(d.name))
        || DIRS.find(d => state.held.has(d.name));
    if (dir && !tryStep(dir)) state.queue = [];
  }
  hudTick += dtMs;
  if (hudTick > 90) { hudTick = 0; updateHud(); }
}
function updateHud(force = false) {
  $("timeVal").textContent = formatTime(state.time);
  $("stepVal").textContent = `${state.steps} / ${state.level.par}`;
  $("scoreVal").textContent = state.score;
  $("keyVal").textContent = state.hasKey ? "KEY ✓" : state.maze?.door.open ? "Door open" : "Find it";
  $("oilPct").textContent = `${Math.ceil(state.oil)}%`;
  $("oilFill").style.width = `${state.oil}%`;
  $("oilFill").style.filter = state.oil < 24 ? "hue-rotate(-24deg) saturate(1.5)" : "";
  $("oilBox").classList.toggle("critical", state.playing && state.oil <= 10);
  $("oilHint").textContent = state.oil <= 10 ? "⚠ Lamp dying — find oil NOW!" : "Wrong turns cost oil. Flasks refill the lamp.";
  $("mapPct").textContent = `${Math.round(exploredFloorPct() * 100)}% charted`;
  const relicLine = $("relicLine");
  if (relicLine && state.maze) {
    const gate = state.maze.shortcut;
    relicLine.textContent =
      `Relics ${state.relicsGot}/${(state.maze.relics || []).length} this floor` +
      (state.mode === "campaign" ? ` · ${state.totalRelics}/${TOTALS.relics} total` : "") +
      (state.chalk.size ? ` · ${state.chalk.size} chalk` : "") +
      (gate ? (gate.open ? " · Shortcut gate OPEN" :
        ` · Shortcut opens at ${Math.round(TUNING.shortcutAt * 100)}% charted`) : "") +
      (state.ngPlus > 0 ? ` · NG+${state.ngPlus}` : "");
  }
  // Hotbar live state: cooldowns, charges and toggles read at a glance (8 tools).
  const now = performance.now();
  const setTool = (id, sub, on, dim) => {
    const btn = $(id); if (!btn) return;
    const span = btn.querySelector("span"); if (span && span.textContent !== sub) span.textContent = sub;
    btn.classList.toggle("on", !!on); btn.classList.toggle("dim", !!dim);
  };
  $("hurryBtn")?.classList.toggle("on", state.hurry); // Shift and toggle agree
  setTool("flareBtn", now < state.flareReadyAt
    ? `F · reloading ${Math.ceil((state.flareReadyAt - now) / 1000)}s`
    : `F · −${TUNING.flareOil} oil · stun beasts`, false, now < state.flareReadyAt);
  setTool("chalkBtn", `C · ${state.chalk.size}/${TUNING.chalkMax} marks`, state.chalk.size > 0, false);
  setTool("focusBtn", state.focus ? "Q · ON · wider, burns faster" : "Q · wider light, faster burn", state.focus, false);
  setTool("reserveBtn", `G · +${TUNING.reserveOil} oil · ${state.reserve} left`, false, state.reserve <= 0);
  setTool("wardBtn", now < state.wardUntil
    ? `V · WARD ${Math.ceil((state.wardUntil - now) / 1000)}s — beasts flee`
    : now < state.wardReadyAt ? `V · recharging ${Math.ceil((state.wardReadyAt - now) / 1000)}s`
    : `V · −${TUNING.wardOil} oil · beasts flee 6s`, now < state.wardUntil, now >= state.wardUntil && now < state.wardReadyAt);
}
let lastMinimapAt = 0;
function frame(now) {
  const dt = Math.min(50, now - lastFrame); lastFrame = now;
  update(dt);
  updateCamera(state, dt);
  drawScene(ctx, state, now);
  if (now - lastMinimapAt >= 50) { lastMinimapAt = now; drawMinimap(mapCtx, state); } // 20fps map
  requestAnimationFrame(frame);
}

// --- Screenshot staging (?shot=...): real game states, advanced along the real solution. ---
function stageShot(kind) {
  state.frozen = true;
  CAM.mode = "auto"; // a saved zoom preference never restages the screenshots
  document.body.classList.add("shot"); // no entrance animations mid-fade in a still
  $("overlay").hidden = true;
  if (kind === "cover") { // finale climax: maze 124/124, salt ward up, chalk trail, gold route to EXIT
    startLevel(123, false); advanceAlongSolution(0.9);
    state.oil = 34; state.totalRelics = TOTALS.relics - 18; state.reserve = 1;
    // Staging: two hunters ahead on the gold route (the climax), the rest at the
    // start pier — none parked over the scene title or the YOU pill.
    const route = [...pathForPlayer(state.maze, state.maze.start, state.maze.brassKey, { hasKey: false }),
      ...pathForPlayer(state.maze, state.maze.brassKey, state.maze.door, { hasKey: true }).slice(1),
      ...pathForPlayer(state.maze, state.maze.door, state.maze.exit, { hasKey: true }).slice(1)];
    const at = route.findIndex(p => p.x === state.player.x && p.y === state.player.y);
    state.maze.beasts.forEach((b, i) => {
      const spot = i < 2 ? route[Math.min(route.length - 3, at + 8 + i * 8)] : state.maze.start;
      b.x = spot.x; b.y = spot.y; b.px = b.x; b.py = b.y;
      exploreAround(b.x, b.y, 2);
    });
    state.wardUntil = performance.now() + 6500; // ward ring visible; HUD reads a real 7s, not staging time
    state.focus = true;
    for (const pair of state.maze.portals) { exploreAround(pair.a.x, pair.a.y, 2); exploreAround(pair.b.x, pair.b.y, 2); }
    for (const s of state.maze.shrines) exploreAround(s.x, s.y, 2);
    for (const d of state.maze.dens) exploreAround(d.x, d.y, 2);
    refreshGoldRoute(3600);
    // Climax framing: camera holds keeper AND lighthouse in one readable frame
    // (real positions, 23px lanes) instead of the whole 55x39 floor at 14px.
    CAM.override = { x: (state.player.x + state.maze.exit.x) / 2 + 0.5,
      y: (state.player.y + state.maze.exit.y) / 2 + 0.5, cell: 23 };
    CAM.snap = true;
  } else if (kind === "map") { // the map filling in: most lanes explored, shortcut open
    startLevel(70, false); advanceAlongSolution(0.62);
    // Frame keeper, shrine, portal, den and lighthouse together at 24px lanes;
    // the minimap viewport frame shows where this view sits in the whole floor.
    CAM.override = { x: state.player.x - 0.5, y: state.player.y - 3.5, cell: 24 };
    CAM.snap = true;
    for (let y = 1; y < state.maze.h - 1; y += 2)
      for (let x = 1; x < state.maze.w - 1; x += 3)
        if ((x * 7 + y * 13) % 4 !== 0) exploreAround(x, y, 1); // most lanes charted, fog still ahead
    state.oil = 58; state.totalRelics = 271;
    if (state.maze.shortcut) state.maze.shortcut.open = true;
    refreshGoldRoute(3600);
  } else if (kind === "levels") { // level select: 124 mazes in 8 acts, daily seed, endless
    startLevel(0, false); advanceAlongSolution(0.3);
    state.oil = 76; refreshGoldRoute(3600);
    $("overlay").hidden = false;
    const grid = $("levelGrid"); // land exactly on the Act V head: no half-cut tiles
    const actV = grid?.querySelectorAll(".actHead")[4];
    if (grid && actV) grid.scrollTop = actV.offsetTop - grid.offsetTop - 2;
  } else if (kind === "win") {
    startLevel(123, false); advanceAlongSolution(0.97);
    state.score = 118420; state.totalTime = 11340; state.totalSteps = Math.round(TOTALS.par * 0.82);
    state.totalRelics = TOTALS.relics - 9; state.oil = 46; state.playing = true;
    exploreAround(state.maze.exit.x, state.maze.exit.y, 9);
    state.player.x = state.maze.exit.x; state.player.y = state.maze.exit.y;
    state.player.px = state.player.x; state.player.py = state.player.y;
    // Win card beside the lit lighthouse: exit framed right of the card.
    CAM.override = { x: state.maze.exit.x - 18, y: state.maze.exit.y - 7, cell: 23 };
    CAM.snap = true;
    state.fade = 0; // frozen staging never decays the level fade on its own
    levelCleared();
    const c = cellCenterPx(state.maze.exit.x, state.maze.exit.y);
    spawnBurst(c.x - 90, c.y - 190, "#ffd98f", 34, 3.6);
    spawnBurst(c.x + 60, c.y - 250, "#9fe8d8", 30, 3.4);
    updateHud(true);
    return;
  }
  state.playing = true;
  state.fade = 0;
  checkShortcut();
  if (kind === "map" && state.maze.shortcut) state.maze.shortcut.open = true;
  $("banner").hidden = true; // staging: no banner over the scene title
  particles.length = 0; floaters.length = 0; rings.length = 0;
  exploreAround(state.player.x, state.player.y, TUNING.pingRadius);
  refreshGoldRoute(3600);
  updateHud(true);
}
function advanceAlongSolution(fraction) {
  const maze = state.maze;
  const keyPath = pathForPlayer(maze, maze.start, maze.brassKey, { hasKey: false });
  const doorPath = pathForPlayer(maze, maze.brassKey, maze.door, { hasKey: true });
  const exitPath = pathForPlayer(maze, maze.door, maze.exit, { hasKey: true });
  const route = [...keyPath, ...doorPath.slice(1), ...exitPath.slice(1)];
  const at = Math.max(1, Math.min(route.length - 2, Math.floor(route.length * fraction)));
  for (let i = 0; i <= at; i++) {
    exploreAround(route[i].x, route[i].y, 2);
    for (const f of maze.flasks) if (f.x === route[i].x && f.y === route[i].y) f.taken = true;
    for (const r of maze.relics || []) if (r.x === route[i].x && r.y === route[i].y && !r.taken) {
      r.taken = true; state.relicsGot++;
    }
  }
  for (let i = 6; i <= at; i += 14) state.chalk.add(`${route[i].x},${route[i].y}`); // chalk trail
  const pos = route[at];
  state.player.x = pos.x; state.player.y = pos.y; state.player.px = pos.x; state.player.py = pos.y;
  state.player.face = route[at + 1].x >= pos.x ? 1 : -1;
  state.steps = at + Math.floor(at * 0.22); state.time = at * 1.35;
  state.score = state.levelIdx * 640 + state.maze.flasks.filter(f => f.taken).length * TUNING.scoreFlask +
    state.relicsGot * TUNING.scoreRelic + (at >= keyPath.length - 1 ? TUNING.scoreKey : 0) +
    Math.round(state.explored.size * 0.6);
  const passedKey = at >= keyPath.length - 1, passedDoor = at >= keyPath.length + doorPath.length - 2;
  state.keyTaken = passedKey; state.hasKey = passedKey && !passedDoor;
  if (passedDoor) maze.door.open = true;
  maze.beasts.forEach((beast, i) => { // park beasts in camera view, mid-hunt behind the keeper
    const near = route[Math.max(0, at - 7 - i * 9)]; // nearest hunter 7 steps back, clear of the YOU pill
    beast.x = near.x; beast.y = near.y; beast.px = near.x; beast.py = near.y;
    exploreAround(near.x, near.y, 2);
  });
}
function echoPingVisualOnly() {
  exploreAround(state.player.x, state.player.y, TUNING.pingRadius);
  state.pingFx = { x: state.player.x, y: state.player.y, at: performance.now() - 260 };
  const c = cellCenterPx(state.player.x, state.player.y);
  spawnBurst(c.x, c.y, "#ffb84d", 14, 2.2);
}

buildLevelGrid();
startLevel(0, false);
if (shotMode) stageShot(shotMode);
requestAnimationFrame(frame);
