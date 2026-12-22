from pathlib import Path

from dotenv import load_dotenv
from pydantic_settings import BaseSettings, SettingsConfigDict

# Put any SALES_* overrides in backend/.env.
load_dotenv(Path(__file__).resolve().parent.parent / ".env")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="SALES_", extra="ignore")

    db_path: Path = Path(__file__).resolve().parent.parent / "data" / "sales.sqlite3"
    # Brands people asked us to add: a plain spreadsheet file, to open and tidy by hand.
    suggestions_path: Path = Path(__file__).resolve().parent.parent / "data" / "brand_suggestions.csv"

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

    # Google sign-in runs through this Firebase project; the same one is in the website's lib/firebase.ts.
    # It needs Google switched on under Authentication > Sign-in method, and the site's domain under
    # Authentication > Settings > Authorized domains. Empty: sign-in is off.
    firebase_project_id: str = "stocksinfo-3dee6"
    session_days: int = 60
    # The admin page (/admin) has its own login. Set both with scripts/admin_password.py: the password is
    # kept only as a scrypt hash. Either empty: no one can sign in to it.
    admin_username: str = ""
    admin_password_hash: str = ""
    admin_session_hours: int = 12

    # Sale alert emails go out through any SMTP service (Gmail, Amazon SES, Resend, Brevo...).
    # With no host set, they are written to the log instead of sent: right for working locally.
    smtp_host: str = ""
    smtp_port: int = 587  # 587: STARTTLS; 465: TLS from the start
    smtp_user: str = ""
    smtp_password: str = ""
    mail_from: str = "Fairlight Value <alerts@fairlightvalue.com>"

    # Push notifications (web push). Make the keys once with scripts/vapid_keys.py; keep the private one
    # secret, and never change them once people have said yes, or their notifications stop. Empty: push is off.
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:alerts@fairlightvalue.com"  # push services contact this if something goes wrong


settings = Settings()
