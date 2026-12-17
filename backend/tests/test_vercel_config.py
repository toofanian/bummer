"""vercel.json settings that keep us inside the Hobby plan's limits (#259)."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONFIG = json.loads((ROOT / "vercel.json").read_text())
FUNCTION = CONFIG["functions"]["api/index.py"]


def _exclude_patterns():
    value = FUNCTION["excludeFiles"]
    assert value.startswith("{") and value.endswith("}")
    return set(value[1:-1].split(","))


def test_ignored_build_step_runs_the_repo_script():
    assert CONFIG["ignoreCommand"] == "bash scripts/vercel-ignore-build.sh"
    assert (ROOT / "scripts" / "vercel-ignore-build.sh").is_file()


def test_ignore_script_is_not_stripped_by_vercelignore():
    ignored = [
        line.strip()
        for line in (ROOT / ".vercelignore").read_text().splitlines()
        if line.strip() and not line.startswith("#")
    ]
    assert not any(p.rstrip("/") in ("scripts", "scripts/*") for p in ignored)


def test_function_excludes_files_not_needed_at_runtime():
    patterns = _exclude_patterns()
    for needed in [
        # Setting excludeFiles replaces @vercel/python's default.
        "node_modules/**",
        "frontend/**",
        ".vercel/**",
        "**/__pycache__/**",
        # pip console scripts and type stubs are never imported.
        "bin/**",
        "**/*.pyi",
        "scripts/**",
        "backend/tests/**",
    ]:
        assert needed in patterns, f"{needed} missing from excludeFiles"


def test_function_keeps_what_the_runtime_imports():
    """A broad glob here once dropped the pip-installed supabase package and
    broke every request. Never exclude a dependency or backend source."""
    patterns = _exclude_patterns()
    for pattern in patterns:
        assert not pattern.startswith("backend/*"), pattern
        assert pattern not in ("**/*.py", "**/*.so", "**/*.dist-info/**"), pattern
        assert not pattern.startswith("api/index"), pattern


def test_exclude_files_fits_vercel_schema():
    """Vercel rejects the whole deployment ("Deployment failed", pointing at
    project configuration) when excludeFiles is over 256 characters. Put
    paths the build never needs in .vercelignore instead."""
    assert len(FUNCTION["excludeFiles"]) <= 256
