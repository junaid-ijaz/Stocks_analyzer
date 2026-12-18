import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";

/** Share images (WhatsApp, X, Facebook link previews): 1200 x 630, the size they all expect. */
export const OG_SIZE = { width: 1200, height: 630 };

export const OG_COLORS = { ink: "#1c1917", muted: "#736a61", line: "#e7dfd3", page: "#faf7f2", brand: "#1c1917", sale: "#a3233a", gold: "#a8875a" };

/** Geist, the site's own font, in the two weights the images use (SIL Open Font License, see assets/fonts). Read once. */
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 600; style: "normal" }[]> | null = null;

export function ogFonts() {
  const dir = join(process.cwd(), "assets/fonts");
  fonts ??= Promise.all([
    readFile(join(dir, "Geist-Regular.ttf")).then((data) => ({ name: "Geist", data, weight: 400 as const, style: "normal" as const })),
    readFile(join(dir, "Geist-SemiBold.ttf")).then((data) => ({ name: "Geist", data, weight: 600 as const, style: "normal" as const })),
  ]);
  return fonts;
}

/** The frame every share image shares: logo and name on top, a note and the address below. */
export function OgFrame({ children, note = "Sales in Pakistan, right now" }: { children: ReactNode; note?: string }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: OG_COLORS.page, padding: "52px 64px 44px", fontFamily: "Geist", color: OG_COLORS.ink }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <div style={{ display: "flex", fontSize: 32 }}>
          <span style={{ fontWeight: 600 }}>Fairlight</span>
          <span style={{ marginLeft: 12, color: OG_COLORS.gold, fontSize: 18, letterSpacing: 6, alignSelf: "center" }}>VALUE</span>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, justifyContent: "center" }}>{children}</div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: OG_COLORS.muted }}>
        <span>{note}</span>
        <span>fairlightvalue.com</span>
      </div>
    </div>
  );
}
