"""The brands people have asked us to add, most asked first, from data/brand_suggestions.csv (you can also
open that file in a spreadsheet and delete rows by hand). Check each; to add one, see app/brands.py.
Then take it off the list:

    uv run python scripts/suggestions.py              # list them
    uv run python scripts/suggestions.py done 12      # by number, or by site: done ivarclothing.com
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import suggestions  # noqa: E402

if len(sys.argv) == 3 and sys.argv[1] == "done":
    print("Removed." if suggestions.done(sys.argv[2]) else "Not on the list.")
else:
    rows = suggestions.pending()
    for r in rows:
        print(f"{r['id']:>4}  {r['name']:<28} {r['website']:<45} asked {r['times_asked']}x, last {(r.get('last_asked') or '')[:10]}")
    print(f"{len(rows)} suggestion{'s' if len(rows) != 1 else ''}")
