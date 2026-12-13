"use strict";
// render.js — all drawing: pseudo-3D harbor walls, props, lamp light in layered fog,
// lighthouse exit with sweeping beam, relics, shortcut gate, minimap, particles/rings.
// Canvas-drawn art only (no image files). Reads state, never mutates game rules.
const P = PALETTE;
const VW = 940, VH = 680; // stage size; the maze fills most of it, HUD sits beside it

const particles = [], floaters = [], rings = [];
// Effect clock: while paused, ward rings / gold route / stuns / ping rings
// read the pause instant instead of real time, so they freeze with the game
// instead of expiring behind the pause card and resurrecting on resume
// (their deadlines are shifted in setPaused, input.js).
function fxNow() { return state.paused && state.pausedAt ? state.pausedAt : performance.now(); }
function spawnBurst(x, y, color, n = 16, speed = 2.4) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, v = (0.4 + Math.random()) * speed;
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.7, life: 1, decay: 0.016 + Math.random() * 0.02, color, r: 2 + Math.random() * 3.4 });
  }
  if (particles.length > 420) particles.splice(0, particles.length - 420); // cap the spray
}
function spawnRing(x, y, color = "#bdf3e8", maxR = 64) {
  rings.push({ x, y, color, r: 6, maxR, life: 1 });
  if (rings.length > 24) rings.splice(0, rings.length - 24);
}
function spawnFloater(x, y, text, color = "#ffe29a") {
  floaters.push({ x, y, text, color, life: 1 });
  if (floaters.length > 24) floaters.splice(0, floaters.length - 24);
}
function hash(x, y) { let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635; n = (n ^ (n >> 13)) * 1274126177; return ((n ^ (n >> 16)) >>> 0) / 4294967295; }
// --- Zoom camera (v12) -------------------------------------------------------
// Small floors fit the stage whole. Large floors (the 55x39 finale fitted at 14px
// cells, keeper and lighthouse unreadable) render at a readable 26px cell and the
// camera follows the keeper smoothly; Z / mouse wheel cycles auto -> fit whole
// floor -> closer (32px). The minimap draws the camera viewport, and an edge pill
// points at the objective whenever it is off-screen. layout() is pure: it reads
// CAM, which updateCamera() advances once per frame (main.js frame loop).
const CAM = { x: null, y: null, cell: null, snap: true, override: null, lastL: null, leadX: 0, leadY: 0,
  mode: ["auto", "fit", "close"].includes(storeGet("fogHarborPrefs")?.zoom)
    ? storeGet("fogHarborPrefs").zoom : "auto" }; // keeper's zoom survives a reload
const CAM_TOP = 84; // play area starts under the scene title
function fitCell(maze) { return Math.floor(Math.min((VW - 36) / maze.w, (VH - 104) / maze.h)); }
function camTargetCell(maze) {
  const fit = fitCell(maze);
  if (CAM.mode === "fit") return fit;
  if (CAM.mode === "close") return Math.max(fit, 32);
  return Math.max(fit, 26); // auto: never smaller than a readable 26px lane
}
function snapCamera() { CAM.snap = true; CAM.override = null; }
function cycleZoom(dir = 1) {
  const modes = ["auto", "fit", "close"];
  CAM.mode = modes[(modes.indexOf(CAM.mode) + dir + modes.length) % modes.length];
  CAM.override = null;
  storeSet("fogHarborPrefs", { ...(storeGet("fogHarborPrefs") || {}), zoom: CAM.mode });
  return { auto: "Camera: follow keeper (26px lanes) — Z / wheel to zoom",
    fit: "Camera: whole floor fitted — Z / wheel to zoom",
    close: "Camera: closer (32px lanes) — Z / wheel to zoom" }[CAM.mode];
}
function clampCam(maze, cell, x, y) {
  const viewW = VW / cell, viewH = (VH - CAM_TOP) / cell;
  const cx = maze.w <= viewW ? maze.w / 2
    : Math.max(viewW / 2 - 0.7, Math.min(maze.w - viewW / 2 + 0.7, x));
  const cy = maze.h <= viewH ? maze.h / 2
    : Math.max(viewH / 2 - 0.7, Math.min(maze.h - viewH / 2 + 0.7, y));
  return { x: cx, y: cy };
}
function updateCamera(state, dtMs) {
  if (!state.maze) return;
  const maze = state.maze, target = CAM.override ? CAM.override.cell : camTargetCell(maze);
  if (CAM.cell === null || CAM.snap || state.frozen) CAM.cell = target;
  else CAM.cell += (target - CAM.cell) * Math.min(1, dtMs / 160); // smooth zoom
  let tx, ty;
  if (CAM.override) { tx = CAM.override.x; ty = CAM.override.y; }
  else { // follow with eased look-ahead (camera-systems skill): lead the keeper's
    // facing/move direction, eased so a direction flip never whips the view
    let wantX = state.player.face * 1.1, wantY = 0;
    if (state.moveAnim) {
      wantX += (state.moveAnim.toX - state.moveAnim.fromX) * 1.4;
      wantY += (state.moveAnim.toY - state.moveAnim.fromY) * 1.4;
    }
    const leadK = CAM.snap || state.frozen ? 1 : 1 - Math.exp(-dtMs / 220);
    CAM.leadX += (wantX - CAM.leadX) * leadK;
    CAM.leadY += (wantY - CAM.leadY) * leadK;
    tx = state.player.px + 0.5 + CAM.leadX;
    ty = state.player.py + 0.5 + CAM.leadY;
  }
  // A staging override frames an exact composition (may show harbor water past
  // the maze edge); live follow always clamps inside the floor.
  const clamped = CAM.override ? { x: tx, y: ty } : clampCam(maze, CAM.cell, tx, ty);
  if (CAM.x === null || CAM.snap || state.frozen || REDUCED_MOTION) {
    CAM.x = clamped.x; CAM.y = clamped.y; CAM.snap = false;
  } else { // deadzone + exponential follow: no jitter, no lag behind a hurry
    const dz = 1.4;
    const gx = Math.abs(clamped.x - CAM.x) > dz ? clamped.x - Math.sign(clamped.x - CAM.x) * dz : CAM.x;
    const gy = Math.abs(clamped.y - CAM.y) > dz ? clamped.y - Math.sign(clamped.y - CAM.y) * dz : CAM.y;
    const k = 1 - Math.exp(-dtMs / 135);
    CAM.x += (gx - CAM.x) * k; CAM.y += (gy - CAM.y) * k;
    if (!CAM.override) {
      const settled = clampCam(maze, CAM.cell, CAM.x, CAM.y);
      CAM.x = settled.x; CAM.y = settled.y;
    }
  }
}
function layout(maze, state = null) {
  const cell = CAM.cell ?? camTargetCell(maze);
  let ox, oy;
  if (cell * maze.w <= VW - 24 && cell * maze.h <= VH - 96 && !CAM.override) {
    ox = Math.round((VW - cell * maze.w) / 2); // whole floor fits: centred, static
    oy = Math.round((VH - cell * maze.h) / 2) + 38;
  } else {
    const center = CAM.x !== null ? { x: CAM.x, y: CAM.y }
      : clampCam(maze, cell, state ? state.player.px + 0.5 : maze.w / 2,
          state ? state.player.py + 0.5 : maze.h / 2);
    ox = Math.round(VW / 2 - center.x * cell); // whole pixels: crisper lanes, no shimmer
    oy = Math.round(CAM_TOP + (VH - CAM_TOP) / 2 - center.y * cell);
  }
  return { cell, ox, oy,
    x0: Math.max(0, Math.floor(-ox / cell) - 1), x1: Math.min(maze.w - 1, Math.ceil((VW - ox) / cell) + 1),
    y0: Math.max(0, Math.floor(-oy / cell) - 1), y1: Math.min(maze.h - 1, Math.ceil((VH - oy) / cell) + 1) };
}
const cx = (L, x) => L.ox + (x + 0.5) * L.cell;
const REDUCED_MOTION = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
function actTint(state) { // each act wing has its own hue; daily/endless cycle by depth
  const act = state.level.act >= 0 ? state.level.act : (state.depth || 1) % ACT_TINTS.length;
  return ACT_TINTS[act % ACT_TINTS.length];
}
const cy = (L, y) => L.oy + (y + 0.5) * L.cell;

function drawScene(ctx, state, now) {
  const { maze } = state, L = layout(maze, state), t = now / 1000;
  // Particles/floaters/rings spawn in screen px; shift them with the camera so a
  // burst stays glued to its lane while the view follows the keeper.
  if (CAM.lastL && (CAM.lastL.ox !== L.ox || CAM.lastL.oy !== L.oy || CAM.lastL.cell !== L.cell)) {
    const ratio = L.cell / CAM.lastL.cell;
    const shift = (p) => { // screen_new = ox_new + (screen_old - ox_old) * cell ratio
      p.x = L.ox + (p.x - CAM.lastL.ox) * ratio;
      p.y = L.oy + (p.y - CAM.lastL.oy) * ratio;
      if (p.maxR) { p.maxR *= ratio; p.r *= ratio; }
    };
    particles.forEach(shift); floaters.forEach(shift); rings.forEach(shift);
  }
  CAM.lastL = L;
  drawHarborWater(ctx, t);
  ctx.save();
  if (state.shake > 0.2 && !REDUCED_MOTION) { // trauma shake: summed sines, never random buzz
    const s = state.shake * state.shake * 0.16;
    ctx.translate(Math.sin(t * 47) * s + Math.sin(t * 31) * s * 0.6,
                  Math.cos(t * 41) * s + Math.sin(t * 23) * s * 0.6);
  }
  drawFloor(ctx, state, L, t);
  drawCurrents(ctx, state, L, t);
  drawShortcut(ctx, state, L, t);
  drawWalls(ctx, state, L, t);
  drawFogAndLight(ctx, state, L, t); // fog is an edge tint UNDER the actors, never over them
  drawGoldRoute(ctx, state, L, t);
  drawChalkMarks(ctx, state, L, t);
  drawPortalsShrinesDens(ctx, state, L, t);
  drawPickups(ctx, state, L, t);
  drawGateAndDoor(ctx, state, L, t);
  drawLighthouseExit(ctx, state, L, t);
  maze.beasts.forEach((beast, i) => drawFogBeast(ctx, beast, L, t, i === 0, state)); // label only the nearest hunter
  drawSaltWard(ctx, state, L, t); // under the keeper so the YOU pill stays on top
  drawPlayer(ctx, state, L, t);
  drawPingRing(ctx, state, L, t);
  drawParticles(ctx);
  drawRings(ctx);
  drawFloaters(ctx);
  ctx.restore();
  if (state.fade > 0.01) { // level transition: fade in from harbor dark
    ctx.fillStyle = `rgba(2,9,16,${Math.min(0.92, state.fade)})`;
    ctx.fillRect(0, 0, VW, VH);
  }
  drawSceneTitle(ctx, state, t);
  drawObjectiveArrow(ctx, state, L, t);
  drawCameraPill(ctx, state, L);
}

// With a follow camera the objective can sit off-screen: an edge pill points at it
// with the real BFS step count, so zooming in never costs the keeper their bearing.
function drawObjectiveArrow(ctx, state, L, t) {
  if (!state.playing || !document.getElementById("overlay")?.hidden) return; // cards carry their own message
  const maze = state.maze;
  const target = maze.door.open ? { ...maze.exit, label: "EXIT" }
    : state.hasKey ? { ...maze.door, label: "DOOR" }
    : { ...maze.brassKey, label: "KEY" };
  const tx = cx(L, target.x), ty = cy(L, target.y);
  if (tx > 64 && tx < VW - 64 && ty > 104 && ty < VH - 44) return; // on screen already
  // BFS step count, cached: it only changes when the keeper, objective or a
  // gate changes — not 60 times a second while the pill sits on the edge.
  const cacheKey = [state.player.x, state.player.y, target.label, maze.door.open,
    state.hasKey, maze.tideGate?.open, maze.shortcut?.open].join("|");
  if (drawObjectiveArrow.cache?.maze !== maze || drawObjectiveArrow.cache?.key !== cacheKey) {
    const path = pathForPlayer(maze, state.player, target, state);
    drawObjectiveArrow.cache = { maze, key: cacheKey,
      steps: path.length > 1 ? path.length - 1
        : Math.abs(target.x - state.player.x) + Math.abs(target.y - state.player.y) };
  }
  const steps = drawObjectiveArrow.cache.steps;
  const px = Math.max(86, Math.min(VW - 86, tx)), py = Math.max(116, Math.min(VH - 40, ty));
  const a = Math.atan2(ty - py, tx - px);
  const pulse = 1 + Math.sin(t * 4) * 0.05;
  ctx.save(); ctx.translate(px, py); ctx.scale(pulse, pulse);
  ctx.font = "900 15px sans-serif"; ctx.textAlign = "center";
  const label = `${target.label} · ${steps} steps`, w = ctx.measureText(label).width + 52;
  ctx.fillStyle = "rgba(6,26,36,0.92)"; roundRect(ctx, -w / 2, -17, w, 34, 999); ctx.fill();
  ctx.strokeStyle = "rgba(255,205,100,0.95)"; ctx.lineWidth = 1.8;
  roundRect(ctx, -w / 2, -17, w, 34, 999); ctx.stroke();
  ctx.save(); ctx.translate(-w / 2 + 20, 0); ctx.rotate(a);
  ctx.fillStyle = "#ffd76e"; ctx.beginPath();
  ctx.moveTo(9, 0); ctx.lineTo(-6, -6.5); ctx.lineTo(-6, 6.5); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#ffe9b0"; ctx.fillText(label, 12, 5.5);
  ctx.restore();
}
function drawCameraPill(ctx, state, L) {
  if (!state.playing || !document.getElementById("overlay")?.hidden) return;
  const fitted = L.cell * state.maze.w <= VW - 24 && L.cell * state.maze.h <= VH - 96;
  const label = CAM.mode === "fit" ? "CAMERA fit whole floor · Z zoom"
    : fitted ? `CAMERA whole floor · ${Math.round(L.cell)}px lanes · Z zoom`
    : `CAMERA follow · ${Math.round(L.cell)}px lanes · Z / wheel zoom · map shows view`;
  ctx.font = "800 12.5px sans-serif"; ctx.textAlign = "left";
  const w = ctx.measureText(label).width + 24;
  ctx.fillStyle = "rgba(6,26,36,0.82)"; roundRect(ctx, 14, VH - 40, w, 27, 999); ctx.fill();
  ctx.strokeStyle = "rgba(160,220,205,0.45)"; ctx.lineWidth = 1.2;
  roundRect(ctx, 14, VH - 40, w, 27, 999); ctx.stroke();
  ctx.fillStyle = "#bfe3d8"; ctx.fillText(label, 26, VH - 22);
}

function drawHarborWater(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, VH);
  g.addColorStop(0, "#081f30"); g.addColorStop(0.55, "#051624"); g.addColorStop(1, "#020d16");
  ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
  ctx.strokeStyle = "rgba(140,210,200,0.08)"; ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const y = 18 + i * 26 + Math.sin(t * 0.7 + i) * 3, x = (hash(i, 7) * 820 + t * (6 + i % 5)) % 900 - 20;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 22, y - 5, x + 44, y); ctx.quadraticCurveTo(x + 66, y + 5, x + 88, y); ctx.stroke();
  }
  // Water shimmer: twinkling sparkles + a moon-glitter column on the harbor.
  for (let i = 0; i < 90; i++) {
    const sx = hash(i, 31) * VW, sy = 40 + hash(i, 47) * 620;
    const tw = Math.max(0, Math.sin(t * (1.6 + hash(i, 3) * 2.4) + i * 2.7));
    if (tw < 0.55) continue;
    ctx.fillStyle = `rgba(190,235,225,${(tw - 0.55) * 0.5})`;
    ctx.fillRect(sx, sy, 5 + tw * 7, 1.6);
  }
  for (let i = 0; i < 22; i++) {
    const gy = 168 + i * 21, gx = 42 + Math.sin(t * 1.3 + i * 1.9) * (4 + i * 0.7);
    ctx.fillStyle = `rgba(255,240,195,${0.16 - i * 0.006})`;
    ctx.fillRect(gx - 7 - i * 0.4, gy, 14 + i * 0.8, 2.2);
  }
  // Moon glow top-left, soft and calm.
  const moon = ctx.createRadialGradient(42, 150, 4, 42, 150, 120);
  moon.addColorStop(0, "rgba(255,244,205,0.28)"); moon.addColorStop(0.18, "rgba(255,244,205,0.08)"); moon.addColorStop(1, "rgba(255,244,205,0)");
  ctx.fillStyle = moon; ctx.beginPath(); ctx.arc(42, 150, 120, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#fff3cf"; ctx.beginPath(); ctx.arc(42, 150, 16, 0, 6.283); ctx.fill();
  ctx.fillStyle = "rgba(220,205,160,0.5)";
  ctx.beginPath(); ctx.arc(36, 145, 3.4, 0, 6.283); ctx.arc(49, 156, 2.6, 0, 6.283); ctx.fill();
}

function drawFloor(ctx, state, L, t) {
  const { maze } = state, c = L.cell;
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  roundRect(ctx, L.ox - 12, L.oy - 4, maze.w * c + 24, maze.h * c + 26, 18); ctx.fill();
  // Prop-free cells, computed once per maze instead of rebuilt every frame.
  const specialCells = maze.specialCells ??= new Set([`${maze.start.x},${maze.start.y}`, `${maze.exit.x},${maze.exit.y}`,
    `${maze.door.x},${maze.door.y}`,
    ...maze.flasks.map(f => `${f.x},${f.y}`), ...(maze.relics || []).map(r => `${r.x},${r.y}`),
    ...maze.currents.map(cu => `${cu.x},${cu.y}`),
    ...(maze.brassKey ? [`${maze.brassKey.x},${maze.brassKey.y}`] : [])]);
  const tint = actTint(state);
  for (let y = L.y0; y <= L.y1; y++) for (let x = L.x0; x <= L.x1; x++) { // visible cells only (camera)
    if (maze.grid[y][x] === WALL) continue;
    const px = L.ox + x * c, py = L.oy + y * c, h = hash(x, y);
    ctx.fillStyle = h > 0.5 ? tint.lane : tint.laneAlt;
    ctx.fillRect(px, py, c - 1, c - 1); // 1px grout gap reads as the lane grid
    if (h > 0.78) { // wet cobble puddle catching the light
      ctx.fillStyle = "rgba(150,215,220,0.20)";
      ctx.beginPath(); ctx.ellipse(px + c * (0.3 + h * 0.4), py + c * 0.62, c * 0.26, c * 0.1, 0, 0, 6.283); ctx.fill();
    }
    if (h < 0.14) { ctx.fillStyle = "rgba(95,158,122,0.5)"; ctx.beginPath(); ctx.arc(px + c * 0.2, py + c * 0.8, 2.4, 0, 6.283); ctx.fill(); }
    // Harbor props tucked against walls: crates, barrels, rope coils (never on special cells).
    const special = specialCells.has(`${x},${y}`);
    if (!special && h > 0.9) { // crate
      const s = c * 0.44, bx = px + c * 0.06, by = py + c * 0.5;
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fillRect(bx + 2, by + s - 2, s, 4);
      ctx.fillStyle = "#7a5a36"; ctx.fillRect(bx, by, s, s);
      ctx.strokeStyle = "#543d22"; ctx.lineWidth = 1.6; ctx.strokeRect(bx + 1, by + 1, s - 2, s - 2);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + s, by + s);
      ctx.moveTo(bx + s, by); ctx.lineTo(bx, by + s); ctx.stroke();
    } else if (!special && h > 0.855) { // barrel
      const bx = px + c * 0.78, by = py + c * 0.76;
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(bx, by + c * 0.16, c * 0.17, 3.4, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = "#6e4f2e"; ctx.beginPath(); ctx.ellipse(bx, by, c * 0.16, c * 0.2, 0, 0, 6.283); ctx.fill();
      ctx.strokeStyle = "#3f2d18"; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(bx, by - c * 0.07, c * 0.155, c * 0.06, 0, 0, 6.283); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(bx, by + c * 0.07, c * 0.155, c * 0.06, 0, 0, 6.283); ctx.stroke();
    } else if (!special && h < 0.045) { // rope coil
      ctx.strokeStyle = "rgba(201,176,131,0.85)"; ctx.lineWidth = 2.2;
      for (let r = 0; r < 3; r++) {
        ctx.beginPath(); ctx.arc(px + c * 0.8, py + c * 0.22, c * (0.16 - r * 0.045), 0, 6.283); ctx.stroke();
      }
    }
  }
  // Start pier marker.
  ctx.fillStyle = "rgba(201,176,131,0.9)";
  ctx.font = `700 ${Math.max(11, c * 0.36)}px sans-serif`; ctx.textAlign = "center";
  ctx.fillText("⚓", cx(L, maze.start.x), cy(L, maze.start.y) + c * 0.14);
}

function drawWalls(ctx, state, L) {
  const { maze } = state, c = L.cell, lift = Math.max(5, c * 0.24), tint = actTint(state);
  for (let y = L.y0; y <= L.y1; y++) for (let x = L.x0; x <= L.x1; x++) { // visible cells only
    if (maze.grid[y][x] !== WALL) continue;
    const px = L.ox + x * c, py = L.oy + y * c, h = hash(x * 3, y * 5);
    const belowOpen = y + 1 < maze.h && maze.grid[y + 1][x] !== WALL;
    if (belowOpen) { // south face: the pseudo-3D drop (flat bands, no per-cell gradient)
      ctx.fillStyle = P.wallSide; ctx.fillRect(px, py + c - lift, c, lift * 0.8);
      ctx.fillStyle = P.wallDark; ctx.fillRect(px, py + c - lift * 0.2, c, lift * 0.55);
      ctx.fillStyle = "rgba(0,0,0,0.28)"; ctx.fillRect(px, py + c + lift * 0.28, c, 3);
    }
    ctx.fillStyle = h > 0.5 ? tint.wall : tint.wallAlt;
    roundRect(ctx, px + 1, py - lift + 1, c - 2, c - 2, Math.min(7, c * 0.2)); ctx.fill();
    ctx.fillStyle = "rgba(16,40,50,0.35)"; // shaded foot of the wall top
    ctx.fillRect(px + 2, py + c - lift - 3, c - 4, 3);
    ctx.strokeStyle = "rgba(190,235,220,0.34)"; ctx.lineWidth = 1;
    roundRect(ctx, px + 1.5, py - lift + 1.5, c - 3, c - 3, Math.min(7, c * 0.2)); ctx.stroke();
    if (h > 0.72) { // moss cap
      ctx.fillStyle = "rgba(95,158,122,0.75)";
      ctx.beginPath(); ctx.ellipse(px + c * (0.25 + h * 0.45), py - lift + c * 0.3, c * 0.2, c * 0.09, 0.4, 0, 6.283); ctx.fill();
    }
    if (h < 0.1) { // tiny harbor lantern on some wall tops
      ctx.fillStyle = "rgba(255,210,120,0.95)";
      ctx.beginPath(); ctx.arc(px + c / 2, py - lift + c * 0.42, 3, 0, 6.283); ctx.fill();
      const glow = ctx.createRadialGradient(px + c / 2, py - lift + c * 0.42, 1, px + c / 2, py - lift + c * 0.42, c * 0.85);
      glow.addColorStop(0, "rgba(255,196,96,0.30)"); glow.addColorStop(1, "rgba(255,196,96,0)");
      ctx.fillStyle = glow; ctx.beginPath();
      ctx.arc(px + c / 2, py - lift + c * 0.42, c * 0.85, 0, 6.283); ctx.fill();
    }
  }
}

function drawCurrents(ctx, state, L, t) {
  const c = L.cell;
  for (const cur of state.maze.currents) {
    const px = L.ox + cur.x * c, py = L.oy + cur.y * c;
    ctx.fillStyle = "rgba(64,160,190,0.4)"; roundRect(ctx, px + 2, py + 2, c - 4, c - 4, 8); ctx.fill();
    ctx.save(); ctx.translate(cx(L, cur.x), cy(L, cur.y));
    ctx.rotate(Math.atan2(cur.dir.y, cur.dir.x));
    ctx.strokeStyle = "rgba(220,250,255,0.95)"; ctx.lineWidth = 3; ctx.lineCap = "round";
    for (let i = -1; i <= 1; i++) {
      const off = ((t * 22 + i * 9) % 18) - 9;
      ctx.beginPath(); ctx.moveTo(off - 6, -6); ctx.lineTo(off + 3, 0); ctx.lineTo(off - 6, 6); ctx.stroke();
    }
    ctx.restore();
  }
}

function drawChalkMarks(ctx, state, L, t) { // keeper's chalk breadcrumbs (tool: C)
  const c = L.cell;
  for (const k of state.chalk || []) {
    const [x, y] = k.split(",").map(Number);
    const px = cx(L, x), py = cy(L, y), r = c * 0.24;
    ctx.strokeStyle = "rgba(255,255,255,0.95)"; ctx.lineWidth = Math.max(2.6, c * 0.14); ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(px - r, py - r); ctx.lineTo(px + r, py + r);
    ctx.moveTo(px + r, py - r); ctx.lineTo(px - r, py + r); ctx.stroke();
    ctx.strokeStyle = "rgba(255,215,110,0.85)"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(px, py, r * 1.45, 0, 6.283); ctx.stroke();
  }
}
function drawSaltWard(ctx, state, L, t) { // salt ward ring while active (tool: V)
  if (!state.wardUntil || fxNow() >= state.wardUntil) return;
  const c = L.cell, x = cx(L, state.player.px), y = cy(L, state.player.py);
  const pulse = 1 + Math.sin(t * 6) * 0.05;
  ctx.strokeStyle = "rgba(255,255,255,0.95)"; ctx.lineWidth = 3.4;
  ctx.setLineDash([7, 6]); ctx.lineDashOffset = -t * 30;
  ctx.beginPath(); ctx.arc(x, y, c * 1.15 * pulse, 0, 6.283); ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = `900 ${Math.max(11, c * 0.4)}px sans-serif`; ctx.textAlign = "center";
  ctx.lineWidth = 3.5; ctx.strokeStyle = "rgba(4,18,27,0.9)";
  ctx.strokeText("SALT WARD", x, y + c * 1.62);
  ctx.fillStyle = "#ffffff"; ctx.fillText("SALT WARD", x, y + c * 1.62);
}
function drawPickups(ctx, state, L, t) {
  const { maze } = state, c = L.cell;
  for (const f of maze.flasks) {
    if (f.taken) continue;
    const x = cx(L, f.x), y = cy(L, f.y) + Math.sin(t * 2.4 + f.bob) * 2.5;
    const glow = ctx.createRadialGradient(x, y, 1, x, y, c * 0.95);
    glow.addColorStop(0, "rgba(255,170,70,0.5)"); glow.addColorStop(1, "rgba(255,170,70,0)");
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, c * 0.95, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#8a5a2b"; roundRect(ctx, x - 3, y - c * 0.34, 6, 6, 2); ctx.fill(); // cork
    const body = ctx.createLinearGradient(x, y - c * 0.28, x, y + c * 0.32);
    body.addColorStop(0, "#ffd98f"); body.addColorStop(1, "#ff8a3d");
    ctx.fillStyle = body; roundRect(ctx, x - c * 0.19, y - c * 0.26, c * 0.38, c * 0.58, c * 0.16); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)"; roundRect(ctx, x - c * 0.11, y - c * 0.18, c * 0.09, c * 0.34, 3); ctx.fill();
    ctx.fillStyle = "#fff3d6"; ctx.font = `800 ${Math.max(10, c * 0.3)}px sans-serif`; ctx.textAlign = "center";
    ctx.fillText("OIL", x, y + c * 0.14);
  }
  if (maze.brassKey && !state.hasKey && !state.keyTaken) {
    const x = cx(L, maze.brassKey.x), y = cy(L, maze.brassKey.y) + Math.sin(t * 3) * 3;
    const glow = ctx.createRadialGradient(x, y, 1, x, y, c * 1.05);
    glow.addColorStop(0, "rgba(255,233,138,0.55)"); glow.addColorStop(1, "rgba(255,233,138,0)");
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, c * 1.05, 0, 6.283); ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.6 + Math.sin(t * 2) * 0.12);
    ctx.strokeStyle = P.key; ctx.lineWidth = Math.max(3, c * 0.11); ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(-c * 0.16, 0, c * 0.17, 0, 6.283); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(c * 0.36, 0);
    ctx.moveTo(c * 0.24, 0); ctx.lineTo(c * 0.24, c * 0.16);
    ctx.moveTo(c * 0.36, 0); ctx.lineTo(c * 0.36, c * 0.2); ctx.stroke();
    ctx.restore();
  }
  for (const r of maze.relics || []) { // golden harbor relic: glowing compass-anchor
    if (r.taken) continue;
    const x = cx(L, r.x), y = cy(L, r.y) + Math.sin(t * 2.8 + r.bob) * 3;
    const glow = ctx.createRadialGradient(x, y, 1, x, y, c * 1.15);
    glow.addColorStop(0, "rgba(255,215,110,0.6)"); glow.addColorStop(1, "rgba(255,215,110,0)");
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, c * 1.15, 0, 6.283); ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 1.8 + r.bob) * 0.16);
    ctx.strokeStyle = "#ffd76e"; ctx.lineWidth = Math.max(2.6, c * 0.1); ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(0, 0, c * 0.3, 0, 6.283); ctx.stroke();
    ctx.beginPath(); // anchor: shank, crossbar, flukes
    ctx.moveTo(0, -c * 0.24); ctx.lineTo(0, c * 0.24);
    ctx.moveTo(-c * 0.16, -c * 0.1); ctx.lineTo(c * 0.16, -c * 0.1);
    ctx.moveTo(-c * 0.2, c * 0.08); ctx.quadraticCurveTo(-c * 0.18, c * 0.26, 0, c * 0.24);
    ctx.quadraticCurveTo(c * 0.18, c * 0.26, c * 0.2, c * 0.08); ctx.stroke();
    ctx.fillStyle = "#fff3cf"; ctx.beginPath(); ctx.arc(0, -c * 0.24, c * 0.07, 0, 6.283); ctx.fill();
    ctx.restore();
    const crowded = [...(maze.shrines || []), ...(maze.dens || []),
      ...(maze.portals || []).flatMap(pair => [pair.a, pair.b])]
      .some(p => Math.abs(p.x - r.x) + Math.abs(p.y - r.y) <= 2);
    if (!crowded) {
      ctx.fillStyle = "#ffe9b0"; ctx.font = `800 ${Math.max(9, c * 0.28)}px sans-serif`; ctx.textAlign = "center";
      ctx.fillText("RELIC", x, y - c * 0.52);
    }
  }
}


// Mirror portals (swirling violet gates), shrines (stone altars with a lit bowl) and
// beast dens (dark burrows with watching eyes) — the three new mechanics, drawn as
// physical objects with labels so they read in a screenshot, not just in the rules.
function drawPortalsShrinesDens(ctx, state, L, t) {
  const { maze } = state, c = L.cell;
  const seen = (p) => state.explored.has(`${p.x},${p.y}`);
  const placedLabels = []; // label collision manager: first (nearest) label wins its space
  const label = (x, y, text, color, cellPos) => {
    // De-overlap (playtest v11/v13): skip labels crowding the EXIT lighthouse,
    // the keeper, the scene title, or another label already placed.
    if (y < 92) return;
    if (cellPos && (Math.abs(cellPos.x - maze.exit.x) + Math.abs(cellPos.y - maze.exit.y) <= 6 ||
        Math.abs(cellPos.x - state.player.x) + Math.abs(cellPos.y - state.player.y) <= 2 ||
        maze.beasts.some(b => Math.abs(cellPos.x - b.x) + Math.abs(cellPos.y - b.y) <= 2))) return;
    ctx.font = `900 ${Math.max(10, c * 0.52)}px sans-serif`; ctx.textAlign = "center";
    const w = ctx.measureText(text).width;
    x = Math.max(w / 2 + 4, Math.min(VW - w / 2 - 4, x)); // never clip at the stage edge
    if (placedLabels.some(r => Math.abs(r.x - x) < (r.w + w) / 2 + 8 && Math.abs(r.y - y) < 27)) return;
    placedLabels.push({ x, y, w });
    ctx.lineWidth = 3.5; ctx.strokeStyle = "rgba(4,18,27,0.9)";
    ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y);
  };
  for (const pair of maze.portals || []) {
    for (const p of [pair.a, pair.b]) {
      if (!seen(p)) continue;
      const x = cx(L, p.x), y = cy(L, p.y), r = c * 0.46;
      const g = ctx.createRadialGradient(x, y, 1, x, y, r * 1.5);
      g.addColorStop(0, "rgba(227,212,255,0.95)"); g.addColorStop(0.45, "rgba(160,110,255,0.75)");
      g.addColorStop(1, "rgba(90,50,180,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 1.5, 0, 6.283); ctx.fill();
      for (let i = 0; i < 3; i++) { // rotating swirl arms
        const a0 = t * 2.6 + i * 2.094 + pair.hue;
        ctx.strokeStyle = `rgba(240,230,255,${0.85 - i * 0.22})`; ctx.lineWidth = Math.max(2, c * 0.13);
        ctx.beginPath(); ctx.arc(x, y, r * (0.45 + i * 0.26), a0, a0 + 3.6); ctx.stroke();
      }
      ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(x, y, Math.max(2, c * 0.13), 0, 6.283); ctx.fill();
      label(x, y - r - 4, "PORTAL", "#e3d4ff", p);
    }
  }
  for (const s of maze.shrines || []) {
    if (!seen(s)) continue;
    const x = cx(L, s.x), y = cy(L, s.y), bob = Math.sin(t * 2.4 + s.bob) * 1.6;
    ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.beginPath();
    ctx.ellipse(x, y + c * 0.34, c * 0.42, c * 0.14, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = s.used ? "#4a5a60" : "#6d8a8f"; // stone altar: stepped base + pillars
    ctx.fillRect(x - c * 0.4, y + c * 0.18, c * 0.8, c * 0.2);
    ctx.fillRect(x - c * 0.3, y - c * 0.02, c * 0.14, c * 0.24);
    ctx.fillRect(x + c * 0.16, y - c * 0.02, c * 0.14, c * 0.24);
    ctx.fillRect(x - c * 0.42, y - c * 0.16, c * 0.84, c * 0.13);
    if (!s.used) { // lit offering bowl, flame dancing
      const fg = ctx.createRadialGradient(x, y - c * 0.3 + bob, 1, x, y - c * 0.3 + bob, c * 0.62);
      fg.addColorStop(0, "rgba(255,233,176,0.95)"); fg.addColorStop(1, "rgba(255,160,60,0)");
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(x, y - c * 0.3 + bob, c * 0.62, 0, 6.283); ctx.fill();
      ctx.fillStyle = "#ffd76e"; ctx.beginPath();
      ctx.ellipse(x, y - c * 0.3 + bob, c * 0.13, c * (0.22 + 0.05 * Math.sin(t * 9 + s.bob)), 0, 0, 6.283); ctx.fill();
      label(x, y - c * 0.62, "SHRINE", "#ffe9b0", s);
    } else label(x, y - c * 0.3, "SHRINE ✓", "#9fd8c8", s);
  }
  for (const d of maze.dens || []) {
    if (!seen(d)) continue;
    const x = cx(L, d.x), y = cy(L, d.y);
    ctx.fillStyle = "#12090d"; ctx.beginPath(); // burrow mouth
    ctx.ellipse(x, y + c * 0.1, c * 0.46, c * 0.34, 0, 0, 6.283); ctx.fill();
    ctx.strokeStyle = "rgba(255,90,77,0.75)"; ctx.lineWidth = Math.max(1.6, c * 0.08);
    ctx.beginPath(); ctx.ellipse(x, y + c * 0.1, c * 0.46, c * 0.34, 0, Math.PI, 6.283); ctx.stroke();
    const blink = Math.sin(t * 1.7 + d.phase) > -0.92; // eyes in the dark, blinking
    if (blink) for (const sgn of [-1, 1]) {
      ctx.fillStyle = "#ff4d4d"; ctx.beginPath();
      ctx.arc(x + sgn * c * 0.16, y + c * 0.06, Math.max(1.8, c * 0.075), 0, 6.283); ctx.fill();
    }
    label(x, y - c * 0.42, "BEAST DEN", "#ff9a7a", d);
  }
}
function drawShortcut(ctx, state, L, t) {
  const gate = state.maze.shortcut;
  if (!gate) return;
  const c = L.cell, px = L.ox + gate.x * c, py = L.oy + gate.y * c;
  if (gate.open) { // swung wide: warm rune-lit threshold
    ctx.fillStyle = "rgba(255,215,110,0.22)"; roundRect(ctx, px + 2, py + 2, c - 4, c - 4, 8); ctx.fill();
    ctx.strokeStyle = "rgba(255,215,110,0.8)"; ctx.lineWidth = 2;
    roundRect(ctx, px + 3.5, py + 3.5, c - 7, c - 7, 7); ctx.stroke();
    return;
  }
  // Chained stone slab with a glowing rune — opens as the map fills in.
  const slab = ctx.createLinearGradient(px, py - c * 0.2, px, py + c);
  slab.addColorStop(0, "#4d6a72"); slab.addColorStop(1, "#223f4a");
  ctx.fillStyle = slab; roundRect(ctx, px + 1, py - c * 0.22, c - 2, c * 1.18, 7); ctx.fill();
  ctx.strokeStyle = "rgba(190,230,215,0.5)"; ctx.lineWidth = 1.6;
  roundRect(ctx, px + 2.5, py - c * 0.2, c - 5, c * 1.14, 6); ctx.stroke();
  ctx.strokeStyle = "#c9a24d"; ctx.lineWidth = 2.6; ctx.lineCap = "round";
  ctx.beginPath(); // crossed chains
  ctx.moveTo(px + 3, py - c * 0.12); ctx.lineTo(px + c - 3, py + c * 0.86);
  ctx.moveTo(px + c - 3, py - c * 0.12); ctx.lineTo(px + 3, py + c * 0.86); ctx.stroke();
  const pulse = 0.6 + Math.sin(t * 3.2) * 0.4;
  ctx.fillStyle = `rgba(255,215,110,${pulse})`;
  ctx.font = `900 ${Math.max(13, c * 0.5)}px sans-serif`; ctx.textAlign = "center";
  ctx.fillText("✦", cx(L, gate.x), cy(L, gate.y) + c * 0.18);
  ctx.fillStyle = "#ffe9b0"; ctx.font = `800 ${Math.max(9, c * 0.28)}px sans-serif`;
  ctx.fillText("SHORTCUT", cx(L, gate.x), py - c * 0.34);
}

function drawGateAndDoor(ctx, state, L, t) {
  const { maze } = state, c = L.cell;
  const gate = maze.tideGate;
  if (gate) {
    const px = L.ox + gate.x * c, py = L.oy + gate.y * c;
    const rise = gate.open ? 0.18 : 1;
    ctx.fillStyle = "rgba(23,80,107,0.55)"; ctx.fillRect(px + 2, py + c - 6, c - 4, 5);
    const slab = ctx.createLinearGradient(px, py, px, py + c);
    slab.addColorStop(0, "#7d97a0"); slab.addColorStop(1, "#33525e");
    ctx.fillStyle = slab;
    roundRect(ctx, px + 2, py + c * (1 - rise) - 4, c - 4, c * rise, 6); ctx.fill();
    ctx.strokeStyle = "rgba(220,250,255,0.8)"; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 4; i++) ctx.lineTo(px + 4 + (c - 8) * i / 4, py + c - 4 + Math.sin(t * 4 + i * 1.6) * 2);
    ctx.stroke();
    if (!maze.beasts.some(b => Math.abs(b.x - gate.x) + Math.abs(b.y - gate.y) <= 3)) {
      ctx.font = `700 ${Math.max(10, c * 0.3)}px sans-serif`; ctx.textAlign = "center";
      const gateLabel = gate.open ? "GATE OPEN" : "GATE SHUT";
      const gateX = Math.max(52, Math.min(VW - 52, cx(L, gate.x)));
      ctx.lineWidth = 3.5; ctx.strokeStyle = "rgba(4,18,27,0.9)";
      ctx.strokeText(gateLabel, gateX, py - 6);
      ctx.fillStyle = "#dff6ff"; ctx.fillText(gateLabel, gateX, py - 6);
    }
  }
  const door = maze.door, px = L.ox + door.x * c, py = L.oy + door.y * c;
  if (!door.open) {
    ctx.fillStyle = "#4a3421"; roundRect(ctx, px + 2, py - c * 0.18, c - 4, c * 1.12, 7); ctx.fill();
    ctx.strokeStyle = "#2c1d10"; ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(px + c * i / 4, py - c * 0.14); ctx.lineTo(px + c * i / 4, py + c * 0.9); ctx.stroke(); }
    ctx.strokeStyle = "#c9a24d"; ctx.lineWidth = 3;
    roundRect(ctx, px + 4, py - c * 0.1, c - 8, c * 0.96, 6); ctx.stroke();
    const lx = cx(L, door.x), ly = cy(L, door.y);
    ctx.fillStyle = state.hasKey ? "#ffe98a" : "#d8d8d8";
    roundRect(ctx, lx - 8, ly - 2, 16, 15, 4); ctx.fill();
    ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.arc(lx, ly - 3, 6.5, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = "#3a2a12"; ctx.beginPath(); ctx.arc(lx, ly + 5, 3, 0, 6.283); ctx.fill();
    ctx.font = `800 ${Math.max(10, c * 0.3)}px sans-serif`; ctx.textAlign = "center";
    const doorLabel = state.hasKey ? "UNLOCK!" : "COPPER DOOR";
    const doorX = Math.max(58, Math.min(VW - 58, lx));
    ctx.lineWidth = 3.5; ctx.strokeStyle = "rgba(4,18,27,0.9)";
    ctx.strokeText(doorLabel, doorX, py - c * 0.3);
    ctx.fillStyle = "#ffe9b0"; ctx.fillText(doorLabel, doorX, py - c * 0.3);
  } else {
    // Door swings open over ~650ms after unlocking, then rests as a warm threshold.
    const age = door.openAt ? Math.min(1, (fxNow() - door.openAt) / 650) : 1;
    const swing = 1 - Math.pow(1 - age, 3);
    ctx.fillStyle = "rgba(255,217,143,0.28)"; roundRect(ctx, px + 2, py + 2, c - 4, c - 4, 8); ctx.fill();
    if (swing < 1) {
      ctx.save(); ctx.translate(px + 2, py - c * 0.18); ctx.scale(Math.max(0.08, 1 - swing), 1);
      ctx.fillStyle = "#4a3421"; roundRect(ctx, 0, 0, c - 4, c * 1.12, 7); ctx.fill();
      ctx.strokeStyle = "#c9a24d"; ctx.lineWidth = 3;
      roundRect(ctx, 2, c * 0.08, c - 8, c * 0.96, 6); ctx.stroke();
      ctx.restore();
    }
  }
}

function drawLighthouseExit(ctx, state, L, t) {
  const { maze } = state, c = L.cell, x = cx(L, maze.exit.x), baseY = L.oy + (maze.exit.y + 1) * c;
  if (x < -c * 8 || x > VW + c * 8 || baseY < -c * 4 || baseY > VH + c * 9) return; // off-camera: arrow pill points here
  // Rotating beam first, under the tower.
  const beamA = t * 0.55, beamLen = c * 6.4;
  for (const flip of [0, Math.PI]) {
    const a = beamA + flip, grad = ctx.createLinearGradient(x, baseY - c * 2.5, x + Math.cos(a) * beamLen, baseY - c * 2.5 + Math.sin(a) * beamLen * 0.35);
    grad.addColorStop(0, "rgba(255,226,154,0.42)"); grad.addColorStop(1, "rgba(255,226,154,0)");
    ctx.fillStyle = grad; ctx.beginPath();
    ctx.moveTo(x, baseY - c * 2.5);
    ctx.lineTo(x + Math.cos(a - 0.13) * beamLen, baseY - c * 2.5 + Math.sin(a - 0.13) * beamLen * 0.35);
    ctx.lineTo(x + Math.cos(a + 0.13) * beamLen, baseY - c * 2.5 + Math.sin(a + 0.13) * beamLen * 0.35);
    ctx.closePath(); ctx.fill();
  }
  for (let i = 0; i < 26; i++) { // dust motes drifting through the sweeping beam
    const a = beamA + (hash(i, 5) - 0.5) * 0.24, d = (0.15 + hash(i, 9) * 0.85) * beamLen;
    const mx = x + Math.cos(a) * d, my = baseY - c * 2.5 + Math.sin(a) * d * 0.35 + Math.sin(t * 2 + i) * 3;
    ctx.fillStyle = `rgba(255,236,180,${0.35 * (1 - d / beamLen)})`;
    ctx.beginPath(); ctx.arc(mx, my, 1.8, 0, 6.283); ctx.fill();
  }
  // Vertical light pillar: the one saturated focal point, findable from anywhere.
  const pillar = ctx.createLinearGradient(0, baseY - c * 7.5, 0, baseY);
  pillar.addColorStop(0, "rgba(255,214,110,0)");
  pillar.addColorStop(0.55, `rgba(255,214,110,${0.16 + Math.sin(t * 2.2) * 0.05})`);
  pillar.addColorStop(1, "rgba(255,190,80,0.34)");
  ctx.fillStyle = pillar;
  ctx.beginPath();
  ctx.moveTo(x - c * 0.34, baseY); ctx.lineTo(x - c * 0.85, baseY - c * 7.5);
  ctx.lineTo(x + c * 0.85, baseY - c * 7.5); ctx.lineTo(x + c * 0.34, baseY);
  ctx.closePath(); ctx.fill();
  const glow = ctx.createRadialGradient(x, baseY - c * 0.6, 2, x, baseY - c * 0.6, c * 2.3);
  glow.addColorStop(0, "rgba(255,205,100,0.55)"); glow.addColorStop(1, "rgba(255,205,100,0)");
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, baseY - c * 0.6, c * 2.3, 0, 6.283); ctx.fill();
  // Tower: striped, tapered, with a lit door at its foot — the way out.
  const tw = c * 1.55, th = c * 4.3, tx = x - tw / 2, ty = baseY - th;
  ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.beginPath(); ctx.ellipse(x, baseY + 3, tw * 0.72, 7, 0, 0, 6.283); ctx.fill();
  for (let i = 0; i < 5; i++) {
    const y0 = ty + th * i / 5, inset = i * 1.6;
    ctx.fillStyle = i % 2 ? "#e8f0ec" : "#e2604d";
    ctx.beginPath();
    ctx.moveTo(tx + inset, y0 + th / 5); ctx.lineTo(tx + tw - inset, y0 + th / 5);
    ctx.lineTo(tx + tw - inset - 1.6, y0); ctx.lineTo(tx + inset + 1.6, y0);
    ctx.closePath(); ctx.fill();
  }
  // Lit windows spiralling up the tower + a gallery railing under the lamp room.
  for (let i = 0; i < 3; i++) {
    const wy = ty + th * (0.24 + i * 0.26), wx = x + (i % 2 ? -1 : 1) * tw * 0.18;
    ctx.fillStyle = `rgba(255,226,154,${0.75 + Math.sin(t * 3 + i * 2) * 0.2})`;
    roundRect(ctx, wx - c * 0.09, wy, c * 0.18, c * 0.24, 4); ctx.fill();
    ctx.strokeStyle = "rgba(34,63,74,0.9)"; ctx.lineWidth = 1.4;
    ctx.strokeRect(wx - c * 0.09, wy, c * 0.18, c * 0.24);
  }
  ctx.strokeStyle = "#223f4a"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(tx + tw * 0.06, ty - c * 0.02); ctx.lineTo(tx + tw * 0.94, ty - c * 0.02); ctx.stroke();
  for (let i = 0; i <= 6; i++) {
    const rx = tx + tw * (0.06 + i * 0.147);
    ctx.beginPath(); ctx.moveTo(rx, ty - c * 0.02); ctx.lineTo(rx, ty + c * 0.14); ctx.stroke();
  }
  ctx.fillStyle = "#223f4a"; roundRect(ctx, tx + tw * 0.14, ty - c * 0.34, tw * 0.72, c * 0.36, 5); ctx.fill();
  const lampGlow = 0.75 + Math.sin(t * 5) * 0.25;
  ctx.fillStyle = `rgba(255,226,154,${lampGlow})`;
  roundRect(ctx, tx + tw * 0.3, ty - c * 0.28, tw * 0.4, c * 0.24, 4); ctx.fill();
  ctx.fillStyle = "#8c3b30";
  ctx.beginPath(); ctx.moveTo(tx + tw * 0.08, ty - c * 0.34); ctx.lineTo(x, ty - c * 0.78); ctx.lineTo(tx + tw * 0.92, ty - c * 0.34); ctx.closePath(); ctx.fill();
  // Keeper's flag snapping in the harbor wind above the lamp room.
  ctx.strokeStyle = "#223f4a"; ctx.lineWidth = 2.4; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x, ty - c * 0.72); ctx.lineTo(x, ty - c * 1.72); ctx.stroke();
  const wave = Math.sin(t * 7) * c * 0.06;
  ctx.fillStyle = "#ff7a5c";
  ctx.beginPath();
  ctx.moveTo(x, ty - c * 1.72);
  ctx.quadraticCurveTo(x + c * 0.34, ty - c * 1.78 + wave, x + c * 0.62, ty - c * 1.64 + wave * 1.6);
  ctx.quadraticCurveTo(x + c * 0.34, ty - c * 1.54 + wave, x, ty - c * 1.48);
  ctx.closePath(); ctx.fill();
  // Rocks and foam where the tower meets the water.
  ctx.fillStyle = "#2c4a56";
  for (const [rx, rw] of [[-0.85, 0.5], [0.7, 0.62], [-0.3, 0.4]]) {
    ctx.beginPath(); ctx.ellipse(x + rx * c, baseY + 2, rw * c, c * 0.16, 0, Math.PI, 0); ctx.fill();
  }
  ctx.strokeStyle = `rgba(220,250,255,${0.5 + Math.sin(t * 2.6) * 0.25})`; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(x, baseY + 4, tw * 0.78, 6, 0, 0.15, Math.PI - 0.15); ctx.stroke();
  // Lit door.
  const dw = c * 0.52, dh = c * 0.86;
  const doorGrad = ctx.createLinearGradient(x, baseY - dh, x, baseY);
  doorGrad.addColorStop(0, "#ffe9b0"); doorGrad.addColorStop(1, "#ffb84d");
  ctx.fillStyle = doorGrad;
  ctx.beginPath();
  ctx.moveTo(x - dw / 2, baseY); ctx.lineTo(x - dw / 2, baseY - dh + dw / 2);
  ctx.arc(x, baseY - dh + dw / 2, dw / 2, Math.PI, 0); ctx.lineTo(x + dw / 2, baseY); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#7a4a1e"; ctx.lineWidth = 2.4; ctx.stroke();
  drawStairDown(ctx, state, L, t, x, baseY);
  // EXIT flag label, readable at thumbnail size.
  ctx.font = `900 ${Math.max(19, c * 0.66)}px sans-serif`; ctx.textAlign = "center";
  const label = "EXIT - STAIR DOWN", wLabel = ctx.measureText(label).width + 22;
  const labelX = Math.max(wLabel / 2 + 8, Math.min(VW - wLabel / 2 - 8, x - c * 2.1));
  const pillH = Math.max(28, c * 0.72); // pill must fit its 19px text on small cells
  ctx.fillStyle = "rgba(6,26,36,0.88)"; roundRect(ctx, labelX - wLabel / 2, ty - c * 1.42, wLabel, pillH, 999); ctx.fill();
  ctx.strokeStyle = "rgba(255,205,100,0.85)"; ctx.lineWidth = 1.6;
  roundRect(ctx, labelX - wLabel / 2, ty - c * 1.42, wLabel, pillH, 999); ctx.stroke();
  ctx.fillStyle = "#ffd98f"; ctx.fillText(label, labelX, ty - c * 1.42 + pillH * 0.72);
}

function drawStairDown(ctx, state, L, t, x, baseY) { // the stair to the next floor, at the lighthouse door
  const c = L.cell, sx = x + c * 0.95;
  ctx.fillStyle = "rgba(3,14,22,0.92)"; // descending well beside the tower foot
  roundRect(ctx, sx - c * 0.1, baseY - c * 0.72, c * 1.15, c * 0.78, 6); ctx.fill();
  ctx.strokeStyle = "rgba(255,205,100,0.75)"; ctx.lineWidth = 1.8;
  roundRect(ctx, sx - c * 0.1, baseY - c * 0.72, c * 1.15, c * 0.78, 6); ctx.stroke();
  for (let i = 0; i < 4; i++) { // four treads sinking into warm dark, chevron glow pulsing down
    const y = baseY - c * 0.58 + i * c * 0.17, inset = i * c * 0.09;
    const g = ctx.createLinearGradient(sx, y, sx + c, y);
    g.addColorStop(0, `rgba(255,205,110,${0.75 - i * 0.16})`); g.addColorStop(1, `rgba(120,70,30,${0.7 - i * 0.13})`);
    ctx.fillStyle = g; ctx.fillRect(sx + inset, y, c * 0.95 - inset * 1.4, c * 0.11);
  }
  const pulse = 0.55 + Math.sin(t * 3.4) * 0.35;
  ctx.fillStyle = `rgba(255,233,176,${pulse})`;
  ctx.font = `900 ${Math.max(12, c * 0.5)}px sans-serif`; ctx.textAlign = "center";
  ctx.fillText("v", sx + c * 0.48, baseY - c * 0.86);
}
function drawFogBeast(ctx, beast, L, t, labelled = true, state = null) {
  const c = L.cell, x = L.ox + (beast.px + 0.5) * c, y = L.oy + (beast.py + 0.5) * c + Math.sin(t * 2.6 + beast.phase) * 3;
  const glow = ctx.createRadialGradient(x, y, 2, x, y, c * 1.25);
  glow.addColorStop(0, "rgba(255,60,50,0.5)"); glow.addColorStop(1, "rgba(150,110,220,0)");
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, c * 1.25, 0, 6.283); ctx.fill();
  ctx.fillStyle = "rgba(122,26,34,0.96)";
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * 6.283 + t * 0.7, r = c * 0.42;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.4, r * (0.55 + hash(i, 3) * 0.3), 0, 6.283); ctx.fill();
  }
  const breathe = 1 + Math.sin(t * 3.4 + beast.phase) * 0.06;
  ctx.beginPath(); ctx.arc(x, y, c * 0.46 * breathe, 0, 6.283); ctx.fill();
  // Waving fog tendrils reaching out of the body, each on its own phase.
  ctx.strokeStyle = "rgba(150,40,50,0.9)"; ctx.lineCap = "round";
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * 6.283 + Math.sin(t * 1.7 + beast.phase + i) * 0.35;
    const reach = c * (0.62 + Math.sin(t * 2.9 + i * 1.9 + beast.phase) * 0.14);
    ctx.lineWidth = Math.max(2.2, c * 0.11);
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * c * 0.3, y + Math.sin(a) * c * 0.3);
    ctx.quadraticCurveTo(
      x + Math.cos(a + 0.5) * reach * 0.7, y + Math.sin(a + 0.5) * reach * 0.7,
      x + Math.cos(a) * reach, y + Math.sin(a) * reach);
    ctx.stroke();
  }
  // Two hungry eyes, pupils tracking the keeper's lamp.
  let lookX = 0, lookY = 0;
  if (state) {
    const dx = state.player.px - beast.px, dy = state.player.py - beast.py;
    const len = Math.hypot(dx, dy) || 1;
    lookX = dx / len * c * 0.035; lookY = dy / len * c * 0.035;
  }
  for (const s of [-1, 1]) {
    ctx.fillStyle = "#f4e9ff"; ctx.beginPath(); ctx.arc(x + s * c * 0.14, y - c * 0.06, c * 0.085, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#2a1845"; ctx.beginPath(); ctx.arc(x + s * c * 0.14 + lookX, y - c * 0.05 + lookY, c * 0.042, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#ff8a7a"; ctx.beginPath(); ctx.arc(x + s * c * 0.14 + lookX, y - c * 0.05 + lookY, c * 0.018, 0, 6.283); ctx.fill();
  }
  // Jaw that opens and snaps as it hunts (still when flare-stunned).
  const jaw = fxNow() < (beast.stunnedUntil || 0) ? 0.25
    : 0.5 + Math.max(0, Math.sin(t * 2.2 + beast.phase)) * 0.5;
  ctx.fillStyle = "rgba(40,6,14,0.9)";
  ctx.beginPath(); ctx.ellipse(x, y + c * 0.16, c * 0.17, c * 0.1 * jaw + 1.5, 0, 0, 6.283); ctx.fill();
  ctx.strokeStyle = "#ff5a4d"; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(x, y, c * (0.62 + Math.sin(t * 5 + beast.phase) * 0.06), 0, 6.283); ctx.stroke();
  const stunned = fxNow() < (beast.stunnedUntil || 0);
  if (stunned) { // flare-stunned: circling stars, beast frozen
    ctx.fillStyle = "#fff3cf"; ctx.font = `900 ${Math.max(12, c * 0.44)}px sans-serif`; ctx.textAlign = "center";
    for (let i = 0; i < 3; i++) {
      const a = t * 4 + i * 2.1;
      ctx.fillText("✦", x + Math.cos(a) * c * 0.55, y - c * 0.62 + Math.sin(a) * c * 0.16);
    }
    ctx.fillStyle = "#fff3cf"; ctx.font = `900 ${Math.max(11, c * 0.4)}px sans-serif`;
    ctx.fillText("STUNNED", x, y - c * 1.0);
  } else if (labelled && !(state && (Math.abs(beast.x - state.maze.exit.x) + Math.abs(beast.y - state.maze.exit.y) <= 4 ||
      Math.abs(beast.x - state.player.x) + Math.abs(beast.y - state.player.y) <= 1))) {
    ctx.font = `900 ${Math.max(11, c * 0.4)}px sans-serif`; ctx.textAlign = "center";
    ctx.lineWidth = 3.5; ctx.strokeStyle = "rgba(4,18,27,0.9)";
    ctx.strokeText("FOG BEAST", x, y - c * 0.86);
    ctx.fillStyle = "#ffb3a7"; ctx.fillText("FOG BEAST", x, y - c * 0.86);
  }
  ctx.strokeStyle = "rgba(255,240,230,0.95)"; ctx.lineWidth = 2.4; ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < 4; i++) { const fx = x - c * 0.15 + i * c * 0.1; ctx.moveTo(fx, y + c * 0.13); ctx.lineTo(fx + c * 0.04, y + c * 0.22); }
  ctx.stroke();
}

function drawPlayer(ctx, state, L, t) {
  const c = L.cell, p = state.player;
  const bumpAge = (fxNow() - (state.bumpAt || 0)) / 160;
  const bumpK = bumpAge < 1 && !REDUCED_MOTION ? Math.sin(bumpAge * Math.PI) * c * 0.14 : 0;
  const x = L.ox + (p.px + 0.5) * c + (state.bumpDx || 0) * bumpK;
  const y = L.oy + (p.py + 0.5) * c + (state.bumpDy || 0) * bumpK;
  const moving = state.moving, bob = moving ? Math.abs(Math.sin(t * 15)) * c * 0.09 : Math.sin(t * 2.2) * 1.6;
  const land = state.landSquash > 0 ? Math.sin(Math.min(1, state.landSquash) * Math.PI) * 0.16 : 0;
  const squash = (moving ? 1 + Math.sin(t * 15) * 0.07 : 1) - land;
  // Lamp light pool under the keeper.
  const pool = ctx.createRadialGradient(x, y, 2, x, y, c * (1.05 + state.oil / 95));
  pool.addColorStop(0, "rgba(255,196,96,0.4)"); pool.addColorStop(1, "rgba(255,196,96,0)");
  ctx.fillStyle = pool; ctx.beginPath(); ctx.arc(x, y, c * (1.05 + state.oil / 95), 0, 6.283); ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.beginPath(); ctx.ellipse(x, y + c * 0.4, c * 0.3, c * 0.11, 0, 0, 6.283); ctx.fill();
  const lean = state.moveAnim ? (state.moveAnim.toX - state.moveAnim.fromX) * 0.09 : Math.sin(t * 1.8) * 0.02;
  ctx.save(); ctx.translate(x, y - bob); ctx.rotate(lean);
  ctx.scale(1.5 * (p.face * (2 - squash) * 0.96 + 0.04), 1.5 * squash);
  // Cloak body.
  const cloak = ctx.createLinearGradient(0, -c * 0.42, 0, c * 0.42);
  cloak.addColorStop(0, "#2e7d6b"); cloak.addColorStop(1, "#17463e");
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(-c * 0.3, c * 0.4); ctx.quadraticCurveTo(-c * 0.36, -c * 0.2, 0, -c * 0.42);
  ctx.quadraticCurveTo(c * 0.36, -c * 0.2, c * 0.3, c * 0.4);
  ctx.quadraticCurveTo(0, c * 0.3, -c * 0.3, c * 0.4); ctx.fill();
  // Stepping boots under the cloak hem, alternating with the walk cycle.
  const stepPhase = moving ? Math.sin(t * 15) : 0;
  ctx.fillStyle = "#3a2a1a";
  for (const sgn of [-1, 1]) {
    const lift = Math.max(0, sgn * stepPhase) * c * 0.09;
    roundRect(ctx, sgn * c * 0.14 - c * 0.09, c * 0.36 - lift, c * 0.2, c * 0.11, 3); ctx.fill();
  }
  // Belt with a brass buckle and a satchel at the hip (the chalk pouch).
  ctx.fillStyle = "#4a3421"; ctx.fillRect(-c * 0.24, c * 0.1, c * 0.48, c * 0.09);
  ctx.fillStyle = "#ffd76e"; ctx.fillRect(-c * 0.05, c * 0.105, c * 0.1, c * 0.08);
  ctx.fillStyle = "#7a5a36"; roundRect(ctx, -c * 0.36, c * 0.14, c * 0.2, c * 0.2, 3); ctx.fill();
  ctx.strokeStyle = "#543d22"; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(-c * 0.36, c * 0.22); ctx.lineTo(-c * 0.16, c * 0.22); ctx.stroke();
  // Scarf flowing behind.
  ctx.strokeStyle = "#ff7a5c"; ctx.lineWidth = c * 0.13; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-c * 0.08, -c * 0.22);
  ctx.quadraticCurveTo(-c * 0.48, -c * 0.14 + Math.sin(t * 6) * 3, -c * 0.58, c * 0.08 + Math.sin(t * 6 + 1) * 4); ctx.stroke();
  // Hood + face.
  ctx.fillStyle = "#256657"; ctx.beginPath(); ctx.arc(0, -c * 0.34, c * 0.27, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#ffd9b3"; ctx.beginPath(); ctx.arc(c * 0.05, -c * 0.32, c * 0.19, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#263238";
  if (Math.sin(t * 0.9 + 2) > 0.985) { // a blink every few seconds
    ctx.strokeStyle = "#263238"; ctx.lineWidth = 1.8; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(c * 0.08, -c * 0.35); ctx.lineTo(c * 0.14, -c * 0.35);
    ctx.moveTo(c * 0.17, -c * 0.35); ctx.lineTo(c * 0.23, -c * 0.35); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(c * 0.11, -c * 0.35, 2.2, 0, 6.283); ctx.arc(c * 0.2, -c * 0.35, 2.2, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(c * 0.12, -c * 0.36, 0.8, 0, 6.283); ctx.arc(c * 0.21, -c * 0.36, 0.8, 0, 6.283); ctx.fill();
  }
  // Rosy cheek + hood rim highlight.
  ctx.fillStyle = "rgba(255,150,120,0.55)";
  ctx.beginPath(); ctx.arc(c * 0.02, -c * 0.26, c * 0.055, 0, 6.283); ctx.fill();
  ctx.strokeStyle = "rgba(160,230,205,0.7)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, -c * 0.34, c * 0.27, Math.PI * 1.05, Math.PI * 1.75); ctx.stroke();
  ctx.strokeStyle = "#b06a4a"; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(c * 0.15, -c * 0.27, c * 0.06, 0.2, 2.6); ctx.stroke();
  // Arm + swinging lamp.
  const swing = Math.sin(t * (moving ? 9 : 2.4)) * 0.22;
  ctx.save(); ctx.translate(c * 0.24, -c * 0.12); ctx.rotate(swing);
  ctx.strokeStyle = "#1d5548"; ctx.lineWidth = c * 0.13;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(c * 0.2, c * 0.14); ctx.stroke();
  const lx = c * 0.26, ly = c * 0.3;
  const flicker = 0.85 + Math.sin(t * 13) * 0.1 + Math.sin(t * 29) * 0.05;
  const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, c * 0.85 * flicker);
  lg.addColorStop(0, "rgba(255,226,154,0.85)"); lg.addColorStop(0.4, "rgba(255,184,77,0.35)"); lg.addColorStop(1, "rgba(255,184,77,0)");
  ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(lx, ly, c * 0.85 * flicker, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#3a2c1a"; roundRect(ctx, lx - c * 0.13, ly - c * 0.2, c * 0.26, c * 0.4, 4); ctx.fill();
  ctx.fillStyle = `rgba(255,226,154,${flicker})`; roundRect(ctx, lx - c * 0.09, ly - c * 0.14, c * 0.18, c * 0.28, 3); ctx.fill();
  // Teardrop flame leaning with the swing, white-hot core.
  const flameLean = Math.sin(t * 11) * c * 0.03 - swing * c * 0.12;
  ctx.fillStyle = "rgba(255,150,50,0.95)";
  ctx.beginPath();
  ctx.moveTo(lx - c * 0.055, ly + c * 0.1);
  ctx.quadraticCurveTo(lx - c * 0.06, ly - c * 0.04, lx + flameLean, ly - c * 0.13 * flicker);
  ctx.quadraticCurveTo(lx + c * 0.06, ly - c * 0.04, lx + c * 0.055, ly + c * 0.1);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,246,214,0.98)";
  ctx.beginPath(); ctx.ellipse(lx, ly + c * 0.045, c * 0.028, c * 0.055, 0, 0, 6.283); ctx.fill();
  ctx.strokeStyle = "#3a2c1a"; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(lx, ly - c * 0.2, c * 0.1, Math.PI, 0); ctx.stroke();
  ctx.restore(); ctx.restore();
  // Gold ring + YOU pill: the keeper reads instantly at thumbnail size.
  ctx.strokeStyle = "#ffd76e"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(x, y + c * 0.52, c * 0.52, c * 0.2, 0, 0, 6.283); ctx.stroke();
  ctx.font = `900 ${Math.max(13, c * 0.46)}px sans-serif`; ctx.textAlign = "center";
  const yw = ctx.measureText("YOU").width + 18;
  const youH = Math.max(20, c * 0.62); // pill must fit its text on small cells
  ctx.fillStyle = "rgba(6,26,36,0.9)"; roundRect(ctx, x - yw / 2, y - c * 1.62 - youH * 0.4, yw, youH, 999); ctx.fill();
  ctx.strokeStyle = "#ffd76e"; ctx.lineWidth = 1.8;
  roundRect(ctx, x - yw / 2, y - c * 1.62 - youH * 0.4, yw, youH, 999); ctx.stroke();
  ctx.fillStyle = "#ffe9b0"; ctx.fillText("YOU", x, y - c * 1.62 + youH * 0.32);
}

function drawFogAndLight(ctx, state, L, t) {
  const { maze } = state, c = L.cell;
  const px = L.ox + (state.player.px + 0.5) * c, py = L.oy + (state.player.py + 0.5) * c;
  // Real fog of war: the lamp lights only a small circle that shrinks as oil burns.
  // Explored lanes outside the light stay as dim memory; unexplored maze is near-black,
  // so the route can never be read at a glance.
  // Last 10% of oil: the flame gutters — light radius flickers and pulses.
  const urgency = state.playing && state.oil <= 10 ? (10 - Math.max(0, state.oil)) / 10 : 0;
  const gutter = urgency > 0
    ? 1 - urgency * (0.16 + 0.13 * Math.sin(t * 17) + 0.09 * Math.sin(t * 29 + 1.7) + 0.07 * Math.sin(t * 47))
    : 1;
  const lightCells = (2.1 + (state.oil / 100) * 3.1 + (state.focus ? TUNING.focusLightCells : 0)) * gutter;
  // ~5.2 cells full (6.9 with focus beam), ~2.1 cells dying
  const lightR = c * lightCells;
  for (let y = L.y0; y <= L.y1; y++) for (let x = L.x0; x <= L.x1; x++) { // visible cells only
    const d = Math.hypot(cx(L, x) - px, cy(L, y) - py);
    const seen = state.explored.has(`${x},${y}`);
    let alpha;
    if (d < lightR * 0.52) alpha = 0;
    else if (d < lightR) alpha = 0.06 + ((d / lightR - 0.52) / 0.48) * 0.3;
    else alpha = seen ? 0.24 : 0.52; // explored lanes stay readable; unexplored is a teal tint
    if (alpha > 0.02) { ctx.fillStyle = `rgba(4,26,38,${alpha})`; ctx.fillRect(L.ox + x * c, L.oy + y * c - c * 0.34, c, c * 1.38); }
  }
  // The lighthouse beacon faintly pierces the fog — a bearing, not a route.
  const ex = cx(L, maze.exit.x), ey = cy(L, maze.exit.y);
  const beacon = ctx.createRadialGradient(ex, ey, 1, ex, ey, c * 2.1);
  beacon.addColorStop(0, `rgba(255,205,100,${0.34 + Math.sin(t * 2.2) * 0.1})`);
  beacon.addColorStop(1, "rgba(255,205,100,0)");
  ctx.fillStyle = beacon; ctx.beginPath(); ctx.arc(ex, ey, c * 2.1, 0, 6.283); ctx.fill();
  // Drifting mist banks, kept faint so they never lift the darkness. Five far
  // banks and three near ones (v13): fifteen full-screen gradient fills was the
  // single biggest frame cost; eight banks at a touch more alpha read the same.
  for (let i = 0; i < 5; i++) {
    const mx = ((hash(i, 11) * 1000 + t * (7 + i * 2)) % 1020) - 70;
    const my = 90 + hash(i, 23) * 500 + Math.sin(t * 0.4 + i * 2) * 16;
    const mg = ctx.createRadialGradient(mx, my, 4, mx, my, 150 + i * 18);
    mg.addColorStop(0, "rgba(207,232,226,0.075)"); mg.addColorStop(1, "rgba(207,232,226,0)");
    ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, 150 + i * 18, 0, 6.283); ctx.fill();
  }
  // Near fog layer: larger, slower banks drifting the other way, over the light's edge.
  for (let i = 0; i < 3; i++) {
    const mx = 950 - ((hash(i, 41) * 1100 + t * (4 + i * 1.4)) % 1120);
    const my = 70 + hash(i, 53) * 540 + Math.cos(t * 0.3 + i * 2.4) * 22;
    const mg = ctx.createRadialGradient(mx, my, 6, mx, my, 220 + i * 36);
    mg.addColorStop(0, "rgba(207,232,226,0.10)"); mg.addColorStop(1, "rgba(207,232,226,0)");
    ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, 220 + i * 36, 0, 6.283); ctx.fill();
  }
  // Dust motes / sea-spray sparkles drifting through the lamp pool.
  for (let i = 0; i < 26; i++) {
    const a = hash(i, 71) * 6.283 + t * (0.12 + hash(i, 73) * 0.2);
    const d = lightR * (0.2 + hash(i, 79) * 0.85);
    const mx = px + Math.cos(a) * d, my = py + Math.sin(a) * d * 0.8 + Math.sin(t * 1.7 + i * 2.3) * 4;
    const tw = 0.25 + 0.75 * Math.max(0, Math.sin(t * 2.4 + i * 1.7));
    ctx.fillStyle = `rgba(255,236,190,${0.5 * tw})`;
    ctx.beginPath(); ctx.arc(mx, my, 1.5, 0, 6.283); ctx.fill();
  }
  // Warm halo inside the light, deep vignette outside it.
  const halo = ctx.createRadialGradient(px, py, lightR * 0.15, px, py, lightR * 1.5);
  halo.addColorStop(0, "rgba(255,210,120,0.13)"); halo.addColorStop(0.62, "rgba(255,190,90,0.02)"); halo.addColorStop(1, "rgba(1,6,12,0.5)");
  ctx.fillStyle = halo; ctx.fillRect(0, 0, VW, VH);
  if (state.hurtFlash > 0) { ctx.fillStyle = `rgba(150,90,220,${state.hurtFlash * 0.22})`; ctx.fillRect(0, 0, VW, VH); }
  if (urgency > 0) { // heartbeat vignette closing in from the edges
    const beat = Math.pow(Math.max(0, Math.sin(t * (5 + urgency * 5))), 3);
    const vg = ctx.createRadialGradient(px, py, lightR * 0.8, px, py, 620);
    vg.addColorStop(0, "rgba(60,8,8,0)");
    vg.addColorStop(1, `rgba(70,10,10,${0.15 + urgency * 0.27 + beat * 0.15})`);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH);
  }
}

// Gold route: echo ping lights the way to the current objective for a few seconds —
// a calculable decision (oil for certainty), drawn as marching gold chevrons.
function drawGoldRoute(ctx, state, L, t) {
  if (!state.routeCells || fxNow() >= state.routeUntil) return;
  const c = L.cell, fade = Math.min(1, (state.routeUntil - fxNow()) / 900);
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.setLineDash([2, c * 0.55]); ctx.lineDashOffset = -t * 52;
  for (const [style, width] of [[`rgba(40,24,4,${0.75 * fade})`, Math.max(7, c * 0.4)],
                                [`rgba(255,205,80,${0.95 * fade})`, Math.max(4.6, c * 0.27)]]) {
    ctx.strokeStyle = style; ctx.lineWidth = width;
    ctx.beginPath();
    state.routeCells.forEach((p, i) => {
      const x = cx(L, p.x), y = cy(L, p.y);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = `rgba(255,233,176,${fade})`;
  state.routeCells.forEach((p, i) => {
    if (i % 4 !== 2 || i === state.routeCells.length - 1) return;
    const n = state.routeCells[i + 1];
    const a = Math.atan2(n.y - p.y, n.x - p.x), x = cx(L, p.x), y = cy(L, p.y), r = c * 0.3;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(-r * 0.7, -r * 0.75); ctx.lineTo(-r * 0.7, r * 0.75);
    ctx.closePath(); ctx.fill(); ctx.restore();
  });
  ctx.restore();
}
function drawPingRing(ctx, state, L, t) {
  if (!state.pingFx) return;
  const age = state.frozen ? 0.38 : (fxNow() - state.pingFx.at) / 900;
  if (age > 1) { state.pingFx = null; return; }
  const x = cx(L, state.pingFx.x), y = cy(L, state.pingFx.y), c = L.cell;
  for (let i = 0; i < 3; i++) {
    const r = (age * 1.15 - i * 0.14) * c * 6.2;
    if (r <= 0) continue;
    ctx.strokeStyle = `rgba(160,240,225,${0.75 * (1 - age)})`; ctx.lineWidth = 3 - i * 0.7;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.stroke();
  }
}
function drawParticles(ctx) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    if (!state.paused) { p.x += p.vx; p.y += p.vy; p.vy += 0.045; p.life -= p.decay; }
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * p.life, 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function drawRings(ctx) {
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    if (!state.paused) { r.r += (r.maxR - r.r) * 0.16; r.life -= 0.045; }
    if (r.life <= 0) { rings.splice(i, 1); continue; }
    ctx.globalAlpha = Math.max(0, r.life) * 0.8;
    ctx.strokeStyle = r.color; ctx.lineWidth = 2.6 * r.life + 0.6;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, 6.283); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function drawFloaters(ctx) {
  ctx.textAlign = "center"; ctx.font = "800 19px sans-serif";
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i]; if (!state.paused) { f.y -= 0.75; f.life -= 0.014; }
    if (f.life <= 0) { floaters.splice(i, 1); continue; }
    ctx.globalAlpha = Math.min(1, f.life * 1.6);
    ctx.lineWidth = 4; ctx.strokeStyle = "rgba(6,26,36,0.85)";
    ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}
function drawSceneTitle(ctx, state, t) {
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(255,243,214,0.98)";
  ctx.shadowColor = "rgba(0,0,0,0.65)"; ctx.shadowBlur = 8;
  const title = state.levelLabel || state.level.name; // auto-fit: floor labels are long
  let titlePx = 29; ctx.font = `900 ${titlePx}px sans-serif`;
  while (ctx.measureText(title).width > 600 && titlePx > 17) { titlePx -= 1; ctx.font = `900 ${titlePx}px sans-serif`; }
  // Dark outline keeps the title readable over chalk marks and lane labels.
  ctx.lineWidth = 5; ctx.strokeStyle = "rgba(4,18,27,0.88)"; ctx.lineJoin = "round";
  ctx.strokeText(title, 20, 36);
  ctx.fillText(title, 20, 36);
  ctx.font = "700 15px sans-serif"; ctx.fillStyle = "rgba(191,227,216,0.97)";
  const modLine = `${state.level.modifier} · wrong turns cost oil`;
  const modText = ctx.measureText(modLine).width > 430 ? state.level.modifier : modLine;
  ctx.lineWidth = 4; ctx.strokeText(modText, 20, 60);
  ctx.fillText(modText, 20, 60);
  ctx.shadowBlur = 0;
  // Objective banner: the calculable decision, always on screen.
  const goal = state.maze.door.open ? "EXIT - stair down!"
    : state.hasKey ? "Unlock the copper door (key ✓)"
    : "Brass key -> copper door -> stair down";
  ctx.font = "900 17px sans-serif";
  const routeNote = state.routeCells && fxNow() < state.routeUntil
    ? ` · gold route ${state.routeCells.length - 1} steps` : "";
  const label = `OBJECTIVE: ${goal}${routeNote}`, w = ctx.measureText(label).width + 30;
  ctx.fillStyle = "rgba(6,26,36,0.88)"; roundRect(ctx, VW - w - 16, 44, w, 34, 999); ctx.fill();
  ctx.strokeStyle = "rgba(255,205,100,0.9)"; ctx.lineWidth = 1.8;
  roundRect(ctx, VW - w - 16, 44, w, 34, 999); ctx.stroke();
  ctx.fillStyle = "#ffd98f"; ctx.textAlign = "center";
  ctx.fillText(label, VW - w / 2 - 16, 67);
  ctx.textAlign = "left";
  if (state.oil <= 10 && state.playing) {
    const pulse = 0.72 + 0.28 * Math.sin(t * 11);
    ctx.textAlign = "right"; ctx.font = `900 ${Math.round(23 + pulse * 5)}px sans-serif`;
    ctx.fillStyle = `rgba(255,${Math.round(90 + pulse * 60)},70,${0.75 + pulse * 0.25})`;
    ctx.fillText("⚠ LAMP DYING", VW - 20, 36);
  } else if (state.oil < 24 && state.playing && Math.sin(t * 6) > 0) {
    ctx.textAlign = "right"; ctx.font = "900 21px sans-serif"; ctx.fillStyle = "#ff9a7a";
    ctx.fillText("LOW OIL", VW - 20, 36);
  }
}

function drawMinimap(ctx, state) {
  const { maze } = state, W = ctx.canvas.width, H = ctx.canvas.height;
  ctx.clearRect(0, 0, W, H);
  const cell = Math.min((W - 16) / maze.w, (H - 16) / maze.h);
  const ox = (W - cell * maze.w) / 2, oy = (H - cell * maze.h) / 2;
  for (let y = 0; y < maze.h; y++) for (let x = 0; x < maze.w; x++) {
    const seen = state.explored.has(`${x},${y}`);
    if (!seen) { ctx.fillStyle = "rgba(16,44,58,0.96)"; }
    else ctx.fillStyle = maze.grid[y][x] === WALL ? "#3d6b74" : "#cfe3c2";
    ctx.fillRect(ox + x * cell, oy + y * cell, Math.ceil(cell), Math.ceil(cell));
  }
  const dot = (p, color, r = cell * 0.52) => {
    ctx.fillStyle = color; ctx.beginPath();
    ctx.arc(ox + (p.x + 0.5) * cell, oy + (p.y + 0.5) * cell, Math.max(3.4, r), 0, 6.283); ctx.fill();
    ctx.strokeStyle = "rgba(6,26,36,0.8)"; ctx.lineWidth = 1.4; ctx.stroke();
  };
  for (const f of maze.flasks) if (!f.taken && state.explored.has(`${f.x},${f.y}`)) dot(f, "#ff9a4d", cell * 0.4);
  if (maze.brassKey && !state.keyTaken && state.explored.has(`${maze.brassKey.x},${maze.brassKey.y}`)) dot(maze.brassKey, "#ffe98a", cell * 0.46);
  if (state.explored.has(`${maze.door.x},${maze.door.y}`) && !maze.door.open) dot(maze.door, "#c9a24d", cell * 0.46);
  for (const b of maze.beasts) if (state.explored.has(`${b.x},${b.y}`)) dot(b, "#ff4d4d", cell * 0.5);
  for (const r of maze.relics || []) if (!r.taken && state.explored.has(`${r.x},${r.y}`)) dot(r, "#ffd76e", cell * 0.44);
  for (const pair of maze.portals || []) for (const p of [pair.a, pair.b])
    if (state.explored.has(`${p.x},${p.y}`)) dot(p, "#c9a7ff", cell * 0.46);
  for (const s of maze.shrines || []) if (!s.used && state.explored.has(`${s.x},${s.y}`)) dot(s, "#ffe9b0", cell * 0.46);
  for (const d of maze.dens || []) if (state.explored.has(`${d.x},${d.y}`)) dot(d, "#ff7a5c", cell * 0.46);
  if (maze.shortcut && state.explored.has(`${maze.shortcut.x},${maze.shortcut.y}`))
    dot(maze.shortcut, maze.shortcut.open ? "#9fe8d8" : "#c9a24d", cell * 0.44);
  // Exit always pulses once discovered; a faint beacon hints before that.
  const exitSeen = state.explored.has(`${maze.exit.x},${maze.exit.y}`);
  dot(maze.exit, exitSeen ? "#ffcf5e" : "rgba(255,207,94,0.45)", cell * 0.62);
  ctx.fillStyle = "#ffd98f"; ctx.font = "900 11px sans-serif"; ctx.textAlign = "center";
  ctx.fillText("EXIT", Math.min(W - 20, ox + (maze.exit.x + 0.5) * cell), oy + maze.exit.y * cell - 3);
  if (state.routeCells && fxNow() < state.routeUntil) {
    ctx.fillStyle = "#ffd76e";
    for (const p of state.routeCells) {
      ctx.beginPath();
      ctx.arc(ox + (p.x + 0.5) * cell, oy + (p.y + 0.5) * cell, Math.max(1.8, cell * 0.2), 0, 6.283);
      ctx.fill();
    }
  }
  for (const k of state.chalk || []) {
    const [x, y] = k.split(",").map(Number);
    dot({ x, y }, "#ffffff", cell * 0.34);
  }
  // Camera viewport: the gold frame is exactly what the stage shows (v12 zoom camera).
  const L = layout(maze, state);
  const vx = ox + (-L.ox / L.cell) * cell, vy = oy + ((CAM_TOP - L.oy) / L.cell) * cell;
  const vw = (VW / L.cell) * cell, vh = ((VH - CAM_TOP) / L.cell) * cell;
  if (vw < maze.w * cell - 2 || vh < maze.h * cell - 2) {
    ctx.strokeStyle = "rgba(255,215,110,0.95)"; ctx.lineWidth = 2.4;
    ctx.strokeRect(Math.max(ox, vx), Math.max(oy, vy),
      Math.min(ox + maze.w * cell, vx + vw) - Math.max(ox, vx),
      Math.min(oy + maze.h * cell, vy + vh) - Math.max(oy, vy));
  }
  dot(state.player, "#ff7a5c", cell * 0.58);
  ctx.fillStyle = "#ffffff"; ctx.beginPath();
  ctx.arc(ox + (state.player.x + 0.5) * cell, oy + (state.player.y + 0.5) * cell, 2.4, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#ffd98f"; ctx.font = "900 11px sans-serif"; ctx.textAlign = "center";
  ctx.fillText("YOU", Math.max(16, Math.min(W - 16, ox + (state.player.x + 0.5) * cell)),
    Math.max(12, oy + state.player.y * cell - 3));
}
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y); ctx.arcTo(x + w, y, x + w, y + h, rr); ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr); ctx.arcTo(x, y, x + w, y, rr); ctx.closePath();
}
