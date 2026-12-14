from pathlib import Path

from dotenv import load_dotenv
from pydantic_settings import BaseSettings, SettingsConfigDict

# Put ANTHROPIC_API_KEY (and any PSX_* overrides) in backend/.env.
load_dotenv(Path(__file__).resolve().parent.parent / ".env")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="PSX_", extra="ignore")

    # Show PSX prices and company data. Off until PSX grants a data licence (see licence.py).
    market_data: bool = False

    db_path: Path = Path(__file__).resolve().parent.parent / "data" / "psx.sqlite3"

    # Be polite to the PSX portal: one request at a time, with a pause between them.
    request_delay_seconds: float = 1.5
    company_cache_minutes: int = 30
    index_cache_minutes: int = 5
    user_agent: str = "Mozilla/5.0 (compatible; psx-analyzer/0.1)"

    # Valuation assumptions (PKR). Shown to users on every stock page.
    cost_of_equity: float = 0.17  # roughly T-bill yield + equity risk premium
    terminal_growth: float = 0.05  # long-run nominal growth after 5 years
    max_growth: float = 0.10  # backtest: higher caps made fair values less accurate
    # How far below fair value to aim to buy, in %: the normal discount, and the
    # limits after a company's good and bad points (analysis/plan.py).
    margin_base: int = 25
    margin_min: int = 12
    margin_max: int = 50

    # Google sign-in uses this Firebase project; the same one is in frontend/src/lib/firebase.ts.
    firebase_project_id: str = "stocksinfo-3dee6"
    site_url: str = "http://localhost:3000"  # exactly as people type it, with no slash at the end

    # Optional: email price alerts. For Gmail, use an app password.
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""

    @property
    def email_ready(self) -> bool:
        return bool(self.smtp_user and self.smtp_password)

    # Claude is optional: without ANTHROPIC_API_KEY (or `ant auth login`) news
    # falls back to keyword rules.
    use_llm: bool = True
    llm_model: str = "claude-opus-5-5"


settings = Settings()
