import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";

/** Share images (WhatsApp, X, Facebook link previews): 1200 x 630, the size they all expect. */
export const OG_SIZE = { width: 1200, height: 630 };

export const OG_COLORS = { ink: "#18181b", muted: "#71717a", line: "#e4e4e7", page: "#fafafa", brand: "#059669", good: "#047857", bad: "#be123c", warn: "#b45309", neutral: "#52525b" };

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
        <div style={{ width: 52, height: 52, borderRadius: 12, background: OG_COLORS.brand, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round">
            <path d="M4 18h16M7.5 18a4.5 4.5 0 0 1 9 0M12 6.5v2.5M6.3 9.8l1.6 1.6M17.7 9.8l-1.6 1.6" />
          </svg>
        </div>
        <div style={{ display: "flex", fontSize: 32 }}>
          <span style={{ fontWeight: 600 }}>Fairlight</span>
          <span style={{ marginLeft: 10, color: OG_COLORS.muted }}>Value</span>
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
