"use client";
import { useEffect, useRef } from "react";
import { touchControls } from "@/game/controls";
import { actions, useGame } from "@/game/store";

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`, ORD = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];
const Key = ({ k, children }: { k: string[]; children: string }) => (<li>{k.map((x) => <kbd key={x}>{x}</kbd>)}<span>{children}</span></li>);
const VIEW = ["Chase", "Close", "Helmet"];

/** What shows on top of the race: how to ride, pause, the result, and touch controls. */
export default function Panels() {
  const { phase, paused, muted, camera, results, best, touch } = useGame(), me = results.find((r) => r.you), first = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (paused || (phase === "finished" && results.length)) first.current?.focus({ preventScroll: true }); }, [paused, phase, results.length]);
  return (
    <>
      <section className={`start ${phase === "ready" ? "show" : ""}`} aria-hidden={phase !== "ready"}>
        <p className="start-name">MONSOON GP</p><p className="start-line">Two laps. Seven rivals. The last of the light.</p>
        {touch ? <button className="go" onClick={() => actions.go()} tabIndex={phase === "ready" ? 0 : -1}>Race</button> : <button className="start-go" onClick={() => actions.go()} tabIndex={phase === "ready" ? 0 : -1}>Press <kbd>↑</kbd> to race</button>}
        {!touch && <ul className="keys"><Key k={["↑", "↓"]}>Throttle and brake</Key><Key k={["←", "→"]}>Lean</Key><Key k={["Space"]}>Boost</Key><Key k={["C"]}>Camera</Key><Key k={["P"]}>Pause</Key><Key k={["M"]}>Sound</Key></ul>}
      </section>
      {paused && (<section className="panel" role="dialog" aria-modal="true" aria-label="Paused"><h2>Paused</h2><div className="stack"><button ref={first} className="go" onClick={() => actions.pause(false)}>Resume</button><button onClick={() => actions.restart()}>Restart the race <kbd>R</kbd></button><button onClick={() => actions.view()}>Camera: {VIEW[camera]} <kbd>C</kbd></button><button onClick={() => actions.mute()}>Sound: {muted ? "off" : "on"} <kbd>M</kbd></button></div></section>)}
      {phase === "finished" && me && (
        <section className="panel result" role="dialog" aria-modal="true" aria-label="Result"><h2>{me.place === 1 ? "You won" : `You finished ${ORD[me.place]}`}</h2><p className="best">{best ? `Best lap ${clock(best)}` : ""}</p>
          <ol>{results.map((r) => (<li key={r.no} className={r.you ? "you" : ""}><span className="n">{r.place}</span><i style={{ background: r.color }} /><span className="who">{r.name}</span><span className="t">{r.time === null ? "Still racing" : r.place === 1 ? clock(r.time) : `+${(r.gap ?? 0).toFixed(2)}`}</span></li>))}</ol>
          <button ref={first} className="go" onClick={() => actions.restart()}>Race again <kbd>R</kbd></button></section>
      )}
      {touch && phase !== "loading" && phase !== "ready" && !paused && phase !== "finished" && (<div className="pads">{([["left", "Lean left", "‹"], ["right", "Lean right", "›"], ["boost", "Boost", "Boost"], ["down", "Brake", "Brake"], ["up", "Throttle", "Go"]] as const).map(([k, label, t]) => { const set = (v: boolean) => { if (touchControls.current) touchControls.current.touch[k] = v; }; return (<button key={k} className={`pad ${k}`} aria-label={label} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); set(true); }} onPointerUp={() => set(false)} onPointerCancel={() => set(false)} onContextMenu={(e) => e.preventDefault()}>{t}</button>); })}</div>)}
    </>
  );
}
