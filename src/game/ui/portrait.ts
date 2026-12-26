import { FACES, paintFace } from "../render/faces";

/** A small picture of a rider: their helmet in their colours, and their eyes looking out of it. */
const done = new Map<string, string>();
export function helmetPic(r: { face: number; lid: string; primary: string }): string {
  const key = `${r.face}${r.lid}${r.primary}`, had = done.get(key); if (had) return had; const S = 120, face = document.createElement("canvas"); face.width = 192; face.height = 240; paintFace(face.getContext("2d")!, FACES[r.face % FACES.length], r.face); const c = document.createElement("canvas"); c.width = c.height = S; const x = c.getContext("2d")!;
  x.fillStyle = "#16202e"; x.fillRect(0, 0, S, S); const shell = new Path2D("M60 8C27 8 9 32 9 63c0 25 10 45 25 51 8 3 44 3 52 0 15-6 25-26 25-51C111 32 93 8 60 8Z"), port = new Path2D("M60 40c-24 0-39 4-42 12-3 9-1 24 6 29 10 6 62 6 72 0 7-5 9-20 6-29-3-8-18-12-42-12Z");
  x.fillStyle = r.lid; x.fill(shell); x.save(); x.clip(shell); x.fillStyle = r.primary; x.beginPath(); x.moveTo(50, 0); x.lineTo(70, 0); x.lineTo(68, 42); x.lineTo(52, 42); x.fill(); x.fillRect(0, 84, S, 7); const g = x.createLinearGradient(0, 0, 0, S); g.addColorStop(0, "#ffffff50"); g.addColorStop(0.35, "#ffffff00"); g.addColorStop(1, "#00000088"); x.fillStyle = g; x.fillRect(0, 0, S, S); x.restore();
  x.save(); x.clip(port); x.fillStyle = "#07090c"; x.fillRect(0, 0, S, S); x.drawImage(face, 30, 66, 132, 104, 14, 34, 92, 72); const e = x.createRadialGradient(60, 60, 20, 60, 60, 54); e.addColorStop(0, "#00000000"); e.addColorStop(1, "#000000cc"); x.fillStyle = e; x.fillRect(0, 0, S, S); x.fillStyle = "#cfe4ff2b"; x.beginPath(); x.moveTo(22, 40); x.lineTo(44, 40); x.lineTo(30, 86); x.lineTo(18, 86); x.fill(); x.restore(); x.lineWidth = 3; x.strokeStyle = "#0b0d11"; x.stroke(port);
  const url = c.toDataURL("image/jpeg", 0.86); done.set(key, url); return url;
}
/** Turns whatever picture someone picks into a small square. Nothing leaves the browser here. */
export async function shrinkPhoto(file: File): Promise<string> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }), s = Math.min(bmp.width, bmp.height), c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d")!; x.imageSmoothingQuality = "high"; x.fillStyle = "#16202e"; x.fillRect(0, 0, 128, 128); x.drawImage(bmp, (bmp.width - s) / 2, Math.max(0, (bmp.height - s) * 0.35), s, s, 0, 0, 128, 128); bmp.close(); for (let k = 0.82; k > 0.3; k -= 0.12) { const u = c.toDataURL("image/jpeg", k); if (u.length < 15000) return u; } return c.toDataURL("image/jpeg", 0.3);
}
