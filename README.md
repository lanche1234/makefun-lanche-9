# Rockline: Last Stone

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/lanche1234/makefun-lanche-9/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/lanche1234/makefun-lanche-9/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)

An original top-down curling game set on Rink 2 of the fictional **Northern Lights Curling Club**. Built with plain ES modules and a high-DPI Canvas 2D renderer: no build step, no external libraries, no fonts or network requests. Play offline in desktop Chrome or Edge.

## Features

- **Full top-down sheet** with 12-foot (blue), 8-foot (white), 4-foot (red) and button (white) rings, tee line, far hog line, back line, hack delivery blocks, side boundaries, arena boards, sponsor fascia, pebble speckles, ice sheen and a broom-pointing skip on the walkway.
- **Granite rock physics** with kinetic sliding friction, handle-turn curl (clockwise or counterclockwise) that hooks harder at low speed, angular handle spin and restitution collisions with momentum transfer.
- **Sweeping that matters**: hold `Space` or left mouse (or toggle smart `Auto-sweep` with `F`). Brushing lowers friction so stones carry further and reduces curl bend so the line straightens. Swept ice shows a bright frosted brush ribbon with bristle texture; unbrushed paths show plain skid grooves. Animated sweepers, broom heads and ice-frost spray accompany the rock.
- **Complete match rules**:
  - 8 stones per team per end, alternating throws; non-hammer team throws first and the hammer team throws the last stone.
  - Scoring counts only stones closer to the button than the opponent's nearest stone (touching the house counts).
  - Hammer: the scoring team gives up the hammer next end; a blank end keeps hammer. Tied games after the configured ends continue to extra ends until decided.
  - Hog-line removal for stones stopping short of the far hog line without touching another stone, side/back-line removal, and a selectable **Free Guard Zone** rule (`5-rock` modern default, classic `4-rock`, or `off`) that restores displaced guards and removes the offending delivered stone.
- **Tactical AI skip** (default mode) that simulates draws, freezes, guards and take-outs on the current house layout, compensates aim for curl drift, chooses sweeping to protect carry and explains its shot call. A **2-player local hotseat** mode is one click away (`VS AI` button).
- **Configurable match length** (6, 8 or 10 ends; default 8), end-by-end club scoreboard, big totals, hammer badges, stones-remaining indicators, live speed/weight readout, house radar distances, end summary panel with history table and hammer-transfer notes, and a non-obscuring side help panel.
- **Procedural WebAudio sound** synthesized at runtime (granite clinks, broom noise, delivery thud and end horn) with mute toggle — no audio files loaded.

## Controls

| Input | Action |
| --- | --- |
| Mouse move | Aim along the projected curl arc (yellow dashed line) and sweep-carry ghost path |
| Left click on ice / `Enter` / **THROW** button | Deliver the stone with the selected weight and handle turn |
| Hold `Space` or hold left mouse during travel | Sweep actively (`HURRY HARD!`) |
| `F` / **AUTO** button | Toggle smart auto-sweep |
| `1`–`5` / preset buttons | Guard, Draw, Control, Hit, Peel weight presets |
| `↑` / `↓` or fine slider | Adjust fine launch speed (weight) |
| `Q` / `E` / `R` | Counterclockwise turn / clockwise turn / straight handle |
| `←` / `→` | Fine aim adjustment |
| `H` or `? HELP` | Toggle side help panel |
| `C` or **VIEW** button | Cycle full sheet, house close-up and rock-follow cameras |
| `M` | Mute or unmute sound |

## Architecture

Source lives under `game/` as ES modules loaded from `game/index.html`:

- `src/config.js` — rink geometry, weight presets, team palette and seeded PRNG helpers.
- `src/physics.js` — pure rock creation, launch, fixed-step friction/curl/sweep integration and trajectory previews.
- `src/collisions.js` — disc impulse collisions, out-of-play boundaries, hog-line checks and Free Guard Zone restoration.
- `src/rules.js` — pure scoring and hammer functions plus the `CurlingMatch` end/throw state machine.
- `src/ai-skip.js` — candidate shot simulation, curl-compensated targeting and situational skip strategy.
- `src/sheet-renderer.js` — isotropic rotated top-down projection, ice/house/stone art, brush trails, sweepers and camera modes.
- `src/hud-scoreboard.js` — scoreboard grid, hammer badges, telemetry, weight dock, radar, end summaries and help panel.
- `src/input-controls.js` — keyboard/mouse controller and procedural WebAudio sound engine.
- `src/main.js` — fixed-timestep game loop, turn flow, deterministic `?shot=1..4` scenes and bootstrapping.

## Running locally

Serve `game/` with any static HTTP server, or run the included zero-dependency server with Node 22+:

```bash
node serve.ts --port 8080
```

Then open `http://localhost:8080` in desktop Chrome or Edge. To package an entry dossier locally, run `node main.ts` with `MAKEFUN_OUTPUT_DIR` pointing to an output folder (expects `screenshots/` to hold 3–4 PNG/JPEG renders).

## Deterministic screenshot views

For reproducible captures at `1280×720`, open `?shot=1`, `?shot=2`, `?shot=3` or `?shot=4` on the served `index.html`. Each stages a seeded, gently frozen match scene (with active brush trails and sweepers where stones are in motion) and sets `window.__shotReady = true` after the first paint. Normal play without a query parameter runs the full interactive loop.
