"""The API function must run next to the database (#234).

Supabase is in AWS us-west-2 (Oregon). Vercel's default function region is
iad1 (Virginia), which put a cross-country round trip (~250 ms per query in
the Supabase logs) on every database call. pdx1 is Vercel's Portland region,
on AWS us-west-2. If the Supabase project ever moves, move this too.
"""

import json
from pathlib import Path

VERCEL_JSON = Path(__file__).resolve().parents[2] / "vercel.json"


def test_functions_run_in_the_supabase_region():
    config = json.loads(VERCEL_JSON.read_text())
    assert config.get("regions") == ["pdx1"]
