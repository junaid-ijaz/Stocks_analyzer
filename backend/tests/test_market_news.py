from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app import db, market_news
from app.analysis.market_news import classify, company_finder, sector_group
from app.config import settings
from app.main import app

NOW = datetime(2026, 12, 7, 12, tzinfo=timezone.utc)


def effects(title):
    r = classify(title)
    return (r["effect"], {s["name"]: s["effect"] for s in r["sectors"]}) if r else None


@pytest.mark.parametrize("title,effect", [
    ("KSE-100 sheds over 1,500 points after Reko Diq-triggered sell-off", "negative"),
    ("PSX: KSE-100 gains 1,200 points on rate cut hopes", "positive"),
    ("SBP cuts policy rate by 100bps", "positive"),
    ("SBP raises policy rate by 100bps", "negative"),
    ("SBP likely to keep interest rate unchanged to end 2026", "neutral"),
    ("Rupee records gain against US dollar", "positive"),
    ("Rupee plunges near Rs. 360 against British pound", "negative"),
    ("Oil rises 1% as tanker attacks add to supply concerns", "negative"),
    ("Pakistan targets industrial power tariff cut to 9 cents within three months", "positive"),
    ("Govt increases petrol price by Rs2 per litre, reduces diesel price by Re1", "negative"),
    ("Pakistan's exports to Europe fall 2.64pc YoY", "negative"),
    ("Militants kill five in attack in Balochistan", "negative"),
    ("Reko Diq attack won't deter investors, says Pakistan", "neutral"),
    ("IMF approves $1.2bn tranche for Pakistan", "positive"),
    ("Moody's upgrades Pakistan's credit rating", "positive"),
    ("Steel industry gets huge relief against FBR", "positive"),
    ("Gold price drops Rs2,600 per tola in Pakistan", "neutral"),
    ("Aurangzeb meets IMF deputy MD over reforms", "neutral"),
])
def test_effect(title, effect):
    assert effects(title)[0] == effect


@pytest.mark.parametrize("title", [
    "Sri Lankan shares fall as communication services, consumers drag",
    "Indian rupee rises on softer dollar, Indian stocks shrug off AI jitters",
    "India targets Rs28.7tr tax revenue",
    "Electric cars hit record 38% of German auto sales",
    "Honda shares rise 2.9% after report Shikama to become president",
    "Bitcoin down 13.8% at $41,399",
])
def test_other_countries_are_left_out(title):
    assert classify(title) is None


def test_sectors_can_go_opposite_ways():
    _, s = effects("SBP cuts policy rate by 100bps")
    assert s["Cement"] == "positive" and s["Banks"] == "negative"
    _, s = effects("Oil falls 3% on demand worries")
    assert s["Oil & gas producers"] == "negative" and s["Transport"] == "positive"
    assert effects("PSX extends losses on banking, cement drag")[1] == {"Banks": "negative", "Cement": "negative"}
    assert effects("Cement dispatches rise 8pc in Pakistan")[1] == {"Cement": "positive"}


def test_proposals_are_flagged():
    assert classify("Punjab wants to increase minimum monthly wage again")["why"].startswith("Not certain yet.")


def test_companies():
    find = company_finder([
        {"symbol": "HPL", "name": "Hoechst Pakistan Limited", "sector": "PHARMACEUTICALS"},
        {"symbol": "PSX", "name": "Pakistan Stock Exchange Limited", "sector": "INV. BANKS"},
        {"symbol": "HAFL", "name": "Hafiz Limited", "sector": "TEXTILE"},
    ])
    assert [c["symbol"] for c in find("Hoechst Pakistan to buy pharma firm Sante")] == ["HPL"]
    assert find("Pakistan Stock Exchange falls; Hafiz Naeem speaks") == []
    r = classify("Hoechst Pakistan fined Rs5m", find("Hoechst Pakistan fined Rs5m"))
    assert (r["effect"], r["scope"], r["sectors"]) == ("negative", "company", [])


def test_sector_groups():
    assert sector_group("COMMERCIAL BANKS") == "Banks" and sector_group("TEXTILE SPINNING") == "Textiles"
    assert sector_group("INV. BANKS / INV. COS. / SECURITIES COS.") == "Investment companies"
    assert sector_group("MISCELLANEOUS") == "Other companies" and sector_group(None) is None


def feed(*items):
    return ("<rss><channel>" + "".join(f"<item><title>{t}</title><link>{u}</link><pubDate>{d}</pubDate></item>" for t, u, d in items) + "</channel></rss>").encode()


def test_feed_links_and_dates():
    got = market_news.parse_feed(feed(
        ("A &amp;amp; B", "https://www.dawn.com/news/1?utm=x", "Mon, 07 Dec 2026 16:00:00 +0500"),
        ("Two-digit year", "https://dawn.com/news/2", "Mon, 07 Dec 26 08:34:51 +0500"),
        ("ISO", "https://www.dawn.com/news/3", "2026-12-07T15:45:18+05:00"),
        ("Future", "https://www.dawn.com/news/4", "Mon, 07 Dec 2030 16:00:00 +0500"),
        ("Elsewhere", "https://evil.example/dawn.com", ""),
        ("Script", "javascript:alert(1)", ""),
    ), "https://www.dawn.com/feeds/business", NOW)
    assert [g["title"] for g in got] == ["A & B", "Two-digit year", "ISO", "Future"]
    assert got[0]["url"] == "https://www.dawn.com/news/1"
    assert [g["published"][:16] for g in got] == ["2026-12-07T11:00", "2026-12-07T03:34", "2026-12-07T10:45", "2026-12-07T12:00"]


def test_feed_entities_are_not_expanded(tmp_path):
    secret = tmp_path / "s"
    secret.write_text("SECRET")
    body = f'<!DOCTYPE r [<!ENTITY x SYSTEM "file://{secret}">]><rss><item><title>&x; hi</title><link>https://www.dawn.com/1</link></item></rss>'
    assert "SECRET" not in str(market_news.parse_feed(body.encode(), "https://www.dawn.com/f", NOW))


@pytest.fixture
def store(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "db_path", tmp_path / "t.sqlite3")
    monkeypatch.setattr(db, "_conn", None)


def test_news_page(store):
    now = datetime.now(timezone.utc)

    def add(url, source, title, hours):
        db.execute("INSERT INTO headlines VALUES (?, ?, ?, ?)", (url, source, title, (now - timedelta(hours=hours)).isoformat(timespec="seconds")))

    add("u1", "Dawn", "Oil rises 1% on supply worries", 1)
    add("u2", "ARY News", "Oil rises 1% on supply concerns", 1)
    add("u3", "Dawn", "Govt increases petrol price by Rs2", 24 * 10)
    today = datetime.now(market_news.PKT).strftime("%b %d, %Y")
    db.save_snapshot("AAA", "CEMENT", {"symbol": "AAA", "name": "Aaa Cement", "sector": "CEMENT", "announcements": [
        {"date": today, "title": t, "category": "x", "url": t} for t in ("Gas discovery at well 1", "Board Meeting Other Than Financial Results", "Notice of AGM")]})
    items = TestClient(app).get("/api/news").json()["items"]  # no lifespan: nothing is fetched
    assert {i["title"] for i in items if i["kind"] == "company"} == {"Gas discovery at well 1"}
    story, = [i for i in items if i["kind"] == "news"]
    assert len(story["also"]) == 1
