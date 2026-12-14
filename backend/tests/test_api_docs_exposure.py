"""API docs and schema are only served in local development (#238)."""

import importlib
import sys
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient


def _app_with_env(env):
    with patch.dict("os.environ", env, clear=False):
        for key in ("ENVIRONMENT", "VERCEL_ENV", "VERCEL"):
            if key not in env:
                import os

                os.environ.pop(key, None)
        import main

        return importlib.reload(main).app


@pytest.fixture(autouse=True)
def _restore_main():
    yield
    import main

    importlib.reload(main)


@pytest.mark.parametrize(
    "env",
    [
        {"ENVIRONMENT": "production", "ALLOWED_ORIGINS": "https://x"},
        {"ENVIRONMENT": "development", "VERCEL": "1", "VERCEL_ENV": "preview"},
        {"VERCEL": "1", "VERCEL_ENV": "production", "ALLOWED_ORIGINS": "https://x"},
        {},  # ENVIRONMENT unset: don't assume local
    ],
)
def test_docs_and_schema_hidden_outside_local_dev(env):
    client = TestClient(_app_with_env(env))
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(path).status_code == 404, path


def test_docs_available_in_local_development():
    client = TestClient(_app_with_env({"ENVIRONMENT": "development"}))
    assert client.get("/openapi.json").status_code == 200
    assert client.get("/docs").status_code == 200


def _shim_error_body(env):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "api"))
    try:
        import index

        index = importlib.reload(index)
    finally:
        sys.path.pop(0)
    lazy = index._LazyApp()
    lazy._import_error = "Traceback: secret detail"
    with patch.dict("os.environ", env, clear=False):
        for key in ("ENVIRONMENT", "VERCEL_ENV"):
            if key not in env:
                import os

                os.environ.pop(key, None)
        app = lazy._error_app()
    return TestClient(app).get("/anything").text


def test_import_traceback_hidden_on_vercel_production_even_without_environment():
    assert "secret detail" not in _shim_error_body({"VERCEL_ENV": "production"})
    assert "secret detail" not in _shim_error_body({"ENVIRONMENT": "production"})


def test_import_traceback_shown_on_previews_for_debugging():
    assert "secret detail" in _shim_error_body({"VERCEL_ENV": "preview"})
