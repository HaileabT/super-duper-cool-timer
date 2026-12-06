"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Opts = { title: string; body?: string; confirm: string; cancel?: string };

/**
 * In-app replacement for window.confirm(): `const [ask, confirmDialog] = useConfirm()`,
 * render `confirmDialog` once, then `if (await ask({...})) ...`. Uses the same animated
 * <dialog> chrome as the rest of the app and stacks above any open dialog.
 */
export function useConfirm() {
  const [opts, setOpts] = useState<Opts>({ title: "", confirm: "OK" }); // kept after close so the exit animation keeps its text
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const ask = useCallback(
    (o: Opts) =>
      new Promise<boolean>((resolve) => {
        resolver.current?.(false);
        resolver.current = resolve;
        setOpts(o);
        setOpen(true);
      }),
    [],
  );

  const answer = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpen(false);
  };

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const node = (
    <dialog
      ref={ref}
      className="confirm"
      aria-labelledby="confirm-title"
      onClose={() => open && answer(false)} // Esc
      onClick={(e) => e.target === ref.current && answer(false)}
    >
      <div className="confirm-body">
        <h2 id="confirm-title">{opts.title}</h2>
        {opts.body && <p>{opts.body}</p>}
        <div className="confirm-actions">
          <button className="btn ghost" autoFocus onClick={() => answer(false)}>{opts.cancel ?? "Cancel"}</button>
          <button className="btn stop" onClick={() => answer(true)}>{opts.confirm}</button>
        </div>
      </div>
    </dialog>
  );
  return [ask, node] as const;
}
