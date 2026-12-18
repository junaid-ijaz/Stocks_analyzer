import { ImageResponse } from "next/og";
import { OG_COLORS, OG_SIZE, OgFrame, ogFonts } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Fairlight Value: which brands are on sale in Pakistan right now";

/** The link preview for every page without its own (home, deals). Built once, at build time. */
export default async function Image() {
  return new ImageResponse(
    (
      <OgFrame>
        <div style={{ display: "flex", flexWrap: "wrap", fontSize: 76, fontWeight: 400, letterSpacing: -2, lineHeight: 1.1 }}>Which brands are on sale&nbsp;<span style={{ color: OG_COLORS.sale }}>right now?</span></div>
        <div style={{ display: "flex", fontSize: 34, color: OG_COLORS.muted, marginTop: 24, lineHeight: 1.35 }}>
          {"Real discounts from Pakistan's favourite brands, checked every few hours."}
        </div>
      </OgFrame>
    ),
    { ...size, fonts: await ogFonts() },
  );
}
