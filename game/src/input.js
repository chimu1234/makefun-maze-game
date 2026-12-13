"use strict";
// input.js — keyboard walking, mouse pathfinding, buttons. Loaded last (needs main.js).
// --- Input: keyboard walking, mouse pathfinding, buttons. ---
const KEY_DIRS = { arrowup: "up", w: "up", arrowdown: "down", s: "down", arrowleft: "left", a: "left", arrowright: "right", d: "right" };
addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (KEY_DIRS[k]) { e.preventDefault(); ensureAudio(); state.held.add(KEY_DIRS[k]); state.queue = []; }
  else if (k === "shift") state.hurry = true;
  else if (k === " " || k === "e") { e.preventDefault(); ensureAudio(); echoPing(); }
  else if (k === "f") { ensureAudio(); useFlare(); }
  else if (k === "c") { ensureAudio(); useChalk(); }
  else if (k === "q") { ensureAudio(); toggleFocus(); }
  else if (k === "g") { ensureAudio(); useReserve(); }
  else if (k === "v") { ensureAudio(); useWard(); }
  else if (["1", "2", "3"].includes(k) && state.pendingShrine) { ensureAudio(); chooseShrine(Number(k)); }
  else if (k === "r" && state.playing) restartLevel();
  else if (k === "m") $("muteBtn").querySelector("b").textContent = toggleMute() ? "✕♪" : "♪";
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
  const gx = Math.floor(((e.clientX - rect.left) * 940 / rect.width - L.ox) / L.cell);
  const gy = Math.floor(((e.clientY - rect.top) * 680 / rect.height - L.oy) / L.cell);
  if (gx < 0 || gy < 0 || gx >= state.maze.w || gy >= state.maze.h) return;
  if (!state.explored.has(`${gx},${gy}`)) { showBanner("Too dark there — explore it or echo-ping first.", 1600); return; }
  const path = pathForPlayer(state.maze, state.player, { x: gx, y: gy }, state);
  if (path.length > 1) {
    state.queue = path.slice(1).map((p, i) => {
      const prev = path[i];
      return DIRS.find(d => d.x === p.x - prev.x && d.y === p.y - prev.y);
    });
    const c = cellCenterPx(gx, gy);
    spawnBurst(c.x, c.y, "#bdf3e8", 10, 1.8); spawnRing(c.x, c.y, "#bdf3e8", 52);
  } else showBanner("No lane leads there (yet).", 1400);
});
$("startBtn").addEventListener("click", () => beginRun(0));
$("pingBtn").addEventListener("click", () => { ensureAudio(); echoPing(); });
$("restartBtn").addEventListener("click", () => { if (state.playing) restartLevel(); });
$("flareBtn").addEventListener("click", () => { ensureAudio(); useFlare(); });
$("chalkBtn").addEventListener("click", () => { ensureAudio(); useChalk(); });
$("focusBtn").addEventListener("click", () => { ensureAudio(); toggleFocus(); });
$("reserveBtn").addEventListener("click", () => { ensureAudio(); useReserve(); });
$("wardBtn").addEventListener("click", () => { ensureAudio(); useWard(); });
$("dailyBtn")?.addEventListener("click", () => beginDaily());
$("endlessBtn")?.addEventListener("click", () => beginEndless(1));
$("muteBtn").addEventListener("click", () => { ensureAudio(); $("muteBtn").querySelector("b").textContent = toggleMute() ? "✕♪" : "♪"; });
$("hurryBtn").addEventListener("click", () => {
  ensureAudio(); state.hurry = !state.hurry;
  $("hurryBtn").classList.toggle("on", state.hurry);
  showBanner(state.hurry ? "Hurrying — faster steps, faster oil burn." : "Steady pace — oil conserved.", 1500);
});
