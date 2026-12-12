# Fog Harbor Lighthouse

![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)
![rank](https://make.fun/badge/best-maze-game-20261212-1200/chimu1234/makefun-maze-game/rank.svg)
![reward](https://make.fun/badge/best-maze-game-20261212-1200/chimu1234/makefun-maze-game/reward.svg)

Bounty: https://make.fun/bounty/best-maze-game-20261212-1200 — "Make the best maze game"

A complete, original maze game that plays offline in desktop Chrome from its own files.
The harbor bell has gone quiet and the mist is eating the lanes: carry a lamp with limited
oil through **eight seeded fog mazes** (31×21 growing to 45×31), gather oil flasks, find the
brass key, open the copper door, ride one-way tide currents, dodge the fog beasts that drink
your light, and reach the lit lighthouse door before the lamp dies. The fog is real: your lamp
lights only a small circle that shrinks as oil burns, explored lanes fade to dim memory, and
unexplored maze stays near-black — the route can never be read at a glance. Every run is
**timed and step-counted**, and the **minimap fills in as you explore**.

## How to play

Double-click `game/index.html` (single self-contained file, works from `file://`), or serve
`game/` statically. No network, no build step. Click **Light the lamp** or press Enter.

- **WASD / Arrow keys** — walk (eased tile movement, squash-and-stretch keeper)
- **Mouse click** — click an explored lane and pathfind there (BFS); the dark cannot be clicked through
- **Space / E** — echo ping: reveals the map around you, costs lamp oil
- **Shift** — hurry (burns oil faster) · **R** restart level · **M** mute
- Lamp oil drains with time and steps; your light radius shrinks as it burns. Oil flasks refill it.
- A brass key opens the copper door on the route; tide currents push you one way; a tide gate
  opens and shuts with the tide; the fog beast hunts your lamp and drains oil on contact.
- Score from flasks, key, echo reveals, speed, steps and leftover oil — finish all eight levels
  for a rank from C Shell Gatherer to S Keeper of the Light.

## Structure (one clear job per file)

- `main.ts` — entry program (Node 22, stdlib only): copies `game/` + `screenshots/` to
  `$MAKEFUN_OUTPUT_DIR` (or `/output`) and writes `dossier.json` via `buildDossier`.
- `vendor/makefun-game.ts` — the make.fun kit library, copied unchanged.
- `game/index.html` — the whole game in ONE self-contained file (page, HUD, and all JS/CSS
  inlined; no ES modules, no external files), so it starts by double-clicking it (`file://`)
  in desktop Chrome. Inside, clearly sectioned: config (levels, palette, tuning, seeded RNG),
  maze (seeded generation, recursive backtracker + braiding, guaranteed solvable; key/door/
  flask/current/beast placement; BFS pathfinding), audio (procedural WebAudio), render (all
  canvas drawing: pseudo-3D harbor walls, lamp light in fog, lighthouse exit with rotating
  beam, particles, minimap that fills as you explore), and main (game state, input, rules,
  HUD, screenshot staging `?shot=cover|play|deep|win`).
- `screenshots/` — 4 real renders of the game (cover first).

All art is canvas-drawn and all sound is procedural — no external assets, no downloads.
The soundtrack is a layered WebAudio harbor ambience (slow pads, music-box arpeggio,
fog and water noise, a distant lighthouse bell) with full SFX for footsteps, pickups,
the copper door, echo pings, currents and the fog beast. In the last 10% of lamp oil
the flame gutters, a heartbeat vignette closes in, the oil gauge flashes, and heartbeat
plus ticking accelerate until you refill — or the lamp dies.
MIT licensed (see `LICENSE`).
