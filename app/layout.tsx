import type { Metadata } from "next";
import "./globals.css";
import { Oxanium } from "next/font/google";
import Logo from "./Logo";

// time readouts: digits are equal-width, so the clock does not jitter as it ticks
const timeFont = Oxanium({ subsets: ["latin"], weight: ["600", "800"], variable: "--font-time", display: "swap" });

export const metadata: Metadata = { title: "htimer", description: "Timer with progress tracking" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={timeFont.variable}>
      <body>
        <header className="top">
          <Logo />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
