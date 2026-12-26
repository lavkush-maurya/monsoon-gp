"use client";
import { useEffect } from "react";
import Hud from "@/components/Hud";
import Loader from "@/components/Loader";
import Panels from "@/components/Panels";
import Start from "@/components/Start";
import { useWall } from "@/game/net/wall";
import { actions, hud, useGame } from "@/game/store";
import type { Outlines } from "@/game/ui/outline";
import * as posters from "@/game/ui/poster";
export default function Ui({ maps }: { maps: Outlines }) {
  useEffect(() => { const G = useGame; actions.panel = (panel) => G.setState({ panel }); actions.pick = (p) => G.setState({ setup: { ...G.getState().setup, ...p } }); actions.dress = (p) => G.setState({ profile: { ...G.getState().profile, ...p } }); actions.steer = (p) => G.setState({ steering: { ...G.getState().steering, ...p } }); G.setState({ phase: "ready" }); (window as unknown as { __ui: unknown }).__ui = { G, hud, actions, posters, wall: useWall }; }, []);
  return (<><div style={{ position: "fixed", inset: 0, background: "linear-gradient(180deg, #22364f, #8f4a3c 55%, #20242c 56%)" }} /><Hud maps={maps} /><Start maps={maps} /><Panels /><Loader maps={maps} /></>);
}
