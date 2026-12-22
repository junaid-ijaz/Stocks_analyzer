# Fairlight Value

fairlightvalue.com: which brands in Pakistan are on sale right now, how big the discounts really are, and the best deals.

- **Sales right now** (`/`): every brand we follow, those on sale first, with the biggest discount, the typical discount,
  how much of the shop is reduced and when the sale started. Filter by women, men or kids. Clothing only.
- **Best deals** (`/deals`): the biggest discounts on items in stock across every brand, linking to the brand's own shop.
- **Product pages** (`/p/<brand>/<handle>`): one piece's price history, the lowest price we've seen, and whether
  its "was" price is honest. Every deal links here.
- **Brand pages** (`/brands/<slug>`): one brand's sale, how its discounts spread out, its best deals and every sale we've
  seen it hold. Made for searches like "Gul Ahmed sale".
- **Free tools**: zakat calculator (`/zakat`, with today's gold and silver prices) and salary tax calculator (`/salary-tax`).

The earlier PSX stock analysis lives on the `stocks` branch.

## Where the data comes from

The brands in `backend/app/brands.py` run their shops on Shopify, which lists every product with its price and, when
marked down, its original ("compare at") price at `/products.json`. Their robots.txt allows reading it. The API reads
each shop every 6 hours, one page every 3 seconds, and waits when a shop asks it to slow down. Pictures are linked from
the brand's own image server, small, never copied. To add a brand, add a line to `brands.py` (Shopify shops only for now).

A brand is **on sale** when at least 20 products and a tenth of its shop are reduced by 5% or more (`backend/app/sales.py`).
Discounts above 90% are left out as mistyped original prices.

### Product pages and price history

Each read of a shop also saves every clothing product (`products` table) and, only when its price changes,
a row in `prices` (`backend/app/products.py`). That gives each product a page at `/p/<brand>/<handle>` with
its price over time, the lowest price we've seen, and a check of its discount (`backend/app/history.py`):
when a piece is reduced, we compare the shop's "was" price with the price it sold at for most of the month
before the markdown. More than 5% above that is flagged as a raised "was" price, with the real discount.
We need a week at full price in that month to judge; before then the page says it's too soon to tell.
Only a complete read of a shop marks products as gone. Product pages are listed in their own sitemaps,
`/p/sitemap/0.xml` to `4.xml` (in stock only), all named in robots.txt.

### Store cities

The city filter uses `backend/app/stores.json`: the cities where each brand has its own shops, read from the
store-list page on the brand's own site (stockist lists don't count). Brands whose list loads only in a browser
are saved with no cities and shown as "not known". A brand is shown as having shops when its site has a store
page, and as "online only" only when it says so itself (the `KNOWN` list in the script, with where it's said):
no store page is not proof. Shops open and close slowly; refresh it every month or two:

```sh
cd backend && uv run python scripts/store_cities.py
```

### Brand suggestions

When someone can't find a brand they can suggest it (name and website). Suggestions are kept in
`backend/data/brand_suggestions.csv` on the server, one row per shop, with how many times it was asked for and
when. Open it in a spreadsheet and delete rows once dealt with, or use
`uv run python scripts/suggestions.py` (list) and `... done <row or website>` (remove). Keep `backend/data/`
when you redeploy: it also holds the database.

### Ads (Google AdSense) and cookie consent

Ads are off until you set `NEXT_PUBLIC_ADSENSE_CLIENT=ca-pub-…` (your AdSense publisher ID) for the frontend
build. That one setting loads AdSense, serves `/ads.txt`, and adds the ads sections to the privacy and about pages.

Cookie consent: visitors in Europe and the UK (judged by their time zone) are asked before Google Analytics
runs; everyone else can change their choice from "Cookie settings" in the footer. Once ads are on, Google
requires its certified consent message there: in AdSense, open Privacy & messaging, create a "European
regulations" message for fairlightvalue.com and publish it. Our own banner then steps aside in Europe and
"Cookie settings" opens Google's.

## Run it

You need [uv](https://docs.astral.sh/uv/) and Node 20+.

```bash
# 1. API (port 8000). On first start it reads every brand's shop: a few minutes each.
cd backend
uv run uvicorn app.main:app --port 8000

# 2. Website (port 3000), in a second terminal
cd frontend
npm install
npm run dev
```

Open http://localhost:3000. Settings (all optional) are in `backend/app/config.py`, overridden by `SALES_*` lines in `backend/.env`.

### Visitor statistics

Google Analytics, set up in `frontend/src/components/Analytics.tsx`. Visits on localhost aren't counted unless you open a page
with `?analytics=test`.

Tests: `cd backend && uv run pytest`.

## Sign-in and sale alerts

People sign in with Google and follow brands; we email them once when a brand they follow has a
sale on (optionally only at 20-50% off or more), with its best deals and a one-click stop link.

- **Sign-in** uses Google through Firebase (project `stocksinfo-3dee6`, set in
  `frontend/src/lib/firebase.ts` and `firebase_project_id` in `backend/app/config.py`). Google's
  window gives the page a token; the website's server passes it to the API, which checks Firebase's
  signature, that it was issued for our project in the last 5 minutes by a Google sign-in, and that
  the email is verified, then starts a session. The session token lives in an HttpOnly cookie, and
  the database keeps only its SHA-256 hash.
- **Alerts** are checked after every read of a shop (`app/alerts.py`). Emails wait in the `outbox`
  table and go out every minute (`app/mailer.py`), so a failed send is retried.
- People can stop an alert from any email, manage alerts at `/account`, and delete their account.

To switch it on:

1. In the Firebase console for `stocksinfo-3dee6`: Authentication → Sign-in method → Google is on;
   Authentication → Settings → Authorized domains lists `localhost` and `fairlightvalue.com`
   (and any other address the site is served from). Name the project's public-facing name
   "Fairlight Value" and add the privacy policy link, `https://fairlightvalue.com/privacy`, so
   Google's window shows them.
2. For real emails, set `SALES_SMTP_*` and `SALES_MAIL_FROM` in `backend/.env` (any SMTP service,
   such as Gmail with an app password, Amazon SES, Resend or Brevo). Without them, emails are
   printed to the API's log.

## Installable app, push notifications and price alerts

The site installs as an app (`frontend/src/app/manifest.ts`, icons in `frontend/public/icons/`, made from the logo by
`node scripts/make-icons.mjs`). "Get the app" in the footer and on `/account` shows Android's install prompt, or the
Add to Home Screen steps on iPhone. `frontend/public/sw.js` shows notifications; it caches nothing.

- **Price alerts** (`backend/app/price_alerts.py`): on a product page, "Alert me if the price drops" saves a target
  price. After each read of the shop, a piece in stock at or below its target gets one email and a notification;
  again only if it drops further, or rises above the target and comes back down.
- **Push notifications** (`backend/app/push.py`): signed-in people turn them on per device on `/account` (on iPhone,
  only from the installed app, iOS 16.4+). Brand sale alerts and price alerts go to those devices as well as by email.
  Make the keys once with `cd backend && uv run python scripts/vapid_keys.py` (writes `SALES_VAPID_*` to `.env`), and
  do the same on the server. Never replace them once people have notifications on: their devices would stop getting them.
- **Measuring it**: the admin overview shows installs, visitors who used the installed app, notification opt-ins and
  price alerts, and an 8-week table with how many visitors came back. Home-screen launches and notification taps also
  show under Campaigns as `installed_app` and `notification`.

## Admin page

`/admin` shows visitor numbers, each visit's pages in order (`/admin/visitors`), and the brands people suggested
(`/admin/suggestions`), where **Check shop** tells you whether a suggested shop runs on Shopify and gives the line to
add to `brands.py`.

It has its own login, separate from the site's Google sign-in: every `/admin` page sends you to `/admin/login` first.
Set the username and password with `cd backend && uv run python scripts/admin_password.py`, which writes
`SALES_ADMIN_USERNAME` and `SALES_ADMIN_PASSWORD_HASH` (a scrypt hash, never the password) to `backend/.env`;
restart the API after. Do the same on the server. A session lasts 12 hours, and after 10 wrong passwords in
15 minutes the login waits until the 15 minutes are up.

The visitor numbers are our own count (`backend/app/visits.py`): the browser sends each page it shows to `/api/track`
(`frontend/src/components/Track.tsx`) under the same cookie choice as Google Analytics, with random ids and no IP
address, name or email. Bots and the admin pages are left out, and rows are deleted after 90 days.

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
                                          ├─ brands.py     the brands we follow
                                          ├─ collector.py  reads each shop every 6 hours
                                          ├─ shopify.py    reads a Shopify shop's products and prices
                                          ├─ sales.py      on sale or not, how big, best deals
                                          ├─ metals.py     gold and silver prices for the zakat calculator
                                          └─ db.py         SQLite: each brand's latest sale and its past sales
```
