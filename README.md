# LANTERN REACH

**Thread the rings. Chain the lanterns. Land on water. — 12 sorties · 3 storm fronts · 18 refits · combo chains · graded water landings**

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/WQLMr/lantern-reach/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/WQLMr/lantern-reach/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

Entered in the [make.fun](https://make.fun) "Make the best flight game" bounty.

The Glass Storm is closing the Shattered Coast, and the mail still has to
fly. You are the last lantern pilot: a twin-float seaplane, a river canyon
strung with lantern buoys, and twelve sorties of rings, cargo barges,
rescue rafts and black storm cells between you and a graded water landing
in the lantern lane. Every system on this page is real code — the
crosswind that shoves you toward the rocks is the same number the briefing
warns about, the radio you lose to lightning really takes the minimap
with it, and the brass flight recorder draws your whole sortie in the
debrief before it pays you.

## Play

Serve `game/` with any static server and open it in a desktop browser:

```sh
node serve.ts          # http://localhost:8080
```

- **Arrows / WASD** bank and pitch · **Shift/Ctrl** or **R/F** throttle
- **Space** drop cargo over the barge (lead the target, mind the drift)
- **Mouse**: hold-drag to steer, wheel for throttle, click every screen
- **Enter** confirm/take off · **P** pause · **M** mute · **Esc** back
- **H** hangar from title/debrief · **1/2/3** fuel load in the briefing

No network requests, no external assets, no downloads — all art is canvas,
all sound is procedural WebAudio (engine hum, ring chimes, thunder,
splashes), muted until your first key or click.

## The campaign

- **12 sorties** across **3 storm fronts** — Amber Reach, Glass Squall,
  The Shattering — each with its own palette, crosswind, gust and
  turbulence. Sorties unlock in order and can be re-flown for better grades.
- **Objectives in sequence**: lantern ring gates, cargo drops scored by
  splash distance, low rescue pickups past a raft flare, storm-cell
  escapes, and the final water landing.
- **Graded water landings (S/A/B/C or crash)** judged on sink rate,
  touchdown speed, lane alignment and bank, with live approach advice.
- **18 refits in 6 slots × 3 tiers** — engine, wing, hull & floats, fuel
  tanks, radio & charts, cargo gear. Every refit is a real stat: thrust,
  stall speed, damage resistance, tank size and burn, HUD aids (distance
  readout, charted storm cells, wind readout), drop scoring and pod steering.
- **Per-system damage** — engine, wing, hull, radio. Bird strikes, canyon
  scrapes, debris, lightning and hard arrivals each wound specific systems,
  and each wounded system changes how she flies or what you can see.
- **Fuel planner** before every takeoff: route burn estimate with storm
  detour allowance, three loads, and a real weight penalty for ferry fuel.
  Run dry and you glide — there is a feat for landing dead-stick.
- **Flight-recorder debriefs**: altitude/speed/hull traces with storm
  shading and event ticks, an itemised pay slip, repair bill, grade stamp.
- **Lantern-chain combos** — consecutive rings, drops, rescues and storm escapes without a miss build a ×N chain that banks bonus coins on the pay slip; one miss breaks the chain.
- **12 feats** (Silk on Glass, Storm Runner, Dead Drop, The Whole Coast…)
  paying one-time bonuses. Career persists in `localStorage`.

## Flight model

Bank turns her and drags speed off; pitch trades speed for height; below
stall speed the wing lets go and the nose drops. Crosswind and gusts push
laterally, storm cells add turbulence jolts and lightning, fuel burns with
throttle squared, and the canyon walls take paint — then structure — off
anyone who strays. Lit instruments throughout: airspeed and altitude
tapes, heading compass, coast-chart minimap, fuel/throttle, hull and
per-system pips, objective banner with progress pips, wind readout, and
stall / low-fuel / storm / terrain warnings.

## Layout

- `game/index.html`, `game/styles.css` — page shell, one 1280×800 canvas
- `game/src/missions.js` — the 12 sorties, river centreline, route builder
- `game/src/stormFronts.js` — 3 fronts: palette, crosswind, cells
- `game/src/refits.js` — 18 refits, stat aggregation
- `game/src/flightModel.js` — physics, stall, objectives, cargo, hazards
- `game/src/damageModel.js` — per-system damage and repair bills
- `game/src/landingGrader.js` — S/A/B/C grading, approach advice
- `game/src/flightRecorder.js` — trace sampling and the debrief chart
- `game/src/career.js` — coins, unlocks, feats, localStorage career
- `game/src/renderWorld.js` — pseudo-3D coast: river, mesas, rings, cells
- `game/src/renderPlane.js` — the seaplane: wing, floats, spray, smoke
- `game/src/hudGauges.js` — tapes, compass, minimap, warnings
- `game/src/screens.js` — title, briefing + fuel planner, hangar
- `game/src/debrief.js` — pay slip and debrief screen
- `game/src/input.js`, `game/src/audio.js`, `game/src/rng.js` — input,
  procedural sound, seeded randomness
- `game/src/main.js` — state machine, loop, `?shot=` screenshot scenes
- `main.ts` — hand-in: copies `game/` + `screenshots/` to the output dir
  and writes `dossier.json` via `vendor/makefun-game.ts` (kit copy, unchanged)
- `screenshots/` — four real browser renders (flight, title, hangar, debrief)

Local hand-in check:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed; see `LICENSE`.
