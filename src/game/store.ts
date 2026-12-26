import { create } from "zustand";

/** Where the site's own files live. Only changes when it is hosted under a sub-path. */
export const FILES = process.env.NEXT_PUBLIC_FILES ?? "/";
export type Phase = "loading" | "ready" | "lights" | "racing" | "finished" | "error";
type State = { phase: Phase; progress: number; label: string; error: string | null; paused: boolean; muted: boolean; camera: number; touch: boolean; results: Result[]; best: number | null; set: (p: Partial<State>) => void; load: (p: number, label?: string) => void };
export type Result = { place: number; name: string; no: number; you: boolean; time: number | null; gap: number | null; color: string };
/** Slow-changing state the interface reads. Anything that moves every frame goes through hud.ts instead. */
export const useGame = create<State>((set, get) => ({
  phase: "loading", progress: 0, label: "Warming the tyres", error: null, paused: false, muted: false, camera: 0, touch: false, results: [], best: null, set: (p) => set(p),
  load: (p, label) => set({ progress: Math.max(get().progress, Math.min(1, p)), label: label ?? get().label }),
}));
/** Numbers for the HUD, written straight to the page so React never renders during a race. */
export type HudFrame = { speed: number; gear: number; rev: number; boost: number; charging: boolean; place: number; lap: number; laps: number; time: number; lapTime: number; dots: { x: number; z: number; me: boolean; color: string }[]; message: { text: string; sub?: string; id: number } | null; lights: number; draft: number };
export const hud: { draw: ((f: HudFrame) => void) | null } = { draw: null };
export const actions: { restart: () => void; pause: (on?: boolean) => void; mute: (on?: boolean) => void; go: () => void; view: () => void; reset: () => void } = { restart() {}, pause() {}, mute() {}, go() {}, view() {}, reset() {} };
