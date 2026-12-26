"use client";
import { useEffect, useState } from "react";
import { useGame } from "@/game/store";
import type { Outline } from "@/game/ui/outline";

const TIPS = ["Tuck in behind a rival. The thin air fills your boost.", "Brake before the bend, not in it.", "Lean hard to fill the boost. Straighten up to spend it.", "Wide in, close to the kerb, wide out.", "The tunnel road is dry. Use it."];
/** Covers the page until the race is really ready, then fades and is removed. */
export default function Loader({ map }: { map: Outline }) {
  const { progress, label, phase, error } = useGame(), done = phase !== "loading" && phase !== "error", [gone, setGone] = useState(false), [tip, setTip] = useState(0);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setGone(true), 1100); return () => clearTimeout(t); }, [done]);
  useEffect(() => { const t = setInterval(() => setTip((n) => (n + 1) % TIPS.length), 4200); return () => clearInterval(t); }, []);
  if (gone) return null; const pct = Math.round(progress * 100);
  return (
    <div id="loader" className={done ? "loader out" : "loader"} role="progressbar" aria-label="Loading the race" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <p className="loader-name">MONSOON GP</p>
      <svg className="loader-map" viewBox={`0 0 ${map.w} ${map.h}`} aria-hidden="true"><path d={map.d} pathLength={1} className="lane" /><path d={map.d} pathLength={1} className="done" style={{ strokeDashoffset: 1 - progress }} /></svg>
      <div className="loader-read">
        <p className="loader-pct">{pct}</p>
        {error ? (<div className="loader-error" role="alert"><p>{error}</p><button onClick={() => location.reload()}>Try again</button></div>) : <p className="loader-label">{label}</p>}
      </div>
      {!error && <p className="loader-tip">{TIPS[tip]}</p>}
    </div>
  );
}
