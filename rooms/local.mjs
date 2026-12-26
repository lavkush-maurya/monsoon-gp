/**
 * Rooms and posters on your own computer. `npm run dev` and `npm start` open this by themselves (src/instrumentation.ts); `npm run rooms` runs it alone.
 * Friends on the same Wi-Fi can join, no account needed. Written with Node's own parts, so there is nothing to install.
 */
import { createHash } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CODE, HELLO_MAX, Room } from "./logic.mjs";
import { answer, BODY, Wall } from "./wall.mjs";

const accept = (key) => createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
/** One text or control frame, never masked: that is the server's side of the protocol. */
const frame = (data, op = 1) => { const n = data.length, head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : null; if (!head) throw new Error("too long"); return Buffer.concat([head, data]); };

/** This computer's address on the Wi-Fi: a real network card before a VPN, a home address before any other. */
export const lan = (cards = networkInterfaces()) => Object.entries(cards).flatMap(([name, list]) => (list ?? []).filter((n) => n.family === "IPv4" && !n.internal).map((n) => ({ at: n.address, far: (/^(en|eth|wl|wi-?fi|ethernet)/i.test(name) ? 0 : 2) + (/^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(n.address) ? 0 : 1) }))).sort((a, b) => a.far - b.far)[0]?.at ?? "";
/** Only the game opened on this computer may ask where it is; any other website is told nothing. */
const mine = (origin) => { try { return /^(localhost|127(\.\d+){3})$/.test(new URL(origin).hostname); } catch { return false; } };
/** Pages from this computer or from the home network may use the poster wall. */
const home = (origin) => { try { const h = new URL(origin).hostname; return mine(origin) || h.endsWith(".local") || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h); } catch { return false; } };
/** Whoever sits at this computer owns the site. Traffic that a tunnel passes on also arrives from here, but says so in its headers. */
const owner = (req) => /^(::1|(::ffff:)?127(\.\d+){3})$/.test(req.socket.remoteAddress ?? "") && !req.headers["x-forwarded-for"] && !req.headers.forwarded && /^(localhost|127(\.\d+){3})(:\d+)?$/.test(req.headers.host ?? "") && mine(req.headers.origin);

/** Where the posters are kept. The file is not part of the project: rooms/.gitignore leaves it out. */
export const POSTERS = fileURLToPath(new URL("posters.json", import.meta.url));
/** A file that is always whole: the new text is written next to it, then takes its place. */
const shelf = (file) => (file ? {
  async load() { let t; try { t = await readFile(file, "utf8"); } catch { return null; } try { return JSON.parse(t); } catch { await rename(file, `${file}.broken`); return null; } },
  async save(s) { await writeFile(`${file}.new`, JSON.stringify(s)); await rename(`${file}.new`, file); },
} : {});
const read = (req) => new Promise((done, fail) => { let t = ""; req.setEncoding("utf8"); req.on("data", (c) => { t += c; if (t.length > BODY * 2) { fail(new Error("long")); req.destroy(); } }); req.on("end", () => done(t)); req.on("error", fail); });

/** Without a file the posters last as long as the server runs. */
export function serve(port = 3001, { file } = {}) {
  const wall = new Wall(shelf(file)), rooms = new Map(), socks = new Set(), http = createServer(async (req, res) => {
    const from = req.headers.origin;
    if (new URL(req.url, "http://x").pathname === "/posters") {
      if (from && !home(from)) { res.writeHead(403); res.end(); return; } const cors = from ? { "access-control-allow-origin": from, vary: "origin" } : {};
      try { const a = await answer(wall, { method: req.method, match: req.headers["if-none-match"], from: req.socket.remoteAddress ?? "", text: () => read(req), boss: () => owner(req) }); res.writeHead(a.status, { ...a.headers, ...cors }); res.end(a.body ?? undefined); } catch (e) { console.error("Posters:", e); res.writeHead(500, cors); res.end(); } return;
    }
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", vary: "origin", ...(mine(from) && { "access-control-allow-origin": from }) }); res.end(JSON.stringify({ rooms: "MONSOON GP", ...(mine(from) && { lan: lan() }) }));
  });
  http.on("upgrade", (req, socket) => {
    const url = new URL(req.url, "http://x"), code = url.pathname.split("/")[2] ?? "", key = req.headers["sec-websocket-key"], fresh = url.searchParams.has("new"); if (!key || !url.pathname.startsWith("/room/") || !CODE.test(code)) { socket.destroy(); return; }
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept(key)}\r\n\r\n`); socket.setNoDelay(true); socks.add(socket); socket.once("close", () => socks.delete(socket));
    let gone = false, id = null, buf = Buffer.alloc(0), parts = [], size = 0; const send = (t) => { if (!gone && socket.writable) socket.write(frame(Buffer.from(t))); }, bye = () => { if (gone) return; gone = true; if (id) { room.leave(id); if (!room.size) rooms.delete(code); } socket.end(); }, close = () => { try { socket.write(frame(Buffer.alloc(0), 8)); } catch { /* already gone */ } bye(); };
    let room = rooms.get(code); const no = (why) => { send(JSON.stringify({ t: "no", why })); close(); }; if (fresh && room) return no("taken"); if (!fresh && !room) return no("none"); if (!room) rooms.set(code, (room = new Room())); id = room.enter(send, close); if (!id) return close();
    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]); for (;;) {
        if (buf.length < 2) return; const op = buf[0] & 15, fin = buf[0] & 128, masked = buf[1] & 128; let n = buf[1] & 127, at = 2; if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4; } else if (n === 127) return close(); if (!masked || n > HELLO_MAX * 2) return close(); if (buf.length < at + 4 + n) return;
        const mask = buf.subarray(at, at + 4), body = Buffer.from(buf.subarray(at + 4, at + 4 + n)); for (let i = 0; i < n; i++) body[i] ^= mask[i & 3]; buf = buf.subarray(at + 4 + n);
        if (op === 8) return close(); if (op === 9) { socket.write(frame(body, 10)); continue; } if (op === 10) continue; size += n; if (size > HELLO_MAX * 2) return close(); parts.push(body); if (fin) { const text = Buffer.concat(parts).toString("utf8"); parts = []; size = 0; room.text(id, text); if (gone) return; }
      }
    }); socket.on("close", bye); socket.on("error", bye);
  });
  return new Promise((done, fail) => { http.once("error", fail); http.listen(port, () => done({ port: http.address().port, rooms, close: () => new Promise((r) => { for (const k of socks) k.destroy(); http.close(r); }) })); });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { port } = await serve(Number(process.env.PORT ?? 3001), { file: POSTERS }); console.log(`Rooms and posters are open on port ${port}.\nFriends on the same Wi-Fi: open http://${lan() || "your-computer's-address"}:3000 and type the room code.`);
}
