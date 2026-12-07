from pathlib import Path

from dotenv import load_dotenv
from pydantic_settings import BaseSettings, SettingsConfigDict

# Put ANTHROPIC_API_KEY (and any PSX_* overrides) in backend/.env.
load_dotenv(Path(__file__).resolve().parent.parent / ".env")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="PSX_", extra="ignore")

    db_path: Path = Path(__file__).resolve().parent.parent / "data" / "psx.sqlite3"

    # Be polite to the PSX portal: one request at a time, with a pause between them.
    request_delay_seconds: float = 1.5
    company_cache_minutes: int = 30
    index_cache_minutes: int = 5
    user_agent: str = "Mozilla/5.0 (compatible; psx-analyzer/0.1)"

    # Valuation assumptions (PKR). Shown to users on every stock page.
    cost_of_equity: float = 0.17  # roughly T-bill yield + equity risk premium
    terminal_growth: float = 0.05  # long-run nominal growth after 5 years
    max_growth: float = 0.20
    # How far below fair value to aim to buy, in %: the normal discount, and the
    # limits after a company's good and bad points (analysis/plan.py).
    margin_base: int = 25
    margin_min: int = 12
    margin_max: int = 50

    # Claude is optional: without ANTHROPIC_API_KEY (or `ant auth login`) news
    # falls back to keyword rules.
    use_llm: bool = True
    llm_model: str = "claude-opus-5-5"


settings = Settings()
