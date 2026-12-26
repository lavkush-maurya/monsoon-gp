import { notFound } from "next/navigation";
import Lab from "./lab";
/** Model viewer used by the build loop. Not part of the public site. */
export default function Page() { if (process.env.NODE_ENV === "production") notFound(); return <Lab />; }
