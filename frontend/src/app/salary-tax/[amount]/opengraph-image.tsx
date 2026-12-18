import { ImageResponse } from "next/og";
import { fmt } from "@/lib/format";
import { OG_COLORS, OG_SIZE, OgFrame, ogFonts } from "@/lib/og";
import { CURRENT, POPULAR_MONTHLY, lakh, parseMonthly, pay } from "@/lib/salaryTax";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Take-home pay and income tax on this salary";

export function generateStaticParams() {
  return POPULAR_MONTHLY.map((m) => ({ amount: String(m) }));
}

const rs = (n: number) => `Rs ${fmt(Math.round(n), 0)}`;

/** The link preview for one salary: the answer people want, readable in a chat thumbnail. */
export default async function Image({ params }: { params: Promise<{ amount: string }> }) {
  const monthly = parseMonthly((await params).amount) ?? 100_000;
  const p = pay(monthly * 12);
  const said = lakh(monthly);
  const tiles: [string, string, string][] = [
    ["Take-home a month", rs(p.takeHome / 12), OG_COLORS.good],
    ["Tax a month", rs(p.tax / 12), OG_COLORS.ink],
    ["Of your salary", `${fmt(p.effective * 100, 1)}%`, OG_COLORS.ink],
  ];
  return new ImageResponse(
    (
      <OgFrame note="Free, private calculators">
        <div style={{ display: "flex", fontSize: 34, color: OG_COLORS.muted }}>{`Salary tax ${CURRENT.label}, Pakistan`}</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 20, marginTop: 8 }}>
          <div style={{ display: "flex", fontSize: 84, fontWeight: 600, letterSpacing: -2 }}>{`${rs(monthly)} a month`}</div>
          {said && <div style={{ display: "flex", fontSize: 40, color: OG_COLORS.muted }}>{said}</div>}
        </div>
        <div style={{ display: "flex", gap: 24, marginTop: 40 }}>
          {tiles.map(([label, value, color]) => (
            <div key={label} style={{ display: "flex", flexDirection: "column", flex: 1, border: `2px solid ${OG_COLORS.line}`, borderRadius: 20, padding: "20px 26px" }}>
              <div style={{ display: "flex", fontSize: 26, color: OG_COLORS.muted }}>{label}</div>
              <div style={{ display: "flex", fontSize: 50, fontWeight: 600, color, marginTop: 6 }}>{value}</div>
            </div>
          ))}
        </div>
      </OgFrame>
    ),
    { ...size, fonts: await ogFonts() },
  );
}
