# Ember Peak Rescue

A complete, original, offline flight game in static files — no build step,
no network requests, no external assets. Open `game/index.html` in desktop
Chrome, or run `node serve.ts` and visit the printed localhost address.

Fly rescue drops, fire drops, cargo runs, ring races and night landings over
a smoking volcano, a sapphire coast and a lit harbour city, from a marked
runway 36 with PAPI lights and an approach sequencer.

- **40 missions** (8 places × 5 modes), each with its own weather, reward and par time
- **8 aircraft** to unlock with mission credits, from rescue scout to fire command
- **10 weather systems** — dawn calm to volcanic ashfall and starlit night
- **6 biomes** — volcano, coast, harbour city, snowcap alpine, copper canyon, mistwood
- **5 modes** — rescue drop, fire drop, cargo run, ring race, night landing
- Chase / cockpit / orbit cameras, lit gauges, heading tape, minimap
- Keyboard, mouse and touch; synthesized WebAudio engine, wind and chimes
- Campaign progress, credits and unlocks persist in localStorage

## Controls

| Input | Action |
| --- | --- |
| Shift / Ctrl, mouse wheel | Throttle |
| ↑ / ↓ | Nose down / pull up |
| A / D or ← / → | Bank |
| Q / E | Rudder |
| Space | Drop supplies / water |
| G / F | Landing gear / flaps |
| C | Camera |
| P, H, M | Pause, help, mute |

## Layout

- `main.ts` — Node 22 entry point; writes the judge dossier via `vendor/makefun-game.ts`
- `game/` — the playable static game (`index.html` + ES modules in `game/src/`)
- `screenshots/` — four real 1280×720 renders (`?shot=approach|cockpit|fire|race`)
- `serve.ts` — tiny local static server for play-testing

Licensed under the MIT license in `LICENSE`.
