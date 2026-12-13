# Fog Harbor Lighthouse — 124 fog mazes, 8 acts, 483 relics, 217 mirror portals, 170 shrines, 199 beast dens, 8 tools

![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)
![rank](https://make.fun/badge/best-maze-game-20261212-1200/chimu1234/makefun-maze-game/rank.svg)
![reward](https://make.fun/badge/best-maze-game-20261212-1200/chimu1234/makefun-maze-game/reward.svg)

Bounty: [Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200) on make.fun

A complete, original maze game that plays offline in desktop Chrome from its own files.
The harbor bell has gone quiet and the mist is eating the lanes: carry a lamp with limited
oil through **124 seeded fog mazes in 8 acts** (29×21 growing to 55×39), claim **483 golden
relics**, gather **1,012 oil flasks**, find each brass key, open the copper door, ride
**1,295 one-way tide currents**, step through **217 mirror portals** that fold the maze,
choose blessings at **170 shrines**, dodge **472 fog beasts** and **199 beast dens** that
hatch fresh hunters while you linger, and reach the
lit lighthouse door before the lamp dies. Wrong turns cost oil, so every junction is a
calculable decision — and **8 keeper tools** change the route: spend oil on an **echo ping**
and a **gold route** lights the way to your objective with its step count, **flare** to stun
the beasts, **chalk** your turns, widen the **focus beam**, sip the **reserve flask**, or
scatter a **salt ward** and watch the beasts flee. Every run is **timed and step-counted
against par**, with a level-select grid showing all 124 mazes by act, plus a **daily seed**
(one shared maze per calendar day) and **endless fog** (depth after depth, scaling up).
Every count above is derived from the level data in `game/src/config.js` and verified
placed in the generated mazes — no number is decorative.

## How to play

Double-click `game/index.html` (classic scripts, works from `file://` — no ES modules,
which Chrome blocks locally), or serve `game/` statically. No network, no build step.
Click **Light the lamp** or press Enter — or pick any of the 124 mazes, the daily seed,
or endless fog from the title card.

- **WASD / Arrow keys** — walk (eased tile movement, squash-and-stretch keeper)
- **Mouse click** — click an explored lane and pathfind there (BFS); the dark cannot be clicked through
- **Space / E** — echo ping: reveals the map around you and lights a gold route to the
  current objective (key → door → EXIT) with its step count, costs lamp oil
- **F** — flare: −8 oil, reveals a wide radius and stuns every beast in it for 4 seconds
- **C** — chalk mark: breadcrumb on this lane (40 max, shown on the minimap; press again to rub out)
- **Q** — focus beam: wider light pool while on, oil drains 1.6× faster
- **G** — reserve flask: +18 oil, 2 charges per maze
- **V** — salt ward: −6 oil, beasts flee and cannot drain your lamp for 6 seconds
- **Shift** — hurry (burns oil faster) · **R** restart level · **M** mute
- Lamp oil drains with time and steps; your light radius shrinks as it burns. Oil flasks refill it.
- A brass key opens the copper door on the route; tide currents push you one way; a tide gate
  opens and shuts with the tide; fog beasts hunt your lamp and drain oil on contact.
- **Mirror portals** (◐, from level 9): paired violet gates — step in one, step out its
  twin across the maze. **Shrines** (⛩, from level 5): stand on the altar and press
  **1** (+30 oil), **2** (+400 glory and reveal the fog) or **3** (salt ward, 8s).
  **Beast dens** (from level 13): burrows with watching eyes hatch a new fog beast every
  16 seconds while you linger within 16 lanes — keep moving or salt-ward.
- Golden **relics** hide in far dead ends (+250 score, a sip of oil). Explore enough of the
  map (30% of lanes) and the chained **shortcut gate** grinds open, looping the maze.
- Every level carries a **modifier** (beasts hunt farther, echoes cost less, oil burns faster,
  beasts run swift…), shown in the scene title and level banner. The 8 acts — The Pier,
  Wreckwater, Sunken Bell, Heart of Fog, Mirror Shoals, Shrine Reefs, Beastwater and
  Last Light (25 mazes each in acts V–VIII) — raise size, beasts, currents, portals,
  shrines and dens as you go, ending at the 55×39 Last Light finale (level 124).
- **Daily seed**: today's date seeds one shared 41×29 maze (4 relics, 3 beasts) — the same
  fog for every keeper today, a new one tomorrow.
- **Endless fog**: clear a depth and the next generates bigger, with more beasts and
  currents and thinner oil, capped where the lanes stay readable (49×33).
- Score from flasks, key, relics, echo/flare reveals, speed, steps and leftover oil —
  finish all 124 mazes for a rank from C Shell Gatherer to S Keeper of the Light, then take
  on **New Game+** (thinner oil, swifter beasts, +50% score per loop) or endless fog.

## Structure (one clear job per file)

- `main.ts` — entry program (Node 22, stdlib only): copies `game/` + `screenshots/` to
  `$MAKEFUN_OUTPUT_DIR` (or `/output`) and writes `dossier.json` via `buildDossier`.
- `vendor/makefun-game.ts` — the make.fun kit library, copied unchanged.
- `game/index.html` — page shell + HUD markup only; loads `game/style.css` and the classic
  (non-module) scripts under `game/src/` in order, so it starts by double-clicking it
  (`file://`) in desktop Chrome.
- `game/src/config.js` — the 124 levels in 8 acts (24 hand-tuned + 100 seeded act-template
  mazes) with modifiers, portals/shrines/dens counts, the 8 tools, daily-seed
  and endless level generators, palette, tuning, seeded RNG. One job: numbers.
- `game/src/maze.js` — seeded generation (recursive backtracker + braiding, guaranteed
  solvable), placement of key/door/flasks/currents/tide gate/beasts/relics/shortcut gate
  with fallbacks that guarantee the configured counts for any seed, BFS pathfinding.
- `game/src/audio.js` — procedural WebAudio soundtrack + SFX. No audio files.
- `game/src/render.js` — all canvas drawing: pseudo-3D harbor walls and props (crates,
  barrels, rope), lamp light in layered drifting fog (edge tint under the actors, so YOU,
  EXIT and the red beasts always read), water shimmer, lighthouse exit with sweeping beam,
  light pillar and dust motes, gold echo route, chalk marks, salt ward ring, relics,
  shortcut gate, particles/rings, minimap that fills as you explore.
- `game/src/main.js` — game state, rules (oil, beasts, the 8 tools, relics, shortcut gate,
  modifiers, daily/endless modes, New Game+, gold echo route, level select), HUD,
  screenshot staging `?shot=cover|map|levels|win`.
- `game/src/input.js` — keyboard walking, tool keys, mouse pathfinding, buttons. Loaded last.
- `screenshots/` — 4 real renders: finale climax (maze 124/124), charted map, the 124-maze
  level select with daily seed and endless fog, win card.

All art is canvas-drawn and all sound is procedural — no external assets, no downloads.
The soundtrack is a layered WebAudio harbor ambience (slow pads, music-box arpeggio,
fog and water noise, a distant lighthouse bell) with full SFX for footsteps, pickups,
the copper door, echo pings, flares, chalk, the salt ward, currents and the fog beast.
In the last 10% of lamp oil the flame gutters, a heartbeat vignette closes in, the oil
gauge flashes, and heartbeat plus ticking accelerate until you refill — or the lamp dies.
MIT licensed (see `LICENSE`).
