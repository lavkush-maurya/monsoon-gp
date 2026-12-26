"use client";
import { useEffect, useRef, useState } from "react";
import { asRider, COATS } from "@/game/config";
import { cleanName } from "@/game/sim/ghost";
import { actions, useGame } from "@/game/store";
import Avatar from "./Avatar";

const FACES = 24;
/** Who you are on the grid. Every change shows on the rider behind this panel at once. */
export default function Rider() {
  const { profile, panel } = useGame(), [name, setName] = useState(profile.name), [no, setNo] = useState(String(profile.no)), [bad, setBad] = useState(""), pick = useRef<HTMLInputElement>(null), first = useRef<HTMLInputElement>(null);
  useEffect(() => { if (panel === "rider") first.current?.focus({ preventScroll: true }); }, [panel]);
  const photo = async (f?: File) => { if (!f) return; setBad(""); try { if (f.size > 25e6) throw new Error("big"); const { shrinkPhoto } = await import("@/game/ui/portrait"); actions.dress({ photo: await shrinkPhoto(f) }); } catch { setBad("That picture could not be opened. Try a JPG or PNG."); } };
  const save = () => { actions.dress({ name: cleanName(name).trim() }); };
  return (
    <section className="panel side" role="dialog" aria-label="Your rider"><h2>Your rider</h2>
      <div className="me"><button className="photo" onClick={() => pick.current?.click()} aria-label={profile.photo ? "Change your photo" : "Add your photo"}><Avatar photo={profile.photo} rider={asRider(profile)} className="big" /></button>
        <div><button className="plain" onClick={() => pick.current?.click()}>{profile.photo ? "Change photo" : "Add your photo"}</button>{profile.photo && <button className="plain" onClick={() => actions.dress({ photo: null })}>Remove photo</button>}<p className="fine">{bad || "It stays on this device. Only people in your room see it."}</p></div><input ref={pick} type="file" accept="image/*" hidden onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ""; }} /></div>
      <div className="fields"><label>Name<input ref={first} value={name} maxLength={14} autoComplete="nickname" spellCheck={false} placeholder="Your name" onChange={(e) => { const v = cleanName(e.target.value); setName(v); actions.dress({ name: v.trim() }); }} onKeyDown={(e) => { if (e.key === "Enter") { save(); actions.panel(null); } }} /></label>
        <label className="num">Number<input value={no} inputMode="numeric" maxLength={2} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setNo(v); const n = Number(v); if (n >= 1 && n <= 99) actions.dress({ no: n }); }} onBlur={() => setNo(String(useGame.getState().profile.no))} /></label></div>
      <fieldset><legend>Colours</legend><div className="coats">{COATS.map((c, i) => (<button key={c.name} className={i === profile.coat ? "on" : ""} aria-pressed={i === profile.coat} aria-label={c.name} title={c.name} style={{ background: `linear-gradient(135deg, ${c.primary} 0 58%, ${c.pale} 58% 76%, ${c.dark} 76%)` }} onClick={() => actions.dress({ coat: i })} />))}</div></fieldset>
      <fieldset><legend>Face</legend><div className="pickface"><button className="step" aria-label="Previous face" onClick={() => actions.dress({ face: (profile.face + FACES - 1) % FACES })}>‹</button><span>{profile.face + 1} of {FACES}</span><button className="step" aria-label="Next face" onClick={() => actions.dress({ face: (profile.face + 1) % FACES })}>›</button></div></fieldset>
      <button className="go" onClick={() => { save(); actions.panel(null); }}>Done</button>
    </section>
  );
}
