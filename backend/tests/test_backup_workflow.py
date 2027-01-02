"""Nightly database backup workflow (#513).

Supabase Free has no automatic backups, so a GitHub Actions job dumps the
database every night. The repo is public: the dump must be encrypted before
it is stored, and the job must do nothing until its secrets exist.
"""

from pathlib import Path

import yaml

WORKFLOW = Path(__file__).resolve().parents[2] / ".github/workflows/db-backup.yml"


def _load():
    data = yaml.safe_load(WORKFLOW.read_text())
    # PyYAML reads the `on:` key as True.
    return data, data.get("on", data.get(True))


def test_runs_nightly_and_on_demand():
    _, on = _load()
    assert on["schedule"][0]["cron"]
    assert "workflow_dispatch" in on


def test_skips_quietly_without_secrets():
    text = WORKFLOW.read_text()
    assert "SUPABASE_DB_URL" in text and "BACKUP_PASSPHRASE" in text
    assert "configured=false" in text


def test_encrypts_before_uploading_and_never_uploads_plain_dumps():
    data, _ = _load()
    steps = next(iter(data["jobs"].values()))["steps"]
    names = [s.get("name", "") for s in steps]
    encrypt = next(i for i, n in enumerate(names) if "Encrypt" in n)
    upload = next(
        i for i, s in enumerate(steps) if "upload-artifact" in s.get("uses", "")
    )
    assert encrypt < upload
    assert steps[upload]["with"]["path"].endswith(".gpg")
    assert int(steps[upload]["with"]["retention-days"]) <= 30
    assert "AES256" in steps[encrypt]["run"]


def test_dumps_the_schemas_a_restore_needs():
    text = WORKFLOW.read_text()
    for schema in ("public", "auth", "supabase_migrations"):
        assert f"--schema={schema}" in text
    assert "postgresql-client-17" in text


def test_read_only_permissions():
    data, _ = _load()
    assert data["permissions"] == {"contents": "read"}
