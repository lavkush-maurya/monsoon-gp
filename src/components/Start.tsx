"use client";
import type { ReactNode } from "react";
import { BIKE_IDS, BIKES } from "@/game/bikes";
import { asRider } from "@/game/config";
import { MAP_IDS, MAPS } from "@/game/maps";
import { MODES, modeOf } from "@/game/modes";
import { useWall } from "@/game/net/wall";
import { keyName } from "@/game/pads";
import { actions, useGame, type Setup } from "@/game/store";
import type { Outlines } from "@/game/ui/outline";
import { WEATHERS } from "@/game/weather";
import Avatar from "./Avatar";

const Key = ({ k, children }: { k: string[]; children: string }) => (<li>{k.map((x) => <kbd key={x}>{x}</kbd>)}<span>{children}</span></li>), next = <T,>(list: readonly T[], now: T, d: number) => list[(list.indexOf(now) + d + list.length) % list.length];

/** Your poster's name if you have one, and how many are up. */
const useNote = () => { const { list, keys } = useWall(), own = list.find((p) => keys[p.id]); return { own: own?.name ?? "", up: list.length }; };
/** The start screen: what to race, on what, against whom. Arrow keys, a mouse or a thumb all work the same way. */
export default function Start({ maps }: { maps: Outlines }) {
  const { phase, setup, profile, row, touch, room, panel, steering: { keys } } = useGame(), note = useNote(), on = phase === "ready" && !panel, map = MAPS[setup.map], wx = WEATHERS.find((w) => w.id === setup.weather)!, bike = BIKES[setup.bike], mode = modeOf(setup.mode), o = maps[setup.map], tab = on ? 0 : -1, me = asRider(profile), guest = room?.state === "open" && !room.host, wait = room?.state === "open" ? room.mates.filter((m) => !m.here) : [];
  const rows: { name: string; value: string; about: ReactNode; go: (d: number) => Partial<Setup> }[] = [
    { name: "Track", value: map.name, about: map.about, go: (d) => ({ map: next(MAP_IDS, setup.map, d) }) }, { name: "Weather", value: wx.name, about: wx.about, go: (d) => ({ weather: next(WEATHERS.map((w) => w.id), setup.weather, d) }) },
    { name: "Bike", value: bike.name, about: <>{bike.maker}. {bike.about}<span className="bars">{(["Speed", "Turning", "Loose roads"] as const).map((n, i) => <span key={n}><b>{n}</b><i style={{ "--k": bike.show[i] } as React.CSSProperties} /></span>)}</span></>, go: (d) => ({ bike: next(BIKE_IDS, setup.bike, d) }) }, { name: "Mode", value: mode.name, about: mode.about, go: (d) => ({ mode: next(MODES.map((m) => m.id), setup.mode, d) }) },
  ];
  return (
    <section className={`start ${on ? "show" : ""}`} aria-hidden={!on}>
      <p className="start-name">MONSOON GP</p>
      <div className="rows">
        {rows.map((r, i) => (<div key={r.name} className={`row ${row === i ? "on" : ""}`} onPointerEnter={() => useGame.setState({ row: i })}><span className="row-name">{r.name}</span><button className="step" tabIndex={tab} aria-label={`${r.name}: previous`} onClick={(e) => { actions.pick(r.go(-1)); e.currentTarget.blur(); }}>‹</button><span className="row-value" aria-live={row === i ? "polite" : "off"}>{r.value}</span><button className="step" tabIndex={tab} aria-label={`${r.name}: next`} onClick={(e) => { actions.pick(r.go(1)); e.currentTarget.blur(); }}>›</button><span className="row-about">{r.about}</span></div>))}
        <div className={`row ${row === 4 ? "on" : ""}`} onPointerEnter={() => useGame.setState({ row: 4 })}><span className="row-name">Rider</span><button className="row-open" tabIndex={tab} onClick={() => actions.panel("rider")}><Avatar photo={profile.photo} rider={me} /><span>{profile.name || "Add your name"}</span><em>#{profile.no}</em></button><span className="row-about">Change your name, photo, number, colours and face</span></div>
        <div className={`row ${row === 5 ? "on" : ""}`} onPointerEnter={() => useGame.setState({ row: 5 })}><span className="row-name">Friends</span><button className="row-open" tabIndex={tab} onClick={() => actions.panel("friends")}>{room?.state === "open" ? <><span className="code-small">{room.code}</span><span className="faces">{room.mates.map((m) => <Avatar key={m.id} photo={m.photo} rider={asRider(m)} />)}</span></> : <span>Make a room or enter a code</span>}</button><span className="row-about">{room?.state === "open" ? "Open the room to see who is in" : "Up to eight riders, each on their own screen"}</span></div>
        <div className={`row ${row === 6 ? "on" : ""}`} onPointerEnter={() => useGame.setState({ row: 6 })}><span className="row-name">Posters</span><button className="row-open" tabIndex={tab} onClick={() => actions.panel("posters")}><span>{note.own || "Put your business on the track"}</span></button><span className="row-about">{note.up > 1 ? `${note.up} businesses are on the boards now` : "Its name on the boards beside the road, for everyone who plays"}</span></div>
        <div className={`row ${row === 7 ? "on" : ""}`} onPointerEnter={() => useGame.setState({ row: 7 })}><span className="row-name">Controls</span><button className="row-open" tabIndex={tab} onClick={() => actions.panel("controls")}><span>Keys and buttons</span></button><span className="row-about">Pick your own keys, or move and resize the buttons on the screen</span></div>
      </div>
      <div className="start-foot"><button className="go" tabIndex={tab} onClick={() => actions.go()} disabled={guest}>{guest ? "Waiting for the host" : wait.length ? "Waiting for riders" : "Race"}{!touch && !guest && !wait.length && <kbd>Enter</kbd>}</button>
        {!touch && <ul className="keys"><Key k={[keyName(keys.up[0]), keyName(keys.down[0])]}>Throttle and brake</Key><Key k={[keyName(keys.left[0]), keyName(keys.right[0])]}>Lean</Key><Key k={[keyName(keys.boost[0])]}>Boost</Key><Key k={[keyName(keys.view[0])]}>Camera</Key><Key k={[keyName(keys.mute[0])]}>Sound</Key></ul>}</div>
      <figure className="start-map" aria-hidden="true"><svg viewBox={`0 0 ${o.w} ${o.h}`}><path d={o.d} /></svg><figcaption>{o.km} km</figcaption></figure>
    </section>
  );
}
