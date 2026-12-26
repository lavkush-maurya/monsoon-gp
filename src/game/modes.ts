export type ModeId = "race" | "knockout" | "bestlap" | "teams";
export type ModeInfo = { id: ModeId; name: string; about: string; laps: number };
export const MODES: ModeInfo[] = [
  { id: "race", name: "Race", about: "First over the line wins", laps: 2 },
  { id: "knockout", name: "Knockout", about: "Every 18 seconds, whoever is last is out", laps: 99 },
  { id: "bestlap", name: "Best lap", about: "Three flying laps, no contact, fastest one counts", laps: 3 },
  { id: "teams", name: "Teams", about: "Four against four, every place scores", laps: 2 },
];
export const modeOf = (id: ModeId) => MODES.find((m) => m.id === id) ?? MODES[0];
/** Points for first to last. */
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
export const TEAMS = [{ name: "Surat", color: "#ff5a1f" }, { name: "Bengaluru", color: "#1fa7ff" }] as const;
/** Knockout: seconds before the first rider goes, then between each one after. */
export const FIRST_OUT = 28, NEXT_OUT = 18;
