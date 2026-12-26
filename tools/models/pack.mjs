/**
 * Packs the models for the web: about a third of the size, nothing you can see is lost.
 * Positions are rounded to a sixteenth of a millimetre, then everything is stored with EXT_meshopt_compression, which GLTFLoader reads.
 * Run in a folder where these are installed: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer
 *   node pack.mjs <folder with .glb files> <output folder>
 */
import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module"; import { pathToFileURL } from "node:url";
const need = createRequire(path.join(process.cwd(), "x.js")), load = async (n) => import(pathToFileURL(need.resolve(n)).href);
const { NodeIO } = await load("@gltf-transform/core"), { ALL_EXTENSIONS, EXTMeshoptCompression } = await load("@gltf-transform/extensions"), { reorder } = await load("@gltf-transform/functions"), { MeshoptEncoder, MeshoptDecoder } = await load("meshoptimizer");
const [, , from, to] = process.argv; fs.mkdirSync(to, { recursive: true }); await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder }); let a = 0, b = 0;
for (const f of fs.readdirSync(from).filter((n) => n.endsWith(".glb"))) {
  const src = path.join(from, f), doc = await io.read(src), round = (x, k) => Math.round(x * k) / k;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) for (const s of p.listSemantics()) {
    const q = p.getAttribute(s), v = q.getArray(); if (!(v instanceof Float32Array)) continue; const k = s === "POSITION" ? 16384 : s.startsWith("TEXCOORD") ? 4096 : s.startsWith("WEIGHTS") ? 256 : 65536; for (let i = 0; i < v.length; i++) v[i] = round(v[i], k);
    if (s.startsWith("WEIGHTS")) for (let i = 0; i < v.length; i += 4) { let t = v[i] + v[i + 1] + v[i + 2] + v[i + 3], j = 0; for (let c = 1; c < 4; c++) if (v[i + c] > v[i + j]) j = c; v[i + j] += 1 - t; } q.setArray(v);
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: "size" })); doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE }); const out = path.join(to, f); await io.write(out, doc); const x = fs.statSync(src).size, y = fs.statSync(out).size; a += x; b += y; console.log(f.padEnd(14), (x / 1e6).toFixed(2), "MB to", (y / 1e6).toFixed(2));
}
console.log("all", (a / 1e6).toFixed(1), "MB to", (b / 1e6).toFixed(1));
