"""Set the admin page's username and password: asks for both, then writes SALES_ADMIN_USERNAME and
SALES_ADMIN_PASSWORD_HASH to backend/.env (only a hash of the password is saved). Restart the API after.

    uv run python scripts/admin_password.py
"""

from __future__ import annotations

import getpass
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.admin import hash_password  # noqa: E402

ENV = Path(__file__).resolve().parent.parent / ".env"
MIN_LENGTH = 12


def set_lines(text: str, values: dict[str, str]) -> str:
    """The .env text with these settings replaced, or added at the end; every other line is kept."""
    for key, value in values.items():
        line = f"{key}={value}"
        pattern = re.compile(rf"^{key}=.*$", re.M)
        text = pattern.sub(line, text) if pattern.search(text) else text.rstrip("\n") + ("\n" if text.strip() else "") + line + "\n"
    return text


def main() -> None:
    username = input("Admin username: ").strip()
    if not re.fullmatch(r"[A-Za-z0-9._@-]{3,64}", username):
        sys.exit("Use 3 to 64 letters, numbers or . _ @ -")
    password = getpass.getpass(f"Password (at least {MIN_LENGTH} characters): ")
    if len(password) < MIN_LENGTH:
        sys.exit(f"Too short: use at least {MIN_LENGTH} characters.")
    if getpass.getpass("Same password again: ") != password:
        sys.exit("The passwords don't match.")
    text = ENV.read_text(encoding="utf-8") if ENV.exists() else ""
    ENV.write_text(set_lines(text, {"SALES_ADMIN_USERNAME": username, "SALES_ADMIN_PASSWORD_HASH": hash_password(password)}), encoding="utf-8")
    ENV.chmod(0o600)
    print(f"Saved to {ENV}. Restart the API to use it.")


if __name__ == "__main__":
    main()
