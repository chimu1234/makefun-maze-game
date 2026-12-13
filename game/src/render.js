"use strict";
// render.js — all drawing: pseudo-3D harbor walls, props, lamp light in layered fog,
// lighthouse exit with sweeping beam, relics, shortcut gate, minimap, particles/rings.
// Canvas-drawn art only (no image files). Reads state, never mutates game rules.
const P = PALETTE;
const VW = 940, VH = 680; // stage size; the maze fills most of it, HUD sits beside it

const particles = [], floaters = [], rings = [];
function spawnBurst(x, y, color, n = 16, speed = 2.4) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, v = (0.4 + Math.random()) * speed;
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.7, life: 1, decay: 0.016 + Math.random() * 0.02, color, r: 2 + Math.random() * 3.4 });
  }
}
function spawnRing(x, y, color = "#bdf3e8", maxR = 64) {
  rings.push({ x, y, color, r: 6, maxR, life: 1 });
}
function spawnFloater(x, y, text, color = "#ffe29a") {
  floaters.push({ x, y, text, color, life: 1 });
}
function hash(x, y) { let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635; n = (n ^ (n >> 13)) * 1274126177; return ((n ^ (n >> 16)) >>> 0) / 4294967295; }
function layout(maze, W = VW, H = VH) {
  const cell = Math.floor(Math.min((W - 36) / maze.w, (H - 104) / maze.h));
  return { cell, ox: Math.round((W - cell * maze.w) / 2), oy: Math.round((H - cell * maze.h) / 2) + 38 };
}
const cx = (L, x) => L.ox + (x + 0.5) * L.cell;
const cy = (L, y) => L.oy + (y + 0.5) * L.cell;

function drawScene(ctx, state, now) {
  const { maze } = state, L = layout(maze), t = now / 1000;
  drawHarborWater(ctx, t);
  ctx.save();
  if (state.shake > 0.2) ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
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
  ctx.fillStyle = moon; ctx.fillRect(0, 30, 200, 260);
  ctx.fillStyle = "#fff3cf"; ctx.beginPath(); ctx.arc(42, 150, 16, 0, 6.283); ctx.fill();
  ctx.fillStyle = "rgba(220,205,160,0.5)";
  ctx.beginPath(); ctx.arc(36, 145, 3.4, 0, 6.283); ctx.arc(49, 156, 2.6, 0, 6.283); ctx.fill();
}

function drawFloor(ctx, state, L, t) {
  const { maze } = state, c = L.cell;
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  roundRect(ctx, L.ox - 12, L.oy - 4, maze.w * c + 24, maze.h * c + 26, 18); ctx.fill();
  for (let y = 0; y < maze.h; y++) for (let x = 0; x < maze.w; x++) {
    if (maze.grid[y][x] === WALL) continue;
    const px = L.ox + x * c, py = L.oy + y * c, h = hash(x, y);
    ctx.fillStyle = h > 0.5 ? "#d3ba8a" : "#bfa473";
    ctx.fillRect(px, py, c, c);
    ctx.strokeStyle = "rgba(10,30,38,0.35)"; ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, c - 1, c - 1);
    if (h > 0.78) { // wet cobble puddle catching the light
      ctx.fillStyle = "rgba(150,215,220,0.20)";
      ctx.beginPath(); ctx.ellipse(px + c * (0.3 + h * 0.4), py + c * 0.62, c * 0.26, c * 0.1, 0, 0, 6.283); ctx.fill();
    }
    if (h < 0.14) { ctx.fillStyle = "rgba(95,158,122,0.5)"; ctx.beginPath(); ctx.arc(px + c * 0.2, py + c * 0.8, 2.4, 0, 6.283); ctx.fill(); }
    // Harbor props tucked against walls: crates, barrels, rope coils (never on special cells).
    const special = (x === maze.start.x && y === maze.start.y) || (x === maze.exit.x && y === maze.exit.y) ||
      (x === maze.door.x && y === maze.door.y) ||
      maze.flasks.some(f => f.x === x && f.y === y) ||
      (maze.relics || []).some(r => r.x === x && r.y === y) ||
      maze.currents.some(cu => cu.x === x && cu.y === y) ||
      (maze.brassKey && maze.brassKey.x === x && maze.brassKey.y === y);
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
  const { maze } = state, c = L.cell, lift = Math.max(5, c * 0.24);
  for (let y = 0; y < maze.h; y++) for (let x = 0; x < maze.w; x++) {
    if (maze.grid[y][x] !== WALL) continue;
    const px = L.ox + x * c, py = L.oy + y * c, h = hash(x * 3, y * 5);
    const belowOpen = y + 1 < maze.h && maze.grid[y + 1][x] !== WALL;
    if (belowOpen) { // south face: the pseudo-3D drop
      const side = ctx.createLinearGradient(0, py + c - lift, 0, py + c + lift * 0.4);
      side.addColorStop(0, P.wallSide); side.addColorStop(1, P.wallDark);
      ctx.fillStyle = side; ctx.fillRect(px, py + c - lift, c, lift * 1.35);
      ctx.fillStyle = "rgba(0,0,0,0.28)"; ctx.fillRect(px, py + c + lift * 0.28, c, 3);
    }
    const top = ctx.createLinearGradient(px, py - lift, px, py + c - lift);
    top.addColorStop(0, h > 0.5 ? "#4d828a" : "#41737e"); top.addColorStop(1, "#28505c");
    ctx.fillStyle = top;
    roundRect(ctx, px + 1, py - lift + 1, c - 2, c - 2, Math.min(7, c * 0.2)); ctx.fill();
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
      ctx.fillStyle = glow; ctx.fillRect(px - c * 0.4, py - lift - c * 0.4, c * 1.8, c * 1.8);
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
  if (!state.wardUntil || performance.now() >= state.wardUntil) return;
  const c = L.cell, x = cx(L, state.player.px), y = cy(L, state.player.py);
  const pulse = 1 + Math.sin(t * 6) * 0.05;
  ctx.strokeStyle = "rgba(255,255,255,0.95)"; ctx.lineWidth = 3.4;
  ctx.setLineDash([7, 6]); ctx.lineDashOffset = -t * 30;
  ctx.beginPath(); ctx.arc(x, y, c * 1.15 * pulse, 0, 6.283); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#ffffff"; ctx.font = `900 ${Math.max(11, c * 0.4)}px sans-serif`; ctx.textAlign = "center";
  ctx.fillText("SALT WARD", x, y + c * 1.62);
}
function drawPickups(ctx, state, L, t) {
  const { maze } = state, c = L.cell;
  for (const f of maze.flasks) {
    if (f.taken) continue;
    const x = cx(L, f.x), y = cy(L, f.y) + Math.sin(t * 2.4 + f.bob) * 2.5;
    const glow = ctx.createRadialGradient(x, y, 1, x, y, c * 0.95);
    glow.addColorStop(0, "rgba(255,170,70,0.5)"); glow.addColorStop(1, "rgba(255,170,70,0)");
    ctx.fillStyle = glow; ctx.fillRect(x - c, y - c, c * 2, c * 2);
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
    ctx.fillStyle = glow; ctx.fillRect(x - c, y - c, c * 2, c * 2);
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
    ctx.fillStyle = glow; ctx.fillRect(x - c * 1.2, y - c * 1.2, c * 2.4, c * 2.4);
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
    ctx.fillStyle = "#ffe9b0"; ctx.font = `800 ${Math.max(9, c * 0.28)}px sans-serif`; ctx.textAlign = "center";
    ctx.fillText("RELIC", x, y - c * 0.52);
  }
}


// Mirror portals (swirling violet gates), shrines (stone altars with a lit bowl) and
// beast dens (dark burrows with watching eyes) — the three new mechanics, drawn as
// physical objects with labels so they read in a screenshot, not just in the rules.
function drawPortalsShrinesDens(ctx, state, L, t) {
  const { maze } = state, c = L.cell;
  const seen = (p) => state.explored.has(`${p.x},${p.y}`);
  const label = (x, y, text, color) => {
    ctx.font = `900 ${Math.max(10, c * 0.52)}px sans-serif`; ctx.textAlign = "center";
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
      label(x, y - r - 4, "◐ PORTAL", "#e3d4ff");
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
      label(x, y - c * 0.62, "⛩ SHRINE", "#ffe9b0");
    } else label(x, y - c * 0.3, "SHRINE ✓", "#9fd8c8");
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
    label(x, y - c * 0.42, "BEAST DEN", "#ff9a7a");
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
    ctx.fillStyle = "#dff6ff"; ctx.font = `700 ${Math.max(10, c * 0.3)}px sans-serif`; ctx.textAlign = "center";
    ctx.fillText(gate.open ? "GATE OPEN" : "GATE SHUT", cx(L, gate.x), py - 6);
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
    ctx.fillStyle = "#ffe9b0"; ctx.font = `800 ${Math.max(10, c * 0.3)}px sans-serif`; ctx.textAlign = "center";
    ctx.fillText(state.hasKey ? "UNLOCK!" : "COPPER DOOR", lx, py - c * 0.3);
  } else {
    // Door swings open over ~650ms after unlocking, then rests as a warm threshold.
    const age = door.openAt ? Math.min(1, (performance.now() - door.openAt) / 650) : 1;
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
  ctx.fillStyle = glow; ctx.fillRect(x - c * 2.4, baseY - c * 3, c * 4.8, c * 4.4);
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
  // EXIT flag label, readable at thumbnail size.
  ctx.font = `900 ${Math.max(19, c * 0.66)}px sans-serif`; ctx.textAlign = "center";
  const label = "EXIT", wLabel = ctx.measureText(label).width + 22;
  const labelX = Math.max(wLabel / 2 + 8, Math.min(872 - wLabel / 2, x - c * 2.1));
  ctx.fillStyle = "rgba(6,26,36,0.88)"; roundRect(ctx, labelX - wLabel / 2, ty - c * 1.42, wLabel, c * 0.72, 999); ctx.fill();
  ctx.strokeStyle = "rgba(255,205,100,0.85)"; ctx.lineWidth = 1.6;
  roundRect(ctx, labelX - wLabel / 2, ty - c * 1.42, wLabel, c * 0.72, 999); ctx.stroke();
  ctx.fillStyle = "#ffd98f"; ctx.fillText(label, labelX, ty - c * 1.42 + c * 0.5);
}

function drawFogBeast(ctx, beast, L, t, labelled = true, state = null) {
  const c = L.cell, x = L.ox + (beast.px + 0.5) * c, y = L.oy + (beast.py + 0.5) * c + Math.sin(t * 2.6 + beast.phase) * 3;
  const glow = ctx.createRadialGradient(x, y, 2, x, y, c * 1.25);
  glow.addColorStop(0, "rgba(255,60,50,0.5)"); glow.addColorStop(1, "rgba(150,110,220,0)");
  ctx.fillStyle = glow; ctx.fillRect(x - c * 1.3, y - c * 1.3, c * 2.6, c * 2.6);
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
  const jaw = performance.now() < (beast.stunnedUntil || 0) ? 0.25
    : 0.5 + Math.max(0, Math.sin(t * 2.2 + beast.phase)) * 0.5;
  ctx.fillStyle = "rgba(40,6,14,0.9)";
  ctx.beginPath(); ctx.ellipse(x, y + c * 0.16, c * 0.17, c * 0.1 * jaw + 1.5, 0, 0, 6.283); ctx.fill();
  ctx.strokeStyle = "#ff5a4d"; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(x, y, c * (0.62 + Math.sin(t * 5 + beast.phase) * 0.06), 0, 6.283); ctx.stroke();
  const stunned = performance.now() < (beast.stunnedUntil || 0);
  if (stunned) { // flare-stunned: circling stars, beast frozen
    ctx.fillStyle = "#fff3cf"; ctx.font = `900 ${Math.max(12, c * 0.44)}px sans-serif`; ctx.textAlign = "center";
    for (let i = 0; i < 3; i++) {
      const a = t * 4 + i * 2.1;
      ctx.fillText("✦", x + Math.cos(a) * c * 0.55, y - c * 0.62 + Math.sin(a) * c * 0.16);
    }
    ctx.fillStyle = "#fff3cf"; ctx.font = `900 ${Math.max(11, c * 0.4)}px sans-serif`;
    ctx.fillText("STUNNED", x, y - c * 1.0);
  } else if (labelled) {
    ctx.fillStyle = "#ffb3a7"; ctx.font = `900 ${Math.max(11, c * 0.4)}px sans-serif`; ctx.textAlign = "center";
    ctx.fillText("FOG BEAST", x, y - c * 0.86);
  }
  ctx.strokeStyle = "rgba(255,240,230,0.95)"; ctx.lineWidth = 2.4; ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < 4; i++) { const fx = x - c * 0.15 + i * c * 0.1; ctx.moveTo(fx, y + c * 0.13); ctx.lineTo(fx + c * 0.04, y + c * 0.22); }
  ctx.stroke();
}

function drawPlayer(ctx, state, L, t) {
  const c = L.cell, p = state.player;
  const x = L.ox + (p.px + 0.5) * c, y = L.oy + (p.py + 0.5) * c;
  const moving = state.moving, bob = moving ? Math.abs(Math.sin(t * 15)) * c * 0.09 : Math.sin(t * 2.2) * 1.6;
  const land = state.landSquash > 0 ? Math.sin(Math.min(1, state.landSquash) * Math.PI) * 0.16 : 0;
  const squash = (moving ? 1 + Math.sin(t * 15) * 0.07 : 1) - land;
  // Lamp light pool under the keeper.
  const pool = ctx.createRadialGradient(x, y, 2, x, y, c * (1.05 + state.oil / 95));
  pool.addColorStop(0, "rgba(255,196,96,0.4)"); pool.addColorStop(1, "rgba(255,196,96,0)");
  ctx.fillStyle = pool; ctx.fillRect(x - c * 3.4, y - c * 3.4, c * 6.8, c * 6.8);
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
  ctx.fillStyle = lg; ctx.fillRect(lx - c, ly - c, c * 2, c * 2);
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
  ctx.fillStyle = "rgba(6,26,36,0.9)"; roundRect(ctx, x - yw / 2, y - c * 1.62, yw, c * 0.62, 999); ctx.fill();
  ctx.strokeStyle = "#ffd76e"; ctx.lineWidth = 1.8;
  roundRect(ctx, x - yw / 2, y - c * 1.62, yw, c * 0.62, 999); ctx.stroke();
  ctx.fillStyle = "#ffe9b0"; ctx.fillText("YOU", x, y - c * 1.62 + c * 0.44);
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
  for (let y = 0; y < maze.h; y++) for (let x = 0; x < maze.w; x++) {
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
  ctx.fillStyle = beacon; ctx.fillRect(ex - c * 2.2, ey - c * 2.2, c * 4.4, c * 4.4);
  // Drifting mist banks, kept faint so they never lift the darkness.
  for (let i = 0; i < 9; i++) {
    const mx = ((hash(i, 11) * 1000 + t * (7 + i * 2)) % 1020) - 70;
    const my = 90 + hash(i, 23) * 500 + Math.sin(t * 0.4 + i * 2) * 16;
    const mg = ctx.createRadialGradient(mx, my, 4, mx, my, 130 + i * 12);
    mg.addColorStop(0, "rgba(207,232,226,0.06)"); mg.addColorStop(1, "rgba(207,232,226,0)");
    ctx.fillStyle = mg; ctx.fillRect(mx - 240, my - 160, 480, 320);
  }
  // Near fog layer: larger, slower banks drifting the other way, over the light's edge.
  for (let i = 0; i < 6; i++) {
    const mx = 950 - ((hash(i, 41) * 1100 + t * (4 + i * 1.4)) % 1120);
    const my = 70 + hash(i, 53) * 540 + Math.cos(t * 0.3 + i * 2.4) * 22;
    const mg = ctx.createRadialGradient(mx, my, 6, mx, my, 190 + i * 26);
    mg.addColorStop(0, "rgba(207,232,226,0.085)"); mg.addColorStop(1, "rgba(207,232,226,0)");
    ctx.fillStyle = mg; ctx.fillRect(mx - 320, my - 220, 640, 440);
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
  if (!state.routeCells || performance.now() >= state.routeUntil) return;
  const c = L.cell, fade = Math.min(1, (state.routeUntil - performance.now()) / 900);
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
  ctx.strokeStyle = `rgba(255,205,80,${0.95 * fade})`;
  ctx.lineWidth = Math.max(4.6, c * 0.27);
  ctx.beginPath();
  state.routeCells.forEach((p, i) => {
    const x = cx(L, p.x), y = cy(L, p.y);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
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
  const age = state.frozen ? 0.38 : (performance.now() - state.pingFx.at) / 900;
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
    p.x += p.vx; p.y += p.vy; p.vy += 0.045; p.life -= p.decay;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * p.life, 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function drawRings(ctx) {
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.r += (r.maxR - r.r) * 0.16; r.life -= 0.045;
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
    const f = floaters[i]; f.y -= 0.75; f.life -= 0.014;
    if (f.life <= 0) { floaters.splice(i, 1); continue; }
    ctx.globalAlpha = Math.min(1, f.life * 1.6);
    ctx.lineWidth = 4; ctx.strokeStyle = "rgba(6,26,36,0.85)";
    ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}
function drawSceneTitle(ctx, state, t) {
  ctx.textAlign = "left";
  ctx.font = "900 29px sans-serif"; ctx.fillStyle = "rgba(255,243,214,0.98)";
  ctx.shadowColor = "rgba(0,0,0,0.65)"; ctx.shadowBlur = 8;
  ctx.fillText(state.levelLabel || state.level.name, 20, 36);
  ctx.font = "700 15px sans-serif"; ctx.fillStyle = "rgba(191,227,216,0.97)";
  const modLine = `${state.level.modifier} · wrong turns cost oil`;
  ctx.fillText(ctx.measureText(modLine).width > 430 ? state.level.modifier : modLine, 20, 60);
  ctx.shadowBlur = 0;
  // Objective banner: the calculable decision, always on screen.
  const goal = state.maze.door.open ? "EXIT — lighthouse door!"
    : state.hasKey ? "Unlock the copper door (key ✓)"
    : "Brass key → copper door → EXIT";
  ctx.font = "900 17px sans-serif";
  const routeNote = state.routeCells && performance.now() < state.routeUntil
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
  if (state.routeCells && performance.now() < state.routeUntil) {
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
  dot(state.player, "#ff7a5c", cell * 0.58);
  ctx.fillStyle = "#ffffff"; ctx.beginPath();
  ctx.arc(ox + (state.player.x + 0.5) * cell, oy + (state.player.y + 0.5) * cell, 2, 0, 6.283); ctx.fill();
}
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y); ctx.arcTo(x + w, y, x + w, y + h, rr); ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr); ctx.arcTo(x, y, x + w, y, rr); ctx.closePath();
}
