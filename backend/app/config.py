from pathlib import Path

from dotenv import load_dotenv
from pydantic_settings import BaseSettings, SettingsConfigDict

# Put any SALES_* overrides in backend/.env.
load_dotenv(Path(__file__).resolve().parent.parent / ".env")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="SALES_", extra="ignore")

    db_path: Path = Path(__file__).resolve().parent.parent / "data" / "sales.sqlite3"

    # Be polite to the brands' shops: one request at a time to each shop, with a pause between them.
    request_delay_seconds: float = 8.0
    # How many different shops are read at once. Each shop still gets one request at a time.
    shops_at_once: int = 6
    # When a shop says "too many requests": wait this long, then twice as long, and so on.
    slow_down_seconds: float = 60.0
    user_agent: str = "Mozilla/5.0 (compatible; FairlightValue/1.0; +https://fairlightvalue.com)"
    # How often each brand's prices are read again.
    check_every_hours: float = 6
    # At most this many pages of 250 products a brand (10,000 products).
    max_pages: int = 40

    site_url: str = "http://localhost:3000"  # exactly as people type it, with no slash at the end


settings = Settings()
