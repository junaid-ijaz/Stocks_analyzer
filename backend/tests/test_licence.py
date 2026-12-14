"""With PSX_MARKET_DATA off (the default until PSX licenses its data) nothing of PSX's is served."""

from fastapi.testclient import TestClient

from app.config import settings
from app.licence import COMING_SOON
from app.main import app


def test_psx_data_is_withheld_when_off(monkeypatch):
    monkeypatch.setattr(settings, "market_data", False)
    client = TestClient(app)  # no "with": the background jobs don't start
    for path in ["/api/market", "/api/market/prices", "/api/search", "/api/brokers", "/api/news-mood", "/api/stocks/OGDC",
                 "/api/stocks/OGDC/summary", "/api/stocks/OGDC/history", "/api/income-plan", "/api/refresh"]:
        res = client.get(path)
        assert res.status_code == 503, path
        assert res.json()["detail"] == COMING_SOON
    assert client.get("/api/health").status_code == 200


def test_off_by_default():
    assert type(settings).model_fields["market_data"].default is False
