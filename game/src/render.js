// render.js — all drawing: pseudo-3D harbor walls, lamp light in fog, lighthouse exit, minimap.
// Canvas-drawn art only (no image files), layered light/shadow, animated water, mist and particles.
import { PALETTE as P } from "./config.js";
import { WALL } from "./maze.js";

const particles = [], floaters = [];
export function spawnBurst(x, y, color, n = 16, speed = 2.4) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, v = (0.4 + Math.random()) * speed;
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.7, life: 1, decay: 0.016 + Math.random() * 0.02, color, r: 2 + Math.random() * 3.4 });
  }
}
export function spawnFloater(x, y, text, color = "#ffe29a") {
  floaters.push({ x, y, text, color, life: 1 });
}
function hash(x, y) { let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635; n = (n ^ (n >> 13)) * 1274126177; return ((n ^ (n >> 16)) >>> 0) / 4294967295; }
export function layout(maze, W = 880, H = 660) {
  const cell = Math.floor(Math.min((W - 56) / maze.w, (H - 118) / maze.h));
  return { cell, ox: Math.round((W - cell * maze.w) / 2), oy: Math.round((H - cell * maze.h) / 2) + 30 };
}
const cx = (L, x) => L.ox + (x + 0.5) * L.cell;
const cy = (L, y) => L.oy + (y + 0.5) * L.cell;

export function drawScene(ctx, state, now) {
  const { maze } = state, L = layout(maze), t = now / 1000;
  drawHarborWater(ctx, t);
  ctx.save();
  if (state.shake > 0.2) ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  drawFloor(ctx, state, L, t);
  drawCurrents(ctx, state, L, t);
  drawPickups(ctx, state, L, t);
  drawWalls(ctx, state, L, t);
  drawGateAndDoor(ctx, state, L, t);
  drawLighthouseExit(ctx, state, L, t);
  for (const beast of maze.beasts) drawFogBeast(ctx, beast, L, t);
  drawPlayer(ctx, state, L, t);
  drawFogAndLight(ctx, state, L, t);
  drawPingRing(ctx, state, L, t);
  drawParticles(ctx);
  drawFloaters(ctx);
  ctx.restore();
  drawSceneTitle(ctx, state, t);
}

function drawHarborWater(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, 660);
  g.addColorStop(0, "#0e3a50"); g.addColorStop(0.55, "#0a2c40"); g.addColorStop(1, "#061e2e");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 880, 660);
  ctx.strokeStyle = "rgba(140,210,200,0.16)"; ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const y = 18 + i * 26 + Math.sin(t * 0.7 + i) * 3, x = (hash(i, 7) * 820 + t * (6 + i % 5)) % 900 - 20;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 22, y - 5, x + 44, y); ctx.quadraticCurveTo(x + 66, y + 5, x + 88, y); ctx.stroke();
  }
  // Moon glow top-left, soft and calm.
  const moon = ctx.createRadialGradient(42, 150, 4, 42, 150, 120);
  moon.addColorStop(0, "rgba(255,244,205,0.5)"); moon.addColorStop(0.18, "rgba(255,244,205,0.16)"); moon.addColorStop(1, "rgba(255,244,205,0)");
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
    ctx.fillStyle = h > 0.5 ? "#c8b489" : "#b7a37c";
    ctx.fillRect(px, py, c, c);
    ctx.strokeStyle = "rgba(10,30,38,0.35)"; ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, c - 1, c - 1);
    if (h > 0.78) { // wet cobble puddle catching the light
      ctx.fillStyle = "rgba(150,215,220,0.20)";
      ctx.beginPath(); ctx.ellipse(px + c * (0.3 + h * 0.4), py + c * 0.62, c * 0.26, c * 0.1, 0, 0, 6.283); ctx.fill();
    }
    if (h < 0.14) { ctx.fillStyle = "rgba(95,158,122,0.5)"; ctx.beginPath(); ctx.arc(px + c * 0.2, py + c * 0.8, 2.4, 0, 6.283); ctx.fill(); }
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
    top.addColorStop(0, h > 0.5 ? "#2e5561" : "#264854"); top.addColorStop(1, "#17313c");
    ctx.fillStyle = top;
    roundRect(ctx, px + 1, py - lift + 1, c - 2, c - 2, Math.min(7, c * 0.2)); ctx.fill();
    ctx.strokeStyle = "rgba(170,220,205,0.28)"; ctx.lineWidth = 1;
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
    ctx.fillText("油", x, y + c * 0.14);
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
    ctx.fillText(gate.open ? "潮门开" : "潮门关", cx(L, gate.x), py - 6);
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
    ctx.fillText(state.hasKey ? "开锁!" : "🔒 铜门", lx, py - c * 0.3);
  } else {
    ctx.fillStyle = "rgba(255,217,143,0.28)"; roundRect(ctx, px + 2, py + 2, c - 4, c - 4, 8); ctx.fill();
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
  const glow = ctx.createRadialGradient(x, baseY - c * 0.6, 2, x, baseY - c * 0.6, c * 2.3);
  glow.addColorStop(0, "rgba(255,205,100,0.55)"); glow.addColorStop(1, "rgba(255,205,100,0)");
  ctx.fillStyle = glow; ctx.fillRect(x - c * 2.4, baseY - c * 3, c * 4.8, c * 4.4);
  // Tower: striped, tapered, with a lit door at its foot — the way out.
  const tw = c * 1.08, th = c * 3.0, tx = x - tw / 2, ty = baseY - th;
  ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.beginPath(); ctx.ellipse(x, baseY + 3, tw * 0.72, 7, 0, 0, 6.283); ctx.fill();
  for (let i = 0; i < 5; i++) {
    const y0 = ty + th * i / 5, inset = i * 1.6;
    ctx.fillStyle = i % 2 ? "#e8f0ec" : "#e2604d";
    ctx.beginPath();
    ctx.moveTo(tx + inset, y0 + th / 5); ctx.lineTo(tx + tw - inset, y0 + th / 5);
    ctx.lineTo(tx + tw - inset - 1.6, y0); ctx.lineTo(tx + inset + 1.6, y0);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = "#223f4a"; roundRect(ctx, tx + tw * 0.14, ty - c * 0.34, tw * 0.72, c * 0.36, 5); ctx.fill();
  const lampGlow = 0.75 + Math.sin(t * 5) * 0.25;
  ctx.fillStyle = `rgba(255,226,154,${lampGlow})`;
  roundRect(ctx, tx + tw * 0.3, ty - c * 0.28, tw * 0.4, c * 0.24, 4); ctx.fill();
  ctx.fillStyle = "#8c3b30";
  ctx.beginPath(); ctx.moveTo(tx + tw * 0.08, ty - c * 0.34); ctx.lineTo(x, ty - c * 0.78); ctx.lineTo(tx + tw * 0.92, ty - c * 0.34); ctx.closePath(); ctx.fill();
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
  ctx.font = `900 ${Math.max(15, c * 0.52)}px sans-serif`; ctx.textAlign = "center";
  const label = "EXIT 灯塔门", wLabel = ctx.measureText(label).width + 22;
  const labelX = Math.max(wLabel / 2 + 8, Math.min(872 - wLabel / 2, x));
  ctx.fillStyle = "rgba(6,26,36,0.88)"; roundRect(ctx, labelX - wLabel / 2, ty - c * 1.42, wLabel, c * 0.72, 999); ctx.fill();
  ctx.strokeStyle = "rgba(255,205,100,0.85)"; ctx.lineWidth = 1.6;
  roundRect(ctx, labelX - wLabel / 2, ty - c * 1.42, wLabel, c * 0.72, 999); ctx.stroke();
  ctx.fillStyle = "#ffd98f"; ctx.fillText(label, labelX, ty - c * 1.42 + c * 0.5);
}

function drawFogBeast(ctx, beast, L, t) {
  const c = L.cell, x = L.ox + (beast.px + 0.5) * c, y = L.oy + (beast.py + 0.5) * c + Math.sin(t * 2.6 + beast.phase) * 3;
  const glow = ctx.createRadialGradient(x, y, 2, x, y, c * 1.25);
  glow.addColorStop(0, "rgba(150,110,220,0.4)"); glow.addColorStop(1, "rgba(150,110,220,0)");
  ctx.fillStyle = glow; ctx.fillRect(x - c * 1.3, y - c * 1.3, c * 2.6, c * 2.6);
  ctx.fillStyle = "rgba(74,54,110,0.92)";
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * 6.283 + t * 0.7, r = c * 0.3;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.4, r * (0.55 + hash(i, 3) * 0.3), 0, 6.283); ctx.fill();
  }
  ctx.beginPath(); ctx.arc(x, y, c * 0.34, 0, 6.283); ctx.fill();
  // Two hungry eyes tracking the lamp.
  for (const s of [-1, 1]) {
    ctx.fillStyle = "#f4e9ff"; ctx.beginPath(); ctx.arc(x + s * c * 0.14, y - c * 0.06, c * 0.085, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#2a1845"; ctx.beginPath(); ctx.arc(x + s * c * 0.14, y - c * 0.05, c * 0.042, 0, 6.283); ctx.fill();
  }
  ctx.strokeStyle = "rgba(244,233,255,0.9)"; ctx.lineWidth = 2; ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < 4; i++) { const fx = x - c * 0.15 + i * c * 0.1; ctx.moveTo(fx, y + c * 0.13); ctx.lineTo(fx + c * 0.04, y + c * 0.22); }
  ctx.stroke();
}

function drawPlayer(ctx, state, L, t) {
  const c = L.cell, p = state.player;
  const x = L.ox + (p.px + 0.5) * c, y = L.oy + (p.py + 0.5) * c;
  const moving = state.moving, bob = moving ? Math.abs(Math.sin(t * 15)) * c * 0.09 : Math.sin(t * 2.2) * 1.6;
  const squash = moving ? 1 + Math.sin(t * 15) * 0.07 : 1;
  // Lamp light pool under the keeper.
  const pool = ctx.createRadialGradient(x, y, 2, x, y, c * (1.5 + state.oil / 55));
  pool.addColorStop(0, "rgba(255,196,96,0.4)"); pool.addColorStop(1, "rgba(255,196,96,0)");
  ctx.fillStyle = pool; ctx.fillRect(x - c * 3.4, y - c * 3.4, c * 6.8, c * 6.8);
  ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.beginPath(); ctx.ellipse(x, y + c * 0.4, c * 0.3, c * 0.11, 0, 0, 6.283); ctx.fill();
  ctx.save(); ctx.translate(x, y - bob); ctx.scale(p.face * (2 - squash) * 0.96 + 0.04, squash);
  // Cloak body.
  const cloak = ctx.createLinearGradient(0, -c * 0.42, 0, c * 0.42);
  cloak.addColorStop(0, "#2e7d6b"); cloak.addColorStop(1, "#17463e");
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(-c * 0.3, c * 0.4); ctx.quadraticCurveTo(-c * 0.36, -c * 0.2, 0, -c * 0.42);
  ctx.quadraticCurveTo(c * 0.36, -c * 0.2, c * 0.3, c * 0.4);
  ctx.quadraticCurveTo(0, c * 0.3, -c * 0.3, c * 0.4); ctx.fill();
  // Scarf flowing behind.
  ctx.strokeStyle = "#ff7a5c"; ctx.lineWidth = c * 0.13; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-c * 0.08, -c * 0.22);
  ctx.quadraticCurveTo(-c * 0.48, -c * 0.14 + Math.sin(t * 6) * 3, -c * 0.58, c * 0.08 + Math.sin(t * 6 + 1) * 4); ctx.stroke();
  // Hood + face.
  ctx.fillStyle = "#256657"; ctx.beginPath(); ctx.arc(0, -c * 0.34, c * 0.27, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#ffd9b3"; ctx.beginPath(); ctx.arc(c * 0.05, -c * 0.32, c * 0.19, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#263238";
  ctx.beginPath(); ctx.arc(c * 0.11, -c * 0.35, 2.2, 0, 6.283); ctx.arc(c * 0.2, -c * 0.35, 2.2, 0, 6.283); ctx.fill();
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
  ctx.strokeStyle = "#3a2c1a"; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(lx, ly - c * 0.2, c * 0.1, Math.PI, 0); ctx.stroke();
  ctx.restore(); ctx.restore();
}

function drawFogAndLight(ctx, state, L, t) {
  const { maze } = state, c = L.cell;
  const px = L.ox + (state.player.px + 0.5) * c, py = L.oy + (state.player.py + 0.5) * c;
  const lightR = c * (2.1 + (state.oil / 100) * 4.6);
  // Per-cell mist: explored lanes stay readable, unexplored maze is a dim silhouette.
  for (let y = 0; y < maze.h; y++) for (let x = 0; x < maze.w; x++) {
    const d = Math.hypot(cx(L, x) - px, cy(L, y) - py);
    const seen = state.explored.has(`${x},${y}`);
    let alpha = d < lightR * 0.55 ? 0 : Math.min(0.4, (d / lightR - 0.55) * 0.55);
    if (!seen) alpha = Math.max(alpha, 0.16);
    if (alpha > 0.02) { ctx.fillStyle = `rgba(9,28,42,${alpha})`; ctx.fillRect(L.ox + x * c, L.oy + y * c - c * 0.3, c, c * 1.3); }
  }
  // Drifting mist banks.
  for (let i = 0; i < 9; i++) {
    const mx = ((hash(i, 11) * 1000 + t * (7 + i * 2)) % 1020) - 70;
    const my = 90 + hash(i, 23) * 500 + Math.sin(t * 0.4 + i * 2) * 16;
    const mg = ctx.createRadialGradient(mx, my, 4, mx, my, 130 + i * 12);
    mg.addColorStop(0, "rgba(207,232,226,0.13)"); mg.addColorStop(1, "rgba(207,232,226,0)");
    ctx.fillStyle = mg; ctx.fillRect(mx - 240, my - 160, 480, 320);
  }
  // Warm light halo + vignette.
  const halo = ctx.createRadialGradient(px, py, lightR * 0.2, px, py, lightR * 1.35);
  halo.addColorStop(0, "rgba(255,210,120,0.14)"); halo.addColorStop(0.75, "rgba(255,190,90,0.03)"); halo.addColorStop(1, "rgba(4,16,26,0.34)");
  ctx.fillStyle = halo; ctx.fillRect(0, 0, 880, 660);
  if (state.hurtFlash > 0) { ctx.fillStyle = `rgba(150,90,220,${state.hurtFlash * 0.22})`; ctx.fillRect(0, 0, 880, 660); }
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
  ctx.font = "800 25px sans-serif"; ctx.fillStyle = "rgba(255,243,214,0.96)";
  ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = 8;
  ctx.fillText(`第${state.levelIdx + 1}关 ${state.level.name}`, 22, 38);
  ctx.font = "600 14px sans-serif"; ctx.fillStyle = "rgba(191,227,216,0.95)";
  ctx.fillText(`${state.level.en} · reach the lighthouse door before the oil dies`, 22, 60);
  ctx.shadowBlur = 0;
  if (state.oil < 24 && state.playing && Math.sin(t * 6) > 0) {
    ctx.textAlign = "right"; ctx.font = "900 21px sans-serif"; ctx.fillStyle = "#ff9a7a";
    ctx.fillText("⚠ 灯油将尽 LOW OIL", 858, 40);
  }
}

export function drawMinimap(ctx, state) {
  const { maze } = state, W = ctx.canvas.width, H = ctx.canvas.height;
  ctx.clearRect(0, 0, W, H);
  const cell = Math.min((W - 16) / maze.w, (H - 16) / maze.h);
  const ox = (W - cell * maze.w) / 2, oy = (H - cell * maze.h) / 2;
  for (let y = 0; y < maze.h; y++) for (let x = 0; x < maze.w; x++) {
    const seen = state.explored.has(`${x},${y}`);
    if (!seen) { ctx.fillStyle = "rgba(30,58,72,0.5)"; }
    else ctx.fillStyle = maze.grid[y][x] === WALL ? "#41626d" : "#cfe8d8";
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
  for (const b of maze.beasts) if (state.explored.has(`${b.x},${b.y}`)) dot(b, "#b48ce8", cell * 0.46);
  // Exit always pulses once discovered; a faint beacon hints before that.
  const exitSeen = state.explored.has(`${maze.exit.x},${maze.exit.y}`);
  dot(maze.exit, exitSeen ? "#ffcf5e" : "rgba(255,207,94,0.45)", cell * 0.62);
  ctx.fillStyle = "#ffd98f"; ctx.font = "900 11px sans-serif"; ctx.textAlign = "center";
  ctx.fillText("EXIT", ox + (maze.exit.x + 0.5) * cell, oy + maze.exit.y * cell - 3);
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
