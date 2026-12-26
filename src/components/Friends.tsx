"use client";
import { useEffect, useRef, useState } from "react";
import { BIKES } from "@/game/bikes";
import { asRider } from "@/game/config";
import { MAPS } from "@/game/maps";
import { modeOf } from "@/game/modes";
import { alone, doorstep, roomsAt } from "@/game/net/link";
import { cleanName } from "@/game/sim/ghost";
import { actions, toast, useGame } from "@/game/store";
import Avatar from "./Avatar";

/** Copies text. The clipboard is missing on a plain http address such as a computer on your Wi-Fi, so the old way stands behind it. */
export const copy = async (text: string, done: string) => {
  try { if (navigator.clipboard) await navigator.clipboard.writeText(text); else { const t = document.createElement("textarea"); t.value = text; t.style.cssText = "position:fixed;opacity:0"; document.body.append(t); t.select(); const ok = document.execCommand("copy"); t.remove(); if (!ok) throw new Error("refused"); } toast(done); } catch { toast("Copying is blocked here. Select the text and copy it yourself."); }
};
/** The address friends can open, looked up as soon as there is something to share. */
export const useDoor = (on: boolean) => { const [door, set] = useState(() => (typeof location === "undefined" ? "" : location.origin)); useEffect(() => { let live = on; if (on) void doorstep().then((d) => live && set(d)); return () => { live = false; }; }, [on]); return door; };
/** Racing with friends: make a room, or type the code someone sent you. */
export default function Friends() {
  const { room, profile, setup } = useGame(), [code, setCode] = useState(() => (new URLSearchParams(location.search).get("room") ?? "").toUpperCase().slice(0, 4)), [name, setName] = useState(profile.name), first = useRef<HTMLInputElement>(null), open = room?.state === "open", can = roomsAt() !== "", named = cleanName(name).trim() !== "", wait = room?.mates.filter((m) => !m.here) ?? [];
  useEffect(() => { first.current?.focus({ preventScroll: true }); }, [open]);
  const go = (f: () => void) => { actions.dress({ name: cleanName(name).trim() }); f(); }, door = useDoor(open), link = room ? `${door}${location.pathname}?room=${room.code}` : "";
  return (
    <section className="panel side" role="dialog" aria-label="Race with friends"><h2>{open ? "Your room" : "Race with friends"}</h2>
      {open ? (<>
        <div className="code"><p aria-label={`Room code ${room.code.split("").join(" ")}`}>{room.code}</p><div><button className="plain" onClick={() => void copy(link, alone(door) ? "Link copied. It only opens on this computer." : door !== location.origin ? "Link copied. It works for friends on your Wi-Fi." : "Link copied. Send it to your friends.")}>Copy the link</button><button className="plain" onClick={() => void copy(room.code, "Code copied")}>Copy the code</button></div></div>
        {door !== location.origin && <p className="fine">On your Wi-Fi, friends open <b>{door.slice(7)}</b> and type the code.</p>}
        <ul className="mates">{room.mates.map((m) => (<li key={m.id}><Avatar photo={m.photo} rider={asRider(m)} /><span className="who">{m.name}{m.you && <em>You</em>}{m.host && <em>Host</em>}</span><span className="t">{m.here ? BIKES[m.bike].name : "Loading the map"}</span></li>))}</ul>
        <p className="fine">{MAPS[setup.map].name}, {modeOf(setup.mode).name.toLowerCase()}. {room.racing ? "They are racing now. You join the next one." : room.host ? "You pick the track, the weather and the mode on the start screen. Rivals fill the empty places." : "The host picks the track, the weather and the mode. You pick your bike."}</p>
        <div className="stack">{room.host ? <button className="go" disabled={wait.length > 0} onClick={() => actions.go()}>{wait.length ? "Waiting for riders" : "Start the race"}</button> : <button className="go" onClick={() => actions.panel(null)}>Pick your bike</button>}{room.host && <button onClick={() => actions.panel(null)}>Change track, weather or mode</button>}<button onClick={() => actions.leave()}>Leave the room</button></div>
      </>) : (<>
        {can ? (<>
          <div className="fields"><label>Your name<input ref={first} value={name} maxLength={14} spellCheck={false} placeholder="Your name" onChange={(e) => setName(cleanName(e.target.value))} /></label></div>
          <div className="stack"><button className="go" disabled={!named || room?.state === "joining"} onClick={() => go(() => actions.host())}>Make a room</button></div>
          <form className="fields join" onSubmit={(e) => { e.preventDefault(); if (named && code.length === 4) go(() => actions.join(code)); }}><label>Or enter a code<input className="codebox" value={code} maxLength={4} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABCD" onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} /></label><button className="plain" disabled={!named || code.length !== 4 || room?.state === "joining"}>Join</button></form>
          <p className="fine" role="status">{room?.state === "joining" ? "Opening the room" : (room?.note ?? "Everyone opens this page and types the same four letters. Up to eight riders.")}</p>
        </>) : <p className="fine wide">Rooms are not switched on in this copy of the game. They work in the version on your own computer, and online once it is deployed.</p>}
        <div className="stack"><button onClick={() => actions.panel(null)}>Back</button></div>
      </>)}
    </section>
  );
}
