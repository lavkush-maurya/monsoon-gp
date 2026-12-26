"use client";
import { useEffect, useRef } from "react";
export default function Lab() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { import("@/game/render/lab").then((m) => m.lab(ref.current!)); }, []);
  return <canvas ref={ref} style={{ width: "100vw", height: "100vh", display: "block" }} />;
}
