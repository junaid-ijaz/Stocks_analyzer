import pytest

from app.config import settings


@pytest.fixture(autouse=True)
def market_data_on(monkeypatch):
    """The tests cover the market-data features, which are off by default until PSX licenses the data."""
    monkeypatch.setattr(settings, "market_data", True)
