import { create } from "zustand";
import { cleanList, type Poster } from "../posters";
import { saved } from "../saved";
import { roomsAt } from "./link";

/** The posters as this page knows them. `keys` prove which ones are yours: this browser got a key for each poster you put up. */
type WallState = { /** off: this copy of the game has no poster wall. away: the server does not answer. */ state: "off" | "wait" | "open" | "away"; list: Poster[]; keys: Record<string, string>; /** The owner's key, and whether the server believes it. */ owner: string; boss: boolean; /** What you are typing now, shown on the board by the start line. */ draft: Words | null };
type Words = { name: string; line: string; look: number }; export const useWall = create<WallState>(() => ({ state: "off", list: [], keys: {}, owner: "", boss: false, draft: null }));
type Ask = ({ do: "add" } & Words) | ({ do: "change"; id: string } & Words) | { do: "drop"; id: string } | { do: "boss" };
type Answer = { ok?: boolean; why?: string; poster?: unknown; key?: unknown };
/** Where posters are kept. `list` returns null if nothing changed since last time. */
type Port = { list(): Promise<Poster[] | null>; ask(m: Ask & { key?: string; owner?: string }): Promise<Answer> };

/** The room server keeps the posters: this computer in development, Cloudflare online. */
function server(base: string): Port {
  let etag = ""; const late = () => AbortSignal.timeout(8000);
  return {
    async list() { const r = await fetch(base, { headers: etag ? { "if-none-match": etag } : {}, signal: late(), cache: "no-store" }); if (r.status === 304) return null; if (!r.ok) throw new Error(String(r.status)); etag = r.headers.get("etag") ?? ""; return cleanList(((await r.json()) as { list?: unknown }).list); },
    async ask(m) { const r = await fetch(base, { method: "POST", body: JSON.stringify(m), signal: late() }); if (!r.ok) throw new Error(String(r.status)); etag = ""; return (await r.json()) as Answer; },
  };
}
/** The copy of the game on claude.ai has a small database of its own, shared by everyone who can open that page. */
type Doc = { id: string; data(): unknown }; type Db = { collection(p: string): { get(): Promise<{ docs: Doc[] }> }; doc(p: string): { set(v: unknown): Promise<unknown>; delete(): Promise<unknown> } };
async function page(): Promise<Port | null> {
  const claude = (window as unknown as { claude?: { use?(n: string): Promise<unknown> } }).claude, db = claude?.use ? ((await claude.use("db").catch(() => null)) as Db | null) : null; if (!db) return null; let was = "";
  const all = async () => cleanList((await db.collection("posters").get()).docs.map((d) => ({ ...(d.data() as object), id: d.id }))).sort((a, b) => b.at - a.at);
  const locked = (e: unknown) => { if ((e as { code?: string })?.code === "invalid_argument") return { why: "locked" }; throw e; };
  return {
    async list() { const l = await all(), now = JSON.stringify(l); if (now === was) return null; was = now; return l; },
    async ask(m) {
      if (m.do === "boss") return { ok: true }; if (m.do === "drop") return db.doc(`posters/${m.id}`).delete().then(() => ({ ok: true }), locked);
      const { bare, check } = await import("../../../rooms/wall.mjs"), p = check(m, true); if ("why" in p) return { why: p.why }; const list = await all(); if (list.some((o) => bare(o.name) === bare(p.name) && (m.do === "add" || o.id !== m.id))) return { why: "same" };
      const id = m.do === "add" ? Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => x.toString(36)).join("") : m.id, poster = { ...p, at: list.find((o) => o.id === id)?.at ?? Date.now() }; return db.doc(`posters/${id}`).set(poster).then(() => ({ ok: true, poster: { ...poster, id }, key: "yours" }), locked);
    },
  };
}

let port: Port | null = null, going: Promise<void> | null = null, last = -1e9; const S = useWall.getState, keep = () => saved.keepWall(S());
/** Look for new posters. Two callers at once share one request. */
export const refresh = () => (going ??= (async () => { if (!port) return; last = performance.now(); try { const list = await port.list(); if (list) { useWall.setState({ list }); keep(); } useWall.setState({ state: "open" }); } catch { useWall.setState({ state: "away" }); } })().finally(() => { going = null; }));
/** Start with the posters from last time, then ask for today's. Waits no longer than two seconds, so a slow server never holds up the game. */
export async function openWall() {
  const base = roomsAt(); useWall.setState({ ...saved.wall(), state: "wait" }); const soon = (async () => { port = base ? server(`${base.replace(/^ws/, "http")}/posters`) : await page(); if (!port) { useWall.setState({ state: "off", list: [] }); return; } await refresh(); const a = await tell({ do: "boss" }).catch(() => null); useWall.setState({ boss: !!a?.ok }); })();
  await Promise.race([soon.catch(() => useWall.setState({ state: "off" })), new Promise((r) => setTimeout(r, 2000))]);
}
/** While `on` says so, new posters show up by themselves within half a minute. */
export const watchWall = (on: () => boolean, every = 30) => { const t = setInterval(() => { if (port && on() && document.visibilityState === "visible" && performance.now() - last > every * 900) void refresh(); }, 5000); return () => clearInterval(t); };

const tell = (m: Ask) => port!.ask({ ...m, ...("id" in m && { key: S().keys[m.id] }), ...(S().owner && { owner: S().owner }) });
/** Ask for a change. Returns null when it is done, or the reason why not. */
async function change(m: Ask, then: (a: Answer) => void): Promise<string | null> { if (!port) return "net"; try { const a = await tell(m); if (!a.ok) return a.why ?? "net"; then(a); useWall.setState({ state: "open" }); keep(); return null; } catch { return "net"; } }
const swap = (a: Answer) => { const [p] = cleanList([a.poster]); if (p) useWall.setState({ list: [p, ...S().list.filter((o) => o.id !== p.id)].sort((x, y) => y.at - x.at) }); return p; };
export const putUp = (p: Words) => change({ do: "add", ...p }, (a) => { const q = swap(a); if (q && typeof a.key === "string") useWall.setState({ keys: { ...S().keys, [q.id]: a.key } }); });
export const rewrite = (id: string, p: Words) => change({ do: "change", id, ...p }, swap);
export const takeDown = (id: string) => change({ do: "drop", id }, () => { const { [id]: _, ...keys } = S().keys; void _; useWall.setState({ list: S().list.filter((p) => p.id !== id), keys }); });
/** The owner of the site proves it once, with the key set on the server. */
export async function claim(owner: string) { useWall.setState({ owner }); const a = port ? await tell({ do: "boss" }).catch(() => null) : null, boss = !!a?.ok; useWall.setState({ boss, owner: boss ? owner : "" }); keep(); return boss; }
