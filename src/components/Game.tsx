"use client";
import dynamic from "next/dynamic";
import type { Outline } from "@/game/ui/outline";
import Hud from "./Hud";
import Loader from "./Loader";
import Panels from "./Panels";

const Stage = dynamic(() => import("./Stage"), { ssr: false });
export default function Game({ map }: { map: Outline }) {
  return (<><Stage /><Hud map={map} /><Panels /><Loader map={map} /></>);
}
