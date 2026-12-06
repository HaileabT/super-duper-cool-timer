"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Logo from "../Logo";
import { Close } from "../Icons";

/** Full-screen stats view over the main page. Closing animates out, then drops ?view=stats. */
export default function StatsSheet({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [out, setOut] = useState(false);

  const close = () => {
    if (out) return;
    setOut(true);
    setTimeout(() => router.replace("/", { scroll: false }), 340);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("dialog[open]") && close();
    window.addEventListener("keydown", key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [out]);

  return (
    <div className={`sheet${out ? " out" : ""}`} role="dialog" aria-modal="true" aria-label="Stats">
      {/* identical to the main page header so the two read as one app */}
      <header className="top">
        <div className="brand">
          <Logo />
          <span className="crumb">/ stats</span>
        </div>
        <button className="icon-btn" onClick={close} aria-label="Close stats" title="Close (Esc)"><Close size={16} /></button>
      </header>
      {children}
    </div>
  );
}
