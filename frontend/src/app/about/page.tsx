import type { Metadata } from "next";
import Link from "next/link";
import JsonLd from "@/components/JsonLd";
import { CAPS } from "@/components/Sale";
import SuggestBrand from "@/components/SuggestBrand";
import { ADS_ON } from "@/lib/consent";
import { SITE_URL } from "@/lib/seo";
import { CONTACT_EMAIL } from "@/lib/site";

export const metadata: Metadata = {
  title: "About Fairlight Value",
  description: "Who we are, how we check which Pakistani clothing brands are really on sale, and how to reach us.",
  alternates: { canonical: "/about" },
};

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-line pt-8 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10">
      <h2 className="font-display text-2xl font-normal leading-tight tracking-tight">{title}</h2>
      <div className="space-y-4 leading-relaxed text-ink-soft [&_a]:underline [&_a]:decoration-gold [&_a]:underline-offset-4 [&_li]:pl-1 [&_strong]:font-medium [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">{children}</div>
    </section>
  );
}

const STEPS = [
  ["We read each brand's own shop", "Every few hours we read the price list in each brand's official online shop: the same prices you'd pay at checkout. Not banners, not adverts, not what someone posted."],
  ["We check the discounts are real", "A piece counts as reduced when its price is below the shop's own original price, by 5% to 90%. Clothes only: perfume, shoes and home goods are left out."],
  ["We call it a sale only when it is one", "A brand is \"on sale\" when at least 20 pieces, and at least a tenth of what's in stock, are reduced. A handful of markdowns isn't a sale, and we say so."],
  ["We keep the history", "We note when each sale starts and ends, so you can see how often a brand has one and how deep it goes."],
] as const;

export default function AboutPage() {
  return (
    <article className="mx-auto max-w-4xl space-y-10">
      <JsonLd data={{ "@type": "AboutPage", name: "About Fairlight Value", url: `${SITE_URL}/about`, about: { "@type": "Organization", name: "Fairlight Value", url: SITE_URL, email: CONTACT_EMAIL } }} />

      <header className="rise max-w-2xl">
        <div className={`${CAPS} text-gold`}>About</div>
        <h1 className="mt-5 font-display text-5xl font-light leading-[1.05] tracking-tight sm:text-6xl">The sale, <em className="font-normal text-sale">not the banner</em></h1>
        <p className="mt-5 text-lg leading-relaxed text-muted">
          &ldquo;Up to 70% off&rdquo; can mean three pieces. Fairlight Value reads the prices in each brand&apos;s own shop and tells you which
          Pakistani clothing brands are really on sale right now, how deep the discounts go, and where the best deals are.
        </p>
      </header>

      <Part title="Who we are">
        <p>Fairlight Value is a small, independent website for shoppers in Pakistan, made because finding out who&apos;s actually on sale meant opening ten shops one by one.</p>
        <p>We are not connected to any brand, and no brand pays to be listed or to be shown first. Brands are ordered by their real discounts, nothing else.</p>
      </Part>

      <Part title="How it works">
        <ol className="space-y-5">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-3">
              <span className="font-display text-2xl leading-none text-gold">{i + 1}</span>
              <span><strong className="block">{title}</strong><span className="mt-1 block">{text}</span></span>
            </li>
          ))}
        </ol>
        <p>Prices can change between our checks, and shops in person sometimes have different offers, so always check the price on the brand&apos;s site before you buy.</p>
      </Part>

      <Part title="What you can do here">
        <ul>
          <li><Link href="/">See which brands are on sale now</Link>, for women, men or kids, by discount or by city.</li>
          <li><Link href="/deals">Browse the deepest discounts</Link> across every brand.</li>
          <li><Link href="/brands">Look up any brand</Link>, with its sale history and where its shops are.</li>
          <li>Sign in with Google to get an email when a brand you follow starts a sale.</li>
        </ul>
      </Part>

      <Part title="Keeping it free">
        <p>
          Fairlight Value is free to use.{" "}
          {ADS_ON
            ? <>To pay for it, we show ads from Google. Ads never change which brands we list or how we rank them, and they&apos;re kept apart from the brands&apos; own links. You can choose how ads use cookies in <Link href="/privacy">our privacy policy</Link>.</>
            : <>We may show ads from Google in future to pay for it; if we do, they will never change which brands we list or how we rank them.</>}
        </p>
      </Part>

      <Part title="Get in touch">
        <p>Spotted a wrong price, a sale we missed, or a brand we should add? Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. We read everything.</p>
        <p>Brand owners: if your shop is listed and something looks wrong, tell us and we&apos;ll put it right.</p>
      </Part>

      <SuggestBrand />
    </article>
  );
}
