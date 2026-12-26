import { freshKeys, type Act, type Hold } from "./pads";
import type { Input } from "./sim/bike";

const HOLDS: Hold[] = ["up", "down", "left", "right", "boost"], TAPS = { view: "KeyC", pause: "KeyP", mute: "KeyM" } as const, RAW = new Set<string>(Object.values(TAPS));
/** While somebody writes their name, letters are letters. */
const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement | null; return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA") && e.code !== "Escape"; };
const none = () => ({ left: false, right: false, up: false, down: false, boost: false });
/** Keyboard, gamepad and on-screen buttons, read as one set of controls. Left is positive, like everywhere in the simulation. */
export class Controls {
  keys = new Set<string>(); touch: Record<Hold, boolean> = none(); /** A single press, told as the key it stands for: C, P and M keep their meaning whatever keys the player gave them. */ tap: (code: string) => void = () => {}; enabled = false; /** Told whenever the player switches between keys and fingers. */ used: (by: "keys" | "touch") => void = () => {}; private pad: boolean[] = []; private map: Record<Act, string[]> = freshKeys(); private own = new Set<string>();
  constructor() { this.learn(this.map); }
  /** Use these keys from now on. */
  learn(keys: Record<Act, string[]>) { this.map = keys; this.own = new Set([...Object.values(keys).flat(), "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]); this.keys.clear(); }
  private down = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || typing(e)) return; if (this.own.has(e.code) && !(e.code === "Space" && (e.target as HTMLElement | null)?.tagName === "BUTTON" && !this.enabled)) e.preventDefault(); if (!this.enabled || e.repeat) return; this.used("keys"); this.keys.add(e.code);
    for (const t of ["view", "pause", "mute"] as const) if (this.map[t].includes(e.code)) { this.tap(TAPS[t]); return; } if (!RAW.has(e.code)) this.tap(e.code);
  };
  private up = (e: KeyboardEvent) => { this.keys.delete(e.code); };
  private finger = (e: PointerEvent) => { if (e.pointerType === "touch") this.used("touch"); };
  /** The on-screen buttons that are held right now. */
  press(t: Record<Hold, boolean>) { this.touch = t; }
  release = () => { this.keys.clear(); this.touch = none(); };
  private hide = () => { if (document.hidden) { this.release(); this.tap("Hidden"); } };
  attach() { addEventListener("keydown", this.down, { passive: false }); addEventListener("keyup", this.up); addEventListener("blur", this.release); addEventListener("pointerdown", this.finger, { passive: true }); document.addEventListener("visibilitychange", this.hide); return () => { removeEventListener("keydown", this.down); removeEventListener("keyup", this.up); removeEventListener("blur", this.release); removeEventListener("pointerdown", this.finger); document.removeEventListener("visibilitychange", this.hide); }; }
  private held(n: Hold) { return this.touch[n] || this.map[n].some((k) => this.keys.has(k)); }
  read(): Input {
    const on = Object.fromEntries(HOLDS.map((n) => [n, this.held(n)])) as Record<Hold, boolean>; let steer = (on.left ? 1 : 0) - (on.right ? 1 : 0), throttle = on.up ? 1 : 0, brake = on.down ? 1 : 0, boost = on.boost;
    const g = typeof navigator !== "undefined" && navigator.getGamepads ? [...navigator.getGamepads()].find((p) => p?.connected && p.mapping === "standard") : null;
    if (g) { const x = g.axes[0] ?? 0; if (Math.abs(x) > 0.1) steer = -Math.sign(x) * ((Math.abs(x) - 0.1) / 0.9) ** 1.25; throttle = Math.max(throttle, g.buttons[7]?.value ?? 0); brake = Math.max(brake, g.buttons[6]?.value ?? 0); boost ||= !!g.buttons[0]?.pressed; const press = g.buttons.map((b) => b.pressed), edge = (i: number, c: string) => { if (press[i] && !this.pad[i] && this.enabled) this.tap(c); }; edge(0, "PadA"); edge(3, "KeyC"); edge(9, "KeyP"); edge(1, "KeyR"); edge(12, "ArrowUp"); edge(13, "ArrowDown"); edge(14, "ArrowLeft"); edge(15, "ArrowRight"); this.pad = press; }
    return { throttle, brake, steer, tuck: throttle > 0.5 && Math.abs(steer) < 0.35 && !brake, boost };
  }
}
