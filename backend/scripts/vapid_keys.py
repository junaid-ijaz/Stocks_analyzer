"""Make the push notification keys once: writes SALES_VAPID_PUBLIC_KEY and SALES_VAPID_PRIVATE_KEY to
backend/.env. Keep the private key secret. Never make new ones once people have turned notifications on:
their devices are tied to these keys, and would stop getting notifications. Restart the API after.

    uv run python scripts/vapid_keys.py
"""

from __future__ import annotations

import base64
import sys
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

sys.path.insert(0, str(Path(__file__).resolve().parent))
from admin_password import ENV, set_lines  # noqa: E402

b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()  # noqa: E731


def main() -> None:
    text = ENV.read_text(encoding="utf-8") if ENV.exists() else ""
    if "SALES_VAPID_PRIVATE_KEY=" in text and "--replace" not in sys.argv:
        sys.exit("backend/.env already has push keys. Replacing them stops notifications on every device that has "
                 "them on. If you really mean to, run it again with --replace.")
    key = ec.generate_private_key(ec.SECP256R1())
    private = key.private_numbers().private_value.to_bytes(32, "big")
    public = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    ENV.write_text(set_lines(text, {"SALES_VAPID_PUBLIC_KEY": b64(public), "SALES_VAPID_PRIVATE_KEY": b64(private)}), encoding="utf-8")
    ENV.chmod(0o600)
    print(f"Saved to {ENV}. Restart the API to use them.")


if __name__ == "__main__":
    main()
