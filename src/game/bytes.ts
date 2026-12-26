/** Some hosts pass on only everyday kinds of files, and refuse 3D models and FLAC sounds. A build for such a host sets this, and puts the same bytes beside the page as text: bike.glb becomes bike.glb.json. */
export const AS_TEXT = process.env.NEXT_PUBLIC_FILES_AS_TEXT === "1";

/** The content of one of the site's own files. */
export async function bytes(url: string): Promise<ArrayBuffer> {
  const text = AS_TEXT && /\.(glb|flac)$/.test(url), r = await fetch(text ? `${url}.json` : url); if (!r.ok) throw new Error(`${r.status} ${url}`); if (!text) return r.arrayBuffer();
  const s = atob((await r.json()) as string), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return b.buffer;
}
