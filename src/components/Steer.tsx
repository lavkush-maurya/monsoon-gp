"use client";
import { useEffect, useRef, useState } from "react";
import { ACTS, assign, freshKeys, keyName, type Act, type Steering } from "@/game/pads";
import { actions, toast, useGame } from "@/game/store";

const SHOW: { id: Steering["show"]; name: string; about: string }[] = [{ id: "auto", name: "Automatic", about: "The buttons appear when you touch the screen, and leave when you use the keys." }, { id: "on", name: "Always", about: "The buttons stay on the screen. Keys work at the same time." }, { id: "off", name: "Never", about: "Keys or a gamepad only." }];
/** Keys and on-screen buttons, set up the way you like them. */
export default function Steer() {
  const { steering } = useGame(), [wait, setWait] = useState<Act | null>(null), first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus({ preventScroll: true }); }, []);
  // The next key pressed belongs to the action that is waiting, so it must not reach the game
  useEffect(() => { if (!wait) return; const f = (e: KeyboardEvent) => { e.preventDefault(); e.stopImmediatePropagation(); if (e.code !== "Escape") { const keys = assign(useGame.getState().steering.keys, wait, e.code); if (!keys) { toast("That key is used by the browser or the menus. Pick another."); return; } actions.steer({ keys }); } setWait(null); }; addEventListener("keydown", f, true); return () => removeEventListener("keydown", f, true); }, [wait]);
  return (
    <section className="panel side" role="dialog" aria-label="Controls"><h2>Controls</h2>
      <fieldset><legend>Buttons on the screen</legend><div className="pickone">{SHOW.map((s, i) => <button key={s.id} ref={i ? undefined : first} className={steering.show === s.id ? "on" : ""} aria-pressed={steering.show === s.id} onClick={() => actions.steer({ show: s.id })}>{s.name}</button>)}</div><p className="fine">{SHOW.find((s) => s.id === steering.show)!.about}</p><button className="plain" onClick={() => actions.panel("pads")}>Move and resize the buttons</button></fieldset>
      <fieldset><legend>Keys</legend><ul className="binds">{ACTS.map((a) => (<li key={a.id}><span>{a.name}</span><button className={wait === a.id ? "on" : ""} aria-label={`${a.name}: ${steering.keys[a.id].map(keyName).join(" or ")}. Change`} onClick={(e) => { e.currentTarget.blur(); setWait(a.id); }}>{wait === a.id ? <em>Press a key</em> : steering.keys[a.id].map((k) => <kbd key={k}>{keyName(k)}</kbd>)}</button></li>))}</ul><button className="plain" onClick={() => { setWait(null); actions.steer({ keys: freshKeys() }); }}>Put the keys back</button><p className="fine">A gamepad works too: lean with the stick, go and brake with the triggers, boost with A.</p></fieldset>
      <button className="go" onClick={() => actions.panel(null)}>Done</button>
    </section>
  );
}
