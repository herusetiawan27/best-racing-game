# AURORA DRIFT — Ice Circuit Grand Prix

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/herusetiawan27/best-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/herusetiawan27/best-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

## The game

**AURORA DRIFT** is an original top-down 2D circuit racer set on a frozen lake
at night, under slowly shifting northern lights. Six cars, three laps, one
ice circuit: a long main straight along the south edge, a sweeping east
curve, a tight north hairpin, and an S-curve down the west side, with a
cracked frozen lake in the infield and pine forest all around.

The ice is the game. The physics model splits each car's velocity into
forward and lateral parts and kills the lateral part only slowly — so cars
genuinely slide. Dark polished ice patches have even less grip, the snow
beyond the snowbanks drags you down hard, and the handbrake cuts lateral
grip further while sharpening yaw, turning every hairpin into a controlled
drift with snow spray and fading skid marks. Five AI drivers run the racing
line with individual skill, brake for curvature, drift the hairpin
themselves, avoid the car ahead, and rubber-band just enough to keep the
pack honest.

Everything is drawn in code on a canvas — aurora ribbons, headlight glow,
checkered start line, the AURORA DRIFT gantry — and the sound (engine hum,
countdown beeps, finish jingle) is synthesized with WebAudio. No libraries,
no external assets, no network requests.

## Controls

| Key | Action |
| --- | --- |
| Arrow keys / W A S D | Steer, accelerate, brake / reverse |
| Space | Handbrake (drift) |
| Enter | Start race from the title screen |
| R | Restart race |
| P | Pause / resume |
| M | Mute / unmute |
| On-screen buttons (touch devices) | Steer, gas, brake / reverse and drift pedals plus a Start button — shown automatically on phones & tablets, feeding the same input state as the keyboard |

A lap only counts after passing all four sector gates in order, so cutting
the infield through the snow never pays. The HUD shows lap, position, race
time, last/best lap, a big speed readout, and a live minimap.

## Play locally

```sh
node serve.ts
```

Then open <http://localhost:8080> in a browser.

## Hand in the entry

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` into the output directory and writes
the `dossier.json` hand-in manifest there.

## File layout

```
main.ts            hand-in program (copies payload + builds dossier.json)
serve.ts           tiny static server for local play (port 8080)
shots.json         screenshot scene definitions for the verifier
game/
  index.html       page shell (full-window canvas)
  src/
    config.js      palette, physics tuning, track points, car roster
    random.js      seeded RNG + math helpers
    input.js       keyboard state
    touch.js       on-screen touch controls (mobile), same input state
    world.js       track geometry, surfaces, sector gates
    cars.js        car physics + AI drivers
    render.js      all canvas drawing, camera, effects, minimap
    audio.js       WebAudio engine hum / beeps / jingle
    shots.js       deterministic screenshot scenes (?shot=...&seed=...)
    main.js        game states, lap validation, HUD, screens
```
