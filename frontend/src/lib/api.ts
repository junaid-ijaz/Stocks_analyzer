// Types mirror the FastAPI responses in backend/app/main.py.

export const API_URL = process.env.API_URL ?? "http://localhost:8000";

export type Section = "women" | "men" | "kids";

export const SECTIONS: { key: Section; label: string }[] = [
  { key: "women", label: "Women" },
  { key: "men", label: "Men" },
  { key: "kids", label: "Kids" },
];

/** sale: a real sale; few: a handful of markdowns; none: full price. */
export type SaleStatus = "sale" | "few" | "none";

export type Deal = {
  id: number;
  /** Its address in the brand's shop, and in ours (/p/<brand>/<handle>). Missing from deals saved before we kept it. */
  handle?: string;
  title: string;
  url: string;
  image: string | null;
  section: Section;
  price: number;
  was: number | null;
  off: number; // 0.4 = 40% off
  available: boolean;
  brand: string;
  brand_name?: string;
};

export type Sale = {
  status: SaleStatus;
  items: number;
  on_sale_items: number;
  share: number;
  max_off: number; // whole percent
  typical_off: number;
  buckets: { from: number; to: number; items: number }[];
  sections: { name: Section; items: number; max_off: number }[];
  /** False: the shop asked us to slow down part way, so this is from the first part of it. */
  complete?: boolean;
};

/** Designer and luxury labels, or everyday high-street and online brands. */
export type BrandKind = "everyday" | "designer";

export const KINDS: { key: BrandKind; label: string }[] = [
  { key: "everyday", label: "Everyday" },
  { key: "designer", label: "Designer" },
];

export type BrandSale = {
  slug: string;
  name: string;
  url: string;
  sections: Section[];
  kind?: BrandKind;
  /** true: shops of its own as well as online; false: it says it sells only online; null: we don't know. */
  shops?: boolean | null;
  /** Cities where it has its own shops, from its site's store list; null when we couldn't read the list. */
  cities?: string[] | null;
  /** The page on its own site that lists its shops, with every address. */
  store_page?: string | null;
  checked_at: string | null;
  failing: boolean;
  sale: Sale | null; // null: not read yet
  /** The sale on now: when we first saw it, and whether it was already on when we started following the brand. */
  since: { started_at: string; first_check: boolean } | null;
};

export type SalePeriod = { slug: string; started_at: string; ended_at: string | null; max_off: number; first_check: boolean };

/** A brand whose shop we can't read for prices: listed with a link only. */
export type OtherShop = { slug: string; name: string; url: string };

export type Sales = {
  brands: BrandSale[];
  elsewhere?: OtherShop[];
  /** The cities the city filter offers, biggest first. */
  cities?: string[];
  /** When we last read the brands' store lists. */
  stores_checked?: string | null;
  checked_at: string | null;
};
export type BrandPage = BrandSale & { deals: Deal[]; history: SalePeriod[] };

/** A price we saw, from the day we saw it until the next row. */
export type PricePoint = { at: string; price: number; was: number | null };

/**
 * Is the discount real? inflated: the shop's "was" price is well above what it sold for in the month
 * before the markdown; honest: it matches; unknown: we didn't see it at full price long enough to tell.
 */
export type PriceCheck = { status: "inflated" | "honest" | "unknown"; since: string; regular: number | null; real_off: number | null };

export type Product = {
  brand: string;
  brand_name: string;
  handle: string;
  title: string;
  url: string; // in the brand's own shop
  image: string | null;
  section: Section;
  product_type: string | null;
  price: number;
  was: number | null;
  off: number;
  available: boolean;
  /** No longer in the brand's shop. */
  gone: boolean;
  first_seen: string;
  last_seen: string;
};

export type ProductPage = Product & {
  history: PricePoint[];
  stats: { low: number; low_at: string; high: number; since: string; changes: number; lowest_now: boolean } | null;
  check: PriceCheck | null;
  more: Product[];
};

/** A piece whose "was" price is well above what it sold for before the sale. */
export type CaughtProduct = Product & { regular: number; real_off: number };

/**
 * Our page for a deal or product: /p/<brand>/<handle>. Null for a deal saved before we kept handles:
 * that read didn't save its products either, so it links to the brand's shop until the next read.
 */
export function productHref(p: { brand: string; handle?: string }): string | null {
  return p.handle ? `/p/${p.brand}/${encodeURIComponent(p.handle)}` : null;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Server-side fetch from the Python API. */
export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { cache: "no-store" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.detail ?? `API error ${res.status}`);
  }
  return res.json();
}
