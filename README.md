# Fairlight Value

fairlightvalue.com: Pakistan Stock Exchange companies, clearly valued.

Analysis of all Pakistan Stock Exchange companies (or only the KSE-100 or KSE-30):

- **Valuation**: is the price cheap or expensive? A fair-value range from three earnings-based methods
  (relative P/E vs sector, earnings power, 5-year earnings DCF), with a confidence level and the working shown.
- **Buying and selling prices**: fair value minus a safety discount. The discount starts at 25%; good points (health,
  dividends, trend) shrink it and bad points (warnings, uncertainty, bad news) grow it, between 12% and 50%. Every point
  is shown with its reason. Rules: `backend/app/analysis/plan.py`.
- **Insider transactions**: trades by directors, executives and big shareholders, read from PSX filings with offline
  OCR and saved as they appear. For information only; they don't affect any price. See `backend/app/insiders.py`.
- **Quality score (0–100)**: is the business sound? Profitability, growth, consistency and the latest quarter.
- **Announcements**: each company filing is tagged positive / negative / neutral, with likely impact.
  Keyword rules by default; Claude when an Anthropic API key is set.
- **Shariah compliance**: from membership of PSX's KMI All Share Index, the index of Shariah-compliant stocks
  (reviewed twice a year).
- **Dividends**: whether the company pays, amounts declared, 12-month total, yield and payout ratio. Read from
  the company's results letters on PSX; scanned letters need Claude (set an API key).
- **Charts**: 5-year candlestick price chart (daily prices from Yahoo Finance's unofficial chart data), P/E / quality / fair-value
  gap vs sector peers, margin trend, annual and quarterly financials; on the market page, a valuation map
  (quality vs gap to fair value) and today's sector moves.
- **News**: business headlines from Pakistani newspapers' RSS feeds, with the likely effect on the market and each sector.
  Keyword rules on the headline; never used in valuations. See `backend/app/analysis/market_news.py`.
- **Portfolio check-up**: for signed-in users' own shares: spread, valuation, health, what-if scenarios and related news.
- **Dividend income planner** (`/dividends`): for an income a month, quarter or year, how much to invest and in which
  steady dividend payers, after dividend tax. Rules: `backend/app/analysis/income.py`. Information, not advice.
  "Test this plan on the past" buys the same picks 6 months, 1, 2 or 3 years ago and shows the dividends they paid
  and what the shares are worth now (`backend/app/analysis/income_backtest.py`, `/api/income-backtest`).
- **News mood** (home page and `/news`): whether the headlines since the last close lean positive or negative for the next
  session, weighted by how much of the KSE-100 each story touches. The call is fixed at the open and scored against the
  KSE-100's opening move (`backend/app/analysis/news_mood.py`, `backend/app/market_mood.py`). Never used in valuations.
- **Track record**: each trading day's ratings are saved after the close and never changed, while the API is running
  (`backend/app/track_record.py`). The page that shows the results comes later.
- **Market screen**: table of all stocks, KSE-100 or KSE-30, with filters (cheap & strong, undervalued, near 52-week low, Shariah
  compliant, pays dividends, by sector).

## Run it

You need [uv](https://docs.astral.sh/uv/) and Node 20+.

```bash
# 1. API (port 8000). On first start it loads all ~560 companies from PSX: about 20 minutes,
# KSE-100 first, then reads KSE-100 dividend letters. Other letters are read when a stock is opened.
cd backend
cp .env.example .env          # optional: add ANTHROPIC_API_KEY for AI news analysis
uv run uvicorn app.main:app --port 8000

# 2. Website (port 3000), in a second terminal
cd frontend
npm install
npm run dev
```

Open http://localhost:3000.

### Sign-in, watchlists and alerts

Google sign-in uses the Firebase project in `frontend/src/lib/firebase.ts` and `firebase_project_id` in `backend/app/config.py`;
change both to use another. That project needs Google enabled under Authentication > Sign-in method.

For alert emails, set `PSX_SMTP_USER` and `PSX_SMTP_PASSWORD` (a Gmail app password) in `backend/.env`.

When you deploy, set `PSX_SITE_URL` to the site's https address, and add its domain under Firebase's Authentication > Settings >
Authorized domains. Alerts are checked only while the API runs.

### Visitor statistics

Google Analytics, set up in `frontend/src/components/Analytics.tsx`. Visits on localhost aren't counted unless you open a page
with `?analytics=test`.

Tests: `cd backend && uv run pytest`.

## Deploy

Production runs on the `shared-ue1` EC2 server (us-east-1): the API as the `fairlight-api` service on
127.0.0.1:8010, the website as `fairlight-web` on 127.0.0.1:3010, with Caddy in front for HTTPS
(fairlightvalue.com, fairlight.msn72.com, api.fairlightvalue.com). From your machine, with the AWS CLI logged in:

```bash
deploy/deploy.sh backend    # or: frontend, all
```

It builds locally, uploads through the private S3 bucket `fairlightvalue-deploy-204648514809`, and installs over
SSM, so no SSH is needed. The server's `backend/.env` and `backend/data/` (the database) are never overwritten; edit
`.env` on the server and run `sudo systemctl restart fairlight-api`. Logs: `journalctl -u fairlight-api -f`
(or `fairlight-web`). The previous website build is kept in `/home/ubuntu/fairlight/frontend.prev` for rollback.

## How it works

```
Next.js (frontend/)  ──/api/* proxy──>  FastAPI (backend/app/main.py)
                                          ├─ psx.py       fetch PSX pages, cached, 1 request per 1.5 s
                                          ├─ parser.py    read company and index pages
                                          ├─ analysis/    valuation.py, quality.py, news.py
                                          └─ db.py        SQLite: page cache, snapshots, daily prices, news analysis
```

**Data source.** The PSX Data Portal (dps.psx.com.pk) public pages: company quote, 4 years of annual and
quarterly sales / profit / EPS, margins, and announcements; index pages (ALLSHR, KSE100, KSE30) for the lists of stocks.
The portal has no public API, so if PSX changes its HTML, `tests/test_parser.py` fails first and the
selectors in `parser.py` need updating.

**Valuation settings** live in `backend/app/config.py` and can be overridden in `.env`
(`PSX_COST_OF_EQUITY`, `PSX_TERMINAL_GROWTH`).

## Known limits

- PSX publishes no balance sheet or cash flow, so debt, cash flow and dividends aren't scored yet.
- Price history comes from an unofficial Yahoo Finance endpoint (SYMBOL.KA) and could stop working. If it does,
  charts use the last saved copy, then the daily closes the app records itself.
- Dividends: PSX's company page links only the latest ~5 results filings, so the 12-month dividend total
  is marked as a minimum ("≥") when those filings don't reach back a full year. About half the letters are
  scanned images: without an Anthropic API key their amounts aren't read, and the status may be "Unknown".
- Shariah status reflects the current KMI All Share Index list; confirm with a Shariah advisor or your
  broker's list before relying on it.
- Before going public, check PSX's and Capital Stake's terms of use. Their data is licensed, and
  republishing it commercially needs permission or a paid data feed.

## Roadmap

1. Financial statements source (balance sheet, cash flow) → debt checks, Piotroski F-score, dividend yield.
2. Market news (Business Recorder, Dawn business) and macro events (SBP rate decisions, CPI), with Claude.
3. Accounts, watchlists and alerts (price crosses fair value, new high-impact announcement).
4. Portfolio tracker; scheduled daily refresh; PostgreSQL + background worker for production.

*For information and education only, not investment advice.*

## Stock page: how the numbers are made

All calculations are in `backend/app/analysis/` (the UI only displays them, apart from the calculator in `frontend/src/lib/calc.ts`).

| Shown | Method | Code |
|---|---|---|
| Fair value | Median of the models that suit the company: sector P/E, earnings power, earnings DCF, free-cash-flow DCF, dividend discount, or book value and ROE (banks and financial companies) | `valuation.py` |
| 12-month target | Fair value plus a year of expected growth; bear/bull from how much yearly EPS swings (10-40%) | `outlook.py` |
| Buying price | Fair value x (1 - margin); margins are settings (`PSX_MARGIN_*`) | `outlook.py` |
| Financial health | Profitability 30, growth 25, debt and stability 25, cash flow 20; missing parts re-weighted; capped at 69 ("Limited data") without debt or cash figures. Growth counts the latest year 60%, earlier years 40% | `quality.py` |
| Verdict | Price gap + health + risk + confidence + data completeness | `outlook.py` |
| Trend, RSI, returns | Daily prices | `technical.py` |

Sources: PSX pages (price, EPS, sales, profit, announcements); Yahoo Finance's unofficial endpoints (daily prices, splits, dividends, group balance sheet and cash flow; kept 7 days). Required return and long-run growth are assumptions in `config.py`, changeable with `PSX_` variables in `backend/.env`.

Tests: `cd backend && uv run pytest`, `cd frontend && npm test`.
