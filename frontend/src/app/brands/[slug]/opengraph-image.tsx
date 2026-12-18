import { ImageResponse } from "next/og";
import { OG_COLORS, OG_SIZE, OgFrame, ogFonts } from "@/lib/og";
import { brandPage, salesNow } from "@/lib/seo";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Is this brand on sale right now, and how big is the discount?";

export async function generateStaticParams() {
  const sales = await salesNow();
  const slugs = [...(sales?.brands ?? []), ...(sales?.elsewhere ?? [])].map((b) => ({ slug: b.slug }));
  return slugs.length ? slugs : [{ slug: "gul-ahmed" }];
}

/** The link preview for a brand: "Gul Ahmed sale · Up to 70% off", as shared on WhatsApp and the like. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const b = await brandPage(slug);
  const name = b?.name ?? (await salesNow())?.elsewhere?.find((e) => e.slug === slug)?.name ?? "Pakistan";
  const s = b?.sale;
  return new ImageResponse(
    (
      <OgFrame>
        <div style={{ display: "flex", fontSize: 92, letterSpacing: -3, lineHeight: 1.05 }}>
          {name}&nbsp;<span style={{ color: OG_COLORS.sale }}>sale</span>
        </div>
        <div style={{ display: "flex", fontSize: 44, marginTop: 28, color: s?.status === "sale" ? OG_COLORS.sale : OG_COLORS.muted }}>
          {s?.status === "sale" ? `On now · up to ${s.max_off}% off · ${s.on_sale_items.toLocaleString("en-PK")} pieces`
            : s?.status === "few" ? `A few pieces up to ${s.max_off}% off`
            : s ? "Not on sale right now" : "Is it on sale right now?"}
        </div>
      </OgFrame>
    ),
    { ...size, fonts: await ogFonts() },
  );
}
