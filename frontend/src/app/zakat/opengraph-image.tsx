import { ImageResponse } from "next/og";
import { OG_COLORS, OG_SIZE, OgFrame, ogFonts } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Zakat calculator for Pakistan, with PSX shares at today's prices";

export default async function Image() {
  return new ImageResponse(
    (
      <OgFrame note="Free, private calculators">
        <div style={{ display: "flex", fontSize: 80, fontWeight: 600, letterSpacing: -2, lineHeight: 1.05 }}>Zakat calculator</div>
        <div style={{ display: "flex", fontSize: 36, color: OG_COLORS.muted, marginTop: 20, lineHeight: 1.35 }}>
          Cash, gold, silver and your PSX shares at today&apos;s prices. Silver or gold nisab. Private: nothing leaves your device.
        </div>
        <div style={{ display: "flex", gap: 16, marginTop: 36 }}>
          {["2.5%", "52.5 tola silver", "7.5 tola gold"].map((t) => (
            <div key={t} style={{ display: "flex", fontSize: 28, fontWeight: 600, color: OG_COLORS.good, border: `3px solid ${OG_COLORS.good}`, borderRadius: 999, padding: "6px 22px" }}>{t}</div>
          ))}
        </div>
      </OgFrame>
    ),
    { ...size, fonts: await ogFonts() },
  );
}
