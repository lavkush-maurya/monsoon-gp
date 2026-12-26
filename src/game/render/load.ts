import type * as THREE from "three/webgpu";
import { FILES } from "../store";
import { models } from "./glb";
import { readPeople } from "./people";
import { loadMaps } from "./shading";
import { Boards } from "./signs";
import { readThings } from "./street";
import type { Shared } from "./world";

/** Everything that all maps share: surfaces, people, vehicles and painted signs. */
export async function loadShared(files: THREE.LoadingManager, font: string): Promise<Shared> {
  const L = models(files), [maps, people, things] = await Promise.all([loadMaps(files), L.loadAsync(`${FILES}models/people.glb`), L.loadAsync(`${FILES}models/things.glb`)]);
  const boards = new Boards(font); return { maps, people: readPeople(people.scene), things: readThings(things.scene), boards, signs: boards.signs, shops: boards.shops, neon: boards.neon, big: boards.big };
}
