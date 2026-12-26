import { create } from "zustand";
import type { BikeId } from "./bikes";
import type { MapId } from "./maps";
import type { ModeId } from "./modes";
import { fresh, type Steering } from "./pads";
import type { WeatherId } from "./weather";

/** Where the site's own files live. Only changes when it is hosted under a sub-path. */
export const FILES = process.env.NEXT_PUBLIC_FILES ?? "/";
export type Phase = "loading" | "ready" | "lights" | "racing" | "finished" | "error";
/** What the next race will be. */
export type Setup = { map: MapId; weather: WeatherId; bike: BikeId; mode: ModeId };
/** Who you are. The photo is a small picture as text, kept in this browser and only ever sent to people in your room. */
export type Profile = { name: string; no: number; coat: number; face: number; photo: string | null };
export type Result = { id: string; place: number; name: string; no: number; you: boolean; time: number | null; gap: number | null; color: string; lid: string; face: number; photo?: string; note?: string; team?: 0 | 1; points?: number };
export type Panel = null | "rider" | "friends" | "posters" | "controls" | "pads";
/** Someone in the same room, as the interface shows them. */
export type Mate = { id: string; name: string; no: number; coat: number; face: number; photo: string | null; bike: BikeId; host: boolean; you: boolean; here: boolean };
export type RoomView = { state: "joining" | "open" | "lost" | "off"; code: string; mates: Mate[]; host: boolean; note?: string; racing?: boolean };
type State = {
  phase: Phase; progress: number; label: string; error: string | null; paused: boolean; muted: boolean; camera: number; touch: boolean; results: Result[]; best: number | null; score: [number, number] | null;
  setup: Setup; profile: Profile; row: number; panel: Panel; room: RoomView | null; /** Whose ghost is on the road, and the lap you have just set that is worth sending. */ ghost: { name: string; time: number } | null; mine: string | null; toast: string | null; steering: Steering;
  set: (p: Partial<State>) => void; load: (p: number, label?: string) => void;
};
/** Slow-changing state the interface reads. Anything that moves every frame goes through hud instead. */
export const useGame = create<State>((set, get) => ({
  phase: "loading", progress: 0, label: "Warming the tyres", error: null, paused: false, muted: false, camera: 0, touch: false, results: [], best: null, score: null,
  setup: { map: "harbour", weather: "rain", bike: "super", mode: "race" }, profile: { name: "", no: 7, coat: 0, face: 10, photo: null }, row: 0, panel: null, room: null, ghost: null, mine: null, toast: null, steering: fresh(), set: (p) => set(p),
  load: (p, label) => set({ progress: Math.max(get().progress, Math.min(1, p)), label: label ?? get().label }),
}));
/** Numbers for the HUD, written straight to the page so React never renders during a race. */
export type HudFrame = {
  speed: number; gear: number; rev: number; boost: number; charging: boolean; place: number; field: number; lap: number; laps: number; time: number; dots: { x: number; z: number; me: boolean; color: string }[]; message: { text: string; sub?: string; id: number } | null; lights: number;
  /** One line that belongs to the mode: seconds to the next knockout, the team score, your best lap. */ note: string; hot: boolean; /** Seconds behind (+) or ahead (-) of the ghost. */ delta: number | null;
  /** Friends' names, floating over them: position on the screen in shares of it, and how near they are. */ tags: { id: string; x: number; y: number; k: number }[];
};
export const hud: { draw: ((f: HudFrame) => void) | null } = { draw: null };
/** What the keys, the buttons and the start screen can ask of the game. Filled in once the engine runs. */
export const actions: {
  go(): void; restart(): void; menu(): void; pause(on?: boolean): void; mute(on?: boolean): void; view(): void; reset(): void; pick(p: Partial<Setup>): void; dress(p: Partial<Profile>): void; panel(p: Panel): void; ghostLink(door: string): string | null;
  host(): void; join(code: string): void; leave(): void; steer(p: Partial<Steering>): void;
} = { go() {}, restart() {}, menu() {}, pause() {}, mute() {}, view() {}, reset() {}, pick() {}, dress() {}, panel() {}, ghostLink: () => null, host() {}, join() {}, leave() {}, steer() {} };
let gone: ReturnType<typeof setTimeout> | undefined;
/** Are the on-screen buttons wanted right now? */
export const padsOn = (s: { steering: Steering; touch: boolean }) => s.steering.show === "on" || (s.steering.show === "auto" && s.touch);
/** A short line at the top of the screen. */
export const toast = (text: string, ms = 3200) => { useGame.setState({ toast: text }); clearTimeout(gone); gone = setTimeout(() => useGame.setState({ toast: null }), ms); };
