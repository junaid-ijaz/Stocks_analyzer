from pathlib import Path

from app import brokers

FIXTURES = Path(__file__).parent / "fixtures" / "brokers"


def read(name):
    return (FIXTURES / name).read_text(encoding="utf-8")


def test_status_in_plain_words():
    assert brokers.status("ACTIVE") == {"status": "Active", "active": True, "trading_only": False}
    assert brokers.status("Active As TO with PCM") == {"status": "Active · Trading Only", "active": True, "trading_only": True}
    assert brokers.status("TRADING TERMINALS SUSPENDED(Under SECP Oder)")["status"] == "Trading suspended by SECP order"
    assert brokers.status("APPLIED FOR SURRENDER")["active"] is False
    assert brokers.status("")["status"] == "Status not given"
    assert brokers.status("Something new")["active"] is False  # unknown is never shown as safe


def test_names_match_across_lists():
    key = brokers.name_key
    assert key("Foundation Securities (Private) Limited") == key("FOUNDATION SECURITIES (PVT.) LTD")
    assert key("Intermarket Securities Limited (FKA EFG Hermes)") == key("Intermarket Securities Limited")
    assert key("Muhammad Anaf Kapadia Securities (SMC-Private) Limited") == key("Muhammad Anaf Kapadia Securities")
    assert key("AKD Securities Limited") != key("Arif Habib Limited")


def test_directory_rows():
    rows = [brokers.directory_row(r) for r in brokers.parse_json_list(read("city-karachi.json"))]
    akd = next(r for r in rows if r["code"] == "019")
    assert akd["name"] == "AKD Securities Limited"
    assert akd["active"] and not akd["trading_only"]
    assert akd["licence"] == "019/Securities Broker/2020"
    assert akd["website"] == "https://akdsl.com"
    assert akd["city"] == "Karachi"
    assert brokers.parse_json_list("{!-- ra:0000 --}") == []  # what PSX sends when there is nothing


def test_directory_codes_and_newest_online_list():
    html = read("directory.html")
    codes = brokers.directory_codes(html)
    assert codes["019"] == "AKD Securities Limited"
    assert len(codes) > 250
    url, date = brokers.online_list_link(html)
    assert url.endswith("List-of-Online-Brokers-25-10-2024.xlsx") and date == "2024-10-25"


def test_online_spreadsheet():
    codes = brokers.parse_online_xlsx((FIXTURES / "online-brokers.xlsx").read_bytes())
    assert len(codes) == 77
    assert {"006", "019", "999"} <= codes


def test_top10_rankings():
    top = brokers.parse_top10(read("top10.html"))
    assert top["period"].startswith("For the period from 01-November")
    r = top["rankings"]
    assert set(r) == {"most active accounts", "new uins opened", "traded volume", "traded value", "no. of investors"}
    assert r["most active accounts"][0] == (1, "AKD Securities Limited")
    assert [n for n, _ in r["most active accounts"]] == list(range(1, 11))  # two columns, put back in order
    assert r["no. of investors"][3] == (4, "Pine Capital Management (Private) Limited")  # rank and name on separate lines


def test_build_links_rankings_to_brokers():
    rows = [brokers.directory_row(r) for r in brokers.parse_json_list(read("city-karachi.json"))]
    top = brokers.parse_top10(read("top10.html"))
    out = brokers.build(rows, {"019"}, "2024-10-25", top)
    akd = next(b for b in out["brokers"] if b["code"] == "019")
    assert akd["online"] is True
    assert akd["ranks"]["active"] == 1 and akd["ranks"]["investors"] == 1
    active = next(r for r in out["rankings"] if r["key"] == "active")
    assert active["entries"][0] == {"rank": 1, "name": "AKD Securities Limited", "code": "019"}
    assert active["entries"][1]["code"] is None  # not in this small directory: shown by name only
