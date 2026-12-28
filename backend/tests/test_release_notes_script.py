"""Tests for scripts/release_notes.py (#382).

On every push to `production` the Release workflow runs the script to pick
the next version and write the release notes from the commits shipped since
the last release.
"""

import importlib.util
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "release_notes.py"
spec = importlib.util.spec_from_file_location("release_notes", SCRIPT)
rn = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rn)


@pytest.mark.parametrize(
    "subject, expected",
    [
        (
            "#378: Real album covers in the demo (#379)",
            (378, "Real album covers in the demo", [379]),
        ),
        ("#368: Redesign the landing page", (368, "Redesign the landing page", [])),
        ("Fix the mini player (#290)", (None, "Fix the mini player", [290])),
        ("Fix the mini player", (None, "Fix the mini player", [])),
        ("  #12:   Spaces around  (#13)  ", (12, "Spaces around", [13])),
        ("#368: Landing (#370) (#380)", (368, "Landing", [370, 380])),
        ("Stop deploying main (#358) (#359)", (358, "Stop deploying main", [359])),
        (
            "#447, #450, #451: Security round 3 (#448)",
            (447, "Security round 3", [450, 451, 448]),
        ),
        (
            "#444: Load label logos early (main copy of #445) (#457)",
            (444, "Load label logos early", [457]),
        ),
    ],
)
def test_parse_subject(subject, expected):
    assert rn.parse_subject(subject) == expected


def test_not_deployed_pattern_comes_from_the_vercel_ignore_script():
    pattern = rn.not_deployed_pattern()
    assert pattern.search("docs/specs/x.md")
    assert pattern.search(".github/workflows/ci.yml")
    assert pattern.search("frontend/src/App.test.jsx")
    assert not pattern.search("frontend/src/App.jsx")
    assert not pattern.search("backend/main.py")


def test_user_facing_needs_a_deployed_file():
    pattern = rn.not_deployed_pattern()
    assert rn.user_facing(["frontend/src/App.jsx", "README.md"], pattern)
    assert not rn.user_facing(["README.md", ".github/workflows/ci.yml"], pattern)
    assert not rn.user_facing([], pattern)


@pytest.mark.parametrize(
    "tags, expected",
    [
        (["v1.0.0", "v1.2.1", "v1.10.0", "v1.2.0"], (1, 10, 0)),
        (["v1.0.1", "nightly", "v2"], (1, 0, 1)),
        ([], None),
    ],
)
def test_latest_version(tags, expected):
    assert rn.latest_version(tags) == expected


@pytest.mark.parametrize(
    "prev, has_new, expected",
    [
        ((1, 2, 1), True, "v1.3.0"),
        ((1, 2, 1), False, "v1.2.2"),
        (None, True, "v1.0.0"),
    ],
)
def test_next_version(prev, has_new, expected):
    assert rn.next_version(prev, has_new) == expected


def commit(subject, files=("frontend/src/App.jsx",)):
    return {"subject": subject, "files": list(files)}


def groups(new=(), improved=(), fixed=()):
    return {"new": list(new), "improved": list(improved), "fixed": list(fixed)}


def test_collect_groups_by_feature_and_bug_labels():
    labels = {378: {"feature"}, 375: {"bug"}}
    out = rn.collect(
        [
            commit("#378: Rotation levels (#379)"),
            commit("#375: No clipped focus ring around Play (#376)"),
            commit("#371: Balance the mini player icons (#372)"),
        ],
        lambda number: labels.get(number, set()),
    )
    assert out == groups(
        new=["Rotation levels"],
        improved=["Balance the mini player icons"],
        fixed=["No clipped focus ring around Play"],
    )


def test_collect_reads_labels_from_the_pr_too():
    labels = {379: {"bug"}, 9: {"feature"}}
    out = rn.collect(
        [commit("#378: Album covers (#379)"), commit("Tags tab (#9)")],
        lambda n: labels.get(n, set()),
    )
    assert out == groups(new=["Tags tab"], fixed=["Album covers"])


def test_collect_skips_internal_and_non_deployed_changes():
    labels = {2: {"internal"}}
    out = rn.collect(
        [
            commit("#1: Faster CI (#5)", files=[".github/workflows/ci.yml"]),
            commit("#2: Refactor startup (#6)"),
            commit("Empty redeploy commit", files=[]),
            commit("#3: Tags tab (#7)"),
        ],
        lambda n: labels.get(n, set()),
    )
    assert out == groups(improved=["Tags tab"])


def test_collect_lists_cherry_picks_once_in_commit_order():
    out = rn.collect(
        [
            commit("#368: Landing page (#370)"),
            commit("#368: Landing page (#380)"),
            commit("#9: Older thing (#10)"),
        ],
        lambda n: set(),
    )
    assert out["improved"] == ["Older thing", "Landing page"]


def test_collect_survives_a_label_lookup_failure():
    def boom(_):
        raise OSError("GitHub down")

    assert rn.collect([commit("#4: Thing (#8)")], boom) == groups(improved=["Thing"])


def test_render_body_sections_in_order():
    body = rn.render_body(
        groups(new=["Rotation levels"], improved=["Tags tab"], fixed=["Stutter"])
    )
    assert body == (
        "### New\n- Rotation levels\n\n"
        "### Improved\n- Tags tab\n\n"
        "### Fixed\n- Stutter\n"
    )


def test_render_body_only_fixes():
    assert rn.render_body(groups(fixed=["A fix"])) == "### Fixed\n- A fix\n"


def test_render_body_nothing_user_facing():
    assert rn.render_body(groups()) == "Behind-the-scenes changes only.\n"


def test_collect_treats_fix_titles_as_fixes():
    out = rn.collect(
        [commit("#5: Fix the mini player stutter (#6)"), commit("#7: Fixes list (#8)")],
        lambda n: set(),
    )
    assert out == groups(fixed=["Fixes list", "Fix the mini player stutter"])


def test_collect_reads_labels_of_every_ref():
    asked = []

    def labels_for(n):
        asked.append(n)
        return {"internal"} if n == 358 else set()

    out = rn.collect([commit("Stop deploying main (#358) (#359)")], labels_for)
    assert out == groups()
    assert asked == [358, 359]


def test_collect_skips_changes_an_earlier_release_already_shipped():
    out = rn.collect(
        [
            commit("#368: Landing page (#370) (#380)"),
            commit("#9: Tags tab (#10)"),
        ],
        lambda n: set(),
        released=["#368: Landing page (#370)", "#1: First (#2)"],
    )
    assert out == groups(improved=["Tags tab"])


# --- Beta notes (#458): what's on rc but not yet on production ----------------


def _fake_git(monkeypatch, commits, prod_subjects, labels=None):
    calls = {}

    def shipped(base, sha):
        calls["span"] = (base, sha)
        return commits

    def git(*args):
        assert args == ("log", "--format=%s", "origin/production")
        return "\n".join(prod_subjects) + "\n"

    monkeypatch.setattr(rn, "shipped_commits", shipped)
    monkeypatch.setattr(rn, "git", git)
    monkeypatch.setattr(rn, "github_labels", lambda n: (labels or {}).get(n, set()))
    return calls


def test_beta_notes_cover_rc_commits_production_lacks(monkeypatch, tmp_path):
    calls = _fake_git(
        monkeypatch,
        [
            commit("#9: Album plays (#10)"),
            commit("#7: Fix the tag sheet scroll (#8)"),
            commit("#5: Landing page (#6)"),
        ],
        ["#5: Landing page (#6)", "#1: First (#2)"],
        labels={9: {"feature"}},
    )
    rn.beta_main("abc123", "origin/production", tmp_path)
    assert calls["span"] == ("origin/production", "abc123")
    assert (tmp_path / "notes.md").read_text() == (
        "### New\n- Album plays\n\n### Fixed\n- Fix the tag sheet scroll\n"
    )
    assert not (tmp_path / "tag").exists()


def test_beta_notes_write_nothing_when_beta_matches_production(monkeypatch, tmp_path):
    _fake_git(
        monkeypatch,
        [commit("#5: Docs only (#6)", files=["README.md"])],
        [],
    )
    rn.beta_main("abc123", "origin/production", tmp_path)
    assert not (tmp_path / "notes.md").exists()
