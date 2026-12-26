/** Rooms and posters on Cloudflare: one small object per room code, alive while somebody is in it, and one that keeps the posters. */
import { DurableObject } from "cloudflare:workers";
import { CODE, Room } from "./logic.mjs";
import { answer, hash, Wall } from "./wall.mjs";

export class RaceRoom extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.room = new Room(); }
  async fetch(request) {
    const fresh = new URL(request.url).searchParams.has("new"), [client, server] = Object.values(new WebSocketPair()), room = this.room; server.accept();
    const send = (t) => { try { server.send(t); } catch { /* they have just left */ } }, close = () => { try { server.close(1000); } catch { /* closed already */ } }, no = (why) => { send(JSON.stringify({ t: "no", why })); close(); };
    if (fresh && room.size) no("taken"); else if (!fresh && !room.size) no("none"); else { const id = room.enter(send, close); if (!id) close(); else { server.addEventListener("message", (e) => room.text(id, e.data)); const bye = () => room.leave(id); server.addEventListener("close", bye); server.addEventListener("error", bye); } }
    return new Response(null, { status: 101, webSocket: client });
  }
}
export class PosterWall extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.wall = new Wall({ load: () => ctx.storage.get("wall"), save: (s) => ctx.storage.put("wall", s) }); }
  /** The owner's key is a secret you set once: npx wrangler@latest secret put OWNER_KEY --config rooms/wrangler.jsonc */
  async owner(m) { const key = this.env.OWNER_KEY; return typeof key === "string" && key.length >= 8 && typeof m.owner === "string" && (await hash(m.owner)) === (await hash(key)); }
  async fetch(request) {
    const a = await answer(this.wall, { method: request.method, match: request.headers.get("if-none-match"), from: request.headers.get("cf-connecting-ip") ?? "", text: () => request.text(), boss: (m) => this.owner(m) }); return new Response(a.body, { status: a.status, headers: a.headers });
  }
}
export default {
  async fetch(request, env) {
    // Only pages you list in SITES may use the rooms and the poster wall. Leave it empty to allow any page
    const url = new URL(request.url), code = url.pathname.split("/")[2] ?? "", from = request.headers.get("Origin") ?? "", sites = (env.SITES ?? "").split(",").map((s) => s.trim()).filter(Boolean), allowed = !sites.length || sites.includes(from);
    if (url.pathname === "/posters") { if (!allowed) return new Response("This site may not use these posters.", { status: 403 }); const a = await env.WALL.get(env.WALL.idFromName("wall")).fetch(request), out = new Response(a.body, a); out.headers.set("access-control-allow-origin", from || "*"); out.headers.set("vary", "origin"); return out; }
    if (request.headers.get("Upgrade") !== "websocket") return new Response("MONSOON GP rooms are running.\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
    if (!allowed) return new Response("This site may not use these rooms.", { status: 403 });
    if (!url.pathname.startsWith("/room/") || !CODE.test(code)) return new Response("No such room.", { status: 404 }); return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  },
};
