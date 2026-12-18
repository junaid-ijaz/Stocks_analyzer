import { ImageResponse } from "next/og";
import { OG_COLORS, OG_SIZE, OgFrame, ogFonts } from "@/lib/og";
import { CURRENT } from "@/lib/salaryTax";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = `Salary tax calculator for Pakistan, ${CURRENT.label}`;

export default async function Image() {
  return new ImageResponse(
    (
      <OgFrame note="Free, private calculators">
        <div style={{ display: "flex", fontSize: 80, fontWeight: 600, letterSpacing: -2, lineHeight: 1.05 }}>Salary tax calculator</div>
        <div style={{ display: "flex", fontSize: 36, color: OG_COLORS.muted, marginTop: 20, lineHeight: 1.35 }}>
          {`Take-home pay and tax a month under the ${CURRENT.law} slabs. What a raise, bonus or job offer is worth after tax.`}
        </div>
        <div style={{ display: "flex", gap: 16, marginTop: 36 }}>
          {[CURRENT.label, "Slab by slab", "vs last year"].map((t) => (
            <div key={t} style={{ display: "flex", fontSize: 28, fontWeight: 600, color: OG_COLORS.good, border: `3px solid ${OG_COLORS.good}`, borderRadius: 999, padding: "6px 22px" }}>{t}</div>
          ))}
        </div>
      </OgFrame>
    ),
    { ...size, fonts: await ogFonts() },
  );
}
