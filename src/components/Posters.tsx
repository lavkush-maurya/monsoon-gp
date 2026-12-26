"use client";
import { useEffect, useRef, useState } from "react";
import { claim, putUp, refresh, rewrite, takeDown, useWall } from "@/game/net/wall";
import { cleanText, LINE, LOOKS, NAME, WHY, type Poster } from "@/game/posters";
import { actions, toast } from "@/game/store";
import { paintPoster } from "@/game/ui/poster";

type Words = Pick<Poster, "name" | "line" | "look">;
/** One poster, drawn by the same code that paints the boards beside the road. */
function Sheet({ p, w }: { p: Words; w: number }) {
  const ref = useRef<HTMLCanvasElement>(null), { name, line, look } = p;
  useEffect(() => { const c = ref.current, x = c?.getContext("2d"), k = Math.min(2, devicePixelRatio || 1); if (!c || !x) return; c.width = Math.round(w * k); c.height = Math.round((w * k) / 2); paintPoster(x, 0, 0, c.height, { name, line, look }, getComputedStyle(document.body).fontFamily); }, [name, line, look, w]);
  return <canvas ref={ref} className="sheet" role="img" aria-label={line ? `${name}. ${line}` : name} />;
}
const empty: Words = { name: "", line: "", look: 0 };
/** Put the name of your business on the boards beside the track. What you type shows at once on the big board behind this page. */
export default function Posters() {
  const { state, list, keys, boss } = useWall(), mine = list.filter((p) => keys[p.id]), rest = list.filter((p) => !keys[p.id]), [edit, setEdit] = useState<string | null>(() => (mine.length ? null : "new")), [p, setP] = useState<Words>(empty), [yes, setYes] = useState(false), [why, setWhy] = useState(""), [busy, setBusy] = useState(false), [key, setKey] = useState<string | null>(null), first = useRef<HTMLInputElement>(null), form = edit !== null, set = (q: Partial<Words>) => { setWhy(""); setP((o) => ({ ...o, ...q })); };
  useEffect(() => { void refresh(); return () => useWall.setState({ draft: null }); }, []); useEffect(() => { useWall.setState({ draft: form ? { ...p, name: p.name.trim(), line: p.line.trim() } : null }); }, [form, p]); useEffect(() => { if (form) first.current?.focus({ preventScroll: true }); }, [form]);
  const begin = (q: Poster | null) => { setWhy(""); setYes(!!q); setP(q ? { name: q.name, line: q.line, look: q.look } : empty); setEdit(q ? q.id : "new"); };
  const send = async () => { if (busy) return; if (p.name.trim().length < 2) { setWhy(WHY.short); first.current?.focus(); return; } if (!yes) { setWhy("Tick the box first: a poster needs the business owner's yes."); return; } setBusy(true); const q = { name: p.name.trim(), line: p.line.trim(), look: p.look }, no = edit === "new" ? await putUp(q) : await rewrite(edit!, q); setBusy(false); if (no) { setWhy(WHY[no] ?? WHY.net); return; } toast(edit === "new" ? "Your poster is up. Everyone who plays sees it beside the track." : "Your poster has changed.", 4500); setEdit(null); };
  const down = async (q: Poster) => { setBusy(true); const no = await takeDown(q.id); setBusy(false); toast(no ? (WHY[no] ?? WHY.net) : `${q.name} is down.`); };
  return (
    <section className="panel side posters" role="dialog" aria-label="Business posters"><h2>Your business on the track</h2>
      {state === "off" ? <p className="fine wide">Posters are not switched on in this copy of the game. They work in the version on your own computer, and online once it is deployed.</p> : (<>
        {form ? (
          <form onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <div className="big"><Sheet p={{ ...p, name: p.name || "Your business" }} w={520} /></div>
            <div className="fields"><label>Business name<input ref={first} value={p.name} maxLength={NAME} autoComplete="organization" spellCheck={false} placeholder="Krishna Sarees" onChange={(e) => set({ name: cleanText(e.target.value, NAME) })} /></label></div>
            <div className="fields"><label>What you do, or where you are<input value={p.line} maxLength={LINE} autoComplete="off" spellCheck={false} placeholder="Ring Road, Surat" onChange={(e) => set({ line: cleanText(e.target.value, LINE) })} /></label></div>
            <fieldset><legend>Style</legend><div className="looks">{LOOKS.map((l, i) => (<button type="button" key={l.name} className={i === p.look ? "on" : ""} aria-pressed={i === p.look} title={l.name} aria-label={l.name} onClick={() => set({ look: i })}><Sheet p={{ name: p.name || "Your business", line: "", look: i }} w={116} /></button>))}</div></fieldset>
            <label className="tick"><input type="checkbox" checked={yes} onChange={(e) => { setWhy(""); setYes(e.target.checked); }} /><span>This is my business, or I may use its name</span></label>
            <p className="why" role="alert">{why}</p>
            <div className="pair"><button className="go" disabled={busy}>{busy ? "One moment" : edit === "new" ? "Put it up" : "Save the changes"}</button>{mine.length > 0 && <button type="button" className="plain" onClick={() => setEdit(null)}>Cancel</button>}</div>
          </form>
        ) : (<>
          <ul className="wall mine">{mine.map((q) => (<li key={q.id}><Sheet p={q} w={236} /><span><button className="plain" onClick={() => begin(q)}>Change</button><button className="plain" disabled={busy} onClick={() => void down(q)}>Take down</button></span></li>))}</ul>
          <p className="fine">{mine.length > 1 ? "Your posters are" : "Your poster is"} on the boards of all five tracks, for everyone who plays.</p>
          <div className="stack"><button className="go" onClick={() => actions.panel(null)}>Done</button>{mine.length < 3 && <button onClick={() => begin(null)}>Add another business</button>}</div>
        </>)}
        {state === "away" && <p className="fine">The poster server does not answer at the moment. These are the posters from your last visit.</p>}
        {rest.length > 0 && <fieldset><legend>On the boards now: {list.length}</legend><ul className="wall">{rest.slice(0, 60).map((q) => (<li key={q.id}><Sheet p={q} w={148} />{boss && <button className="plain" disabled={busy} onClick={() => void down(q)} aria-label={`Take down ${q.name}`}>Take down</button>}</li>))}</ul></fieldset>}
        {!boss && state === "open" && (key === null ? <button className="plain quiet" onClick={() => setKey("")}>I run this site</button> : <form className="fields join" onSubmit={(e) => { e.preventDefault(); void claim(key).then((ok) => { toast(ok ? "Welcome. You can take down any poster now." : "That is not the owner's key."); if (ok) setKey(null); }); }}><label>Owner&apos;s key<input type="password" value={key} autoComplete="off" onChange={(e) => setKey(e.target.value.slice(0, 80))} /></label><button className="plain" disabled={!key}>Open</button></form>)}
      </>)}
      <div className="stack back"><button onClick={() => actions.panel(null)}>Back</button></div>
    </section>
  );
}
