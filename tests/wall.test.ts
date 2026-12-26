import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanList, cleanText, LINE, LOOKS, NAME, share, WHY, type Poster } from "../src/game/posters";
import { serve } from "../rooms/local.mjs";
import * as rules from "../rooms/wall.mjs";
const { check, DAY, EACH, ROOM, Wall } = rules, why = (name: string, line = "") => (check({ name, line, look: 0 }) as { why?: string }).why;
type Say = { ok: boolean; why?: string; key?: string; poster?: Poster };

describe("what a poster may say", () => {
  it("lets honest shop names through, in any script", () => { for (const n of ["Krishna Sarees", "Chutney House", "Gandhi Textiles", "Kutty Stores", "Nazia Boutique", "Bombay Sweets", "Shitole Motors", "Matka Kulfi House", "Dhaba cum Hotel", "Escorts Tractors", "Nigeria Foods", "Apple Mobile Repair", "Patel & Co.", "Café Déjà-Vu", "ચા", "શ્રી ગણેશ ફરસાણ", "ಕಾಫಿ ಮನೆ", "क्षत्रिय ज्वेलर्स", "24x7 Medical", "K2"]) expect([n, why(n, "Since 1962, open to 2026")]).toEqual([n, undefined]); });
  it("refuses rude words, also spelled out or dressed up", () => { for (const n of ["Fuck You", "F u c k", "fuuuuck", "Sh1t Shop", "m a d a r c h o d", "chutiyaaa", "N1gger", "બહેનચોદ", "चूतिया"]) expect([n, why(n)]).toEqual([n, "rude"]); expect(why("Good Shop", "fuck off")).toBe("rude"); });
  it("refuses links, phone numbers, famous companies and the owner's own name", () => { expect(why("mishflow.in")).toBe("link"); expect(why("Good Shop", "Call 98250 12345")).toBe("link"); expect(why("Raj dot com")).toBe("link"); expect(why("Coca-Cola")).toBe("famous"); expect(check({ name: "NIKE" }, true)).toEqual({ why: "famous" }); expect(why("Mish Flow")).toBe("own"); expect(check({ name: "Mishflow" }, true)).toMatchObject({ name: "Mishflow" }); });
  it("refuses what does not fit or is not text", () => { expect(why("A")).toBe("short"); expect(why("!!")).toBe("short"); expect(why("x".repeat(NAME + 1))).toBe("long"); expect(why("Raj <b>")).toBe("signs"); expect(check(null)).toEqual({ why: "short" }); expect(check({ name: " Sai\u202e   Krupa ", line: 5, look: 99 })).toEqual({ name: "Sai Krupa", line: "", look: 0 }); });
  it("has the same limits in the game as on the server, and an answer for every refusal", () => { expect([NAME, LINE, LOOKS.length]).toEqual([rules.NAME, rules.LINE, rules.LOOKS]); for (const w of ["short", "long", "signs", "link", "rude", "famous", "own", "same", "gone", "day", "busy", "full", "notyours", "missing"]) expect(WHY[w]).toBeTruthy(); });
});

describe("the poster wall", () => {
  const add = (w: InstanceType<typeof Wall>, name: string, from = "a", boss = false) => w.ask({ do: "add", name, line: "", look: 1 }, from, boss) as Promise<Say>;
  it("shows the newest first and never gives the keys away", async () => { const w = new Wall(); await add(w, "First Shop"); await add(w, "Second Shop"); const l = await w.list(); expect(l.list.map((p: Poster) => p.name)).toEqual(["Second Shop", "First Shop"]); expect(l.v).toBe(3); expect(JSON.stringify(l)).not.toContain("key"); expect((await add(w, "first  SHOP!")).why).toBe("same"); });
  it("lets you change and take down your own poster, and nobody else's", async () => {
    const w = new Wall(), a = await add(w, "Old Name"), id = a.poster!.id; expect(((await w.ask({ do: "change", id, name: "Stolen", key: "wrong" }, "b")) as Say).why).toBe("notyours"); expect(((await w.ask({ do: "drop", id }, "b")) as Say).why).toBe("notyours"); expect(((await w.ask({ do: "change", id, name: "New Name", line: "Surat", look: 3, key: a.key }, "a")) as Say).poster).toMatchObject({ id, name: "New Name", line: "Surat", look: 3 });
    expect(((await w.ask({ do: "drop", id, key: a.key }, "a")) as Say).ok).toBe(true); expect((await w.list()).list).toEqual([]); expect((await add(w, "New Name")).ok).toBe(true);
  });
  it("lets the owner take down anything, and keeps that name down", async () => { const w = new Wall(), a = await add(w, "Nasty Shop"); expect(((await w.ask({ do: "drop", id: a.poster!.id }, "o", true)) as Say).ok).toBe(true); expect((await add(w, "NASTY shop", "z")).why).toBe("gone"); expect((await add(w, "Nasty Shop", "o", true)).ok).toBe(true); });
  it("limits how many one address, and everybody together, may add in a day", async () => {
    let now = Date.UTC(2027, 0, 1); const w = new Wall({ now: () => now }); for (let i = 0; i < EACH; i++) expect((await add(w, `Shop number ${i}`)).ok).toBe(true); expect((await add(w, "One more")).why).toBe("day"); expect((await add(w, "One more", "b")).ok).toBe(true); now += 864e5; expect((await add(w, "And another")).ok).toBe(true);
    for (let i = 0; i < DAY + 5; i++) await add(w, `Crowd ${i}`, `p${i}`); expect((await add(w, "Too late", "q")).why).toBe("day"); expect((await add(w, "The owner can", "q", true)).ok).toBe(true);
  });
  it("is full at some point, and two people cannot share the last place", async () => { let day = 0; const w = new Wall({ now: () => day * 864e5 }); for (let i = 0; i < ROOM - 1; i++) { if (i % DAY === 0) day++; await add(w, `Shop ${i}`, `p${i}`); } day++; const [a, b] = await Promise.all([add(w, "Quick", "x"), add(w, "Quicker", "y")]); expect([a.ok, b.why]).toEqual([true, "full"]); expect((await w.list()).list).toHaveLength(ROOM); });
});

describe("posters on your own computer", () => {
  let stop: (() => Promise<void>) | null = null, dir = ""; afterEach(async () => { await stop?.(); stop = null; if (dir) await rm(dir, { recursive: true }); dir = ""; });
  const talk = (port: number) => async (m: object | null, headers: Record<string, string> = { origin: "http://localhost:3000" }) => { const r = await fetch(`http://localhost:${port}/posters`, m ? { method: "POST", headers, body: JSON.stringify(m) } : { headers }); return { status: r.status, tag: r.headers.get("etag") ?? "", open: r.headers.get("access-control-allow-origin"), body: r.status === 200 ? ((await r.json()) as Say & { list: Poster[] }) : null }; };
  it("answers the game on this computer and on the home network, and no other website", async () => {
    const s = await serve(0); stop = s.close; const t = talk(s.port), a = await t({ do: "add", name: "Mishflow", line: "Home decor", look: 0 }); expect(a.body?.ok).toBe(true); const l = await t(null, { origin: "http://192.168.1.7:3000" }); expect(l.open).toBe("http://192.168.1.7:3000"); expect(l.body?.list).toHaveLength(1); expect((await t(null, { origin: "http://localhost:3000", "if-none-match": l.tag })).status).toBe(304);
    expect((await t({ do: "add", name: "Bad Site" }, { origin: "https://somewhere.example" })).status).toBe(403);
    // Only the person at this computer is the owner: not a friend on the Wi-Fi, not a visitor through a tunnel
    expect((await t({ do: "boss" })).body?.ok).toBe(true); expect((await t({ do: "boss" }, { origin: "http://192.168.1.7:3000" })).body?.ok).toBe(false); expect((await t({ do: "boss" }, { origin: "http://localhost:3000", "x-forwarded-for": "1.2.3.4" })).body?.ok).toBe(false);
  });
  it("keeps the posters after a restart, and survives a broken file", async () => {
    dir = await mkdtemp(join(tmpdir(), "wall-")); const file = join(dir, "posters.json"); let s = await serve(0, { file }); await talk(s.port)({ do: "add", name: "Still Here", line: "", look: 2 }); await s.close(); expect(await readFile(file, "utf8")).toContain("Still Here"); s = await serve(0, { file }); expect((await talk(s.port)(null)).body?.list[0].name).toBe("Still Here"); await s.close();
    await writeFile(file, "{ not json"); s = await serve(0, { file }); stop = s.close; expect((await talk(s.port)(null)).body?.list).toEqual([]); expect(await readFile(`${file}.broken`, "utf8")).toBe("{ not json");
  });
});

describe("which posters hang on the boards", () => {
  const list = Array.from({ length: 30 }, (_, i): Poster => ({ id: `p${i}`, name: `Shop ${i}`, line: "", look: i % 8, at: 1000 - i }));
  it("always shows yours and the newest, and gives all others a turn", () => { const seen = new Set<string>(); for (let turn = 0; turn < 6; turn++) { const s = share(list, new Set(["p20"]), turn, 12); expect(s).toHaveLength(12); expect(new Set(s.map((p) => p.id)).size).toBe(12); expect(s.slice(0, 4).map((p) => p.id)).toEqual(["p20", "p0", "p1", "p2"]); s.forEach((p) => seen.add(p.id)); } expect(seen.size).toBe(30); expect(share(list.slice(0, 5), new Set(), 7, 12)).toHaveLength(5); expect(share([], new Set(), 1, 12)).toEqual([]); });
  it("cleans what it is sent and what you type", () => { expect(cleanList([{ id: "a", name: "Raj\u0007 <Shop>", line: 4, look: 77 }, { id: 5 }, null])).toEqual([{ id: "a", name: "Raj Shop", line: "", look: 0, at: 0 }]); expect(cleanList("no")).toEqual([]); expect(cleanText("  Raj   & Sons! 😀", 24)).toBe("Raj & Sons! "); expect([...cleanText("શ્રી ગણેશ ફરસાણ માર્ટ સુરત", 24)].length).toBe(24); });
});
