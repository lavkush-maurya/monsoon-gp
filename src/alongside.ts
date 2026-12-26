import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Opens the rooms and the poster wall on port 3001 next to the game, so nobody needs a second Terminal window.
 * Not on a host such as Vercel, where nothing may keep running: there the address in NEXT_PUBLIC_ROOMS_URL takes over (rooms/README.md).
 */
export async function open() {
  if (process.env.VERCEL || process.env.NEXT_PUBLIC_ROOMS_URL || process.env.NEXT_PHASE === "phase-production-build") return; const file = pathToFileURL(join(process.cwd(), "rooms", "local.mjs")).href;
  try { const { serve, POSTERS } = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ file)) as typeof import("../rooms/local.mjs"); await serve(3001, { file: POSTERS }); console.log("Rooms and posters are open on port 3001."); }
  catch (e) { if ((e as { code?: string }).code !== "EADDRINUSE") console.warn("Rooms and posters could not start, so friends and posters are off:", e); }
}
