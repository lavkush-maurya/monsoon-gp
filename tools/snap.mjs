// node tools/snap.mjs <url> <out.jpg> [w] [h] [cols] : renders each requested view in the page and tiles them on one sheet
import { chromium } from "@playwright/test";
import fs from "node:fs";
const [, , url, out, w = "1280", h = "720", cols = "2"] = process.argv;
const args = ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU", "--use-webgpu-adapter=swiftshader", "--use-vulkan=swiftshader"];
const b = await chromium.launch({ channel: "chrome", headless: true, args }), p = await b.newPage({ viewport: { width: +w, height: +h } }), seen = new Set();
p.on("console", (m) => { const t = m.text().slice(0, 600); if ((["error", "warning"].includes(m.type()) || / ms$/.test(t)) && !seen.has(t) && !/Download the React|preload/.test(t)) { seen.add(t); console.log(m.type() === "log" ? t : `[${m.type()}] ${t}`); } });
p.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 600)));
await p.goto(url, { waitUntil: "commit" }); await p.waitForFunction(() => window.__lab, null, { timeout: 140000 }).catch(() => console.log("timed out"));
const n = await p.evaluate(() => window.__lab?.n ?? 1), shots = [];
for (let i = 0; i < n; i++) { const r = await p.evaluate(async (i) => { const info = await window.__lab?.draw(i); return [info, document.querySelector("canvas").toDataURL("image/jpeg", 0.93)]; }, i); if (i === 0 && r[0]) console.log(JSON.stringify(r[0])); shots.push(r[1]); }
if (n === 1) fs.writeFileSync(out, Buffer.from(shots[0].split(",")[1], "base64"));
else { const s = await b.newPage({ viewport: { width: +w * +cols, height: +h * Math.ceil(n / +cols) } }); await s.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px)">${shots.map((x) => `<img src="${x}" width=${w} height=${h} style="display:block">`).join("")}</body>`); await s.screenshot({ path: out, type: "jpeg", quality: 92 }); }
await b.close();
