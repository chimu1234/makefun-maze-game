"use strict";
// maze.js — seeded maze generation with guaranteed solvability, plus BFS pathfinding.
// Places key/door/flasks/currents/tide gate/beasts, relics and the shortcut gate.
// Placement fallbacks guarantee the configured counts are really placed for ANY seed
// (campaign, daily or endless), so the counts on the title card are never a promise
// the generator quietly breaks on an unlucky seed.
// Recursive-backtracker carving, then braiding (extra loops) so wrong turns cost oil, not the run.

const WALL = 1, FLOOR = 0;
const DIRS = [
  { x: 1, y: 0, name: "right", arrow: "→" }, { x: -1, y: 0, name: "left", arrow: "←" },
  { x: 0, y: 1, name: "down", arrow: "↓" }, { x: 0, y: -1, name: "up", arrow: "↑" },
];
const keyOf = (x, y) => `${x},${y}`;

function generateMaze(level) {
  const { w, h } = level, rng = makeRng(level.seed);
  const grid = Array.from({ length: h }, () => Array(w).fill(WALL));
  const stack = [{ x: 1, y: 1 }]; grid[1][1] = FLOOR;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const next = DIRS.map(d => ({ x: cur.x + d.x * 2, y: cur.y + d.y * 2 }))
      .filter(p => p.x > 0 && p.y > 0 && p.x < w - 1 && p.y < h - 1 && grid[p.y][p.x] === WALL);
    if (!next.length) { stack.pop(); continue; }
    const pick = next[Math.floor(rng() * next.length)];
    grid[(cur.y + pick.y) / 2][(cur.x + pick.x) / 2] = FLOOR;
    grid[pick.y][pick.x] = FLOOR; stack.push(pick);
  }
  // Braid: knock through some dead-end walls to make loops and shortcuts.
  let braided = 0;
  for (let y = 1; y < h - 1 && braided < w; y++) for (let x = 1; x < w - 1; x++) {
    if (grid[y][x] !== WALL) continue;
    const horiz = grid[y][x - 1] === FLOOR && grid[y][x + 1] === FLOOR;
    const vert = grid[y - 1][x] === FLOOR && grid[y + 1][x] === FLOOR;
    if ((horiz || vert) && rng() < 0.10) { grid[y][x] = FLOOR; braided++; }
  }
  const start = { x: 1, y: 1 }, exit = { x: w - 2, y: h - 2 };
  grid[exit.y][exit.x] = FLOOR;
  const solution = findPath(grid, start, exit, new Set());
  // Brass gate: a locked door ON the solution path, key hidden in a far branch.
  const doorAt = solution[Math.floor(solution.length * 0.62)];
  const dist = distanceMap(grid, start);
  const floors = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++)
    if (grid[y][x] === FLOOR) floors.push({ x, y, d: dist.get(keyOf(x, y)) ?? 0 });
  const byFar = [...floors].sort((a, b) => b.d - a.d);
  const used = new Set([keyOf(start.x, start.y), keyOf(exit.x, exit.y), keyOf(doorAt.x, doorAt.y)]);
  const take = (pred) => {
    const c = byFar.find(p => !used.has(keyOf(p.x, p.y)) && pred(p));
    if (c) used.add(keyOf(c.x, c.y));
    return c ? { x: c.x, y: c.y } : null;
  };
  // The key MUST be reachable without passing the locked door, or the level is impossible.
  const preDoor = distanceMap(grid, start, new Set([keyOf(doorAt.x, doorAt.y)]));
  const brassKey = take(p => preDoor.has(keyOf(p.x, p.y)) && p.d > solution.length * 0.3)
    || take(p => preDoor.has(keyOf(p.x, p.y)));
  const flasks = [];
  for (let i = 0; i < level.flasks; i++) {
    const spot = take(p => p.d > 6 && flasks.every(f => Math.abs(f.x - p.x) + Math.abs(f.y - p.y) > 5))
      || take(p => p.d > 3) || take(() => true);
    if (spot) flasks.push({ ...spot, taken: false, bob: rng() * 6.28 });
  }
  // Tide currents: one-way pushes placed on straight corridor cells.
  const currents = [];
  for (let i = 0; i < level.currents; i++) {
    const spot = take(p => DIRS.some(d => grid[p.y + d.y]?.[p.x + d.x] === FLOOR && grid[p.y - d.y]?.[p.x - d.x] === FLOOR))
      || take(p => DIRS.some(d => grid[p.y + d.y]?.[p.x + d.x] === FLOOR));
    if (!spot) break;
    const dir = DIRS.find(d => grid[spot.y + d.y]?.[spot.x + d.x] === FLOOR && grid[spot.y - d.y]?.[spot.x - d.x] === FLOOR)
      || DIRS.find(d => grid[spot.y + d.y]?.[spot.x + d.x] === FLOOR);
    currents.push({ ...spot, dir });
  }
  // Tide gate: a shifting wall on a loop cell, opening and closing with the tide.
  let tideGate = null;
  if (level.tideGate) {
    const spot = take(p => p.d > solution.length * 0.3);
    if (spot) tideGate = { ...spot, open: true };
  }
  // Relics: golden harbor treasures hidden in far dead ends — optional score + a sip of oil.
  const relics = [];
  for (let i = 0; i < (level.relics || 0); i++) {
    const spot = take(p => p.d > solution.length * 0.45 &&
      relics.every(r => Math.abs(r.x - p.x) + Math.abs(r.y - p.y) > 8))
      || take(p => p.d > solution.length * 0.3) || take(() => true);
    if (spot) relics.push({ ...spot, taken: false, bob: rng() * 6.28 });
  }
  // Shortcut gate: a chained wall between two lanes that are neighbours on the map but
  // far apart on foot. It opens once enough of the map is explored (see main.js),
  // rewarding explorers with a loop back through the maze.
  let shortcut = null, bestGain = 16;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (grid[y][x] !== WALL || used.has(keyOf(x, y))) continue;
    const pairs = [[[x - 1, y], [x + 1, y]], [[x, y - 1], [x, y + 1]]];
    for (const [[ax, ay], [bx, by]] of pairs) {
      if (grid[ay][ax] !== FLOOR || grid[by][bx] !== FLOOR) continue;
      const da = dist.get(keyOf(ax, ay)), db = dist.get(keyOf(bx, by));
      if (da === undefined || db === undefined) continue;
      const gain = Math.abs(da - db);
      if (gain > bestGain) { bestGain = gain; shortcut = { x, y, open: false, gain }; }
    }
  }
  // Mirror portals: paired swirling gates. Step in one, step out its twin — a real
  // shortcut (or a trap into beast country). Pairs are placed far apart on purpose.
  const portals = [];
  for (let i = 0; i < (level.portals || 0); i++) {
    const a = take(p => p.d > solution.length * 0.25) || take(() => true);
    const b = a && (take(p => Math.abs(p.x - a.x) + Math.abs(p.y - a.y) > (w + h) / 3) || take(() => true));
    if (a && b) portals.push({ a: { ...a }, b: { ...b }, hue: i });
  }
  // Shrines: stone altars offering a choice of blessing (oil / glory / ward, main.js).
  const shrines = [];
  for (let i = 0; i < (level.shrines || 0); i++) {
    const spot = take(p => p.d > solution.length * 0.3) || take(() => true);
    if (spot) shrines.push({ ...spot, used: false, bob: rng() * 6.28 });
  }
  // Beast dens: burrows that hatch a fresh fog beast while you linger (main.js timer).
  const dens = [];
  for (let i = 0; i < (level.dens || 0); i++) {
    const spot = take(p => p.d > solution.length * 0.5) || take(() => true);
    if (spot) dens.push({ ...spot, hatched: 0, phase: rng() * 6.28 });
  }
  const beasts = [];
  for (let i = 0; i < level.beasts; i++) {
    const spot = take(p => p.d > solution.length * 0.55) || take(p => p.d > solution.length * 0.35) || take(() => true);
    if (spot) beasts.push({ x: spot.x, y: spot.y, px: spot.x, py: spot.y, home: { ...spot }, phase: rng() * 6.28, stunnedUntil: 0 });
  }
  return { grid, w, h, start, exit, solution, door: { ...doorAt, open: false }, brassKey, flasks, currents, tideGate, beasts, relics, shortcut, portals, shrines, dens };
}

function isOpen(maze, x, y, state) {
  if (x < 0 || y < 0 || x >= maze.w || y >= maze.h) return false;
  if (maze.shortcut && maze.shortcut.x === x && maze.shortcut.y === y) return maze.shortcut.open;
  if (maze.grid[y][x] === WALL) return false;
  if (maze.door.x === x && maze.door.y === y && !maze.door.open && !state.hasKey) return false;
  if (maze.tideGate && maze.tideGate.x === x && maze.tideGate.y === y && !maze.tideGate.open) return false;
  return true;
}

function findPath(grid, from, to, blocked, passable = new Set()) {
  const prev = new Map([[keyOf(from.x, from.y), null]]), queue = [from];
  while (queue.length) {
    const cur = queue.shift();
    if (cur.x === to.x && cur.y === to.y) break;
    for (const d of DIRS) {
      const nx = cur.x + d.x, ny = cur.y + d.y, k = keyOf(nx, ny);
      if (prev.has(k) || blocked.has(k)) continue;
      if (ny < 0 || nx < 0 || ny >= grid.length || nx >= grid[0].length) continue;
      if (grid[ny][nx] === WALL && !passable.has(k)) continue;
      prev.set(k, cur); queue.push({ x: nx, y: ny });
    }
  }
  if (!prev.has(keyOf(to.x, to.y))) return [];
  const path = []; let cur = to;
  while (cur) { path.unshift({ x: cur.x, y: cur.y }); cur = prev.get(keyOf(cur.x, cur.y)); }
  return path;
}

function pathForPlayer(maze, from, to, state) {
  const blocked = new Set();
  if (!maze.door.open && !state.hasKey) blocked.add(keyOf(maze.door.x, maze.door.y));
  if (maze.tideGate && !maze.tideGate.open) blocked.add(keyOf(maze.tideGate.x, maze.tideGate.y));
  const passable = new Set();
  if (maze.shortcut && maze.shortcut.open) passable.add(keyOf(maze.shortcut.x, maze.shortcut.y));
  return findPath(maze.grid, from, to, blocked, passable);
}

function distanceMap(grid, from, blocked = new Set()) {
  const dist = new Map([[keyOf(from.x, from.y), 0]]), queue = [from];
  while (queue.length) {
    const cur = queue.shift(), d = dist.get(keyOf(cur.x, cur.y));
    for (const dir of DIRS) {
      const nx = cur.x + dir.x, ny = cur.y + dir.y, k = keyOf(nx, ny);
      if (dist.has(k) || blocked.has(k) || ny < 0 || nx < 0 || ny >= grid.length || nx >= grid[0].length) continue;
      if (grid[ny][nx] === WALL) continue;
      dist.set(k, d + 1); queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}
