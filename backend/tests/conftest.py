import pytest

from app import db
from app.config import settings


@pytest.fixture(autouse=True)
def fresh_db(tmp_path, monkeypatch):
    """Each test gets its own empty database."""
    monkeypatch.setattr(settings, "db_path", tmp_path / "test.sqlite3")
    monkeypatch.setattr(settings, "suggestions_path", tmp_path / "brand_suggestions.csv")
    monkeypatch.setattr(db, "_conn", None)
    yield
    if db._conn is not None:
        db._conn.close()
