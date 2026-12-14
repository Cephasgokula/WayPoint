import localFont from "next/font/local";
import type { Metadata } from "next";
import "./travel.css";

const geist = localFont({ src: "../node_modules/next/dist/next-devtools/server/font/geist-latin.woff2", weight: "100 900", display: "swap" });

export const metadata: Metadata = {
  title: "Waypoint · Plan your trip",
  description: "Explore flights, stays and airport transfers in a travel simulation.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className={geist.className}>{children}</body></html>;
}
