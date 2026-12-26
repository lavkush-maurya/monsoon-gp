import type * as THREE from "three/webgpu";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { AS_TEXT, bytes } from "../bytes";

/** Reads our models. They are packed to a quarter of their size by tools/models/pack.mjs, so friends on a phone connection wait less. */
export function models(files?: THREE.LoadingManager) {
  const L = new GLTFLoader(files).setMeshoptDecoder(MeshoptDecoder);
  if (AS_TEXT) L.loadAsync = async (url) => { files?.itemStart(url); try { return await L.parseAsync(await bytes(url), ""); } catch (e) { files?.itemError(url); throw e; } finally { files?.itemEnd(url); } };
  return L;
}
