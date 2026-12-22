# 🏮 Lantern Coast Kart Cup

![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)
![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/bimaadijaya007/lantern-coast-kart-cup/rank.svg)
![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/bimaadijaya007/lantern-coast-kart-cup/reward.svg)

A pseudo-3D kart racer set at a sunset lantern festival on the coast. Eight
racers, three laps, one chequered line — drift the festival bends, snatch
glowing lantern-boxes, and cross the finish first.

Built for the make.fun bounty
[best-kart-racer-game-20261222-1600](https://make.fun/bounty/best-kart-racer-game-20261222-1600).
Plain static files, no build step, no network requests: open `game/index.html`
through any static server (or run `node serve.ts` and visit
http://localhost:8080).

## How to play

| Key | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake & reverse |
| ← → / A D | Steer |
| SHIFT (hold in a bend) | Drift — charge the meter, release for a boost |
| SPACE / E | Use your item |
| P / Esc | Pause |
| R | Restart race |
| M | Mute |

Menus are fully mouse-clickable (Start, How to Play, Resume, Race Again…).

## Features

- **Sunset coastal circuit** — segment-projected pseudo-3D road with hills,
  hairpins and esses, rumble strips, a chequered start/finish line, a start
  gantry, lighthouses, market stalls, palms, bunting, grandstands and
  hundreds of glowing festival lanterns under a gradient dusk sky.
- **8-kart grid & countdown** — start lights, 3-2-1-GO, you launch from 8th.
- **7 AI rivals** (Mio, Kai, Sora, Ren, Hana, Taku, Yuki) with racing lines,
  bend braking, drifting and rubber-banding that keeps races close but fair.
- **Drift boost** — hold SHIFT through bends, watch the charge meter and
  sparks, release for a flame boost (max charge = biggest boost).
- **Lantern item boxes** — five floating boxes per row, nine rows a lap,
  granting position-weighted items:
  - 🔥 **Ember Boost** — burst of flame speed
  - 🛡 **Tide Shield** — bubble that blocks one hit
  - 🌿 **Kelp Slick** — slippery trap dropped behind you
  - 🎆 **Firework Rocket** — homes in on the kart ahead
- **Full race HUD** — big position, live standings, lap counter with race and
  best-lap times, circuit minimap with all eight racers, item slot,
  drift meter and an analogue speedometer.
- **Race feel** — off-road sand/grass slowdown with rumble shake, kart-to-kart
  bumping, spin-outs, boost speed lines, confetti finish and a results
  podium with full classification.
- **Synthesised audio** — WebAudio engine that follows your speed, a
  pentatonic festival music loop and effects for pickups, boosts, hits,
  countdown and the finish. No audio files.
- **Deterministic screenshot staging** — `?shot=grid|race|items|finish`
  renders seeded gameplay frames (see `shots.json`).

## Source layout

- `game/src/track.js` — circuit segments, curves, hills, roadside dressing
- `game/src/karts.js` — racer liveries, AI driving, vector kart sprite
- `game/src/items.js` — item roulette and item artwork
- `game/src/render.js` — pseudo-3D renderer, HUD, menus, podium
- `game/src/audio.js` — WebAudio engine, music and effects
- `game/src/main.js` — game state, physics, collisions, input, shot staging

All artwork is drawn in code; all names, characters and the circuit are
original.
