import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "X8 Range Lab", description: "Range simulator for modified Skywalker X8 aircraft" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
