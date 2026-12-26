"use client";
import { useEffect, useState } from "react";
import { MAPS } from "@/game/maps";
import { useGame } from "@/game/store";
import type { Outlines } from "@/game/ui/outline";

const TIPS = ["Tuck in behind a rival. The thin air fills your boost.", "Brake before the bend, not in it.", "Lean hard to fill the boost. Straighten up to spend it.", "Wide in, close to the kerb, wide out.", "Puddles lie in the same places every lap. Learn them.", "The tunnel road is dry, whatever the sky does.", "The adventure bike hardly notices snow."];
/** Covers the page until the race is really ready, then fades. It comes back while another map is built. */
export default function Loader({ maps }: { maps: Outlines }) {
  const { progress, label, phase, error, setup } = useGame(), done = phase !== "loading" && phase !== "error", [gone, setGone] = useState(false), [tip, setTip] = useState(0), map = maps[setup.map], pct = Math.round(progress * 100);
  useEffect(() => { const t = setTimeout(() => setGone(done), done ? 1100 : 0); return () => clearTimeout(t); }, [done]);
  useEffect(() => { const t = setInterval(() => setTip((n) => (n + 1) % TIPS.length), 4200); return () => clearInterval(t); }, []);
  if (gone && done) return null;
  return (
    <div id="loader" className={done ? "loader out" : "loader"} role="progressbar" aria-label="Loading the race" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <p className="loader-name">MONSOON GP</p>
      <svg className="loader-map" viewBox={`0 0 ${map.w} ${map.h}`} aria-hidden="true"><path d={map.d} pathLength={1} className="lane" /><path key={setup.map} d={map.d} pathLength={1} className="done" style={{ strokeDashoffset: 1 - progress }} /></svg>
      <div className="loader-read">
        <p className="loader-where">{MAPS[setup.map].name}</p><p className="loader-pct">{pct}</p>
        {error ? (<div className="loader-error" role="alert"><p>{error}</p><button onClick={() => location.reload()}>Try again</button></div>) : <p className="loader-label">{label}</p>}
      </div>
      {!error && <p className="loader-tip">{TIPS[tip]}</p>}
    </div>
  );
}
