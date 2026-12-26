import type { NextConfig } from "next";

/** Home networks. Without these, `npm run dev` refuses a friend who opens this computer's Wi-Fi address, and the page keeps reloading. */
const HOME = ["192.168.*.*", "10.*.*.*", ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.*.*`), "*.local"];

const nextConfig: NextConfig = { reactStrictMode: false, devIndicators: false, allowedDevOrigins: HOME };

export default nextConfig;
