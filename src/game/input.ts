import type { Input } from "./sim/bike";

const HELD: Record<string, string[]> = { up: ["ArrowUp", "KeyW"], down: ["ArrowDown", "KeyS"], left: ["ArrowLeft", "KeyA"], right: ["ArrowRight", "KeyD"], boost: ["Space", "ShiftLeft", "ShiftRight"] };
const OWN = new Set([...Object.values(HELD).flat()]);
/** Keyboard, gamepad and touch, read as one set of controls. Left is positive, like everywhere in the simulation. */
export class Controls {
  keys = new Set<string>(); touch = { left: false, right: false, up: false, down: false, boost: false }; tap: (code: string) => void = () => {}; enabled = false; private pad: boolean[] = [];
  private down = (e: KeyboardEvent) => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (OWN.has(e.code)) e.preventDefault(); if (!this.enabled || e.repeat) return; this.keys.add(e.code); this.tap(e.code); };
  private up = (e: KeyboardEvent) => { this.keys.delete(e.code); };
  release = () => { this.keys.clear(); this.touch = { left: false, right: false, up: false, down: false, boost: false }; };
  private hide = () => { if (document.hidden) { this.release(); this.tap("Hidden"); } };
  attach() { addEventListener("keydown", this.down, { passive: false }); addEventListener("keyup", this.up); addEventListener("blur", this.release); document.addEventListener("visibilitychange", this.hide); return () => { removeEventListener("keydown", this.down); removeEventListener("keyup", this.up); removeEventListener("blur", this.release); document.removeEventListener("visibilitychange", this.hide); }; }
  private held(n: string) { return HELD[n].some((k) => this.keys.has(k)); }
  read(): Input {
    const t = this.touch; let steer = (this.held("left") || t.left ? 1 : 0) - (this.held("right") || t.right ? 1 : 0), throttle = this.held("up") || t.up ? 1 : 0, brake = this.held("down") || t.down ? 1 : 0, boost = this.held("boost") || t.boost;
    const g = typeof navigator !== "undefined" && navigator.getGamepads ? [...navigator.getGamepads()].find((p) => p?.connected && p.mapping === "standard") : null;
    if (g) { const x = g.axes[0] ?? 0; if (Math.abs(x) > 0.1) steer = -Math.sign(x) * ((Math.abs(x) - 0.1) / 0.9) ** 1.25; throttle = Math.max(throttle, g.buttons[7]?.value ?? 0); brake = Math.max(brake, g.buttons[6]?.value ?? 0); boost ||= !!g.buttons[0]?.pressed; const press = g.buttons.map((b) => b.pressed), edge = (i: number, c: string) => { if (press[i] && !this.pad[i] && this.enabled) this.tap(c); }; edge(0, "PadA"); edge(3, "KeyC"); edge(9, "KeyP"); edge(1, "KeyR"); this.pad = press; }
    return { throttle, brake, steer, tuck: throttle > 0.5 && Math.abs(steer) < 0.35 && !brake, boost };
  }
}
