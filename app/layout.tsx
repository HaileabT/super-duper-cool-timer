import type { Metadata } from "next";
import "./globals.css";
import Logo from "./Logo";

export const metadata: Metadata = { title: "htimer", description: "Timer with progress tracking" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Logo />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
