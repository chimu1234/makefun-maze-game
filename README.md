# Fog Harbor Lighthouse — 8 fog mazes, 24 relics, 16 fog beasts

![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)
![rank](https://make.fun/badge/best-maze-game-20261212-1200/chimu1234/makefun-maze-game/rank.svg)
![reward](https://make.fun/badge/best-maze-game-20261212-1200/chimu1234/makefun-maze-game/reward.svg)

Bounty: [Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200) on make.fun

A complete, original maze game that plays offline in desktop Chrome from its own files.
The harbor bell has gone quiet and the mist is eating the lanes: carry a lamp with limited
oil through **8 seeded fog mazes** (31×21 growing to 45×31), claim **24 golden relics**,
gather **48 oil flasks**, find each brass key, open the copper door, ride **49 one-way tide
currents**, dodge **16 fog beasts** that drink your light, and reach the lit lighthouse door
before the lamp dies. Wrong turns cost oil, so every junction is a calculable decision:
spend oil on an **echo ping** and a **gold route** lights the way to your objective with its
step count, or save the oil and trust the **minimap that charts as you explore**. Every run is
**timed and step-counted against par**, with a 4-tool hotbar (echo ping, hurry, restart, sound)
and a level-select grid showing all 8 mazes, their sizes, modifiers, relic and beast counts.

## How to play

Double-click `game/index.html` (classic scripts, works from `file://` — no ES modules,
which Chrome blocks locally), or serve `game/` statically. No network, no build step.
Click **Light the lamp** or press Enter.

- **WASD / Arrow keys** — walk (eased tile movement, squash-and-stretch keeper)
- **Mouse click** — click an explored lane and pathfind there (BFS); the dark cannot be clicked through
- **Space / E** — echo ping: reveals the map around you and lights a gold route to the
  current objective (key → door → EXIT) with its step count, costs lamp oil
- **Shift** — hurry (burns oil faster) · **R** restart level · **M** mute
- Lamp oil drains with time and steps; your light radius shrinks as it burns. Oil flasks refill it.
- A brass key opens the copper door on the route; tide currents push you one way; a tide gate
  opens and shuts with the tide; the fog beast hunts your lamp and drains oil on contact.
- Golden **relics** hide in far dead ends (+250 score, a sip of oil). Explore enough of the
  map (30% of lanes) and the chained **shortcut gate** grinds open, looping the maze.
- Every level carries a **modifier** (beasts hunt farther, echoes cost less, oil burns faster,
  beasts run swift…), shown in the objective line and level banner.
- Score from flasks, key, relics, echo reveals, speed, steps and leftover oil — finish all
  eight levels for a rank from C Shell Gatherer to S Keeper of the Light, then take on
  **New Game+**: thinner oil, swifter beasts, +50% score per loop.

## Structure (one clear job per file)

- `main.ts` — entry program (Node 22, stdlib only): copies `game/` + `screenshots/` to
  `$MAKEFUN_OUTPUT_DIR` (or `/output`) and writes `dossier.json` via `buildDossier`.
- `vendor/makefun-game.ts` — the make.fun kit library, copied unchanged.
- `game/index.html` — page shell + HUD markup only; loads `game/style.css` and the classic
  (non-module) scripts under `game/src/` in order, so it starts by double-clicking it
  (`file://`) in desktop Chrome.
- `game/src/config.js` — levels with modifiers, palette, tuning, seeded RNG. One job: numbers.
- `game/src/maze.js` — seeded generation (recursive backtracker + braiding, guaranteed
  solvable), placement of key/door/flasks/currents/tide gate/beasts/relics/shortcut gate,
  BFS pathfinding.
- `game/src/audio.js` — procedural WebAudio soundtrack + SFX. No audio files.
- `game/src/render.js` — all canvas drawing: pseudo-3D harbor walls and props (crates,
  barrels, rope), lamp light in layered drifting fog, water shimmer, lighthouse exit with
  sweeping beam and dust motes, relics, shortcut gate, particles/rings, minimap that fills
  as you explore.
- `game/src/main.js` — game state, rules (oil, beasts, relics, shortcut gate, modifiers,
  New Game+, gold echo route, level select), HUD, screenshot staging `?shot=cover|map|levels|win`.
- `game/src/input.js` — keyboard walking, mouse pathfinding, buttons. Loaded last.
- `screenshots/` — 4 real renders: climax cover, charted map, level select, win card.

All art is canvas-drawn and all sound is procedural — no external assets, no downloads.
The soundtrack is a layered WebAudio harbor ambience (slow pads, music-box arpeggio,
fog and water noise, a distant lighthouse bell) with full SFX for footsteps, pickups,
the copper door, echo pings, currents and the fog beast. In the last 10% of lamp oil
the flame gutters, a heartbeat vignette closes in, the oil gauge flashes, and heartbeat
plus ticking accelerate until you refill — or the lamp dies.
MIT licensed (see `LICENSE`).
