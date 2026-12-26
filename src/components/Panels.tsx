"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef } from "react";
import { TEAMS } from "@/game/modes";
import { alone } from "@/game/net/link";
import { actions, useGame } from "@/game/store";
import Avatar from "./Avatar";
import Friends, { copy, useDoor } from "./Friends";
import Pads from "./Pads";
import Rider from "./Rider";
import Steer from "./Steer";

const Posters = dynamic(() => import("./Posters"), { ssr: false });

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`, ORD = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"], VIEW = ["Chase", "Close", "Helmet"];
/** What shows on top of the race: your rider, your room, pause, the result, and touch controls. */
export default function Panels() {
  const { phase, paused, muted, camera, results, best, touch, panel, room, setup, score, mine, ghost } = useGame(), me = results.find((r) => r.you), first = useRef<HTMLButtonElement>(null), online = room?.state === "open", guest = online && !room.host, mode = setup.mode, done = phase === "finished" && !!me && !panel, share = done && !!mine && process.env.NEXT_PUBLIC_ROOMS_URL !== "off", door = useDoor(share && online);
  useEffect(() => { if (paused || (phase === "finished" && results.length)) first.current?.focus({ preventScroll: true }); }, [paused, phase, results.length]);
  const won = score && me ? score[me.team ?? 0] >= score[1 - (me.team ?? 0)] : false, title = !me ? "" : mode === "teams" && score ? (won ? "Your team won" : "Your team lost") : mode === "bestlap" ? (best ? clock(best) : "No lap finished") : me.place === 1 ? (mode === "knockout" ? "Last one standing" : "You won") : `You finished ${ORD[me.place]}`;
  const sub = mode === "teams" && score ? `${TEAMS[0].name} ${score[0]}, ${TEAMS[1].name} ${score[1]}` : mode === "bestlap" ? (best && ghost ? (best < ghost.time ? `${(ghost.time - best).toFixed(2)} seconds faster than ${ghost.name}` : `${(best - ghost.time).toFixed(2)} seconds behind ${ghost.name}`) : `${ORD[me?.place ?? 0]} fastest of ${results.length}`) : best ? `Best lap ${clock(best)}` : "";
  return (
    <>
      {panel === "rider" && phase === "ready" && <Rider />}{panel === "friends" && phase === "ready" && <Friends />}{panel === "posters" && phase === "ready" && <Posters />}
      {paused && !panel && (<section className="panel" role="dialog" aria-modal="true" aria-label="Paused"><h2>{online ? "Still racing" : "Paused"}</h2>{online && <p className="best">Your friends ride on while this is open.</p>}<div className="stack"><button ref={first} className="go" onClick={() => actions.pause(false)}>Resume</button>{!online && <button onClick={() => actions.restart()}>Restart the race <kbd>R</kbd></button>}<button onClick={() => { useGame.setState({ paused: false }); actions.menu(); }}>Change track or bike</button><button onClick={() => actions.view()}>Camera: {VIEW[camera]} <kbd>C</kbd></button><button onClick={() => actions.mute()}>Sound: {muted ? "off" : "on"} <kbd>M</kbd></button><button onClick={() => actions.panel("controls")}>Controls: keys and buttons</button></div></section>)}
      {done && (
        <section className="panel result" role="dialog" aria-modal="true" aria-label="Result"><h2>{title}</h2><p className="best">{sub}</p>
          <ol>{results.map((r) => (<li key={r.id} className={r.you ? "you" : ""}><span className="n">{r.place}</span><Avatar photo={r.photo} rider={{ face: r.face, lid: r.lid, primary: r.color }} /><span className="who">{r.name}</span><span className="t">{r.note ?? (r.time === null ? "Still racing" : r.place === 1 ? clock(r.time) : `+${(r.gap ?? 0).toFixed(2)}`)}{mode === "teams" && <em>{r.points}</em>}</span></li>))}</ol>
          <div className="stack"><button ref={first} className="go" onClick={() => actions.restart()}>{guest ? "Back to the room" : "Race again"} {!touch && <kbd>Enter</kbd>}</button>{share && <button onClick={() => { const l = actions.ghostLink(door); if (l) void copy(l, alone(door) ? "Link copied. It only opens on this computer until the game is online." : "Link copied. Whoever opens it races against this lap."); }}>Copy a link to your best lap</button>}{!guest && <button onClick={() => actions.menu()}>Change track, bike or mode {!touch && <kbd>Esc</kbd>}</button>}</div></section>
      )}
      {panel === "controls" && <Steer />}<Pads />
    </>
  );
}
