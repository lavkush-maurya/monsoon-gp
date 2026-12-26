"use client";
import { useEffect, useRef } from "react";
import { actions, hud, useGame, type HudFrame } from "@/game/store";
import type { Outline } from "@/game/ui/outline";

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
export default function Hud({ map }: { map: Outline }) {
  const root = useRef<HTMLDivElement>(null), phase = useGame((s) => s.phase), paused = useGame((s) => s.paused), muted = useGame((s) => s.muted), touch = useGame((s) => s.touch), cockpit = useGame((s) => s.camera) === 2 && !touch, on = phase === "lights" || phase === "racing";
  useEffect(() => {
    const el = root.current!, $ = (n: string) => el.querySelector<HTMLElement>(`[data-h="${n}"]`)!, a = { speed: $("speed"), gear: $("gear"), rev: $("rev"), boost: $("boost"), place: $("place"), lap: $("lap"), time: $("time"), msg: $("msg"), sub: $("sub"), box: $("box"), lights: $("lights") }, dots = [...el.querySelectorAll<SVGCircleElement>("circle[data-dot]")].sort((x, y) => Number(x.dataset.dot) - Number(y.dataset.dot)), bulbs = [...a.lights.children] as HTMLElement[]; let id = -1, last: Partial<HudFrame> = {};
    const text = (n: HTMLElement, t: string) => { if (n.textContent !== t) n.textContent = t; };
    hud.draw = (f) => {
      text(a.speed, String(Math.round(f.speed))); text(a.gear, f.gear ? String(f.gear) : "N"); a.rev.style.transform = `scaleX(${f.rev.toFixed(3)})`; a.rev.parentElement!.classList.toggle("hot", f.rev > 0.9); a.boost.style.transform = `scaleX(${f.boost.toFixed(3)})`; a.boost.parentElement!.classList.toggle("filling", f.charging);
      text(a.place, String(f.place)); text(a.lap, `${f.lap}/${f.laps}`); text(a.time, clock(Math.max(0, f.time)));
      f.dots.forEach((d, i) => { dots[i].setAttribute("cx", (-d.x + map.ox).toFixed(1)); dots[i].setAttribute("cy", (-d.z + map.oy).toFixed(1)); });
      if ((f.message?.id ?? 0) !== id) { id = f.message?.id ?? 0; a.box.classList.remove("show"); if (f.message) { text(a.msg, f.message.text); text(a.sub, f.message.sub ?? ""); void a.box.offsetWidth; a.box.classList.add("show"); } }
      if (f.lights !== last.lights) { bulbs.forEach((b, i) => b.classList.toggle("lit", i < f.lights)); a.lights.classList.toggle("show", f.lights > 0); } last = f;
    };
    return () => { hud.draw = null; };
  }, [map]);
  return (
    <div ref={root} className={`hud ${on && !paused ? "on" : ""} ${touch ? "touch" : ""} ${cockpit ? "cockpit" : ""}`}>
      <div className="hud-place"><p><b data-h="place">6</b><span>/8</span></p><p className="hud-lap">Lap <span data-h="lap">1/2</span></p></div>
      <div className="hud-side"><p className="hud-time" data-h="time">0:00.00</p><svg viewBox={`0 0 ${map.w} ${map.h}`} aria-hidden="true"><path d={map.d} />{[1, 2, 3, 4, 5, 6, 7, 0].map((i) => <circle key={i} data-dot={i} r={i ? 15 : 27} className={i ? "" : "me"} />)}</svg></div>
      <div className="hud-speed"><p><b data-h="speed">0</b><span>km/h</span></p><div className="hud-rev"><i data-h="rev" /></div><div className="hud-row"><p className="hud-gear" data-h="gear">N</p><div className="hud-boost"><span>Boost</span><div><i data-h="boost" /></div></div></div></div>
      <div className="hud-lights" data-h="lights" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <i key={i} />)}</div>
      <div className="hud-msg" data-h="box" role="status"><p data-h="msg" /><p data-h="sub" /></div>
      <div className="hud-tools"><button onClick={(e) => { actions.mute(); e.currentTarget.blur(); }} aria-pressed={!muted} aria-label={muted ? "Turn sound on" : "Turn sound off"} title={`Sound ${muted ? "on" : "off"} (M)`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.6L12 18.6V5.4L7.6 9.5Z" />{muted ? <path className="line" d="m15.5 9.5 5 5m0-5-5 5" /> : <path className="line" d="M15.4 9a4.2 4.2 0 0 1 0 6m2.5-8.4a7.6 7.6 0 0 1 0 10.8" />}</svg></button><button onClick={(e) => { actions.pause(); e.currentTarget.blur(); }} aria-label="Pause" title="Pause (P)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5.5h3.4v13H7Zm6.6 0H17v13h-3.4Z" /></svg></button></div>
    </div>
  );
}
