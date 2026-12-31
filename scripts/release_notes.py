#!/usr/bin/env python3
"""Pick the next version and write the release notes for a production ship (#382).

Run by .github/workflows/release.yml on every push to `production`:

    python3 scripts/release_notes.py <sha> <output-dir>

It writes `tag` and `notes.md` into <output-dir>, or nothing when <sha> is
already tagged (a release someone made by hand wins). The workflow then
creates the tag and the GitHub release. The app and the landing site read
the releases back through the backend's GET /release-notes, so editing a
release's notes on GitHub changes what users see.

Notes come from the commits shipped since the last `vX.Y.Z` tag. Squash
commits are titled `#<issue>: <summary> (#<pr>)`; the summary becomes one
line. Left out: commits that only touch files that never reach the
deployment (the NOT_DEPLOYED list in scripts/vercel-ignore-build.sh), and
issues or PRs labelled `internal`. Three groups: New (label `feature`: a new
app feature, like rotation levels), Fixed (label `bug`, or a title starting
"Fix") and Improved (everything else: UX and UI changes). Version: minor
bump when a new feature ships, patch bump otherwise.

Beta notes (#458): `release_notes.py --beta <rc-sha> <production-ref> <dir>`
writes `notes.md` for what the rc branch has that production lacks (same
rules), or nothing when there is none. The Beta notes workflow publishes it
as the `beta` prerelease, which the app shows above the releases.
"""

import json
import os
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
IGNORE_SCRIPT = REPO_ROOT / "scripts" / "vercel-ignore-build.sh"
REPO = os.environ.get("GITHUB_REPOSITORY", "toofanian/bummer")

SUBJECT = re.compile(r"^(?:#(\d+)((?:,\s*#\d+)*):\s*)?(.*?)((?:\s*\(#\d+\))*)$")
# "(main copy of #445)" on a backport of an rc-only fix: not part of the title.
COPY_NOTE = re.compile(r"\s*\((?:main copy|copy|backport) of #\d+\)", re.I)
VERSION = re.compile(r"^v(\d+)\.(\d+)\.(\d+)$")
SKIP_LABEL = "internal"
FIX_LABEL = "bug"
FEATURE_LABEL = "feature"
# Release note groups, in the order they are shown.
GROUPS = (("new", "New"), ("improved", "Improved"), ("fixed", "Fixed"))
NOTHING = "Behind-the-scenes changes only."


def parse_subject(subject):
    """`#378: Summary (#379)` -> (378, "Summary", [379]).

    The trailing `(#N)` refs are the PRs (squash merges add one each, so a
    cherry-pick merged through a second PR has two). Without a leading
    `#N:`, the first of two or more refs is taken as the issue.
    """
    m = SUBJECT.match(COPY_NOTE.sub("", subject.strip()))
    issue, more, title, tail = m.groups()
    refs = [int(n) for n in re.findall(r"#(\d+)", (more or "") + tail)]
    if issue:
        issue = int(issue)
    elif len(refs) > 1:
        issue = refs.pop(0)
    else:
        issue = None
    return issue, re.sub(r"\s+", " ", title).strip(), refs


def not_deployed_pattern():
    """The vercel-ignore-build.sh NOT_DEPLOYED regex, so the two never disagree."""
    text = IGNORE_SCRIPT.read_text()
    parts = re.findall(r"^NOT_DEPLOYED\+?='([^']*)'", text, re.MULTILINE)
    if not parts:
        raise RuntimeError(f"NOT_DEPLOYED not found in {IGNORE_SCRIPT}")
    return re.compile("".join(parts))


def user_facing(files, pattern):
    return any(not pattern.search(f) for f in files)


def latest_version(tags):
    versions = [
        tuple(int(x) for x in m.groups()) for t in tags if (m := VERSION.match(t))
    ]
    return max(versions) if versions else None


def next_version(prev, has_new):
    """Minor bump when a new feature ships, patch bump otherwise."""
    if prev is None:
        return "v1.0.0"
    major, minor, patch = prev
    if has_new:
        return f"v{major}.{minor + 1}.0"
    return f"v{major}.{minor}.{patch + 1}"


def group_of(title, labels):
    """`feature` label -> new; `bug` label or a "Fix..." title -> fixed;
    anything else -> improved (UX and UI changes)."""
    if FEATURE_LABEL in labels:
        return "new"
    if FIX_LABEL in labels or re.match(r"fix(es|ed)?\b", title, re.I):
        return "fixed"
    return "improved"


def collect(commits, labels_for, released=()):
    """Commits newest first (git log order) -> {group: [titles]}, oldest first.

    labels_for(number) gives the label names of an issue or PR by number.
    released: subjects already shipped in an earlier release (a cherry-pick
    to production ships a change before the rest of its batch).
    """
    pattern = not_deployed_pattern()
    groups = {key: [] for key, _ in GROUPS}
    seen = {parse_subject(s)[1].lower() for s in released}
    seen_issues = set()
    for c in reversed(commits):
        if not user_facing(c["files"], pattern):
            continue
        issue, title, refs = parse_subject(c["subject"])
        if not title or title.lower() in seen or (issue and issue in seen_issues):
            continue
        seen.add(title.lower())
        if issue:
            seen_issues.add(issue)
        labels = set()
        for number in [issue, *refs]:
            if number is None:
                continue
            try:
                labels |= set(labels_for(number))
            except Exception as exc:  # A failed lookup never blocks a release.
                print(f"labels for #{number}: {exc!r}", file=sys.stderr)
        if SKIP_LABEL in labels:
            continue
        groups[group_of(title, labels)].append(title)
    return groups


def render_body(groups):
    sections = [
        f"### {heading}\n" + "".join(f"- {t}\n" for t in groups.get(key, []))
        for key, heading in GROUPS
        if groups.get(key)
    ]
    return "\n".join(sections) if sections else NOTHING + "\n"


# --- git and GitHub -----------------------------------------------------------


def git(*args):
    return subprocess.run(
        ["git", "-C", str(REPO_ROOT), *args], check=True, capture_output=True, text=True
    ).stdout


def github_labels(number):
    req = urllib.request.Request(
        f"https://api.github.com/repos/{REPO}/issues/{number}",
        headers={"Accept": "application/vnd.github+json"},
    )
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(req, timeout=15) as res:
        return {label["name"] for label in json.load(res).get("labels", [])}


def shipped_commits(prev_tag, sha):
    span = f"{prev_tag}..{sha}" if prev_tag else sha
    out = git("log", "--no-merges", "--format=%H%x1f%s", span)
    commits = []
    for line in out.splitlines():
        commit_sha, subject = line.split("\x1f", 1)
        files = git("diff-tree", "--no-commit-id", "--name-only", "-r", commit_sha)
        commits.append({"subject": subject, "files": files.split()})
    return commits


def main(sha, out_dir):
    if latest_version(git("tag", "--points-at", sha).split()):
        print(f"{sha} is already tagged; nothing to release")
        return
    tags = git("tag", "--merged", sha, "--list", "v*").split()
    prev = latest_version(tags)
    prev_tag = "v{}.{}.{}".format(*prev) if prev else None
    released = git("log", "--format=%s", prev_tag).splitlines() if prev_tag else []
    groups = collect(shipped_commits(prev_tag, sha), github_labels, released)
    tag = next_version(prev, bool(groups["new"]))
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    (out / "tag").write_text(tag + "\n")
    (out / "notes.md").write_text(render_body(groups))
    counts = ", ".join(f"{len(v)} {k}" for k, v in groups.items())
    print(f"{prev_tag or '(none)'} -> {tag}: {counts}")


def beta_main(sha, production, out_dir):
    """Beta notes (#458): what <sha> (the rc branch) has that <production>
    lacks, by the same rules as a release. Writes `notes.md`, or nothing when
    beta has nothing user-facing that production lacks."""
    released = git("log", "--format=%s", production).splitlines()
    groups = collect(shipped_commits(production, sha), github_labels, released)
    counts = ", ".join(f"{len(v)} {k}" for k, v in groups.items())
    print(f"beta {sha} vs {production}: {counts}")
    if not any(groups.values()):
        return
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    (out / "notes.md").write_text(render_body(groups))


if __name__ == "__main__":
    if len(sys.argv) == 5 and sys.argv[1] == "--beta":
        beta_main(sys.argv[2], sys.argv[3], sys.argv[4])
    elif len(sys.argv) == 3:
        main(sys.argv[1], sys.argv[2])
    else:
        sys.exit(
            "usage: release_notes.py <sha> <output-dir>\n"
            "       release_notes.py --beta <rc-sha> <production-ref> <output-dir>"
        )
