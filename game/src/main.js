// main.js — game state, input (keyboard + mouse pathfinding), rules and the HUD.
// Fog Harbor Lighthouse: carry a shrinking lamp through five seeded fog mazes to the lit door.
import { LEVELS, TUNING, formatTime, rankFor } from "./config.js";
import { generateMaze, isOpen, pathForPlayer, DIRS } from "./maze.js";
import { drawScene, drawMinimap, layout, spawnBurst, spawnFloater } from "./render.js";
import { ensureAudio, toggleMute, sfx } from "./audio.js";

const $ = (id) => document.getElementById(id);
const stage = $("stage"), ctx = stage.getContext("2d");
const mapCtx = $("minimap").getContext("2d");
const params = new URLSearchParams(location.search);
const shotMode = params.get("shot"); // screenshot staging: cover | play | deep | win

const state = {
  levelIdx: 0, level: LEVELS[0], maze: null,
  player: { x: 1, y: 1, px: 1, py: 1, face: 1 },
  explored: new Set(), oil: 100, time: 0, steps: 0, score: 0,
  hasKey: false, keyTaken: false, playing: false, moving: false,
  queue: [], moveAnim: null, held: new Set(), hurry: false,
  pingFx: null, lastPing: 0, shake: 0, hurtFlash: 0, beastTimer: 0, tideTimer: 0,
  totalTime: 0, totalSteps: 0, lowOilWarned: false, finished: false,
};
let bannerTimer = null, lastFrame = performance.now(), hudTick = 0;

function showBanner(text, ms = 2400) {
  const b = $("banner"); b.textContent = text; b.hidden = false;
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => { b.hidden = true; }, ms);
}
function cellCenterPx(x, y) {
  const L = layout(state.maze);
  return { x: L.ox + (x + 0.5) * L.cell, y: L.oy + (y + 0.5) * L.cell };
}
function exploreAround(cx, cy, radius) {
  let fresh = 0;
  for (let y = cy - radius; y <= cy + radius; y++) for (let x = cx - radius; x <= cx + radius; x++) {
    if (x < 0 || y < 0 || x >= state.maze.w || y >= state.maze.h) continue;
    if (Math.hypot(x - cx, y - cy) > radius + 0.4) continue;
    const k = `${x},${y}`;
    if (!state.explored.has(k)) { state.explored.add(k); fresh++; }
  }
  return fresh;
}
function startLevel(idx, keepScore = true) {
  state.levelIdx = idx; state.level = LEVELS[idx];
  state.maze = generateMaze(state.level);
  state.player = { x: state.maze.start.x, y: state.maze.start.y, px: state.maze.start.x, py: state.maze.start.y, face: 1 };
  state.explored = new Set(); exploreAround(state.player.x, state.player.y, 3);
  state.oil = state.level.oil; state.time = 0; state.steps = 0;
  if (!keepScore) { state.score = 0; state.totalTime = 0; state.totalSteps = 0; }
  state.hasKey = false; state.keyTaken = false; state.queue = []; state.moveAnim = null;
  state.beastTimer = 0; state.tideTimer = 0; state.lowOilWarned = false; state.finished = false;
  $("levelName").textContent = `Level ${idx + 1} · ${state.level.name}`;
  $("levelDots").textContent = LEVELS.map((_, i) => i < idx ? "●" : i === idx ? "◉" : "○").join("");
  $("objective").textContent = idx === 0
    ? "目标 Objective: find the brass key 🗝, open the copper door, reach EXIT 灯塔门 →"
    : `目标 Objective: ${state.level.en} — key, copper door, then the lit EXIT →`;
  updateHud(true);
}
function beginRun() {
  ensureAudio();
  $("overlay").hidden = true;
  state.playing = true;
  startLevel(0, false);
  showBanner("🪔 灯亮了 — find the brass key, reach the lighthouse door!");
}
function tryStep(dir) {
  if (!state.playing || state.moveAnim) return false;
  const nx = state.player.x + dir.x, ny = state.player.y + dir.y;
  const door = state.maze.door;
  if (door.x === nx && door.y === ny && !door.open) {
    if (state.hasKey) {
      door.open = true; state.hasKey = false; sfx.door(); state.shake = 5;
      const c = cellCenterPx(nx, ny);
      spawnBurst(c.x, c.y, "#ffd98f", 26, 3); spawnFloater(c.x, c.y - 26, "铜门开了! Door open");
      showBanner("🗝 铜门开了 — the way to the lighthouse is open!");
    } else {
      sfx.bump(); state.shake = 4;
      showBanner("🔒 铜门锁着 — find the brass key first!", 1800);
      return false;
    }
  }
  if (!isOpen(state.maze, nx, ny, state)) { sfx.bump(); state.shake = Math.max(state.shake, 2.6); return false; }
  const dur = state.hurry ? TUNING.hurryMs : TUNING.walkMs;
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
  exploreAround(x, y, 3);
  for (const f of maze.flasks) {
    if (!f.taken && f.x === x && f.y === y) {
      f.taken = true; state.oil = Math.min(100, state.oil + TUNING.flaskOil);
      state.score += TUNING.scoreFlask; sfx.flask();
      const c = cellCenterPx(x, y);
      spawnBurst(c.x, c.y, "#ffb84d", 22, 2.8); spawnFloater(c.x, c.y - 24, `+油 OIL +${TUNING.flaskOil}`);
      showBanner("🪔 捡到油瓶 — lamp oil refilled!", 1500);
    }
  }
  if (maze.brassKey && !state.keyTaken && maze.brassKey.x === x && maze.brassKey.y === y) {
    state.keyTaken = true; state.hasKey = true; state.score += TUNING.scoreKey; sfx.key();
    const c = cellCenterPx(x, y);
    spawnBurst(c.x, c.y, "#ffe98a", 30, 3.2); spawnFloater(c.x, c.y - 26, "🗝 铜钥匙 BRASS KEY!");
    showBanner("🗝 拿到铜钥匙 — now open the copper door!", 2200);
  }
  const current = maze.currents.find(cu => cu.x === x && cu.y === y);
  if (current && !state.currentLock) {
    const nx = x + current.dir.x, ny = y + current.dir.y;
    if (isOpen(maze, nx, ny, state)) {
      state.currentLock = true; sfx.current();
      const c = cellCenterPx(x, y);
      spawnBurst(c.x, c.y, "#9fe8ff", 18, 2.6); spawnFloater(c.x, c.y - 24, `潮汐 ${current.dir.arrow} tide push!`, "#bdf3ff");
      state.queue.unshift(current.dir);
      setTimeout(() => { state.currentLock = false; }, 420);
    }
  }
  if (x === maze.exit.x && y === maze.exit.y) {
    // The lighthouse door is barred by the copper-door mechanism: the key is never optional,
    // even where a braided loop lets you slip around the gate itself.
    if (maze.door.open) levelCleared();
    else { sfx.bump(); state.shake = 4; showBanner("🔒 灯塔门被铜门机关锁着 — open the copper door with the brass key first!", 2400); }
  }
  updateHud(true);
}
function levelCleared() {
  state.playing = false; state.finished = true; sfx.win();
  const timeBonus = Math.max(0, Math.round(420 - state.time * 3));
  const stepBonus = Math.max(0, Math.round((state.level.par * 1.8 - state.steps) * 2));
  const oilBonus = Math.round(state.oil * 2);
  const gained = TUNING.scoreLevel + timeBonus + stepBonus + oilBonus;
  state.score += gained; state.totalTime += state.time;
  const c = cellCenterPx(state.maze.exit.x, state.maze.exit.y);
  for (let i = 0; i < 5; i++) setTimeout(() => spawnBurst(c.x + (Math.random() - 0.5) * 160, c.y - 60 - Math.random() * 90,
    ["#ffd98f", "#9fe8d8", "#ff9a7a", "#ffe98a"][i % 4], 30, 3.6), i * 170);
  state.shake = 3;
  const last = state.levelIdx >= LEVELS.length - 1;
  const card = document.querySelector(".card");
  if (last) {
    card.innerHTML = `<p class="kicker">灯塔重亮 · THE LIGHT BURNS AGAIN</p><h1>🏆 通关!</h1>
      <p class="sub">YOU LIT THE FOG HARBOR</p>
      <p class="story">Five mazes crossed, the bell rings over calm water.<br>
      总时间 Total time <b>${formatTime(state.totalTime)}</b> · 总步数 Steps <b>${state.totalSteps}</b><br>
      分数 Score <b>${state.score}</b> · 评级 Rank <b>${rankFor(state.score, state.totalSteps, 420)}</b></p>
      <button id="startBtn">再守一夜 · Play again</button>
      <p class="tiny">Try for S rank: fewer steps, more oil left, faster echoes.</p>`;
  } else {
    card.innerHTML = `<p class="kicker">第${state.levelIdx + 1}关通过 · LEVEL CLEAR</p><h1>✦ ${state.level.name}</h1>
      <p class="sub">${state.level.en.toUpperCase()}</p>
      <p class="story">⏱ 时间 Time <b>${formatTime(state.time)}</b> · 👣 步数 Steps <b>${state.steps}</b> (par ${state.level.par})<br>
      通关 +${TUNING.scoreLevel} · 速度 +${timeBonus} · 步数 +${stepBonus} · 余油 +${oilBonus}<br>
      本关得分 <b>+${gained}</b> · 总分 Score <b>${state.score}</b></p>
      <button id="startBtn">下一关 · Level ${state.levelIdx + 2} ${LEVELS[state.levelIdx + 1].name} →</button>
      <p class="tiny">The mist thickens. The fog beast is listening for your lamp.</p>`;
  }
  $("overlay").hidden = false;
  $("startBtn").addEventListener("click", () => {
    ensureAudio(); $("overlay").hidden = true; state.playing = true;
    if (last) startLevel(0, false); else startLevel(state.levelIdx + 1, true);
    showBanner(`第${state.levelIdx + 1}关 ${state.level.name} — ${state.level.en}`);
  });
  updateHud(true);
}
function lampOut() {
  state.playing = false; sfx.lose(); state.shake = 6;
  const card = document.querySelector(".card");
  card.innerHTML = `<p class="kicker">灯灭了 · THE LAMP WENT OUT</p><h1>🌫 雾吞没了你</h1>
    <p class="sub">THE MIST KEEPS THIS NIGHT</p>
    <p class="story">Your oil ran dry in ${state.level.name} after ${formatTime(state.time)} and ${state.steps} steps.
    Echo pings and hurrying burn oil — oil flasks 油瓶 and shorter routes keep the light alive.</p>
    <button id="startBtn">重新点灯 · Retry level ${state.levelIdx + 1}</button>
    <p class="tiny">Score kept: ${state.score}. The lighthouse is still waiting.</p>`;
  $("overlay").hidden = false;
  $("startBtn").addEventListener("click", () => {
    ensureAudio(); $("overlay").hidden = true; state.playing = true;
    startLevel(state.levelIdx, true); showBanner("🪔 重新点灯 — watch the oil this time.");
  });
}
function echoPing() {
  if (!state.playing) return;
  const now = performance.now();
  if (now - state.lastPing < TUNING.pingCooldownMs || state.oil <= TUNING.pingOil) return;
  state.lastPing = now; state.oil -= TUNING.pingOil; sfx.ping();
  const fresh = exploreAround(state.player.x, state.player.y, TUNING.pingRadius);
  state.score += fresh * TUNING.scorePingReveal;
  state.pingFx = { x: state.player.x, y: state.player.y, at: now };
  const c = cellCenterPx(state.player.x, state.player.y);
  spawnFloater(c.x, c.y - 30, `◎ 回声探雾 +${fresh} 格`, "#bdf3e8");
  updateHud(true);
}
function moveBeasts(dt) {
  state.beastTimer += dt;
  if (state.beastTimer < TUNING.beastStepMs) return;
  state.beastTimer = 0;
  for (const beast of state.maze.beasts) {
    const path = pathForPlayer(state.maze, beast, state.player, { hasKey: true });
    const chase = path.length > 1 && path.length <= 9;
    let next = null;
    if (chase) next = path[1];
    else {
      const options = DIRS.map(d => ({ x: beast.x + d.x, y: beast.y + d.y }))
        .filter(p => isOpen(state.maze, p.x, p.y, { hasKey: true }));
      if (options.length) next = options[Math.floor(Math.random() * options.length)];
    }
    if (next) { beast.x = next.x; beast.y = next.y; }
    if (beast.x === state.player.x && beast.y === state.player.y && state.playing) {
      state.oil = Math.max(0, state.oil - TUNING.beastDrain);
      state.hurtFlash = 1; state.shake = 9; sfx.beast();
      const c = cellCenterPx(state.player.x, state.player.y);
      spawnBurst(c.x, c.y, "#b48ce8", 30, 3.4);
      spawnFloater(c.x, c.y - 30, `雾兽吸走灯油 -${TUNING.beastDrain}!`, "#d9c2ff");
      showBanner("🌫 雾兽扑上来了 — it drank your lamp oil!", 1900);
      beast.x = beast.home.x; beast.y = beast.home.y; beast.px = beast.x; beast.py = beast.y;
      updateHud(true);
    }
  }
}
function update(dtMs) {
  if (state.frozen) return; // screenshot staging: hold the staged moment still
  state.shake *= 0.86; if (state.shake < 0.05) state.shake = 0;
  state.hurtFlash = Math.max(0, state.hurtFlash - dtMs / 480);
  for (const beast of state.maze?.beasts ?? []) {
    beast.px += (beast.x - beast.px) * Math.min(1, dtMs / 190);
    beast.py += (beast.y - beast.py) * Math.min(1, dtMs / 190);
  }
  if (!state.playing) return;
  state.time += dtMs / 1000;
  state.oil = Math.max(0, state.oil - TUNING.oilPerSecond * dtMs / 1000 * (state.hurry && state.moving ? TUNING.hurryOil : 1));
  if (state.oil < 24 && !state.lowOilWarned) { state.lowOilWarned = true; sfx.lowOil(); showBanner("⚠ 灯油将尽 — find an oil flask 油瓶!", 2100); }
  if (state.oil <= 0) { lampOut(); return; }
  // Tide gate breathes open and shut.
  if (state.maze.tideGate) {
    state.tideTimer += dtMs;
    if (state.tideTimer >= TUNING.tideGateMs) {
      state.tideTimer = 0;
      const gate = state.maze.tideGate;
      if (!(gate.x === state.player.x && gate.y === state.player.y)) {
        gate.open = !gate.open; sfx.tideGate();
        const c = cellCenterPx(gate.x, gate.y);
        spawnFloater(c.x, c.y - 24, gate.open ? "潮门开了 tide gate open" : "潮门关了 tide gate shut", "#bdf3ff");
      }
    }
  }
  moveBeasts(dtMs);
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
    if (!dir && state.held.size) dir = DIRS.find(d => state.held.has(d.name));
    if (dir && !tryStep(dir)) state.queue = [];
  }
  hudTick += dtMs;
  if (hudTick > 90) { hudTick = 0; updateHud(); }
}
function updateHud(force = false) {
  $("timeVal").textContent = formatTime(state.time);
  $("stepVal").textContent = state.steps;
  $("scoreVal").textContent = state.score;
  $("keyVal").textContent = state.hasKey ? "🗝 有!" : state.maze?.door.open ? "已开门" : "—";
  $("oilPct").textContent = `${Math.ceil(state.oil)}%`;
  $("oilFill").style.width = `${state.oil}%`;
  $("oilFill").style.filter = state.oil < 24 ? "hue-rotate(-24deg) saturate(1.5)" : "";
  const total = state.maze ? state.maze.w * state.maze.h : 1;
  $("mapPct").textContent = `${Math.round(state.explored.size / total * 100)}% explored 已探索`;
}
function frame(now) {
  const dt = Math.min(50, now - lastFrame); lastFrame = now;
  update(dt);
  drawScene(ctx, state, now);
  drawMinimap(mapCtx, state);
  requestAnimationFrame(frame);
}
// --- Input: keyboard walking, mouse pathfinding, buttons. ---
const KEY_DIRS = { arrowup: "up", w: "up", arrowdown: "down", s: "down", arrowleft: "left", a: "left", arrowright: "right", d: "right" };
addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (KEY_DIRS[k]) { e.preventDefault(); ensureAudio(); state.held.add(KEY_DIRS[k]); state.queue = []; }
  else if (k === "shift") state.hurry = true;
  else if (k === " " || k === "e") { e.preventDefault(); ensureAudio(); echoPing(); }
  else if (k === "r" && state.playing) { startLevel(state.levelIdx, true); showBanner("↺ 本关重开 — fresh lamp, same maze."); }
  else if (k === "m") $("muteBtn").textContent = toggleMute() ? "♪ Muted" : "♪ Sound";
  else if (k === "enter" && !$("overlay").hidden) $("startBtn")?.click();
});
addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  if (KEY_DIRS[k]) state.held.delete(KEY_DIRS[k]);
  if (k === "shift") state.hurry = false;
});
stage.addEventListener("click", (e) => {
  ensureAudio();
  if (!state.playing) return;
  const rect = stage.getBoundingClientRect(), L = layout(state.maze);
  const gx = Math.floor(((e.clientX - rect.left) * 880 / rect.width - L.ox) / L.cell);
  const gy = Math.floor(((e.clientY - rect.top) * 660 / rect.height - L.oy) / L.cell);
  if (gx < 0 || gy < 0 || gx >= state.maze.w || gy >= state.maze.h) return;
  const path = pathForPlayer(state.maze, state.player, { x: gx, y: gy }, state);
  if (path.length > 1) {
    state.queue = path.slice(1).map((p, i) => {
      const prev = path[i];
      return DIRS.find(d => d.x === p.x - prev.x && d.y === p.y - prev.y);
    });
    const c = cellCenterPx(gx, gy);
    spawnBurst(c.x, c.y, "#bdf3e8", 10, 1.8);
  } else showBanner("🌫 那里走不通 — no lane leads there (yet).", 1400);
});
$("startBtn").addEventListener("click", beginRun);
$("pingBtn").addEventListener("click", () => { ensureAudio(); echoPing(); });
$("restartBtn").addEventListener("click", () => { if (state.playing) { startLevel(state.levelIdx, true); showBanner("↺ 本关重开 — fresh lamp, same maze."); } });
$("muteBtn").addEventListener("click", () => { ensureAudio(); $("muteBtn").textContent = toggleMute() ? "♪ Muted" : "♪ Sound"; });

// --- Screenshot staging (?shot=...): real game states, advanced along the real solution. ---
function stageShot(kind) {
  state.frozen = true;
  $("overlay").hidden = true;
  if (kind === "cover") { startLevel(1, false); advanceAlongSolution(0.46); state.score = 740; state.oil = 71; }
  else if (kind === "play") { startLevel(0, false); advanceAlongSolution(0.3); state.score = 260; state.oil = 84; }
  else if (kind === "deep") { startLevel(3, false); advanceAlongSolution(0.45); state.score = 1680; state.oil = 52; }
  else if (kind === "win") {
    startLevel(4, false); advanceAlongSolution(0.97); state.score = 2480;
    state.totalTime = 412; state.totalSteps = 388; state.playing = true;
    state.player.x = state.maze.exit.x; state.player.y = state.maze.exit.y;
    state.player.px = state.player.x; state.player.py = state.player.y;
    levelCleared();
    return;
  }
  state.playing = true;
  echoPingVisualOnly();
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
    exploreAround(route[i].x, route[i].y, 3);
    for (const f of maze.flasks) if (f.x === route[i].x && f.y === route[i].y) f.taken = true;
  }
  const pos = route[at];
  state.player.x = pos.x; state.player.y = pos.y; state.player.px = pos.x; state.player.py = pos.y;
  state.player.face = route[at + 1].x >= pos.x ? 1 : -1;
  state.steps = at + Math.floor(at * 0.22); state.time = at * 1.35;
  const passedKey = at >= keyPath.length - 1, passedDoor = at >= keyPath.length + doorPath.length - 2;
  state.keyTaken = passedKey; state.hasKey = passedKey && !passedDoor;
  if (passedDoor) maze.door.open = true;
  maze.beasts.forEach((beast, i) => { // park beasts in view, mid-hunt behind the keeper
    const near = route[Math.max(0, at - 7 - i * 6)];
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

startLevel(0, false);
if (shotMode) stageShot(shotMode);
requestAnimationFrame(frame);
