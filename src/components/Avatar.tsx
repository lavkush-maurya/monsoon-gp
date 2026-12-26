"use client";
import { useEffect, useState } from "react";

type Rider = { face: number; lid: string; primary: string };
/** Someone's photo, or their helmet if they have not added one. */
export default function Avatar({ photo, rider, className = "" }: { photo?: string | null; rider?: Rider; className?: string }) {
  const [pic, setPic] = useState<string | null>(null), key = rider ? `${rider.face}${rider.lid}${rider.primary}` : "";
  useEffect(() => { if (photo || !rider) return; let on = true; import("@/game/ui/portrait").then((m) => { if (on) setPic(m.helmetPic(rider)); }).catch(() => {}); return () => { on = false; };   }, [photo, key]);
  const src = photo || pic; return <span className={`avatar ${className}`} style={{ borderColor: rider?.primary }}>{src && /* a few kilobytes of data that is already here: the image optimiser has nothing to do */ // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" draggable={false} />}</span>;
}
