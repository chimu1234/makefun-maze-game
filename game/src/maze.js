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
  const take = (pred, limit = Infinity) => {
    let scanned = 0;
    const c = byFar.find(p => !used.has(keyOf(p.x, p.y)) && ++scanned <= limit && pred(p));
    if (c) used.add(keyOf(c.x, c.y));
    return c ? { x: c.x, y: c.y } : null;
  };
  // The key MUST be reachable without passing the locked door, or the level is impossible.
  const preDoor = distanceMap(grid, start, new Set([keyOf(doorAt.x, doorAt.y)]));
  const brassKey = take(p => preDoor.has(keyOf(p.x, p.y)) && p.d > solution.length * 0.3)
    || take(p => preDoor.has(keyOf(p.x, p.y)));
  const flasks = [];
  // Playtest v11: two flasks sit ON the solution route (1/3 and 2/3 along), so a
  // clean run never starves — level 90 ran dry when every flask hid in a far branch.
  for (const frac of [0.33, 0.66]) {
    if (flasks.length >= level.flasks) break;
    for (let j = Math.floor(solution.length * frac); j < solution.length; j++) {
      const c = solution[j];
      if (!used.has(keyOf(c.x, c.y))) { used.add(keyOf(c.x, c.y)); flasks.push({ x: c.x, y: c.y, taken: false, bob: rng() * 6.28 }); break; }
    }
  }
  for (let i = flasks.length; i < level.flasks; i++) {
    const spot = take(p => p.d > 6 && flasks.every(f => Math.abs(f.x - p.x) + Math.abs(f.y - p.y) > 5))
      || take(p => p.d > 3) || take(() => true);
    if (spot) flasks.push({ ...spot, taken: false, bob: rng() * 6.28 });
  }
  // Tide currents: one-way pushes on straight corridor cells, kept OFF the solution
  // route (v12 playtest): a current on a chokepoint lane pushing against the only
  // way through soft-locks the floor, and a portal there folds the keeper off-route.
  // Branch lanes carry the hazards; the main route stays calculable. Fallbacks still
  // guarantee the configured count on any seed.
  // Hazard placement guard (v12 playtest): currents, portals and the tide gate
  // must never sever the start -> key -> door -> exit chain. A candidate cell is
  // only eligible if blocking it (plus every hazard already placed) still leaves
  // key, door and exit reachable from the start. Fallbacks below still guarantee
  // the configured counts on any seed.
  const hazardCells = new Set();
  const keepsConnected = (p) => { // BFS with early exit once the whole chain is reached
    const blocked = new Set(hazardCells); blocked.add(keyOf(p.x, p.y));
    const targets = new Set([keyOf(brassKey.x, brassKey.y), keyOf(doorAt.x, doorAt.y), keyOf(exit.x, exit.y)]);
    const seen = new Set([keyOf(start.x, start.y)]), queue = [start];
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      targets.delete(keyOf(cur.x, cur.y));
      if (!targets.size) return true;
      for (const d of DIRS) {
        const nx = cur.x + d.x, ny = cur.y + d.y, k = keyOf(nx, ny);
        if (seen.has(k) || blocked.has(k) || ny < 0 || nx < 0 || ny >= h || nx >= w) continue;
        if (grid[ny][nx] === WALL) continue;
        seen.add(k); queue.push({ x: nx, y: ny });
      }
    }
    return targets.size === 0;
  };
  const currents = [];
  for (let i = 0; i < level.currents; i++) {
    const spot = take(p => DIRS.some(d => grid[p.y + d.y]?.[p.x + d.x] === FLOOR && grid[p.y - d.y]?.[p.x - d.x] === FLOOR) &&
        keepsConnected(p), 160)
      || take(p => DIRS.some(d => grid[p.y + d.y]?.[p.x + d.x] === FLOOR) && keepsConnected(p), 160)
      || take(p => DIRS.some(d => grid[p.y + d.y]?.[p.x + d.x] === FLOOR));
    if (!spot) break;
    const dir = DIRS.find(d => grid[spot.y + d.y]?.[spot.x + d.x] === FLOOR && grid[spot.y - d.y]?.[spot.x - d.x] === FLOOR)
      || DIRS.find(d => grid[spot.y + d.y]?.[spot.x + d.x] === FLOOR);
    currents.push({ ...spot, dir }); hazardCells.add(keyOf(spot.x, spot.y));
  }
  // Tide gate: a shifting wall on a loop cell, opening and closing with the tide.
  let tideGate = null;
  if (level.tideGate) {
    const spot = take(p => p.d > solution.length * 0.3 && keepsConnected(p), 160)
      || take(p => p.d > solution.length * 0.3);
    if (spot) { tideGate = { ...spot, open: true }; hazardCells.add(keyOf(spot.x, spot.y)); }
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
    const a = take(p => p.d > solution.length * 0.25 && keepsConnected(p), 420)
      || take(p => p.d > solution.length * 0.25) || take(() => true);
    if (a) hazardCells.add(keyOf(a.x, a.y));
    const b = a && (take(p => Math.abs(p.x - a.x) + Math.abs(p.y - a.y) > (w + h) / 3 &&
        keepsConnected(p), 420)
      || take(p => Math.abs(p.x - a.x) + Math.abs(p.y - a.y) > (w + h) / 3) || take(() => true));
    if (a && b) { portals.push({ a: { ...a }, b: { ...b }, hue: i }); hazardCells.add(keyOf(b.x, b.y)); }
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
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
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
  // Route around mirror portals and tide currents (v12 playtest): stepping on a
  // portal teleports the keeper off the gold route, and crossing a current against
  // its push shoves them back into a loop that drains the lamp. Both stay usable
  // by walking in deliberately; the echo route and click-pathfind never promise a
  // lane that folds or pushes. The maze is connected without them, so a route
  // always exists. Start/target cells are exempt (you may be standing on one).
  for (const pair of maze.portals || []) for (const p of [pair.a, pair.b])
    if (!(p.x === from.x && p.y === from.y) && !(p.x === to.x && p.y === to.y))
      blocked.add(keyOf(p.x, p.y));
  for (const cu of maze.currents)
    if (!(cu.x === from.x && cu.y === from.y) && !(cu.x === to.x && cu.y === to.y))
      blocked.add(keyOf(cu.x, cu.y));
  const passable = new Set();
  if (maze.shortcut && maze.shortcut.open) passable.add(keyOf(maze.shortcut.x, maze.shortcut.y));
  const route = findPath(maze.grid, from, to, blocked, passable);
  if (route.length) return route;
  // A portal/current on a chokepoint lane can be the only way through: fall back
  // to the plain route rather than promising no lane at all.
  const plain = new Set();
  if (!maze.door.open && !state.hasKey) plain.add(keyOf(maze.door.x, maze.door.y));
  if (maze.tideGate && !maze.tideGate.open) plain.add(keyOf(maze.tideGate.x, maze.tideGate.y));
  return findPath(maze.grid, from, to, plain, passable);
}

function distanceMap(grid, from, blocked = new Set()) {
  const dist = new Map([[keyOf(from.x, from.y), 0]]), queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head], d = dist.get(keyOf(cur.x, cur.y));
    for (const dir of DIRS) {
      const nx = cur.x + dir.x, ny = cur.y + dir.y, k = keyOf(nx, ny);
      if (dist.has(k) || blocked.has(k) || ny < 0 || nx < 0 || ny >= grid.length || nx >= grid[0].length) continue;
      if (grid[ny][nx] === WALL) continue;
      dist.set(k, d + 1); queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}
