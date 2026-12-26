"use client";
import { useEffect, useRef } from "react";
import { useGame } from "@/game/store";

/** The canvas. Everything 3D loads from here and nowhere else. */
export default function Stage() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let stop: (() => void) | undefined, gone = false;
    import("@/game/render/engine").then((m) => m.start(ref.current!)).then((s) => { if (gone) s(); else stop = s; }).catch((e: unknown) => { console.error(e); useGame.setState({ phase: "error", error: /gpu|webgl|context|adapter/i.test(String(e)) ? "This browser could not start 3D graphics. Try the latest Chrome, Edge or Safari with hardware acceleration on." : "Part of the race did not arrive. Check your connection and try again." }); });
    return () => { gone = true; stop?.(); };
  }, []);
  return <canvas ref={ref} className="stage" aria-label="The race" />;
}
