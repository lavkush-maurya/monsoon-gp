import { afterEach, describe, expect, it } from "vitest";
import { lan, serve } from "../rooms/local.mjs";
import { Room } from "../rooms/logic.mjs";

type Msg = Record<string, unknown> & { t: string }; const me = (name: string) => ({ name, no: 7, coat: 1, face: 3, bike: "adv", photo: null });
/** A room without a network: everyone's post box is a list. */
function table() { let now = 0; const r = new Room(() => now), box: Record<string, Msg[]> = {}, sit = (name: string, setup: unknown = null) => { const got: Msg[] = [], id = r.enter((t: string) => got.push(JSON.parse(t)), () => got.push({ t: "closed" })) as string; if (!id) return { id, got }; box[id] = got; r.text(id, JSON.stringify({ t: "hello", me: me(name), setup })); return { id, got }; }; return { r, sit, box, later: (ms: number) => (now += ms), say: (id: string, m: unknown) => r.text(id, JSON.stringify(m)), last: (id: string, t: string) => box[id].filter((m) => m.t === t).at(-1) as Msg }; }

describe("rooms", () => {
  it("first in is the host, and only the host picks and starts", () => {
    const T = table(), a = T.sit("Asha", { map: "coast" }), b = T.sit("Bala"); expect(T.last(b.id, "room").host).toBe(a.id); T.say(b.id, { t: "setup", setup: { map: "neon" } }); expect(T.r.setup).toEqual({ map: "coast" }); T.say(a.id, { t: "setup", setup: { map: "neon" } }); expect(T.last(b.id, "room").setup).toEqual({ map: "neon" });
    T.say(b.id, { t: "start" }); expect(T.last(a.id, "start")).toBeUndefined(); T.say(a.id, { t: "start", hold: 5, seed: 3 }); expect(T.last(b.id, "start")).toEqual(T.last(a.id, "start")); expect(T.last(a.id, "start").order).toEqual([a.id, b.id]);
  });
  it("a link shows which map to load before anyone joins", () => { const T = table(); T.sit("Asha", { map: "canyon" }); const got: Msg[] = [], id = T.r.enter((t: string) => got.push(JSON.parse(t)), () => {})!; T.say(id, { t: "peek" }); expect(got).toEqual([{ t: "setup", setup: { map: "canyon" } }]); expect((T.last("p1", "room").list as unknown[]).length).toBe(1); });
  it("nobody can move somebody else's bike", () => { const T = table(), a = T.sit("Asha"), b = T.sit("Bala"); T.say(b.id, { t: "p", k: 1, a: [[a.id, 0], [b.id, 5], ["ai1", 9]] }); expect(T.last(a.id, "p").a).toEqual([[b.id, 5]]); T.say(a.id, { t: "p", k: 1, a: [["ai1", 9], [b.id, 1]] }); expect(T.last(b.id, "p").a).toEqual([["ai1", 9]]); T.say(b.id, { t: "fin", id: a.id, time: 3 }); T.say(b.id, { t: "out", id: a.id }); expect(T.last(a.id, "fin")).toBeUndefined(); expect(T.last(a.id, "out")).toBeUndefined(); });
  it("the next rider takes over when the host leaves", () => { const T = table(), a = T.sit("Asha"), b = T.sit("Bala"); T.r.leave(a.id); expect(T.last(b.id, "left").id).toBe(a.id); expect(T.last(b.id, "room").host).toBe(b.id); });
  it("holds eight, and a flood from one does not reach the rest", () => { const T = table(), all = Array.from({ length: 9 }, (_, i) => T.sit(`R${i}`)); expect(all[8].id).toBeNull(); expect(all[8].got[0]).toEqual({ t: "no", why: "full" }); for (let i = 0; i < 500; i++) T.say(all[0].id, { t: "p", k: i, a: [[all[0].id, i]] }); expect(T.box[all[1].id].filter((m) => m.t === "p").length).toBeLessThan(100); T.later(2000); T.say(all[0].id, { t: "p", k: 501, a: [[all[0].id, 1]] }); expect(T.last(all[1].id, "p").k).toBe(501); });
  it("odd messages change nothing", () => { const T = table(), a = T.sit("Asha"), b = T.sit("Bala"); for (const x of ["", "null", "[]", "{", '{"t":5}', "x".repeat(40000)]) T.r.text(b.id, x); T.say(b.id, { t: "hello", me: { name: 5, no: "x", photo: "<script>" } }); expect(T.last(a.id, "who").me).toEqual({ name: "", no: 7, coat: 0, face: 0, bike: "", photo: null }); });
});
describe("the room server on your own computer", () => {
  it("knows its address on the Wi-Fi, and tells only the game opened on this computer", async () => {
    const card = (address: string, internal = false) => ({ address, internal, family: "IPv4" as const, netmask: "", mac: "", cidr: null }); expect(lan({ lo0: [card("127.0.0.1", true)], utun4: [card("10.8.0.2")], en0: [card("192.168.1.20")] })).toBe("192.168.1.20"); expect(lan({ lo0: [card("127.0.0.1", true)] })).toBe("");
    const s = await serve(0); stop = s.close; const ask = async (origin?: string) => { const r = await fetch(`http://localhost:${s.port}`, { headers: origin ? { origin } : {} }); return { open: r.headers.get("access-control-allow-origin"), lan: "lan" in ((await r.json()) as object) }; };
    expect(await ask("http://localhost:3000")).toEqual({ open: "http://localhost:3000", lan: true }); expect(await ask("https://somewhere.example")).toEqual({ open: null, lan: false }); expect(await ask()).toEqual({ open: null, lan: false });
  });
  let stop: (() => Promise<unknown>) | null = null; afterEach(async () => { await stop?.(); stop = null; });
  it("opens a room, lets a friend in by its code, and turns away a wrong one", async () => {
    const s = await serve(0); stop = s.close; const at = (c: string, q = "") => `ws://localhost:${s.port}/room/${c}${q}`, join = (u: string, name: string) => new Promise<{ w: WebSocket; got: Msg[] }>((done) => { const w = new WebSocket(u), got: Msg[] = []; w.onmessage = (e) => { const m = JSON.parse(String(e.data)); got.push(m); if (m.t === "room" || m.t === "no") done({ w, got }); }; w.onopen = () => w.send(JSON.stringify({ t: "hello", me: { ...me(name), photo: "data:image/jpeg;base64," + "A".repeat(15000) }, setup: { map: "coast" } })); });
    const wrong = await join(at("QQQQ"), "Nobody"); expect(wrong.got[0]).toEqual({ t: "no", why: "none" }); const a = await join(at("KXTR", "?new=1"), "Asha"), b = await join(at("KXTR"), "Bala"), again = await join(at("KXTR", "?new=1"), "Chetan"); expect(again.got[0]).toEqual({ t: "no", why: "taken" });
    expect(b.got.filter((m) => m.t === "who").map((m) => (m.me as { name: string }).name).sort()).toEqual(["Asha", "Bala"]); a.w.close(); b.w.close(); await new Promise((r) => setTimeout(r, 80)); expect(s.rooms.size).toBe(0);
  });
});
