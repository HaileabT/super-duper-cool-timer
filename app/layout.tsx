import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = { title: "htimer", description: "Timer with progress tracking" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <strong>htimer</strong>
          <nav>
            <Link href="/">Timer</Link>
            <Link href="/stats">Stats</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
