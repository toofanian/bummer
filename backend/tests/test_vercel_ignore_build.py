"""Tests for scripts/vercel-ignore-build.sh, Vercel's "Ignored Build Step".

Vercel runs the script before every build: exit 0 skips the build, exit 1
builds. Previews that only touch tests, docs or CI config are skipped so they
don't use up the Hobby plan's daily deploy cap and function storage (#259).
"""

import os
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "vercel-ignore-build.sh"

SKIP = 0
BUILD = 1


def _git(cwd, *args):
    return subprocess.run(
        ["git", *args], cwd=cwd, check=True, capture_output=True, text=True
    ).stdout.strip()


def _commit(repo, files, message="change"):
    for name, content in files.items():
        path = repo / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content)
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "-m", message)
    return _git(repo, "rev-parse", "HEAD")


@pytest.fixture
def repo(tmp_path):
    repo = tmp_path / "repo"
    repo.mkdir()
    _git(repo, "init", "-q", "-b", "main")
    _git(repo, "config", "user.email", "test@example.com")
    _git(repo, "config", "user.name", "Test")
    _git(repo, "config", "commit.gpgsign", "false")
    _commit(
        repo,
        {
            "vercel.json": "{}",
            "README.md": "readme",
            "frontend/src/App.jsx": "app",
            "backend/main.py": "main",
        },
        "base",
    )
    return repo


def _run(repo, **env):
    full_env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith("VERCEL_") and not k.startswith("GIT_")
    }
    full_env.update({"VERCEL_ENV": "preview", "VERCEL_GIT_COMMIT_REF": "feature"})
    full_env.update(env)
    result = subprocess.run(
        ["bash", str(SCRIPT)], cwd=repo, env=full_env, capture_output=True, text=True
    )
    return result.returncode, result.stdout + result.stderr


@pytest.mark.parametrize(
    "files",
    [
        {"README.md": "new readme"},
        {"docs/specs/thing.md": "spec"},
        {"docs/plans/thing.txt": "plan"},
        {"backend/tests/test_new.py": "test"},
        {"backend/scripts/one_off.py": "script"},
        {"backend/requirements.txt": "pytest"},
        {"backend/pyproject.toml": "[tool.ruff]"},
        {"frontend/src/components/Grid.test.jsx": "test"},
        {"frontend/src/demo/seed.test.js": "test"},
        {"frontend/appIdentity.test.js": "test"},
        {"frontend/src/test/setup.js": "setup"},
        {"frontend/e2e/smoke.spec.js": "e2e"},
        {"frontend/eslint.config.js": "lint"},
        {"frontend/scripts/generate-icons.mjs": "icons"},
        {".github/workflows/ci.yml": "ci"},
        {".claude/skills/x/SKILL.md": "skill"},
        {".vscode/settings.json": "{}"},
        {"supabase/migrations/20261214000000_x.sql": "sql"},
        {"supabase/tests/run_rls_tests.sh": "sh"},
        {"Makefile": "dev:"},
        {"vitest.config.js": "x"},
        {".gitignore": "x"},
        {".worktreeinclude": "x"},
        {"README.md": "a", "backend/tests/test_x.py": "b", ".github/x.yml": "c"},
    ],
)
def test_skips_preview_when_only_non_deployed_files_change(repo, files):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, files)
    code, out = _run(repo, VERCEL_GIT_PREVIOUS_SHA=base)
    assert code == SKIP, out


@pytest.mark.parametrize(
    "files",
    [
        {"frontend/src/App.jsx": "changed"},
        {"frontend/src/demo/seed.js": "seed"},
        {"frontend/public/icon.png": "png"},
        {"frontend/package.json": "{}"},
        {"frontend/vite.config.js": "x"},
        {"frontend/app.html": "x"},
        {"backend/main.py": "changed"},
        {"backend/routers/new.py": "x"},
        {"api/index.py": "x"},
        {"api/requirements.txt": "x"},
        {"vercel.json": '{"x": 1}'},
        {".vercelignore": "x"},
        {"scripts/vercel-ignore-build.sh": "x"},
        {"README.md": "docs", "frontend/src/App.jsx": "and code"},
    ],
)
def test_builds_preview_when_deployed_files_change(repo, files):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, files)
    code, out = _run(repo, VERCEL_GIT_PREVIOUS_SHA=base)
    assert code == BUILD, out


@pytest.mark.parametrize(
    "env",
    [
        {"VERCEL_GIT_COMMIT_REF": "production"},
        {"VERCEL_GIT_COMMIT_REF": "rc"},
        {"VERCEL_ENV": "production"},
    ],
)
def test_never_skips_production_or_rc(repo, env):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"README.md": "docs only"})
    code, out = _run(repo, VERCEL_GIT_PREVIOUS_SHA=base, **env)
    assert code == BUILD, out


def test_never_builds_main(repo):
    """main isn't deployed: beta (rc) is where merged work is checked, and the
    Hobby plan's 100 deploys a day are better spent on PR previews."""
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"frontend/src/App.jsx": "code change"})
    code, out = _run(repo, VERCEL_GIT_PREVIOUS_SHA=base, VERCEL_GIT_COMMIT_REF="main")
    assert code == SKIP, out


def test_never_builds_main_on_first_deploy(repo):
    code, out = _run(repo, VERCEL_GIT_COMMIT_REF="main")
    assert code == SKIP, out


def test_builds_when_branch_is_unknown(repo):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"README.md": "docs only"})
    code, out = _run(repo, VERCEL_GIT_PREVIOUS_SHA=base, VERCEL_GIT_COMMIT_REF="")
    assert code == BUILD, out


def test_compares_against_last_deployed_commit_not_just_the_last_commit(repo):
    """A skipped push doesn't move VERCEL_GIT_PREVIOUS_SHA, so code changed
    two commits ago still counts."""
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"frontend/src/App.jsx": "code"})
    _commit(repo, {"README.md": "docs"})
    code, out = _run(repo, VERCEL_GIT_PREVIOUS_SHA=base)
    assert code == BUILD, out


def test_builds_when_nothing_changed(repo):
    """A manual redeploy of the same commit is deliberate."""
    base = _git(repo, "rev-parse", "HEAD")
    code, out = _run(repo, VERCEL_GIT_PREVIOUS_SHA=base)
    assert code == BUILD, out


def test_builds_when_previous_sha_is_not_in_the_clone(repo):
    _commit(repo, {"README.md": "docs only"})
    code, out = _run(repo, VERCEL_GIT_PREVIOUS_SHA="0" * 40)
    assert code == BUILD, out


def test_first_deploy_of_a_branch_compares_against_main(tmp_path, repo):
    """No previous deploy for the branch: diff against origin/main instead."""
    remote = tmp_path / "remote.git"
    _git(tmp_path, "clone", "-q", "--bare", str(repo), str(remote))
    _git(repo, "remote", "add", "origin", str(remote))
    _git(repo, "checkout", "-q", "-b", "feature")
    _commit(repo, {"docs/notes.md": "docs"})
    _commit(repo, {"backend/tests/test_y.py": "test"})
    code, out = _run(repo, VERCEL_GIT_PREVIOUS_SHA="")
    assert code == SKIP, out

    _commit(repo, {"frontend/src/App.jsx": "code"})
    code, out = _run(repo, VERCEL_GIT_PREVIOUS_SHA="")
    assert code == BUILD, out


def test_first_deploy_builds_when_main_cannot_be_fetched(repo):
    _git(repo, "checkout", "-q", "-b", "feature")
    _commit(repo, {"README.md": "docs only"})
    code, out = _run(repo, VERCEL_GIT_PREVIOUS_SHA="")
    assert code == BUILD, out


def test_builds_outside_a_git_repo(tmp_path):
    code, out = _run(tmp_path, VERCEL_GIT_PREVIOUS_SHA="abc123")
    assert code == BUILD, out
