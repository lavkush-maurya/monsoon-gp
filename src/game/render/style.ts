import type { MapId } from "../maps";

/** How the road and its furniture are painted on each map. */
export type Style = {
  edge: string; dash: string; kerb: [string, string]; kerbGlow: number;
  /** What stops you: steel rail, painted blocks, or a wall with a strip of light. */ rail: "steel" | "blocks" | "led"; block: [string, string];
  /** Blown sand at the edges, and how dark the tar is. */ sand: number; sandTint: string; tar: number;
  tunnel: "tile" | "rock"; band: string; seats: [string, string]; roof: string; steel: string;
};
export const STYLES: Record<MapId, Style> = {
  harbour: { edge: "#b2b0aa", dash: "#b2b0aa", kerb: ["#8f1409", "#b9b4a6"], kerbGlow: 0, rail: "steel", block: ["#d8b11c", "#17181a"], sand: 0, sandTint: "#8f7a5c", tar: 1, tunnel: "tile", band: "#b3331f", seats: ["#1a2e4b", "#5b2016"], roof: "#54565a", steel: "#a4a9ad" },
  coast: { edge: "#c9c5ba", dash: "#c9c5ba", kerb: ["#0f5f9a", "#cfcabd"], kerbGlow: 0, rail: "blocks", block: ["#e8e2d2", "#1f7f93"], sand: 0.75, sandTint: "#a98c66", tar: 1.15, tunnel: "tile", band: "#1f7f93", seats: ["#15707f", "#d06a2c"], roof: "#c8c0ae", steel: "#b9bdc0" },
  snow: { edge: "#d8b11c", dash: "#cfcfca", kerb: ["#a3170c", "#d5d2c8"], kerbGlow: 0, rail: "blocks", block: ["#e3b514", "#1b1c1f"], sand: 0.15, sandTint: "#6f6a62", tar: 1, tunnel: "rock", band: "#e3b514", seats: ["#7a1d18", "#20466e"], roof: "#6d5a45", steel: "#a4a9ad" },
  neon: { edge: "#c4c4c8", dash: "#c4c4c8", kerb: ["#ff2f9a", "#18e0ff"], kerbGlow: 1.6, rail: "led", block: ["#ff2f9a", "#18e0ff"], sand: 0, sandTint: "#555555", tar: 0.85, tunnel: "tile", band: "#7a2fd0", seats: ["#3b1d63", "#12385f"], roof: "#3a3a46", steel: "#8d8f99" },
  canyon: { edge: "#c8c1b1", dash: "#d8a316", kerb: ["#d2541a", "#d8cfbd"], kerbGlow: 0, rail: "steel", block: ["#e8e2d2", "#b04a1f"], sand: 0.82, sandTint: "#9c6243", tar: 1.35, tunnel: "rock", band: "#d8a316", seats: ["#a5481f", "#2b6470"], roof: "#c0a585", steel: "#b5aca0" },
};
