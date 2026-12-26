"use client";
import dynamic from "next/dynamic";
import type { Outlines } from "@/game/ui/outline";
import Hud from "./Hud";
import Loader from "./Loader";
import Panels from "./Panels";
import Start from "./Start";

const Stage = dynamic(() => import("./Stage"), { ssr: false });
export default function Game({ maps }: { maps: Outlines }) {
  return (<><Stage /><Hud maps={maps} /><Start maps={maps} /><Panels /><Loader maps={maps} /></>);
}
