import type { Controls } from "./input";
/** Filled in by the engine once it is running, so the page can pass touches to it without loading any 3D code. */
export const touchControls: { current: Controls | null } = { current: null };
