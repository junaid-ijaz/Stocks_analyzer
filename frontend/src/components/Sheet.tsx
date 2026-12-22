"use client";

import { useId, useImperativeHandle, useRef } from "react";

export type SheetHandle = { open: () => void; close: () => void };

/** A centred card over a dimmed page: the browser's own dialog, so Escape, focus and the back button just work. */
export default function Sheet({ ref, title, children }: { ref: React.Ref<SheetHandle>; title: React.ReactNode; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId(); // its own: a page can hold more than one sheet
  useImperativeHandle(ref, () => ({ open: () => dialog.current?.showModal(), close: () => dialog.current?.close() }));
  return (
    <dialog ref={dialog} closedby="any" aria-labelledby={titleId}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-3xl border border-line bg-surface p-0 text-ink shadow-[0_40px_90px_-30px_rgba(28,25,23,0.5)] backdrop:bg-ink/40 backdrop:backdrop-blur-[2px]">
      <div className="relative p-7 sm:p-8">
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Close"
          className="absolute right-4 top-4 grid h-9 w-9 cursor-pointer place-items-center rounded-full text-muted hover:bg-sand hover:text-ink">
          <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="m5.5 5.5 9 9m0-9-9 9" /></svg>
        </button>
        <h2 id={titleId} className="pr-8 font-display text-2xl font-normal leading-tight tracking-tight">{title}</h2>
        <div className="mt-5">{children}</div>
      </div>
    </dialog>
  );
}
