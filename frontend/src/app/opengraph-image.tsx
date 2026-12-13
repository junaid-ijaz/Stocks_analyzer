import { ImageResponse } from "next/og";
import { OG_COLORS, OG_SIZE, OgFrame, ogFonts } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Fairlight Value: Pakistan stocks, clearly valued";

/** The link preview for every page without its own (home, news, planner). Built once, at build time. */
export default async function Image() {
  return new ImageResponse(
    (
      <OgFrame>
        <div style={{ display: "flex", fontSize: 76, fontWeight: 600, letterSpacing: -2, lineHeight: 1.1 }}>Pakistan stocks, clearly valued</div>
        <div style={{ display: "flex", fontSize: 34, color: OG_COLORS.muted, marginTop: 24, lineHeight: 1.35 }}>
          Fair value, financial health and dividends for every PSX company, explained in plain language.
        </div>
      </OgFrame>
    ),
    { ...size, fonts: await ogFonts() },
  );
}
