# MONSOON GP

A 3D motorbike race in the browser. Next.js 16, React 19, Three.js 0.188 (WebGPU, with WebGL 2 as the fallback).

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000 in Chrome, Edge or Safari. For the fastest version use `npm run build && npm start`.

## Keys

↑ throttle, ↓ brake, ← → lean, Space boost, C camera, P pause, M sound, R put the bike back on the road (or race again after the finish). A gamepad works too, and phones get touch controls.

## Where things are

| Folder | What it holds |
|---|---|
| `src/components` | Loader, riding display, pause and result screens |
| `src/game/sim` | Track, handling, rivals and race rules. No graphics, so it can be tested on its own |
| `src/game/render` | Road, world, bikes, lights, cameras, effects |
| `src/game/audio` | The live sound mix |
| `src/game/config.ts` | Name, laps, rider names, numbers and colours |
| `tools` | Scripts that make the bike, rider, textures and sound, and the screenshot tool |

## Keep improving it

`npm run check` runs types, lint, race simulations and a production build. `npm run shots` (with the site running) plays the race and photographs it.

All models, textures, sound and music were made for this project by the scripts in `tools`. See `CREDITS.md`.
