"use client";
import { useEffect, useRef, useState, type PointerEvent as Finger, type RefObject } from "react";
import { touchControls } from "@/game/controls";
import { BIGGEST, fit, freshPads, PADS, shapeOf, SMALLEST, type Hold, type Pad } from "@/game/pads";
import { actions, padsOn, useGame } from "@/game/store";

const SIDE: Record<Hold, number> = { left: 0, right: 0, up: 1, down: 1, boost: 1 };
function useScreen() { const [s, set] = useState<[number, number]>([1280, 720]); useEffect(() => { const f = () => set([innerWidth, innerHeight]); f(); addEventListener("resize", f); return () => removeEventListener("resize", f); }, []); return s; }

/** The on-screen buttons. A thumb can slide from one to the next without lifting. */
export default function Pads() {
  const { phase, paused, panel, steering, touch } = useGame(), edit = panel === "pads", ride = (phase === "lights" || phase === "racing") && !paused && !panel && padsOn({ steering, touch }), [w, h] = useScreen(), shape = shapeOf(w, h), held = useRef(new Map<number, Hold>()), box = useRef<HTMLDivElement>(null);
  useEffect(() => { const m = held.current; if (!ride) { m.clear(); if (touchControls.current) touchControls.current.release(); } }, [ride]);
  if (edit) return <Edit key={shape} w={w} h={h} />; if (!ride) return null;
  const at = PADS.map((p) => ({ ...p, ...fit(steering.pads[shape][p.id], w, h) })), tell = () => { const on = new Set(held.current.values()), t = touchControls.current; t?.press({ left: on.has("left"), right: on.has("right"), down: on.has("down"), boost: on.has("boost"), up: on.has("up") || on.has("boost") }); for (const b of box.current?.children ?? []) b.classList.toggle("held", on.has((b as HTMLElement).dataset.pad as Hold)); };
  const near = (e: Finger, side: number) => { let best: Hold | null = null, d = 1e9; for (const p of at) if (SIDE[p.id] === side) { const q = Math.hypot(e.clientX - p.x * w, e.clientY - p.y * h) / (p.d / 2); if (q < d) { d = q; best = p.id; } } return d < 1.15 ? best : null; };
  const press = (e: Finger, id: Hold) => { e.preventDefault(); (e.target as Element).setPointerCapture(e.pointerId); held.current.set(e.pointerId, id); tell(); }, slide = (e: Finger) => { const was = held.current.get(e.pointerId); if (!was) return; const now = near(e, SIDE[was]); if (now && now !== was) { held.current.set(e.pointerId, now); tell(); } }, lift = (e: Finger) => { if (held.current.delete(e.pointerId)) tell(); };
  return (<div ref={box} className="pads" onPointerMove={slide} onPointerUp={lift} onPointerCancel={lift} onContextMenu={(e) => e.preventDefault()}>
    {at.map((p) => <button key={p.id} data-pad={p.id} className={`pad ${p.id}`} tabIndex={-1} aria-label={p.name} style={{ left: p.x * w, top: p.y * h, width: p.d, height: p.d, fontSize: size(p.id, p.d), "--a": steering.alpha } as React.CSSProperties} onPointerDown={(e) => press(e, p.id)}>{p.sign}</button>)}
  </div>);
}
const size = (id: Hold, d: number) => (id === "left" || id === "right" ? d * 0.52 : d * 0.205);

/** Drag a button to move it, pull its corner (or pinch it) to change its size. */
function Edit({ w, h }: { w: number; h: number }) {
  const { steering } = useGame(), shape = shapeOf(w, h), [pads, setPads] = useState(() => steering.pads[shape]), [on, setOn] = useState<Hold>("up"), grab = useRef<{ id: Hold; mode: "move" | "size"; dx: number; dy: number; d: number; r: number } | null>(null), fingers = useRef(new Map<number, [number, number]>()), pinch = useRef<{ d: number; r: number } | null>(null), first = useRef<HTMLButtonElement>(null) as RefObject<HTMLButtonElement>;
  useEffect(() => { first.current?.focus({ preventScroll: true }); }, []);
  const keep = (next: Record<Hold, Pad>) => { setPads(next); actions.steer({ pads: { ...useGame.getState().steering.pads, [shape]: next } }); }, put = (id: Hold, p: Partial<Pad>) => { const q = { ...pads[id], ...p }; keep({ ...pads, [id]: fit({ ...q, d: Math.max(SMALLEST, Math.min(BIGGEST, q.d)) }, w, h) }); };
  const down = (e: Finger, id: Hold, mode: "move" | "size") => { e.preventDefault(); e.stopPropagation(); (e.currentTarget as Element).setPointerCapture(e.pointerId); setOn(id); const p = fit(pads[id], w, h), x = p.x * w, y = p.y * h; fingers.current.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.current.size === 2) { const [a, b] = [...fingers.current.values()]; pinch.current = { d: p.d, r: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) }; } grab.current = { id, mode, dx: e.clientX - x, dy: e.clientY - y, d: p.d, r: Math.max(10, Math.hypot(e.clientX - x, e.clientY - y)) }; };
  const move = (e: Finger) => { const g = grab.current; if (!g || !fingers.current.has(e.pointerId)) return; fingers.current.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.current.size >= 2 && pinch.current) { const [a, b] = [...fingers.current.values()]; put(g.id, { d: pinch.current.d * (Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.current.r) }); return; } if (g.mode === "move") put(g.id, { x: (e.clientX - g.dx) / w, y: (e.clientY - g.dy) / h }); else { const p = pads[g.id]; put(g.id, { d: g.d * (Math.hypot(e.clientX - p.x * w, e.clientY - p.y * h) / g.r) }); } };
  const up = (e: Finger) => { fingers.current.delete(e.pointerId); if (fingers.current.size < 2) pinch.current = null; if (!fingers.current.size) grab.current = null; };
  return (<div className="pads edit" onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="dialog" aria-label="Move and resize the buttons">
    <div className="edit-bar"><p>Drag a button to move it. Pull its corner to change its size.</p>
      <div className="sliders"><label>Size of {PADS.find((p) => p.id === on)!.name.toLowerCase()}<input type="range" min={SMALLEST} max={BIGGEST} value={Math.round(pads[on].d)} onChange={(e) => put(on, { d: Number(e.target.value) })} /></label><label>How solid<input type="range" min={0.15} max={1} step={0.05} value={steering.alpha} onChange={(e) => actions.steer({ alpha: Number(e.target.value) })} /></label></div>
      <div className="edit-do"><button ref={first} className="go" onClick={() => actions.panel("controls")}>Done</button><button className="plain" onClick={() => keep(freshPads()[shape])}>Put them back</button></div></div>
    {PADS.map((q) => { const p = fit(pads[q.id], w, h); return (<div key={q.id} className={`pad ${q.id} ${on === q.id ? "on" : ""}`} tabIndex={0} role="slider" aria-label={`${q.name} button`} aria-valuemin={SMALLEST} aria-valuemax={BIGGEST} aria-valuenow={Math.round(p.d)} style={{ left: p.x * w, top: p.y * h, width: p.d, height: p.d, fontSize: size(q.id, p.d), "--a": steering.alpha } as React.CSSProperties} onFocus={() => setOn(q.id)} onPointerDown={(e) => down(e, q.id, "move")} onKeyDown={(e) => { const s = 0.012, k: Record<string, Partial<Pad>> = { ArrowLeft: { x: p.x - s }, ArrowRight: { x: p.x + s }, ArrowUp: { y: p.y - s * 1.6 }, ArrowDown: { y: p.y + s * 1.6 }, "+": { d: p.d + 6 }, "=": { d: p.d + 6 }, "-": { d: p.d - 6 } }; if (k[e.key]) { e.preventDefault(); e.stopPropagation(); put(q.id, k[e.key]); } }}>{q.sign}<i onPointerDown={(e) => down(e, q.id, "size")} /></div>); })}
  </div>);
}
