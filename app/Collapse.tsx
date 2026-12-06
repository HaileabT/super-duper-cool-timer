"use client";

import { useEffect, useState } from "react";

/**
 * Animated height/opacity reveal. Children stay mounted until the exit animation finishes,
 * so callers can pass them unconditionally and just flip `open`.
 */
export default function Collapse({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [render, setRender] = useState(open);
  const [vis, setVis] = useState(open);

  useEffect(() => {
    if (open) {
      setRender(true);
      // two frames so the closed state is painted before we open it (otherwise no transition)
      let b = 0;
      const a = requestAnimationFrame(() => (b = requestAnimationFrame(() => setVis(true))));
      return () => {
        cancelAnimationFrame(a);
        cancelAnimationFrame(b);
      };
    }
    setVis(false);
    const t = setTimeout(() => setRender(false), 420);
    return () => clearTimeout(t);
  }, [open]);

  return (
    <div className={`collapse${vis ? " open" : ""}`} inert={!open}>
      <div className="collapse-in">{render && children}</div>
    </div>
  );
}
