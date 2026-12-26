import { notFound } from "next/navigation";
import { outlines } from "@/game/ui/outline";
import Ui from "./ui";
/** The interface on its own, for checking every screen at every size. Not part of the public site. */
export default function Page() { if (process.env.NODE_ENV === "production") notFound(); return <Ui maps={outlines()} />; }
