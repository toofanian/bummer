"""Tests for scripts/vercel-ignore-build.sh, Vercel's "Ignored Build Step".

Vercel runs the script before every build: exit 0 skips the build, exit 1
builds. Previews that only touch tests, docs or CI config are skipped so they
don't use up the Hobby plan's daily deploy cap and function storage (#259).
Feature-branch previews are also skipped until the branch's PR is ready for
review (#305).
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


READY_PR = '[{"number":7,"state":"open","draft":false,"head":{"ref":"feature"}}]'
DRAFT_PR = '[{"number":7,"state":"open","draft":true,"head":{"ref":"feature"}}]'
NO_PR = "[]"

# Stands in for curl: logs its arguments, prints $FAKE_GH_RESPONSE and exits
# with $FAKE_GH_EXIT, so tests never reach the real GitHub API.
FAKE_CURL = """#!/usr/bin/env bash
printf '%s\\n' "$@" >> "$FAKE_CURL_LOG"
printf '%s' "${FAKE_GH_RESPONSE:-}"
exit "${FAKE_GH_EXIT:-0}"
"""


def _run(repo, pr=READY_PR, curl_exit=0, **env):
    bin_dir = repo.parent / "fake-bin"
    bin_dir.mkdir(exist_ok=True)
    curl = bin_dir / "curl"
    curl.write_text(FAKE_CURL)
    curl.chmod(0o755)
    full_env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith("VERCEL_")
        and not k.startswith("GIT_")
        and k != "GITHUB_TOKEN"
    }
    full_env.update(
        {
            "VERCEL_ENV": "preview",
            "VERCEL_GIT_COMMIT_REF": "feature",
            "VERCEL_GIT_REPO_OWNER": "toofanian",
            "VERCEL_GIT_REPO_SLUG": "bummer",
            "PATH": f"{bin_dir}:{os.environ['PATH']}",
            "FAKE_GH_RESPONSE": pr,
            "FAKE_GH_EXIT": str(curl_exit),
            "FAKE_CURL_LOG": str(repo.parent / "curl.log"),
        }
    )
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


# --- Draft PRs (#305) -------------------------------------------------------


def _curl_log(repo):
    log = repo.parent / "curl.log"
    return log.read_text() if log.exists() else ""


def test_skips_preview_while_the_pr_is_a_draft(repo):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"frontend/src/App.jsx": "code"})
    code, out = _run(repo, pr=DRAFT_PR, VERCEL_GIT_PREVIOUS_SHA=base)
    assert code == SKIP, out
    assert "draft" in out


def test_skips_preview_when_the_branch_has_no_open_pr(repo):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"frontend/src/App.jsx": "code"})
    code, out = _run(repo, pr=NO_PR, VERCEL_GIT_PREVIOUS_SHA=base)
    assert code == SKIP, out
    assert "no open PR" in out


def test_builds_preview_once_the_pr_is_ready_for_review(repo):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"frontend/src/App.jsx": "code"})
    code, out = _run(repo, pr=READY_PR, VERCEL_GIT_PREVIOUS_SHA=base)
    assert code == BUILD, out


def test_looks_up_the_pr_by_branch(repo):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"frontend/src/App.jsx": "code"})
    _run(repo, VERCEL_GIT_PREVIOUS_SHA=base, VERCEL_GIT_COMMIT_REF="12-my-fix")
    log = _curl_log(repo)
    assert (
        "https://api.github.com/repos/toofanian/bummer/pulls"
        "?head=toofanian:12-my-fix&state=open"
    ) in log


def test_sends_github_token_when_set(repo):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"frontend/src/App.jsx": "code"})
    _run(repo, VERCEL_GIT_PREVIOUS_SHA=base, GITHUB_TOKEN="tok123")
    assert "Authorization: Bearer tok123" in _curl_log(repo)


def test_no_auth_header_without_token(repo):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"frontend/src/App.jsx": "code"})
    _run(repo, VERCEL_GIT_PREVIOUS_SHA=base)
    assert "Authorization" not in _curl_log(repo)


@pytest.mark.parametrize(
    "pr,curl_exit",
    [
        ("", 22),  # HTTP error such as a rate limit (curl -f)
        ("", 6),  # network failure
        ('{"message":"API rate limit exceeded"}', 0),
        ("not json", 0),
    ],
)
def test_builds_when_the_pr_lookup_fails(repo, pr, curl_exit):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"frontend/src/App.jsx": "code"})
    code, out = _run(repo, pr=pr, curl_exit=curl_exit, VERCEL_GIT_PREVIOUS_SHA=base)
    assert code == BUILD, out


@pytest.mark.parametrize("branch", ["rc", "production"])
def test_long_lived_branches_ignore_pr_status(repo, branch):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"frontend/src/App.jsx": "code"})
    code, out = _run(
        repo, pr=NO_PR, VERCEL_GIT_PREVIOUS_SHA=base, VERCEL_GIT_COMMIT_REF=branch
    )
    assert code == BUILD, out
    assert _curl_log(repo) == ""


def test_main_skips_without_a_pr_lookup(repo):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"frontend/src/App.jsx": "code"})
    code, out = _run(
        repo, pr=READY_PR, VERCEL_GIT_PREVIOUS_SHA=base, VERCEL_GIT_COMMIT_REF="main"
    )
    assert code == SKIP, out
    assert _curl_log(repo) == ""


def test_ready_pr_still_skips_docs_only_pushes(repo):
    base = _git(repo, "rev-parse", "HEAD")
    _commit(repo, {"README.md": "docs"})
    code, out = _run(repo, pr=READY_PR, VERCEL_GIT_PREVIOUS_SHA=base)
    assert code == SKIP, out
