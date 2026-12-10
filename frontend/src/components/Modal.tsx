"use client";

import { useEffect, useRef } from "react";

/** A small centred dialog. Closes with Esc, the × button or a click outside. */
export default function Modal({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    if (!open) ref.current?.close();
  }, [open]);

  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onMouseDown={(e) => e.target === e.currentTarget && e.currentTarget.close()} className={`search-dialog m-auto max-h-[85dvh] ${wide ? "w-[min(40rem,calc(100vw-2rem))]" : "w-[min(26rem,calc(100vw-2rem))]"} overflow-y-auto rounded-2xl bg-white text-left text-zinc-900 shadow-2xl backdrop:bg-zinc-900/50 backdrop:backdrop-blur-sm`}>
      {open && (
        <div className="p-5 sm:p-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button type="button" onClick={() => ref.current?.close()} aria-label="Close" className="-mr-2 grid h-9 w-9 place-items-center rounded-lg text-2xl leading-none text-zinc-500 hover:bg-zinc-100">×</button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
