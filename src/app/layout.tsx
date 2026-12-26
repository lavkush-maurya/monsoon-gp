import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const saira = localFont({
  src: [{ path: "./fonts/saira-latin-standard-normal.woff2", style: "normal" }, { path: "./fonts/saira-latin-standard-italic.woff2", style: "italic" }],
  weight: "100 900", display: "block", adjustFontFallback: false, variable: "--font", declarations: [{ prop: "font-stretch", value: "50% 125%" }],
});

export const metadata: Metadata = { metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"), title: "MONSOON GP", description: "Five circuits, four motorbikes and every kind of weather. Race seven rivals or your friends in a 3D motorbike race in your browser." };
export const viewport: Viewport = { themeColor: "#070d18", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en" className={saira.variable}><body className={saira.className}>{children}</body></html>);
}
