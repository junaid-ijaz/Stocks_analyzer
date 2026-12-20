import Link from "next/link";
import Guide, { LiveBox, Part, guideMetadata } from "@/components/Guide";
import { caughtProducts, salesNow } from "@/lib/seo";
import { productHref } from "@/lib/api";
import { price } from "@/lib/format";

export const metadata = guideMetadata("real-sale");

export default async function RealSale() {
  const [sales, caught] = await Promise.all([salesNow(), caughtProducts(6)]);
  const brands = sales?.brands ?? [];
  // Where the headline is furthest from what most pieces are actually cut by.
  const gaps = brands
    .filter((b) => b.sale?.status === "sale")
    .map((b) => ({ b, s: b.sale!, gap: b.sale!.max_off - b.sale!.typical_off }))
    .sort((x, y) => y.gap - x.gap)
    .slice(0, 6);
  const few = brands.filter((b) => b.sale?.status === "few").length;
  return (
    <Guide slug="real-sale">
      {gaps.length > 0 && (
        <LiveBox title="“Up to” versus typical, today">
          <p>The brands where the biggest discount is furthest from the usual one:</p>
          <table className="mt-3 w-full text-left tabular-nums">
            <thead className="text-xs text-faint"><tr><th className="py-1.5 font-medium">Brand</th><th className="font-medium">Up to</th><th className="font-medium">Typically</th><th className="font-medium">Of the shop</th></tr></thead>
            <tbody className="divide-y divide-line border-t border-line">
              {gaps.map(({ b, s }) => (
                <tr key={b.slug}>
                  <td className="py-2 pr-2"><Link href={`/brands/${b.slug}`}>{b.name}</Link></td>
                  <td className="text-sale">{s.max_off}%</td>
                  <td>{s.typical_off}%</td>
                  <td>{Math.round(s.share * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          {few > 0 && <p className="mt-3">And {few} more brands have a few pieces reduced but not enough for us to call it a sale.</p>}
        </LiveBox>
      )}

      {caught && caught.length > 0 && (
        <LiveBox title="“Was” prices we've caught">
          <p>Pieces on sale now whose &ldquo;was&rdquo; price is well above what we saw them selling for in the month before:</p>
          <table className="mt-3 w-full text-left tabular-nums">
            <thead className="text-xs text-faint"><tr><th className="py-1.5 font-medium">Piece</th><th className="font-medium">Shop says</th><th className="font-medium">Really</th></tr></thead>
            <tbody className="divide-y divide-line border-t border-line">
              {caught.map((p) => (
                <tr key={`${p.brand}-${p.handle}`}>
                  <td className="py-2 pr-2"><Link href={productHref(p)!}>{p.title}</Link> <span className="text-faint">· {p.brand_name}</span></td>
                  <td className="whitespace-nowrap pr-2">{Math.round(p.off * 100)}% off {price(p.was!)}</td>
                  <td className="whitespace-nowrap text-sale">{p.real_off > 0 ? `${Math.round(p.real_off * 100)}% off ${price(p.regular)}` : `no cheaper than ${price(p.regular)}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </LiveBox>
      )}

      <Part title="“Up to” is about one piece">
        <p>
          A banner saying <strong>&ldquo;up to 70% off&rdquo;</strong> only promises that at least one piece is 70% off. The rest
          could be 20% off, or not reduced at all. It&apos;s not a lie, but it&apos;s not the whole story, and it&apos;s the number brands
          choose to show.
        </p>
        <p>Three numbers tell you much more:</p>
        <ul>
          <li><strong>How much is reduced.</strong> Twenty pieces reduced in a shop of two thousand is a clearance rail, not a sale.</li>
          <li><strong>The typical discount.</strong> What most reduced pieces are actually cut by. If it&apos;s 30% under an &ldquo;up to 70%&rdquo; banner, expect to pay closer to 70% of the price.</li>
          <li><strong>What&apos;s left in your size.</strong> The deepest cuts are often on the last few pieces in odd sizes.</li>
        </ul>
      </Part>

      <Part title="How we decide what's a sale">
        <p>We read the prices in each brand&apos;s own online shop every few hours, and we show all three numbers for every brand. Our rules:</p>
        <ul>
          <li>A piece counts as <strong>reduced</strong> when its price is 5% to 90% below the shop&apos;s own original price. Bigger &ldquo;discounts&rdquo; are usually mistakes in the shop&apos;s data, so we leave them out.</li>
          <li>A brand is <strong>on sale</strong> when at least 20 pieces, and at least a tenth of what&apos;s in stock, are reduced.</li>
          <li>Anything less is <strong>&ldquo;a few markdowns&rdquo;</strong>, and we say so.</li>
        </ul>
        <p>So when we say a brand is on sale, it really is, and its page shows how deep the sale goes, not just its best piece.</p>
        <p>
          We also keep every price change of every piece. When something is reduced, we compare the shop&apos;s &ldquo;was&rdquo; price
          with what it actually sold for in the month before. If the &ldquo;was&rdquo; price is more than 5% higher, the piece&apos;s page
          says so, and shows the real discount. Tap any deal on this site to see its price history.
        </p>
      </Part>

      <Part title="Before you buy">
        <ul>
          <li><strong>Check the &ldquo;was&rdquo; price.</strong> A discount is only as honest as the original price. If you know the piece, check it was really sold at that price before the sale. Open any deal on this site to see the prices we saw before it was reduced.</li>
          <li><strong>Read the exchange policy.</strong> Many shops don&apos;t exchange or refund sale items, or give store credit only. Check before you order.</li>
          <li><strong>Count the delivery charge.</strong> A small discount can disappear into shipping. Some brands deliver free over a set amount.</li>
          <li><strong>Compare online and in store.</strong> Shops in person sometimes run different offers; our <Link href="/brands">brand pages</Link> show where each brand has shops.</li>
          <li><strong>Unstitched? Add the tailoring.</strong> A cheap unstitched suit still needs stitching. See <Link href="/guides/fabric-words">what the words mean</Link>.</li>
        </ul>
      </Part>
    </Guide>
  );
}
