import { ImageResponse } from "next/og";
import { MARKET_DATA } from "@/lib/features";
import { fmt } from "@/lib/format";
import { OG_COLORS, OG_SIZE, OgFrame, ogFonts } from "@/lib/og";
import { stockSummary } from "@/lib/seo";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Share price, estimated fair value, financial health and dividend yield";

/** The link preview for a company: its price and the three figures people come for. */
export default async function Image({ params }: { params: Promise<{ symbol: string }> }) {
  const symbol = (await params).symbol.toUpperCase();
  // No figures (or no PSX data licence yet): still a tidy card with the symbol.
  const s = MARKET_DATA ? await stockSummary(symbol).catch(() => null) : null;

  // Same meaning as the badges on the site: green cheap, red dear, grey fair, amber "look closer".
  const label = s?.valuation_label;
  const labelColor = label === "Undervalued" ? OG_COLORS.good : label === "Overvalued" ? OG_COLORS.bad : label === "Fairly valued" ? OG_COLORS.neutral : OG_COLORS.warn;
  const tiles: [string, string, string | null][] = s
    ? [
        s.fair_value != null
          ? ["Fair value (estimate)", `Rs ${fmt(s.fair_value)}`, s.upside_pct != null ? `${Math.abs(s.upside_pct).toFixed(0)}% ${s.upside_pct >= 0 ? "above" : "below"} price` : null]
          : ["Fair value (estimate)", "—", label === "Loss-making" ? "None while loss-making" : "Not enough data yet"],
        ["Financial health", s.quality_score != null ? `${s.quality_score}/100` : "—", s.quality_grade ?? null],
        ["Dividend yield", s.dividend_yield_pct != null ? `${s.dividend_yield_pct.toFixed(1)}%` : "—", s.dividend_status === "Unknown" ? null : s.dividend_status ?? null],
      ]
    : [];

  return new ImageResponse(
    (
      <OgFrame>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", maxWidth: 720 }}>
            <div style={{ display: "flex", fontSize: 80, fontWeight: 600, letterSpacing: -2, lineHeight: 1 }}>{symbol}</div>
            <div style={{ display: "flex", fontSize: 30, color: OG_COLORS.muted, marginTop: 8 }}>{(s?.name ?? "Pakistan Stock Exchange").slice(0, 48)}</div>
          </div>
          {s?.price != null && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
              <div style={{ display: "flex", fontSize: 26, color: OG_COLORS.muted }}>Share price</div>
              <div style={{ display: "flex", fontSize: 60, fontWeight: 600 }}>Rs {fmt(s.price)}</div>
            </div>
          )}
        </div>
        {s?.valuation_label && (
          <div style={{ display: "flex", marginTop: 18 }}>
            <div style={{ display: "flex", fontSize: 26, fontWeight: 600, color: labelColor, border: `3px solid ${labelColor}`, borderRadius: 999, padding: "4px 20px" }}>{s.valuation_label}</div>
          </div>
        )}
        {tiles.length > 0 && (
          <div style={{ display: "flex", gap: 24, marginTop: 26 }}>
            {tiles.map(([label, value, note]) => (
              <div key={label} style={{ display: "flex", flexDirection: "column", flex: 1, background: "white", border: `2px solid ${OG_COLORS.line}`, borderRadius: 20, padding: "18px 26px" }}>
                <div style={{ display: "flex", fontSize: 24, color: OG_COLORS.muted }}>{label}</div>
                <div style={{ display: "flex", fontSize: 44, fontWeight: 600, marginTop: 2 }}>{value}</div>
                <div style={{ display: "flex", fontSize: 22, color: OG_COLORS.muted, marginTop: 2 }}>{note ?? " "}</div>
              </div>
            ))}
          </div>
        )}
      </OgFrame>
    ),
    { ...size, fonts: await ogFonts() },
  );
}
