import { SITE_URL } from "@/lib/seo";

/**
 * Structured data for search engines (schema.org JSON-LD), rendered into the page's HTML.
 * `<` is escaped so text in the data can never close the script tag.
 */
export default function JsonLd({ data }: { data: object | object[] }) {
  const graph = Array.isArray(data) ? { "@context": "https://schema.org", "@graph": data } : { "@context": "https://schema.org", ...data };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(graph).replace(/</g, "\\u003c") }} />;
}

const abs = (path: string) => (path.startsWith("http") ? path : `${SITE_URL}${path}`);

/** A free calculator or planner that runs in the browser. */
export function toolLd(name: string, path: string, description: string) {
  return {
    "@type": "WebApplication",
    name,
    url: abs(path),
    description,
    applicationCategory: "FinanceApplication",
    operatingSystem: "Any",
    isAccessibleForFree: true,
    inLanguage: "en-PK",
    offers: { "@type": "Offer", price: 0, priceCurrency: "PKR" },
  };
}

/** Questions and answers shown on the page, word for word. */
export function faqLd(faq: [string, string][]) {
  return {
    "@type": "FAQPage",
    mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
}

/** The trail from the home page to this one: [name, path] pairs, home first. */
export function breadcrumbLd(trail: [string, string][]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(path) })),
  };
}
