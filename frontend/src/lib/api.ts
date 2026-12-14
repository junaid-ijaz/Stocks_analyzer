// Types mirror the FastAPI responses in backend/app/main.py.

export const API_URL = process.env.API_URL ?? "http://localhost:8000";

export type RefreshState = { running: boolean; phase: "companies" | "financials" | "dividends" | "insiders" | null; done: number; total: number; errors: string[]; finished_at: string | null };

export type MarketRow = {
  symbol: string;
  name: string;
  price: number | null;
  change: number | null;
  change_pct: number | null;
  weight_pct: number | null;
  volume: number | null;
  market_cap: number | null;
  sector?: string | null;
  pe?: number | null;
  fair_value?: number | null;
  upside_pct?: number | null;
  valuation_label?: string;
  valuation_confidence?: "High" | "Medium" | "Low" | null;
  quality_score?: number | null;
  quality_grade?: string;
  quality_limited?: boolean;
  range_position_pct?: number | null;
  change_1y_pct?: number | null;
  shariah?: boolean | null;
  dividend_status?: DividendStatus;
  dividend_yield_pct?: number | null;
  dividend_yield_is_minimum?: boolean;
};

export type SearchCompany = { symbol: string; name: string; sector: string | null; price: number | null; change_pct: number | null; market_cap: number | null };

export type DividendStatus = "Pays dividends" | "No recent dividend" | "Unknown";

export type Dividends = {
  status: DividendStatus;
  dps_last_12m: number | null;
  yield_pct: number | null;
  payout_ratio_pct: number | null;
  source: string;
  by_year: { year: number; amount: number; partial: boolean; payments: { date: string; amount: number }[] }[];
  months: { month: number; times: number; chances: number; usual: boolean }[];
  sustainability: { level: "Good" | "Fair" | "Weak"; why: string } | null;
  declared: { date: string; kind: string | null; per_share: number; percent: number | null; bonus_percent: number | null; url: string; quote: string | null; in_last_year: boolean }[];
  paid_announcements: { date: string; title: string; url: string | null }[];
  last_12m_is_minimum: boolean;
  covers_since: string | null;
  letters_read: number;
  letters_undecided: number;
  complete: boolean;
  checking?: boolean;
};

export type Group = "all" | "kse100" | "kse30";

/** How fresh a group's prices are (see /api/market/prices). */
export type PricesStatus = {
  /** When the prices were fetched from PSX (ISO time), or null if never. */
  as_of: string | null;
  /** True while newer prices are being fetched in the background. */
  updating: boolean;
  /** True when PSX is surely not trading, so prices won't change. */
  market_closed: boolean;
  /** Seconds until the user may ask for fresh prices again (once a minute). */
  refresh_in_seconds: number;
};

export type Market = { group: Group; required_return: number; stocks: MarketRow[]; loaded: number; refresh: RefreshState; prices: PricesStatus; disclaimer: string };

export type Table = Record<string, Record<string, number | null>>;

export type Company = {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  change: number | null;
  change_pct: number | null;
  as_of: string | null;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  ldcp: number | null;
  week52_low: number | null;
  week52_high: number | null;
  pe_ttm: number | null;
  change_1y_pct: number | null;
  change_ytd_pct: number | null;
  market_cap: number | null;
  shares: number | null;
  face_value: number | null;
  free_float_pct: number | null;
  description: string | null;
  fiscal_year_end: string | null;
  annual: Table;
  quarterly: Table;
  ratios: Table;
};

export type Method = { name: string; value: number; explain: string };

export type Valuation = {
  price: number | null;
  ttm_eps: number | null;
  ttm_eps_source: string;
  pe: number | null;
  growth_used: number;
  growth_source: string;
  assumptions: { cost_of_equity: number; terminal_growth: number };
  methods: Method[];
  skipped: { name: string; reason: string }[];
  pe_reference: number | null;
  pe_reference_source: string | null;
  base_eps: number | null;
  fair_value: number | null;
  fair_low: number | null;
  fair_high: number | null;
  upside_pct: number | null;
  label: string;
  range_position_pct: number | null;
  note?: string;
  confidence: "High" | "Medium" | "Low" | null;
  confidence_reason: string | null;
  earnings_stable?: boolean;
};

export type QualityPart = { score: number; detail: string; weight: number };

export type Quality = {
  score: number | null;
  grade: string;
  limited: boolean;
  parts: Record<string, QualityPart>;
  strengths: string[];
  risks: string[];
  missing: string[];
  not_applicable: string[];
  ratios: {
    applicable: boolean;
    period: string | null;
    roe_pct: number | null;
    debt_to_equity: number | null;
    interest_cover: number | null;
    equity_to_assets_pct: number | null;
    book_value: number | null;
    pb: number | null;
    cash_conversion: number | null;
    ocf: number | null;
    fcf: number | null;
  };
};

export type NewsItem = {
  date: string;
  title: string;
  category: string;
  url: string | null;
  sentiment: "positive" | "negative" | "neutral";
  impact: "high" | "medium" | "low";
  event_type: string;
  summary: string;
  source: "rules" | "claude";
};

export type Peer = {
  symbol: string;
  name: string;
  price: number | null;
  pe: number | null;
  eps_growth_pct: number | null;
  roe_pct: number | null;
  debt_to_equity: number | null;
  dividend_yield_pct: number | null;
  dividend_yield_is_minimum: boolean;
  quality_score: number | null;
  quality_limited: boolean;
  upside_pct: number | null;
  market_cap: number | null;
};

export type VerdictLabel = "Attractive" | "Potentially Undervalued" | "Cheap but Weak" | "Fairly Valued" | "Potentially Overvalued" | "Avoid / High Risk" | "Insufficient Data";

export type Targets = {
  scenarios: { name: string; price: number; change_pct: number; total_return_pct: number }[];
  dividend: number | null;
  growth_used: number;
  swing: number;
  explain: string;
};

/** Buying and selling plan. Margins and points are percentages of fair value; negative points are good. */
export type Buying = {
  action: "Buy" | "Almost" | "Wait" | "Expensive" | "Avoid" | "No price";
  if_not_owned: string;
  if_owned: string;
  tip: string | null;
  avoid: string[];
  factors: { name: string; points: number; why: string }[];
  base_margin: number;
  raw_margin: number;
  margin: number;
  margin_min: number;
  margin_max: number;
  strategies: { name: string; margin: number; price: number }[];
  position: string | null;
  sell: { some: number; rest: number; hold_pct: number } | null;
  review: { price: number; why: string } | null;
};

export type Earnings = {
  annual: { year: number; eps: number }[];
  quarters: { label: string; eps: number }[];
  latest: { year: number; eps: number } | null;
  previous: { year: number; eps: number } | null;
  growth_pct: number | null;
  ttm: number | null;
  projected: number | null;
  restated: string[];
  pe_history: { year: number; pe: number }[];
  pe_average: number | null;
  earnings_yield_pct: number | null;
  pe_target: number | null;
};

export type Risks = { overall: "Low" | "Medium" | "High" | null; items: { level: "High" | "Medium" | "Sector"; title: string; why: string }[]; company_count: number };

export type Technical = {
  available: boolean;
  reason?: string;
  as_of?: string;
  sma50?: number | null;
  sma200?: number | null;
  rsi?: number | null;
  support?: number[];
  resistance?: number[];
  volume_change_pct?: number | null;
  short_trend?: "Up" | "Down" | "Flat" | null;
  long_trend?: "Up" | "Down" | "Flat" | null;
  trend: "Positive" | "Negative" | "Neutral" | null;
  notes: string[];
  performance: { period: string; price_pct: number | null; total_pct: number | null }[];
};

export type Outlook = {
  verdict: { label: VerdictLabel; why: string; confidence: "High" | "Medium" | "Low"; confidence_reason: string };
  price_status: { kind: "delayed" | "close" | "old" | "unknown"; text: string; as_of: string | null; previous_close: number | null };
  targets: Targets | null;
  buying: Buying;
  earnings: Earnings;
  risks: Risks;
  technical: Technical;
  completeness: { pct: number; have: number; total: number; missing: string[] };
  basis: { same: boolean | null; gap_pct: number | null; year: string | null };
  analysed_at: string;
};

type InsiderTotal = { shares: number; value: number; people: number };

/** Trades by the company's own directors, executives and big shareholders. For information only. */
export type Insiders = {
  trades: { date: string; person: string; role: string | null; action: string; market: string; shares: number; price: number | null; held: number | null; held_pct: number | null; filed: string; url: string }[];
  unread: { filed: string; url: string }[];
  bought: InsiderTotal;
  sold: InsiderTotal;
};

export type Alert = { id: number; symbol: string; direction: "above" | "below"; target: number; created_at: string; triggered_at: string | null; triggered_price: number | null; seen: boolean };

/** The visitor: user is null when signed out. */
export type Me = {
  email_available: boolean;
  user: { name: string; email: string; email_alerts: boolean } | null;
  watchlist: string[];
  alerts: Alert[];
  holdings: Record<string, { shares: number; cost: number | null }>;
};

export type NewsSummary = { tone: string; score: number };

export type StockAnalysis = {
  company: Company;
  required_return: number;
  valuation: Valuation;
  quality: Quality;
  dividends: Dividends;
  outlook: Outlook;
  peers: Peer[];
  shariah: { compliant: boolean | null; source: string };
  news: NewsItem[];
  news_summary: NewsSummary;
  price_history: { day: string; close: number; volume: number | null }[];
  disclaimer: string;
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Server-side fetch from the Python API. Not cached: prices change during the day. */
export async function apiGet<T>(path: string): Promise<T> {
  // Pass on the user's own required return (see RequiredReturn.tsx).
  const { cookies } = await import("next/headers");
  const own = (await cookies()).get("required_return")?.value;
  const headers: HeadersInit = own && /^[\d.]{1,5}$/.test(own) ? { Cookie: `required_return=${own}` } : {};
  const res = await fetch(`${API_URL}${path}`, { cache: "no-store", headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.detail ?? `API error ${res.status}`);
  }
  return res.json();
}

export type Effect = "positive" | "negative" | "mixed" | "neutral";

export interface MarketNewsItem {
  kind: "news" | "company";
  title: string;
  url: string;
  source: string;
  published: string;
  date_only: boolean;
  effect: Effect;
  scope: "market" | "sector" | "company" | "none";
  why: string;
  /** company_only: the news is about one company in this sector, not all of them. */
  sectors: { name: string; effect: Effect; company_only?: boolean }[];
  companies: { symbol: string; name: string }[];
  also: { source: string; url: string }[];
}

export interface MarketNews {
  items: MarketNewsItem[];
  checked_at: string | null;
  failed: string[];
  days: number;
  sources: string[];
}

export type MoodLean = "positive" | "negative" | "mixed" | "quiet";
export type MoodResult = "right" | "wrong" | "flat" | null;

export interface MoodHeadline {
  title: string;
  url: string;
  source: string;
  why: string;
  published: string;
  scope: "market" | "sector" | "company";
  sectors: string[];
}

export interface MoodReading {
  lean: MoodLean;
  score: number;
  positive: number;
  negative: number;
  counted: number;
  counted_positive: number;
  counted_negative: number;
  top_good: MoodHeadline[];
  top_bad: MoodHeadline[];
}

export interface NewsMood {
  target_day: string;
  last_close: string;
  /** The market is open: reading is the call made before the open. */
  trading: boolean;
  reading: MoodReading | null;
  open_pct?: number | null;
  close_pct?: number | null;
  result?: MoodResult;
  record: {
    right: number;
    scored: number;
    flat: number;
    started: string | null;
    days: { day: string; lean: MoodLean; counted: number; open_pct: number; close_pct: number | null; result: MoodResult }[];
  };
}

export interface Holding {
  symbol: string;
  name: string;
  shares: number;
  cost: number | null;
  price: number | null;
  value: number | null;
  change_pct: number | null;
  gain: number | null;
  gain_pct: number | null;
  weight: number | null;
  sector: string;
  label: string | null;
  upside_pct: number | null;
  health: number | null;
}

export interface Portfolio {
  holdings: Holding[];
  total: { value: number; today: number | null; gain: number | null; gain_pct: number | null; gain_covers_all: boolean; dividends: number; dividends_minimum: boolean } | null;
  sectors: { name: string; weight: number }[];
  checks: { level: "problem" | "watch" | "unknown" | "good"; title: string; text: string }[];
  scenarios: { title: string; why: string; helped_pct: number; hurt_pct: number; helped: string[]; hurt: string[] }[];
  news: MarketNewsItem[];
}

export type IncomePeriod = "month" | "quarter" | "year";
export type TaxStatus = "filer" | "nonfiler" | "none";

export interface IncomePick {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  yield_pct: number;
  payout_pct: number | null;
  health: number | null;
  label: string;
  shariah: boolean | null;
  months: number[];
  shares: number;
  invest: number;
  weight: number;
  yearly_dividend: number;
  yearly_after_tax: number;
  passed: boolean;
  reason: string | null;
}

export interface IncomeTestCompany {
  symbol: string;
  missing: boolean;
  why?: string;
  bought_on?: string;
  bought_at?: number;
  shares?: number;
  cost?: number;
  now_at?: number;
  value?: number;
  price_change_pct?: number;
  dividends?: number;
  payments?: { date: string; per_share: number; amount: number }[];
}

export interface IncomeTest {
  months: number;
  start: string;
  end: string;
  tax_rate: number;
  invested: number;
  value_now: number;
  dividends: number;
  price_change_pct: number | null;
  total_return_pct: number | null;
  goal: number;
  goal_met_pct: number | null;
  per_month: { month: string; amount: number }[];
  companies: IncomeTestCompany[];
  tested: number;
  missing: number;
}

export interface IncomeOption {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  yield_pct: number;
  payout_pct: number | null;
  health: number | null;
  label: string;
  shariah: boolean | null;
  months: number[];
  passed: boolean;
  reason: string | null;
  picked: boolean;
}

export interface IncomePlan {
  amount: number;
  period: IncomePeriod;
  tax: TaxStatus;
  tax_rate: number;
  count: number;
  shariah_only: boolean;
  chosen_by: "us" | "you";
  options: IncomeOption[];
  picks: IncomePick[];
  total: { invest: number; yearly: number; yearly_after_tax: number; tax: number; per_period_after_tax: number; yield_pct: number } | null;
  months: { month: number; amount: number }[];
  considered: number;
  qualified: number;
  left_out: { reason: string; count: number }[];
}

/** A stock broker, from PSX's own lists. */
export type Broker = {
  code: string;
  name: string;
  status: string;
  active: boolean;
  trading_only: boolean;
  licence: string | null;
  city: string | null;
  address: string | null;
  phones: string[];
  email: string | null;
  website: string | null;
  online: boolean;
  /** PSX's monthly rank in each list the broker appears in, e.g. { active: 1, new: 2 }. */
  ranks: Partial<Record<RankingKey, number>>;
};

export type RankingKey = "active" | "new" | "investors" | "value" | "volume";

export type BrokerList = {
  updated_at: string;
  period: string | null;
  online_list_date: string | null;
  rankings: { key: RankingKey; title: string; hint: string; entries: { rank: number; name: string; code: string | null }[] }[];
  brokers: Broker[];
};
