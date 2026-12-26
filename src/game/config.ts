export const GAME = { name: "MONSOON GP", laps: 2, riders: 8 };

/** One place for every colour in the scene and the interface. */
export const PALETTE = {
  zenith: "#070d18", sky: "#22364f", ember: "#d9734a", lamp: "#ffb46b", tunnel: "#ffa24d", beam: "#dfe9ff", text: "#f3efe6", accent: "#ff3b1d",
};

export type RiderInfo = { name: string; short: string; no: number; primary: string; dark: string; pale: string; suit: string; lid: string; skill: number };
export const RIDERS: RiderInfo[] = [
  { name: "You", short: "YOU", no: 7, primary: "#f0230a", dark: "#0c0d10", pale: "#d8d3c8", suit: "#cfcabf", lid: "#dcd7cc", skill: 1 },
  { name: "Ilse Varga", short: "VAR", no: 21, primary: "#0f5fd6", dark: "#0a0d14", pale: "#dfe6ee", suit: "#1a1d24", lid: "#0f5fd6", skill: 1.01 },
  { name: "Teo Marchetti", short: "MAR", no: 63, primary: "#f2b705", dark: "#101010", pale: "#f5f0e2", suit: "#f2b705", lid: "#15161a", skill: 0.985 },
  { name: "Aarav Rathod", short: "RAT", no: 18, primary: "#0c8f5a", dark: "#0a0f0d", pale: "#eef0e6", suit: "#eef0e6", lid: "#0c8f5a", skill: 0.965 },
  { name: "Noor Haddad", short: "HAD", no: 55, primary: "#7a35c8", dark: "#0d0a12", pale: "#e9e2f2", suit: "#17131f", lid: "#e9e2f2", skill: 0.945 },
  { name: "Kenji Oda", short: "ODA", no: 3, primary: "#e8e8e4", dark: "#15171b", pale: "#c4162a", suit: "#e8e8e4", lid: "#c4162a", skill: 0.93 },
  { name: "Lena Brandt", short: "BRA", no: 88, primary: "#ff7a00", dark: "#111214", pale: "#f2ede4", suit: "#17181b", lid: "#ff7a00", skill: 0.915 },
  { name: "Diego Paz", short: "PAZ", no: 40, primary: "#19a7b8", dark: "#0b1012", pale: "#eef2f2", suit: "#eef2f2", lid: "#0b1012", skill: 0.90 },
];
