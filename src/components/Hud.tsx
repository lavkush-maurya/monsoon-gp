"use client";
import { useEffect, useRef } from "react";
import { asRider } from "@/game/config";
import { actions, hud, padsOn, useGame, type HudFrame } from "@/game/store";
import type { Outlines } from "@/game/ui/outline";
import Avatar from "./Avatar";

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
export default function Hud({ maps }: { maps: Outlines }) {
  const root = useRef<HTMLDivElement>(null), phase = useGame((s) => s.phase), paused = useGame((s) => s.paused), muted = useGame((s) => s.muted), touch = useGame(padsOn), room = useGame((s) => s.room), track = useGame((s) => s.setup.map), toast = useGame((s) => s.toast), cockpit = useGame((s) => s.camera) === 2 && !touch, on = phase === "lights" || phase === "racing", map = maps[track];
  useEffect(() => {
    const el = root.current!, $ = (n: string) => el.querySelector<HTMLElement>(`[data-h="${n}"]`)!, a = { speed: $("speed"), gear: $("gear"), rev: $("rev"), boost: $("boost"), place: $("place"), of: $("of"), lap: $("lap"), time: $("time"), msg: $("msg"), sub: $("sub"), box: $("box"), lights: $("lights"), note: $("note"), delta: $("delta") }, dots = [...el.querySelectorAll<SVGCircleElement>("circle[data-dot]")].sort((x, y) => Number(x.dataset.dot) - Number(y.dataset.dot)), bulbs = [...a.lights.children] as HTMLElement[]; let id = -1, lit = -1;
    const text = (n: HTMLElement, t: string) => { if (n.textContent !== t) n.textContent = t; };
    hud.draw = (f: HudFrame) => {
      text(a.speed, String(Math.round(f.speed))); text(a.gear, f.gear ? String(f.gear) : "N"); a.rev.style.transform = `scaleX(${f.rev.toFixed(3)})`; a.rev.parentElement!.classList.toggle("hot", f.rev > 0.9); a.boost.style.transform = `scaleX(${f.boost.toFixed(3)})`; a.boost.parentElement!.classList.toggle("filling", f.charging);
      text(a.place, String(f.place)); text(a.of, `/${f.field}`); text(a.lap, f.laps ? (f.lap ? `Lap ${f.lap}/${f.laps}` : "Warm-up") : `Lap ${f.lap}`); text(a.time, clock(Math.max(0, f.time))); text(a.note, f.note); a.note.classList.toggle("hot", f.hot);
      text(a.delta, f.delta === null ? "" : `${f.delta > 0 ? "+" : "−"}${Math.abs(f.delta).toFixed(2)}`); a.delta.className = f.delta === null ? "" : f.delta > 0 ? "slow" : "fast";
      dots.forEach((c, i) => { const d = f.dots[i]; if (!d || !d.color) { c.style.display = "none"; return; } c.style.display = ""; if (i) c.style.fill = d.color; c.setAttribute("cx", (-d.x + map.ox).toFixed(1)); c.setAttribute("cy", (-d.z + map.oy).toFixed(1)); });
      if ((f.message?.id ?? 0) !== id) { id = f.message?.id ?? 0; a.box.classList.remove("show"); if (f.message) { text(a.msg, f.message.text); text(a.sub, f.message.sub ?? ""); a.box.classList.toggle("long", f.message.text.length > 9); void a.box.offsetWidth; a.box.classList.add("show"); } }
      if (f.lights !== lit) { lit = f.lights; bulbs.forEach((b, i) => b.classList.toggle("lit", i < f.lights)); a.lights.classList.toggle("show", f.lights > 0); }
      for (const t of el.querySelectorAll<HTMLElement>("[data-tag]")) { const g = f.tags.find((x) => x.id === t.dataset.tag); t.style.opacity = g ? String(g.k) : "0"; if (g) t.style.transform = `translate(${(g.x * innerWidth).toFixed(1)}px, ${(g.y * innerHeight).toFixed(1)}px) translate(-50%, -100%) scale(${(0.7 + g.k * 0.3).toFixed(3)})`; }
    };
    return () => { hud.draw = null; };
  }, [map]);
  return (<>
    <div ref={root} className={`hud ${on && !paused ? "on" : ""} ${touch ? "touch" : ""} ${cockpit ? "cockpit" : ""}`}>
      {room?.mates.filter((m) => !m.you).map((m) => <div key={m.id} className="tag" data-tag={m.id}><Avatar photo={m.photo} rider={asRider(m)} /><span>{m.name}</span></div>)}
      <div className="hud-place"><p><b data-h="place">6</b><span data-h="of">/8</span></p><p className="hud-lap" data-h="lap">Lap 1/2</p><p className="hud-note" data-h="note" /></div>
      <div className="hud-side"><p className="hud-time"><span data-h="delta" /><span data-h="time">0:00.00</span></p><svg viewBox={`0 0 ${map.w} ${map.h}`} aria-hidden="true"><path d={map.d} />{[1, 2, 3, 4, 5, 6, 7, 0].map((i) => <circle key={i} data-dot={i} r={i ? 17 : 27} className={i ? "" : "me"} />)}</svg></div>
      <div className="hud-speed"><p><b data-h="speed">0</b><span>km/h</span></p><div className="hud-rev"><i data-h="rev" /></div><div className="hud-row"><p className="hud-gear" data-h="gear">N</p><div className="hud-boost"><span>Boost</span><div><i data-h="boost" /></div></div></div></div>
      <div className="hud-lights" data-h="lights" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <i key={i} />)}</div>
      <div className="hud-msg" data-h="box" role="status"><p data-h="msg" /><p data-h="sub" /></div>
      <div className="hud-tools"><button tabIndex={on ? 0 : -1} onClick={(e) => { actions.mute(); e.currentTarget.blur(); }} aria-pressed={!muted} aria-label={muted ? "Turn sound on" : "Turn sound off"} title={`Sound ${muted ? "on" : "off"} (M)`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.6L12 18.6V5.4L7.6 9.5Z" />{muted ? <path className="line" d="m15.5 9.5 5 5m0-5-5 5" /> : <path className="line" d="M15.4 9a4.2 4.2 0 0 1 0 6m2.5-8.4a7.6 7.6 0 0 1 0 10.8" />}</svg></button><button tabIndex={on ? 0 : -1} onClick={(e) => { actions.pause(); e.currentTarget.blur(); }} aria-label="Pause" title="Pause (P)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5.5h3.4v13H7Zm6.6 0H17v13h-3.4Z" /></svg></button></div>
    </div>
    <p className={`toast ${toast ? "on" : ""}`} role="status">{toast}</p>
  </>);
}
