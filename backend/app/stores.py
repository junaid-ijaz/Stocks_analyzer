"""Where each brand has its own shops, as scripts/store_cities.py last found on the brand's site."""

from __future__ import annotations

import json
from functools import cache
from pathlib import Path

PATH = Path(__file__).with_name("stores.json")

# The cities we look for, biggest first: the city filter lists them in this order.
CITIES = ("Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar", "Hyderabad",
          "Gujranwala", "Sialkot", "Quetta", "Sargodha", "Bahawalpur", "Sukkur", "Abbottabad", "Gujrat", "Mardan",
          "Sahiwal", "Rahim Yar Khan", "Larkana", "Mirpur", "Jhelum", "Okara", "Sheikhupura", "Wah Cantt",
          "Dera Ghazi Khan")


@cache
def _saved() -> dict:
    try:
        return json.loads(PATH.read_text())
    except (OSError, ValueError):
        return {"checked": None, "brands": {}}


def cities(slug: str) -> list[str] | None:
    """The cities a brand has shops in; None when we couldn't tell, which is not the same as none."""
    return (_saved()["brands"].get(slug) or {}).get("cities") or None


def has_shops(slug: str) -> bool | None:
    """True: it has shops of its own; False: it says it sells only online; None: we don't know."""
    return (_saved()["brands"].get(slug) or {}).get("shops")


def store_page(slug: str) -> str | None:
    """The page on the brand's own site that lists its shops, when that's where we read them."""
    source = (_saved()["brands"].get(slug) or {}).get("source") or ""
    return source if source.startswith("https://") and " " not in source else None


def checked() -> str | None:
    return _saved()["checked"]
