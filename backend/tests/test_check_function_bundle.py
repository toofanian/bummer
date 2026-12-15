"""Tests for scripts/check_function_bundle.py's excludeFiles matching (#259).

The script rebuilds the Vercel Python function locally, the way
@vercel/python does, so CI can report its size and check it still imports.
Its glob matching has to agree with Vercel's (minimatch, dot files included).
"""

import importlib.util
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "check_function_bundle.py"
spec = importlib.util.spec_from_file_location("check_function_bundle", SCRIPT)
bundle = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bundle)


@pytest.mark.parametrize(
    "pattern, path",
    [
        ("frontend/**", "frontend/src/App.jsx"),
        ("frontend/**", "frontend/node_modules/.bin/vite"),
        ("node_modules/**", "node_modules/x/index.js"),
        (".vercel/**", ".vercel/output/config.json"),
        ("**/__pycache__/**", "backend/__pycache__/main.cpython-312.pyc"),
        ("**/__pycache__/**", "__pycache__/x.pyc"),
        ("**/*.pyi", "wrapt/__init__.pyi"),
        ("**/*.pyi", "top.pyi"),
        ("bin/**", "bin/fastapi"),
        (".mcp.json", ".mcp.json"),
        ("backend/tests/**", "backend/tests/test_db.py"),
    ],
)
def test_pattern_matches(pattern, path):
    assert bundle.is_excluded(path, bundle.expand_braces("{" + pattern + "}"))


@pytest.mark.parametrize(
    "pattern, path",
    [
        ("frontend/**", "backend/main.py"),
        ("bin/**", "cryptography/bin/x"),
        ("**/*.pyi", "wrapt/__init__.py"),
        ("backend/tests/**", "backend/testing.py"),
        (".mcp.json", "x.mcp.json"),
        ("scripts/**", "backend/scripts_helper.py"),
    ],
)
def test_pattern_does_not_match(pattern, path):
    assert not bundle.is_excluded(path, bundle.expand_braces("{" + pattern + "}"))


def test_expand_braces_splits_top_level_list():
    assert bundle.expand_braces("{a/**,b,c/*.py}") == ["a/**", "b", "c/*.py"]
    assert bundle.expand_braces("node_modules/**") == ["node_modules/**"]


def test_vercel_config_excludes_keep_backend_and_dependencies():
    patterns = bundle.expand_braces(bundle.load_function_config()["excludeFiles"])
    for path in [
        "api/index.py",
        "backend/main.py",
        "backend/routers/auth.py",
        "supabase_auth/__init__.py",
        "postgrest/__init__.py",
        "cryptography/hazmat/bindings/_rust.abi3.so",
        "_cffi_backend.cpython-312-x86_64-linux-gnu.so",
        "werkzeug/datastructures/__init__.py",
        "opentelemetry_api-1.46.1.dist-info/entry_points.txt",
    ]:
        assert not bundle.is_excluded(path, patterns), path
