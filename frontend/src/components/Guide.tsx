import type { Metadata } from "next";
import Link from "next/link";
import JsonLd, { breadcrumbLd } from "@/components/JsonLd";
import { CAPS } from "@/components/Sale";
import { GUIDES, GUIDES_UPDATED, GUIDE_BY_SLUG, type GuideSlug } from "@/lib/guides";
import { SITE_URL } from "@/lib/seo";

export function guideMetadata(slug: GuideSlug): Metadata {
  const g = GUIDE_BY_SLUG[slug];
  return {
    title: g.title,
    description: g.description,
    alternates: { canonical: `/guides/${slug}` },
    openGraph: { title: g.title, description: g.description, type: "article", url: `/guides/${slug}` },
  };
}

/** A piece of guide text: a heading and its paragraphs. */
export function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="font-display text-3xl font-normal leading-tight tracking-tight">{title}</h2>
      <div className="space-y-4 text-[1.05rem] leading-relaxed text-ink-soft [&_a]:underline [&_a]:decoration-gold [&_a]:underline-offset-4 [&_li]:pl-1 [&_strong]:font-medium [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">{children}</div>
    </section>
  );
}

/** The "right now" box: live numbers from the brands we follow, set beside the text. */
export function LiveBox({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <aside className="rounded-2xl border border-line bg-surface p-6">
      <div className={`${CAPS} flex items-center gap-2 text-sale`}>
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-sale motion-safe:animate-pulse" /> Right now
      </div>
      <h2 className="mt-2 font-display text-2xl leading-tight tracking-tight">{title}</h2>
      <div className="mt-4 text-sm leading-relaxed text-ink-soft [&_a]:underline [&_a]:decoration-gold [&_a]:underline-offset-4">{children}</div>
    </aside>
  );
}

/** A guide page: title, intro, the text, and the other guides. */
export default function Guide({ slug, children }: { slug: GuideSlug; children: React.ReactNode }) {
  const g = GUIDE_BY_SLUG[slug];
  const others = GUIDES.filter((x) => x.slug !== slug);
  return (
    <article className="mx-auto max-w-3xl space-y-12">
      <JsonLd data={[
        breadcrumbLd([["Sales", "/"], ["Guides", "/guides"], [g.short, `/guides/${slug}`]]),
        {
          "@type": "Article", headline: g.title, description: g.description, url: `${SITE_URL}/guides/${slug}`,
          dateModified: GUIDES_UPDATED, inLanguage: "en-PK",
          author: { "@type": "Organization", name: "Fairlight Value", url: SITE_URL },
          publisher: { "@type": "Organization", name: "Fairlight Value", url: SITE_URL },
        },
      ]} />
      <header className="rise">
        <nav aria-label="Breadcrumb" className={`${CAPS} text-faint`}>
          <Link href="/" className="hover:text-ink">All sales</Link> <span aria-hidden className="mx-1.5">/</span>
          <Link href="/guides" className="hover:text-ink">Guides</Link>
        </nav>
        <h1 className="mt-6 font-display text-4xl font-light leading-[1.08] tracking-tight sm:text-6xl">{g.title}</h1>
        <p className="mt-5 text-lg leading-relaxed text-muted">{g.intro}</p>
      </header>

      {children}

      <nav aria-labelledby="more-guides" className="border-t border-line pt-8">
        <h2 id="more-guides" className={`${CAPS} text-gold`}>More guides</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {others.map((x) => (
            <li key={x.slug}>
              <Link href={`/guides/${x.slug}`} className="group block h-full rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-ink/40">
                <span className="font-display text-xl leading-tight tracking-tight group-hover:text-sale">{x.title}</span>
                <span className="mt-2 block text-sm leading-relaxed text-muted">{x.intro}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </article>
  );
}
