import type { BikeId } from "../bikes";
import { RIDERS } from "../config";
import type { WeatherId } from "../weather";
import { DT } from "./bike";
import { Tape, type Ghost } from "./ghost";
import { Race, type Line } from "./race";
import type { Track } from "./track";

/** A tidy lap by the computer, for when nobody has set one on this map in this weather yet. Takes a few hundredths of a second to ride. */
export function paceLap(t: Track, line: Line, weather: WeatherId, bike: BikeId): Ghost {
  const race = new Race(t, { mode: "bestlap", weather, line, field: [{ id: "me", info: { ...RIDERS[0], skill: 0.94 }, bike, kind: "me", team: 0, slot: 0 }] }), tape = new Tape(), me = race.me; race.start();
  for (let i = 0; i < 40000 && me.laps.length < 1; i++) { const lap = me.bike.lap; race.think(me, DT); race.step({ ...me.input, boost: false }); race.events.length = 0; if (me.bike.lap > lap) { if (me.laps.length) break; tape.start(me.bike.dist, me.bike.s, me.bike); } else tape.run(DT, me.bike.dist, me.bike); }
  return { map: t.map.id, weather, bike, name: "Pace bike", no: 0, color: "#5fd0ff", time: me.laps[0] ?? 120, ...tape.stop() };
}
