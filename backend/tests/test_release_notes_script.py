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


def test_collect_splits_new_and_fixed_by_bug_label():
    labels = {378: set(), 375: {"bug"}}
    new, fixed = rn.collect(
        [
            commit("#378: Real album covers in the demo (#379)"),
            commit("#375: No clipped focus ring around Play (#376)"),
        ],
        lambda number: labels.get(number, set()),
    )
    assert new == ["Real album covers in the demo"]
    assert fixed == ["No clipped focus ring around Play"]


def test_collect_reads_labels_from_the_pr_too():
    labels = {379: {"bug"}}
    new, fixed = rn.collect(
        [commit("#378: Album covers (#379)")], lambda n: labels.get(n, set())
    )
    assert (new, fixed) == ([], ["Album covers"])


def test_collect_skips_internal_and_non_deployed_changes():
    labels = {2: {"internal"}}
    new, fixed = rn.collect(
        [
            commit("#1: Faster CI (#5)", files=[".github/workflows/ci.yml"]),
            commit("#2: Refactor startup (#6)"),
            commit("Empty redeploy commit", files=[]),
            commit("#3: Tags tab (#7)"),
        ],
        lambda n: labels.get(n, set()),
    )
    assert (new, fixed) == (["Tags tab"], [])


def test_collect_lists_cherry_picks_once_in_commit_order():
    new, _ = rn.collect(
        [
            commit("#368: Landing page (#370)"),
            commit("#368: Landing page (#380)"),
            commit("#9: Older thing (#10)"),
        ],
        lambda n: set(),
    )
    assert new == ["Older thing", "Landing page"]


def test_collect_survives_a_label_lookup_failure():
    def boom(_):
        raise OSError("GitHub down")

    new, fixed = rn.collect([commit("#4: Thing (#8)")], boom)
    assert (new, fixed) == (["Thing"], [])


def test_render_body_sections():
    body = rn.render_body(["Tags tab", "Release notes"], ["Mini player stutter"])
    assert body == (
        "### New\n- Tags tab\n- Release notes\n\n### Fixed\n- Mini player stutter\n"
    )


def test_render_body_only_fixes():
    assert rn.render_body([], ["A fix"]) == "### Fixed\n- A fix\n"


def test_render_body_nothing_user_facing():
    assert rn.render_body([], []) == "Behind-the-scenes changes only.\n"


def test_collect_treats_fix_titles_as_fixes():
    new, fixed = rn.collect(
        [commit("#5: Fix the mini player stutter (#6)"), commit("#7: Fixes list (#8)")],
        lambda n: set(),
    )
    assert (new, fixed) == ([], ["Fixes list", "Fix the mini player stutter"])


def test_collect_reads_labels_of_every_ref():
    asked = []

    def labels_for(n):
        asked.append(n)
        return {"internal"} if n == 358 else set()

    new, _ = rn.collect([commit("Stop deploying main (#358) (#359)")], labels_for)
    assert new == []
    assert asked == [358, 359]


def test_collect_skips_changes_an_earlier_release_already_shipped():
    new, _ = rn.collect(
        [
            commit("#368: Landing page (#370) (#380)"),
            commit("#9: Tags tab (#10)"),
        ],
        lambda n: set(),
        released=["#368: Landing page (#370)", "#1: First (#2)"],
    )
    assert new == ["Tags tab"]
