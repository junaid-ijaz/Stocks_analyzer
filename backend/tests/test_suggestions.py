import pytest
from fastapi.testclient import TestClient

from app import suggestions
from app.main import app

client = TestClient(app)  # no "with": the background jobs don't start


def post(name, url, **extra):
    return client.post("/api/suggestions", json={"name": name, "url": url, **extra})


def test_a_new_brand_is_saved_once_and_counted():
    assert post("Some Brand", "Somebrand.pk/collections/sale").json() == {"status": "added"}
    assert post("some brand", "https://www.somebrand.pk").json() == {"status": "added"}
    [row] = suggestions.pending()
    assert (row["name"], row["website"], row["key"], row["times_asked"]) == ("Some Brand", "https://somebrand.pk", "somebrand.pk", 2)
    assert suggestions.done("www.somebrand.pk") and suggestions.pending() == []


def test_they_are_kept_in_a_csv_file_you_can_edit_by_hand():
    from app.config import settings

    post("First", "first.pk")
    post("Second", "second.pk")
    assert settings.suggestions_path.read_text().splitlines()[0] == "name,website,times_asked,first_asked,last_asked"
    # Someone deletes a row in a spreadsheet and leaves a blank line: the rest still reads, and counts on.
    lines = settings.suggestions_path.read_text().splitlines()
    settings.suggestions_path.write_text("\n".join([lines[0], "", lines[2]]) + "\n")
    post("Second", "second.pk")
    assert [(r["name"], r["times_asked"]) for r in suggestions.pending()] == [("Second", 2)]
    assert suggestions.done("1") and suggestions.pending() == []


def test_a_brand_we_have_says_where_it_is():
    assert post("Gul Ahmed", "gulahmedshop.com").json() == {"status": "listed", "slug": "gul-ahmed", "name": "Gul Ahmed"}
    assert post("Khaadi", "https://khaadi.com").json()["slug"] == "khaadi"  # we list pk.khaadi.com
    assert suggestions.pending() == []


def test_instagram_pages_are_kept_whole():
    post("Insta Brand", "instagram.com/InstaBrand/")
    post("Other", "https://www.instagram.com/other")
    assert sorted(r["key"] for r in suggestions.pending()) == ["instagram.com/instabrand", "instagram.com/other"]
    assert post("Nobody", "instagram.com").status_code == 422


@pytest.mark.parametrize("name,url", [("", "x.com"), ("A", ""), ("A", "not a site"), ("A", "javascript:alert(1)"), ("A" * 81, "a.com")])
def test_unclear_suggestions_say_what_to_fix(name, url):
    res = post(name, url)
    assert res.status_code == 422 and res.json()["detail"]
    assert suggestions.pending() == []


def test_bots_are_thanked_and_forgotten():
    assert post("Spam", "spam.com", website="http://spam.com").json() == {"status": "added"}
    assert suggestions.pending() == []


def test_a_flood_is_stopped(monkeypatch):
    monkeypatch.setattr(suggestions, "MAX_PER_HOUR", 2)
    assert [post(f"B{i}", f"b{i}.com").status_code for i in range(3)] == [200, 200, 429]
    assert post("B0", "b0.com").status_code == 200  # asking again for one we have still counts
