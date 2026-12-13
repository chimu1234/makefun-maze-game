"use strict";
// input.js — keyboard walking, mouse pathfinding, buttons. Loaded last (needs main.js).
// --- Input: keyboard walking, mouse pathfinding, buttons. ---
const dpadHeld = new Set(); // D-pad fingers currently down (held-source tracking:
                             // releasing one source must not cancel another holding
                             // the same direction, e.g. swipe + D-pad both "right")
const KEY_DIRS = { arrowup: "up", w: "up", arrowdown: "down", s: "down", arrowleft: "left", a: "left", arrowright: "right", d: "right" };
function syncHurry() { // Shift-held and the Hurry toggle are separate sources
  state.hurry = state.hurryToggle || state.hurryShift;
  $("hurryBtn")?.classList.toggle("on", state.hurry);
}
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; // never hijack browser shortcuts
  const k = e.key.toLowerCase();
  if (k === "p" || k === "escape") { // pause freezes oil/beasts/dens (see setPaused)
    if (e.repeat) return; // holding P must not strobe the pause on and off
    if (state.playing || state.paused) { e.preventDefault(); ensureAudio(); setPaused(!state.paused); }
    return;
  }
  if (state.paused && k !== "m") return; // frozen: no walking, no tool spend (mute still works)
  if (KEY_DIRS[k]) { e.preventDefault(); ensureAudio(); state.held.add(KEY_DIRS[k]); state.lastDir = KEY_DIRS[k]; state.queue = []; }
  else if (k === "shift") { state.hurryShift = true; syncHurry(); }
  else if (e.repeat) return; // holding a tool key fires it once, not 30 times a second
  else if (k === " " || k === "e") { e.preventDefault(); ensureAudio(); echoPing(); }
  else if (k === "f") { ensureAudio(); useFlare(); }
  else if (k === "c") { ensureAudio(); useChalk(); }
  else if (k === "q") { ensureAudio(); toggleFocus(); }
  else if (k === "g") { ensureAudio(); useReserve(); }
  else if (k === "v") { ensureAudio(); useWard(); }
  else if (["1", "2", "3"].includes(k) && state.pendingShrine) { ensureAudio(); chooseShrine(Number(k)); }
  else if (k === "r" && state.playing) restartLevel();
  else if (k === "z") showBanner(cycleZoom(1), 1800); // zoom camera: follow -> fit -> closer
  else if (k === "+" || k === "=") showBanner(cycleZoom(1), 1800);
  else if (k === "-") showBanner(cycleZoom(-1), 1800);
  else if (k === "m") $("muteBtn").querySelector("b").textContent = toggleMute() ? "✕♪" : "♪";
  // Enter starts only when focus is not on a button (a focused tile/button
  // activates itself; firing startBtn too would start two runs at once).
  else if (k === "enter" && !$("overlay").hidden && !(e.target instanceof HTMLButtonElement))
    $("startBtn")?.click();
});
addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  if (KEY_DIRS[k] && !dpadHeld.has(KEY_DIRS[k]) && touchPtr?.dir !== KEY_DIRS[k])
    state.held.delete(KEY_DIRS[k]); // a touch source may still hold this direction
  if (k === "shift") { state.hurryShift = false; syncHurry(); }
  if (k === " ") e.preventDefault(); // Space is the echo ping, not a button press
});
// Losing the window mid-step must not leave a direction (or hurry) stuck on:
// the keeper would walk into the fog while the player is in another app.
function releaseInput() {
  state.held.clear(); state.hurryShift = false; syncHurry();
}
addEventListener("blur", releaseInput);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) return;
  releaseInput();
  // A hidden tab stops requestAnimationFrame (oil/beasts freeze) but absolute
  // deadlines (ward, stun, gold route) kept expiring in real time. Auto-pause
  // so they shift on resume like a manual pause; staging shots never pause.
  if (state.playing && !state.paused && !shotMode) setPaused(true);
});
// Click (mouse) and tap (touch) share one pathfind: tap a lane, walk there.
function pathfindTo(clientX, clientY) {
  ensureAudio();
  if (!state.playing || state.paused) return;
  const rect = stage.getBoundingClientRect(), L = layout(state.maze, state);
  const gx = Math.floor(((clientX - rect.left) * 940 / rect.width - L.ox) / L.cell);
  const gy = Math.floor(((clientY - rect.top) * 680 / rect.height - L.oy) / L.cell);
  if (gx < 0 || gy < 0 || gx >= state.maze.w || gy >= state.maze.h) return;
  if (gx === state.player.x && gy === state.player.y) return; // already here
  // Tapping/clicking the next lane steps into it, even unexplored — the same
  // step WASD or a swipe would take (tryStep still bumps walls/locked doors).
  if (Math.abs(gx - state.player.x) + Math.abs(gy - state.player.y) === 1) {
    state.queue = [DIRS.find(d => d.x === gx - state.player.x && d.y === gy - state.player.y)];
    return;
  }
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
}
let suppressClickUntil = 0; // a touch tap already pathfound; its synthetic click must not repeat it
stage.addEventListener("click", (e) => {
  if (performance.now() < suppressClickUntil) return;
  pathfindTo(e.clientX, e.clientY);
});
$("startBtn").addEventListener("click", () => beginRun(0));
$("continueBtn")?.addEventListener("click", () => beginContinue());
// Tool buttons are inert while paused: no oil spend behind the pause card.
const toolBtn = (id, fn) => $(id)?.addEventListener("click", () => {
  if (state.paused) return; ensureAudio(); fn();
});
toolBtn("pingBtn", echoPing);
toolBtn("restartBtn", () => { if (state.playing) restartLevel(); });
toolBtn("flareBtn", useFlare);
toolBtn("chalkBtn", useChalk);
toolBtn("focusBtn", toggleFocus);
toolBtn("reserveBtn", useReserve);
toolBtn("wardBtn", useWard);
$("dailyBtn")?.addEventListener("click", () => beginDaily());
$("endlessBtn")?.addEventListener("click", () => beginEndless(1));
$("muteBtn").addEventListener("click", () => { ensureAudio(); $("muteBtn").querySelector("b").textContent = toggleMute() ? "✕♪" : "♪"; });
if (muted) $("muteBtn").querySelector("b").textContent = "✕♪"; // saved preference
$("hurryBtn").addEventListener("click", () => {
  if (state.paused || !state.playing) return; // inert on title/win cards, like the other tools
  ensureAudio(); state.hurryToggle = !state.hurryToggle; syncHurry();
  showBanner(state.hurry ? "Hurrying — faster steps, faster oil burn." : "Steady pace — oil conserved.", 1500);
});
let lastWheelZoomAt = 0;
stage.addEventListener("wheel", (e) => { // wheel zooms the follow camera, one notch per gesture
  e.preventDefault();
  if (state.paused || !e.deltaY) return; // frozen like Z/touch zoom; sideways scroll is not zoom
  const now = performance.now();
  if (now - lastWheelZoomAt < 240) return; // trackpads fire dozens of events per swipe
  lastWheelZoomAt = now;
  showBanner(cycleZoom(e.deltaY < 0 ? 1 : -1), 1500);
}, { passive: false });

// --- Pause (P / Esc / on-screen button): update() holds still, and every
// absolute performance.now() deadline is shifted on resume so a ward, flare
// cooldown, portal recharge, gold route or beast stun never expires (or
// resurrects) while the lamp waits. Only deadlines still in the future at
// pause time are shifted. ---
function setPaused(on) {
  if (on === !!state.paused) return;
  if (on && !state.playing) return; // nothing to freeze on the title/win cards
  state.paused = on;
  if (on) {
    state.pausedAt = performance.now();
    releaseInput();
    // No held/pathfind direction walks on resume — but a tide-current push
    // already queued is forced movement, not input: pausing must not cancel it.
    if (!state.currentLock) state.queue = [];
    clearTimeout(bannerTimer); // the banner freezes too (e.g. shrine choices)
  } else {
    const pausedAt = state.pausedAt || performance.now();
    const shift = performance.now() - pausedAt;
    for (const k of ["wardUntil", "wardReadyAt", "flareReadyAt", "portalReadyAt",
                     "routeUntil", "beastImmuneUntil", "currentLockUntil"])
      if (state[k] > pausedAt) state[k] += shift;
    if (pausedAt - state.lastPing < TUNING.pingCooldownMs) state.lastPing += shift;
    for (const beast of state.maze?.beasts ?? [])
      if (beast.stunnedUntil > pausedAt) beast.stunnedUntil += shift;
    if (state.pingFx) state.pingFx.at += shift; // ring age, not a deadline
    if (state.maze?.door.openAt > pausedAt) state.maze.door.openAt += shift;
    const bannerLeft = (state.bannerUntil || 0) - pausedAt;
    if (bannerLeft > 0 && !$("banner").hidden) { // re-arm the frozen banner
      state.bannerUntil = performance.now() + bannerLeft;
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => { $("banner").hidden = true; }, bannerLeft);
    }
    lastFrame = performance.now();
  }
  syncTouchUI();
}

// --- Touch: swipe to walk (steer while holding), tap a lane to pathfind,
// D-pad + tool/pause buttons, tap-to-choose shrine blessings. Mouse input
// above is untouched: pointer handlers ignore pointerType "mouse". ---
function syncTouchUI() {
  const ui = $("touchUI"); if (!ui) return;
  document.body.classList.toggle("paused", !!state.paused); // pause card shows on desktop too
  ui.classList.toggle("live", !!state.playing);
  // A D-pad finger still down after pause/blur/a stair keeps walking, exactly
  // like a held WASD key re-adding itself through key repeat.
  if (state.playing && !state.paused) for (const dir of dpadHeld) state.held.add(dir);
  $("pauseCard").hidden = !(state.paused && state.playing);
  $("shrineBar").hidden = !(state.playing && state.pendingShrine && !state.paused);
  const pb = $("pauseBtn");
  if (pb) pb.textContent = state.paused ? "▶ Resume" : "❚❚ Pause";
}
setInterval(syncTouchUI, 160); // shrine/pause state changes live in main.js
syncTouchUI();

let touchPtr = null; // the one finger steering the keeper; extras are ignored
stage.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse") return;
  document.body.classList.add("touch");
  ensureAudio();
  if (touchPtr) return;
  touchPtr = { id: e.pointerId, ax: e.clientX, ay: e.clientY,
    t: performance.now(), swiped: false, dir: null };
  try { stage.setPointerCapture(e.pointerId); } catch { /* older engines */ }
});
stage.addEventListener("pointermove", (e) => {
  if (!touchPtr || e.pointerId !== touchPtr.id || state.paused || !state.playing) return;
  const dx = e.clientX - touchPtr.ax, dy = e.clientY - touchPtr.ay;
  if (Math.hypot(dx, dy) < 26) return; // swipe threshold, in screen px
  e.preventDefault();
  const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left")
                                          : (dy > 0 ? "down" : "up");
  if (dir !== touchPtr.dir) { // steering: swap the held direction mid-swipe
    if (touchPtr.dir && !dpadHeld.has(touchPtr.dir)) state.held.delete(touchPtr.dir);
    state.held.add(dir); state.lastDir = dir; state.queue = [];
    touchPtr.dir = dir;
  } else if (!state.held.has(dir)) {
    // Pause/blur cleared held while this finger stayed down: the swipe is
    // still physically held, so resume walking instead of going dead.
    state.held.add(dir); state.lastDir = dir;
  }
  touchPtr.swiped = true;
  touchPtr.ax = e.clientX; touchPtr.ay = e.clientY; // re-anchor for the next turn
});
function endTouch(e, cancelled) {
  if (!touchPtr || e.pointerId !== touchPtr.id) return;
  const wasSwipe = touchPtr.swiped, heldMs = performance.now() - touchPtr.t;
  if (touchPtr.dir && !dpadHeld.has(touchPtr.dir)) state.held.delete(touchPtr.dir);
  touchPtr = null;
  suppressClickUntil = performance.now() + 700; // swallow the synthetic click
  if (!cancelled && !wasSwipe && heldMs < 500) pathfindTo(e.clientX, e.clientY); // tap
}
stage.addEventListener("pointerup", (e) => endTouch(e, false));
stage.addEventListener("pointercancel", (e) => endTouch(e, true));
stage.addEventListener("contextmenu", (e) => { // long-press must not open a menu mid-maze
  if (document.body.classList.contains("touch")) e.preventDefault();
});

// D-pad: press-and-hold walks, exactly like holding WASD.
document.querySelectorAll("[data-dir]").forEach((btn) => {
  const dir = btn.dataset.dir;
  const off = () => {
    dpadHeld.delete(dir);
    if (touchPtr?.dir !== dir) state.held.delete(dir); // swipe may still hold it
    btn.classList.remove("down");
  };
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    document.body.classList.add("touch");
    dpadHeld.add(dir); btn.classList.add("down"); // tracked even if pressed while paused
    if (state.paused || !state.playing) return;
    ensureAudio();
    state.held.add(dir); state.lastDir = dir; state.queue = [];
  });
  for (const t of ["pointerup", "pointercancel", "pointerleave"]) btn.addEventListener(t, off);
  btn.addEventListener("click", (e) => e.preventDefault());
});
// On-screen tools + pause (the HUD hotbar stays tappable too).
$("pauseBtn")?.addEventListener("click", () => { ensureAudio(); setPaused(!state.paused); });
toolBtn("tPingBtn", echoPing);
toolBtn("tFlareBtn", useFlare);
toolBtn("tWardBtn", useWard);
$("tZoomBtn")?.addEventListener("click", () => {
  if (state.paused) return; ensureAudio(); showBanner(cycleZoom(1), 1500);
});
$("resumeBtn")?.addEventListener("click", () => { ensureAudio(); setPaused(false); });
$("pauseRestartBtn")?.addEventListener("click", () => {
  ensureAudio(); setPaused(false);
  if (state.playing) restartLevel();
});
// Shrine blessings by tap — no keyboard needed (keys 1/2/3 still work).
document.querySelectorAll("[data-shrine]").forEach((btn) =>
  btn.addEventListener("click", () => {
    if (state.paused) return;
    ensureAudio(); chooseShrine(Number(btn.dataset.shrine)); syncTouchUI();
  }));
