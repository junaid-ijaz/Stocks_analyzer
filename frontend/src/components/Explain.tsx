import { useId } from "react";
import { GLOSSARY, type Term, type TermKey } from "@/lib/glossary";

/** A small "?" that opens a plain-language explanation. Works by tap and keyboard, without JavaScript. */
export default function Explain({ term }: { term: TermKey }) {
  const id = useId();
  const t: Term = GLOSSARY[term];
  const rows = [["What it is", t.what], ["Why it matters", t.why], ["Higher or lower?", t.better], ["But remember", t.except]];
  return (
    <>
      <button type="button" popoverTarget={id} aria-label={`What is ${t.name}?`} className="ml-1 inline-grid h-4 w-4 cursor-pointer place-items-center rounded-full bg-zinc-200 align-middle text-[10px] font-semibold leading-none text-zinc-600 hover:bg-zinc-300">
        ?
      </button>
      <span id={id} popover="auto" className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-zinc-200 bg-white p-5 text-left text-sm font-normal normal-case text-zinc-700 shadow-xl backdrop:bg-black/20">
        <span className="block text-base font-semibold text-zinc-900">{t.name}</span>
        {rows.map(([k, v]) => v && (
          <span key={k} className="mt-2 block">
            <span className="font-medium text-zinc-900">{k}: </span>{v}
          </span>
        ))}
        <button type="button" popoverTarget={id} popoverTargetAction="hide" className="mt-4 block rounded-md border border-zinc-300 px-3 py-1 text-xs hover:bg-zinc-50">Got it</button>
      </span>
    </>
  );
}
