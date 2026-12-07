"""Parse public HTML pages of the PSX Data Portal (dps.psx.com.pk).

The portal has no documented API, so these functions read the same pages a
browser shows. If PSX changes its markup, the tests in tests/test_parser.py
will fail first: fix the selectors here.
"""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field

from bs4 import BeautifulSoup, Tag

BASE_URL = "https://dps.psx.com.pk"


def parse_number(text: str | None) -> float | None:
    """'1,431,214' -> 1431214.0, '(18.71)' -> -18.71, 'Rs.306.85' -> 306.85."""
    if text is None:
        return None
    t = text.strip().replace(",", "").replace("Rs.", "").replace("%", "").strip()
    negative = t.startswith("(") and t.endswith(")")
    t = t.strip("()").strip()
    if t in ("", "-", "—", "N/A", "n/a"):
        return None
    try:
        value = float(t)
    except ValueError:
        return None
    return -value if negative else value


def parse_range(text: str | None) -> tuple[float | None, float | None]:
    if not text:
        return None, None
    parts = re.split(r"\s*[—–-]\s+", text.strip(), maxsplit=1)
    if len(parts) != 2:
        return None, None
    return parse_number(parts[0]), parse_number(parts[1])


@dataclass
class Announcement:
    date: str
    title: str
    category: str
    url: str | None = None
    image: str | None = None  # file name of the first page, as PSX shows it


@dataclass
class CompanyPage:
    symbol: str
    name: str | None = None
    sector: str | None = None
    price: float | None = None
    change: float | None = None
    change_pct: float | None = None
    as_of: str | None = None
    open: float | None = None
    high: float | None = None
    low: float | None = None
    volume: float | None = None
    ldcp: float | None = None
    week52_low: float | None = None
    week52_high: float | None = None
    pe_ttm: float | None = None
    change_1y_pct: float | None = None
    change_ytd_pct: float | None = None
    market_cap: float | None = None  # in rupees
    shares: float | None = None
    face_value: float | None = None
    free_float_pct: float | None = None
    description: str | None = None
    fiscal_year_end: str | None = None
    # {"Sales": {"2026": 1.0, ...}, ...} values in thousands of rupees, EPS in rupees
    annual: dict[str, dict[str, float | None]] = field(default_factory=dict)
    quarterly: dict[str, dict[str, float | None]] = field(default_factory=dict)
    ratios: dict[str, dict[str, float | None]] = field(default_factory=dict)
    eps_restated: list[str] = field(default_factory=list)  # periods restated for a share split, see common.restate_eps
    announcements: list[Announcement] = field(default_factory=list)

    def to_dict(self) -> dict:
        return asdict(self)


def _stats(container: Tag | None) -> dict[str, str]:
    """Collect stats_label -> stats_value text pairs inside a container."""
    out: dict[str, str] = {}
    if container is None:
        return out
    for item in container.select(".stats_item"):
        label = item.select_one(".stats_label")
        value = item.select_one(".stats_value")
        if label is None or value is None:
            continue
        key = re.sub(r"[\s*^]+", " ", label.get_text(" ", strip=True)).strip()
        # Keep the first occurrence; "Free Float" appears twice (count, then %).
        if key in out:
            key = f"{key} #2"
        out[key] = value.get_text(" ", strip=True)
    return out


def _table(table: Tag | None) -> dict[str, dict[str, float | None]]:
    """A PSX financial table: header row of periods, one row per metric."""
    if table is None:
        return {}
    periods = [th.get_text(strip=True) for th in table.select("thead th")][1:]
    rows: dict[str, dict[str, float | None]] = {}
    for tr in table.select("tbody tr"):
        cells = tr.find_all("td")
        if len(cells) < 2:
            continue
        metric = cells[0].get_text(strip=True)
        values = [parse_number(td.get_text(strip=True)) for td in cells[1:]]
        rows[metric] = dict(zip(periods, values))
    return rows


def parse_company(symbol: str, html: str) -> CompanyPage:
    soup = BeautifulSoup(html, "lxml")
    page = CompanyPage(symbol=symbol.upper())

    def text(selector: str) -> str | None:
        el = soup.select_one(selector)
        return el.get_text(" ", strip=True) if el else None

    page.name = text(".quote__name")
    page.sector = text(".quote__sector")
    page.price = parse_number(text(".quote__close"))
    page.change = parse_number(text(".quote__change .change__value"))
    # Shown as "(0.17%)": the brackets are decoration, the sign is in the CSS class.
    pct = text(".quote__change .change__percent")
    page.change_pct = parse_number(pct.strip("() ") if pct else None)
    change_el = soup.select_one(".quote__change")
    if change_el is not None and "change__text--neg" in change_el.get("class", []):
        page.change = -abs(page.change) if page.change is not None else None
        page.change_pct = -abs(page.change_pct) if page.change_pct is not None else None
    as_of = text(".quote__date")
    page.as_of = as_of.replace("^", "").replace("As of", "").strip() if as_of else None

    reg = soup.select_one('.tabs__panel[data-name="REG"]')
    s = _stats(reg)
    page.open = parse_number(s.get("Open"))
    page.high = parse_number(s.get("High"))
    page.low = parse_number(s.get("Low"))
    page.volume = parse_number(s.get("Volume"))
    page.ldcp = parse_number(s.get("LDCP"))
    page.pe_ttm = parse_number(s.get("P/E Ratio (TTM)"))
    page.change_1y_pct = parse_number(s.get("1-Year Change"))
    page.change_ytd_pct = parse_number(s.get("YTD Change"))
    page.week52_low, page.week52_high = parse_range(s.get("52-WEEK RANGE"))

    eq = _stats(soup.select_one("#equity"))
    for key, value in eq.items():
        if key.startswith("Market Cap"):
            mc = parse_number(value)
            page.market_cap = mc * 1000 if mc is not None else None  # page shows 000's
    page.shares = parse_number(eq.get("Shares"))
    page.face_value = parse_number(eq.get("Face Value"))
    page.free_float_pct = parse_number(eq.get("Free Float #2"))

    profile = soup.select_one("#profile")
    if profile:
        for heading in profile.select(".item__head"):
            label = heading.get_text(strip=True).upper()
            body = heading.find_next_sibling("p")
            if not body:
                continue
            if label == "BUSINESS DESCRIPTION":
                page.description = body.get_text(" ", strip=True)
            elif label == "FISCAL YEAR END":
                page.fiscal_year_end = body.get_text(strip=True)

    fin = soup.select_one("#financials")
    if fin:
        page.annual = _table(fin.select_one('.tabs__panel[data-name="Annual"] table'))
        page.quarterly = _table(fin.select_one('.tabs__panel[data-name="Quarterly"] table'))
    page.ratios = _table(soup.select_one("#ratios table"))

    ann = soup.select_one("#announcements")
    if ann:
        for panel in ann.select(".tabs__panel"):
            category = panel.get("data-name", "Others")
            for tr in panel.select("tbody tr"):
                cells = tr.find_all("td")
                if len(cells) < 2:
                    continue
                link = None
                for a in tr.find_all("a", href=True):
                    if a["href"].endswith(".pdf"):
                        link = BASE_URL + a["href"] if a["href"].startswith("/") else a["href"]
                        break
                view = tr.select_one("a[data-images]")
                image = view["data-images"].split(",")[0].strip() if view else None
                page.announcements.append(
                    Announcement(
                        date=cells[0].get_text(strip=True),
                        title=cells[1].get_text(" ", strip=True),
                        category=str(category),
                        url=link,
                        image=image,
                    )
                )
    return page


@dataclass
class IndexRow:
    symbol: str
    name: str
    ldcp: float | None
    price: float | None
    change: float | None
    change_pct: float | None
    weight_pct: float | None
    volume: float | None
    market_cap: float | None  # rupees; PSX index tables show free-float market cap


def parse_index(html: str) -> list[IndexRow]:
    """Constituents table of an index page such as /indices/KSE100."""
    soup = BeautifulSoup(html, "lxml")
    rows: list[IndexRow] = []
    for tr in soup.select("tbody.tbl__body tr"):
        a = tr.select_one("a.tbl__symbol")
        cells = tr.find_all("td")
        if a is None or len(cells) < 11:
            continue

        def num(i: int) -> float | None:
            td = cells[i]
            return parse_number(td.get("data-order") or td.get_text(strip=True))

        rows.append(
            IndexRow(
                symbol=a.get_text(strip=True),
                name=a.get("data-title") or cells[1].get_text(strip=True),
                ldcp=num(2),
                price=num(3),
                change=num(4),
                change_pct=num(5),
                weight_pct=num(6),
                volume=num(8),
                market_cap=num(10),
            )
        )
    return rows
