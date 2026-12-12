# 雾港灯塔 Fog Harbor Lighthouse

![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)
![rank](https://make.fun/badge/best-maze-game-20261212-1200/chimu1234/makefun-maze-game/rank.svg)
![reward](https://make.fun/badge/best-maze-game-20261212-1200/chimu1234/makefun-maze-game/reward.svg)

Bounty: https://make.fun/bounty/best-maze-game-20261212-1200 — "Make the best maze game"

A complete, original maze game that plays offline in desktop Chrome from its own files.
The harbor bell has gone quiet and the mist is eating the lanes: carry a lamp with limited
oil through **five seeded fog mazes**, gather oil flasks, find the brass key, open the copper
door, ride one-way tide currents, dodge the fog beast that drinks your light, and reach the
lit lighthouse door before the lamp dies. Every run is **timed and step-counted**, and the
**minimap fills in as you explore**.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` statically). No network, no build step.

- **WASD / Arrow keys** — walk (eased tile movement, squash-and-stretch keeper)
- **Mouse click** — click a lane and pathfind there (BFS)
- **Space / E** — echo ping: reveals the map around you, costs lamp oil
- **Shift** — hurry (burns oil faster) · **R** restart level · **M** mute
- Lamp oil drains with time and steps; your light radius shrinks as it burns. Oil flasks refill it.
- A brass key opens the copper door on the route; tide currents push you one way; a tide gate
  opens and shuts with the tide; the fog beast （雾兽） hunts your lamp and drains oil on contact.
- Score from flasks, key, echo reveals, speed, steps and leftover oil — finish all five levels
  for a rank from C 拾贝人 to S 守灯人 Keeper of the Light.

## Structure (one clear job per file)

- `main.ts` — entry program (Node 22, stdlib only): copies `game/` + `screenshots/` to
  `$MAKEFUN_OUTPUT_DIR` (or `/output`) and writes `dossier.json` via `buildDossier`.
- `vendor/makefun-game.ts` — the make.fun kit library, copied unchanged.
- `game/index.html` + `game/style.css` — page, stage and HUD (time, steps, score, oil, minimap).
- `game/src/config.js` — levels, palette, tuning, seeded RNG, time/rank helpers.
- `game/src/maze.js` — seeded maze generation (recursive backtracker + braiding, guaranteed
  solvable), key/door/flask/current/beast placement, BFS pathfinding.
- `game/src/render.js` — all canvas drawing: pseudo-3D harbor walls, lamp light in fog,
  lighthouse exit with rotating beam, particles, minimap that fills as you explore.
- `game/src/audio.js` — procedural WebAudio: harbor wash, footsteps, pickups, echo, beast, win.
- `game/src/main.js` — game state, input, rules, HUD, screenshot staging (`?shot=cover|play|deep|win`).
- `screenshots/` — 4 real renders of the game (cover first).

All art is canvas-drawn and all sound is procedural — no external assets, no downloads.
MIT licensed (see `LICENSE`).
