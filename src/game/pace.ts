/**
 * Keeps motion even. A late frame is much easier to see than a slightly softer one, so the game follows the
 * screen's own rhythm and gives up resolution before it gives up a frame. Nothing here touches the renderer.
 */
export type Cost = { fixed: number; pixels: number };
export type Plan = { every: number; scale: number };

/** Two timings, one at full size and one at `share` of the pixels, show which part of the cost shrinks with resolution. */
export function split(full: number, part: number, share: number): Cost {
  const pixels = Math.min(full, Math.max(0, (full - part) / (1 - share)));
  return { fixed: full - pixels, pixels };
}

export const LEAST = 0.4;
/**
 * How often to draw, and at what share of full width, on a screen that refreshes every `beat` ms.
 * Sharpness beyond `easy` is a luxury: it is only taken when the graphics card would still be loafing.
 */
export function plan(beat: number, c: Cost, easy = 1): Plan {
  const fits = (time: number) => { const room = time - c.fixed; return c.pixels <= 0 ? (room >= 0 ? 1 : 0) : Math.sqrt(Math.max(0, Math.min(1, room / c.pixels))); };
  for (let every = 1; ; every++) {
    const scale = Math.max(Math.min(easy, fits(beat * every * 0.78)), fits(beat * every * 0.55));
    // On a fast screen a steady 60 at full sharpness beats 120 in soft focus
    if (scale >= easy * (beat * (every + 1) < 17.5 ? 0.8 : LEAST)) return { every, scale };
    if (beat * (every + 1) > 34.5) return { every, scale: LEAST * easy };
  }
}

const PROBE = 14, LOOK = 48;
export class Pace {
  every = 1; scale = 1; beat = 1000 / 60;
  private last = -1; private prev = -1e9; private gaps: number[] = []; private seen: number[] = []; private known = false; private best: Plan = { every: 1, scale: 1 };
  private frames = 0; private late = 0; private quick = 1e9; private rest = 0; private calm = 0; private patience = 10; private raised = 1e9; private drops = 0; private was = 0;
  constructor(private cost: Cost, private apply: (scale: number) => void = () => {}, private easy = 1) {}

  /** Another map costs something else to draw: start planning from the new figures. */
  learn(cost: Cost) { this.cost = cost; this.patience = 10; this.raised = 1e9; if (this.known) this.adopt(this.beat); }

  /** Call after a pause or a hidden tab, so the gap isn't taken for a slow frame. */
  restart() { this.last = -1; this.frames = this.late = 0; this.quick = 1e9; }

  /** Called on every refresh with its timestamp. Returns the seconds to move the game on, or 0 to leave this refresh alone. */
  tick(t: number): number {
    const gap = t - this.prev; this.prev = t; if (this.known && gap < 400) this.listen(gap);
    if (!this.known) { // the first few refreshes only listen to the screen
      this.seen.push(t); if (this.seen.length < PROBE) return 0;
      const gaps = this.seen.slice(1).map((x, i) => x - this.seen[i]).sort((a, b) => a - b); this.known = true; this.adopt(gaps[Math.floor(gaps.length * 0.4)]);
    }
    if (this.last < 0) { this.last = t; return (this.beat * this.every) / 1000; }
    const raw = t - this.last; if (raw < this.beat * (this.every - 0.5)) return 0;
    this.last = t; if (raw > 400) { this.restart(); this.last = t; return (this.beat * this.every) / 1000; }
    // Timestamps wobble by a fraction of a millisecond; whole refreshes don't
    const k = Math.max(1, Math.round(raw / this.beat)), off = raw - k * this.beat; if (Math.abs(off) < this.beat * 0.06) this.beat += (off / k) * 0.02;
    this.watch(k, raw); return Math.min(Math.abs(off) < this.beat * 0.2 ? raw - off : raw, 55) / 1000;
  }

  /** Take a refresh interval as the screen's rhythm and plan afresh for it. */
  private adopt(beat: number) { this.beat = Math.max(3.5, Math.min(34, beat)); this.best = plan(this.beat, this.cost, this.easy); this.every = this.best.every; this.drops = 0; this.set(this.best.scale); }
  /** Refreshes that keep arriving sooner than the known rhythm mean the first reading was taken at a busy moment. */
  private listen(gap: number) { this.gaps.push(gap); if (this.gaps.length < 12) return; const m = this.gaps.sort((a, b) => a - b)[6]; this.gaps = []; if (m > 3 && m < this.beat * 0.8) this.adopt(m); }
  private set(scale: number) { if (Math.abs(scale - this.scale) > 0.004) { this.scale = scale; this.apply(scale); } this.rest = 20; this.calm = 0; }

  /** Looks at the last stretch of frames and nudges resolution. One stray hitch changes nothing. */
  private watch(k: number, raw: number) {
    if (this.rest > 0) { this.rest--; return; }
    this.frames++; if (k > this.every) this.late++; this.quick = Math.min(this.quick, raw); if (this.frames < LOOK) return;
    const share = this.late / this.frames, quick = this.quick; this.frames = this.late = 0; this.quick = 1e9; this.raised++;
    if (share > 0.15) {
      if (this.raised < 12) this.patience = Math.min(80, this.patience * 2); this.raised = 1e9;
      if (this.drops++ === 0) this.was = quick;
      // Drawing less has not brought frames in any sooner, so sharpness isn't the problem: settle into the slower rhythm
      if (this.drops > 2 && quick > this.was * 0.9 && quick > this.beat * (this.every + 0.6)) { this.every = Math.max(1, Math.min(Math.round(quick / this.beat), Math.floor(34.5 / this.beat))); this.drops = 0; this.set(this.best.scale); return; }
      if (this.beat * (this.every + 1) < 17.5 && this.scale <= 0.82 * this.easy) { this.every++; this.set(this.best.scale); } else if (this.scale > LEAST * this.easy + 0.01) this.set(Math.max(LEAST * this.easy, this.scale * (share > 0.5 ? 0.8 : 0.9))); else if (this.beat * (this.every + 1) < 34.5) { this.every++; this.set(this.scale); }
    } else if (share === 0) { this.drops = 0; if (++this.calm >= this.patience && this.scale < this.best.scale - 0.01) { this.raised = 0; this.set(Math.min(this.best.scale, this.scale * 1.08)); } }
  }
}
