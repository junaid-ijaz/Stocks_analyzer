import Link from "next/link";
import Guide, { LiveBox, Part, guideMetadata } from "@/components/Guide";
import { salesNow } from "@/lib/seo";

export const metadata = guideMetadata("fabric-words");

type Word = [string, string];

const WAYS: Word[] = [
  ["Unstitched", "Fabric only, cut to length for you to have tailored. Usually cheaper, and you choose the fit. Remember to add the cost of stitching."],
  ["3-piece", "Unstitched fabric for a shirt, a dupatta and a trouser (or shalwar)."],
  ["2-piece", "Two of the three: usually shirt and trouser, or shirt and dupatta."],
  ["Pret", "Ready to wear: stitched in standard sizes, so you can wear it straight away. From the French prêt-à-porter."],
  ["Luxury pret", "Ready-to-wear pieces with heavier work, such as embroidery or embellishment, at a higher price."],
  ["Formals", "Party and wedding wear: rich fabrics and heavy work. The priciest pieces, and often the deepest cuts at the end of a season."],
  ["Festive", "Collections made for Eid and other celebrations, launched just before them at full price."],
];

const FABRICS: Word[] = [
  ["Lawn", "Light, fine, breathable cotton: the summer staple, usually printed or embroidered. Launches in spring; on sale in summer end-of-season sales."],
  ["Cambric", "Cotton a little heavier and smoother than lawn. For spring, autumn and cooler summer days."],
  ["Khaddar", "Thick, slightly coarse cotton for winter. Holds its shape and keeps you warm."],
  ["Karandi", "A textured, slightly rough winter fabric, often a blend. Warmer and dressier than khaddar."],
  ["Marina", "A soft, brushed winter fabric, warm and easy to wear."],
  ["Linen", "In Pakistani winter collections, \"linen\" is often a blend with a linen-like look and feel, rather than pure linen."],
  ["Chiffon, organza, silk", "Light, sheer or shiny fabrics for formals and dupattas."],
  ["Jacquard", "Fabric with the pattern woven in rather than printed, so it shows on both sides."],
  ["Wash & wear", "Easy-care blend used for men's shalwar kameez: it needs little ironing."],
];

const CLOTHES: Word[] = [
  ["Kurta and kurti", "A long shirt; a kurti is the shorter version, often worn with jeans or trousers."],
  ["Shalwar kameez", "A long shirt (kameez) with loose, gathered trousers (shalwar)."],
  ["Dupatta", "A long scarf worn with a suit, often the most decorated piece."],
  ["Co-ord set", "A matching top and trousers sold together."],
  ["Waistcoat", "A sleeveless jacket worn over kurta or shalwar kameez, especially for weddings and Eid."],
];

function Words({ words }: { words: Word[] }) {
  return (
    <dl className="divide-y divide-line border-y border-line">
      {words.map(([w, meaning]) => (
        <div key={w} className="grid gap-1 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-6">
          <dt className="font-display text-lg text-ink">{w}</dt>
          <dd className="text-base">{meaning}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function FabricWords() {
  const sales = await salesNow();
  const count = (section: string) => (sales?.brands ?? []).filter((b) => b.sale?.status === "sale" && b.sale.sections.some((s) => s.name === section)).length;
  return (
    <Guide slug="fabric-words">
      {sales && (
        <LiveBox title="On sale today">
          <p>
            <Link href="/sale/women">{count("women")} brands</Link> have a women&apos;s sale on, <Link href="/sale/men">{count("men")}</Link> a
            men&apos;s sale and <Link href="/sale/kids">{count("kids")}</Link> a kids&apos; sale.
          </p>
        </LiveBox>
      )}

      <Part title="How it's sold">
        <Words words={WAYS} />
      </Part>

      <Part title="The fabrics">
        <p>The fabric tells you the season, and the season tells you when it&apos;s cheapest: summer fabrics are reduced in the summer sales, winter fabrics in the winter sales. See <Link href="/guides/sale-calendar">the sale calendar</Link>.</p>
        <Words words={FABRICS} />
      </Part>

      <Part title="The clothes">
        <Words words={CLOTHES} />
      </Part>
    </Guide>
  );
}
