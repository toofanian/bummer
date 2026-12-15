#!/usr/bin/env python3
"""Rebuild the Vercel Python function locally, report its size, and check
that it imports (#259).

On the Hobby plan every deployment stores its own copy of this function, so
its size matters. This mimics @vercel/python (the version pinned in
vercel.json): copy the repo minus .vercelignore, `pip install --target` the
builder's werkzeug and api/requirements.txt into it, then drop everything
matching the function's `excludeFiles`. Whatever is left is the bundle.

Usage:
    python3.12 scripts/check_function_bundle.py [--max-mb 40] [--keep DIR]

Exits non-zero if the bundle is over --max-mb (uncompressed) or if the
backend fails to import from the bundle with only the runtime dependencies.
"""

import argparse
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENTRYPOINT = "api/index.py"
# @vercel/python installs this into every function (its ASGI handler uses it).
BUILDER_DEPS = ["werkzeug==1.0.1"]
# Imported lazily by the backend or the Vercel handler, so a plain
# `import main` would not catch them missing.
LAZY_IMPORTS = ["supabase_auth", "werkzeug.datastructures"]


def load_function_config() -> dict:
    config = json.loads((ROOT / "vercel.json").read_text())
    return config["functions"][ENTRYPOINT]


def expand_braces(pattern: str) -> list[str]:
    """Split a minimatch `{a,b,c}` list (one level, as vercel.json uses)."""
    if pattern.startswith("{") and pattern.endswith("}"):
        return [p for p in pattern[1:-1].split(",") if p]
    return [pattern]


def _glob_to_regex(pattern: str) -> re.Pattern:
    out = []
    i = 0
    while i < len(pattern):
        if pattern.startswith("**/", i):
            out.append("(?:.*/)?")
            i += 3
        elif pattern.startswith("/**", i) and i + 3 == len(pattern):
            out.append("(?:/.*)?")
            i += 3
        elif pattern.startswith("**", i):
            out.append(".*")
            i += 2
        elif pattern[i] == "*":
            out.append("[^/]*")
            i += 1
        elif pattern[i] == "?":
            out.append("[^/]")
            i += 1
        else:
            out.append(re.escape(pattern[i]))
            i += 1
    return re.compile("".join(out) + r"\Z")


def is_excluded(path: str, patterns: list[str]) -> bool:
    return any(_glob_to_regex(p).match(path) for p in patterns)


def _tracked_deployed_files() -> list[str]:
    """Repo files Vercel checks out, minus .vercelignore."""

    def git(*args):
        return subprocess.run(
            ["git", "-C", str(ROOT), *args], check=True, capture_output=True, text=True
        ).stdout.splitlines()

    tracked = git("ls-files")
    ignored = set(git("ls-files", "-ci", "--exclude-from=.vercelignore"))
    return [f for f in tracked if f not in ignored]


def stage(work: Path) -> None:
    for rel in _tracked_deployed_files():
        src = ROOT / rel
        if src.is_file():
            dest = work / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dest)
    pip = [sys.executable, "-m", "pip", "install", "--quiet", "--upgrade"]
    pip += ["--disable-pip-version-check", "--target", str(work)]
    subprocess.run([*pip, *BUILDER_DEPS], check=True)
    subprocess.run([*pip, "-r", str(work / "api" / "requirements.txt")], check=True)


def bundle_files(work: Path, patterns: list[str]) -> list[Path]:
    files = []
    for path in sorted(work.rglob("*")):
        if path.is_file() and not is_excluded(
            path.relative_to(work).as_posix(), patterns
        ):
            files.append(path)
    return files


def prune(work: Path, keep: list[Path]) -> None:
    keep_set = set(keep)
    for path in sorted(work.rglob("*"), reverse=True):
        if path.is_file() and path not in keep_set:
            path.unlink()
        elif path.is_dir() and not any(path.iterdir()):
            path.rmdir()


def zipped_size(work: Path, files: list[Path]) -> int:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for path in files:
            zf.write(path, path.relative_to(work).as_posix())
    return buf.tell()


def check_imports(work: Path) -> str | None:
    """Import the function the way Vercel's handler does, isolated from any
    site-packages, and load the real backend app behind the lazy shim."""
    code = (
        "import sys, importlib.util\n"
        "sys.path = [p for p in sys.path if 'site-packages' not in p "
        "and 'dist-packages' not in p]\n"
        f"sys.path.insert(0, {str(work)!r})\n"
        f"spec = importlib.util.spec_from_file_location('index', {str(work / ENTRYPOINT)!r})\n"
        "mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)\n"
        "mod.app._load()\n"
        "if mod.app._import_error: sys.exit(mod.app._import_error)\n"
        f"for name in {LAZY_IMPORTS!r}: __import__(name)\n"
        "print('imports ok')\n"
    )
    env = {"PATH": os.environ.get("PATH", ""), "VERCEL_ENV": "preview"}
    result = subprocess.run(
        [sys.executable, "-I", "-c", code],
        cwd=work,
        env=env,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        return (result.stdout + result.stderr).strip()
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--max-mb", type=float, default=40.0)
    parser.add_argument("--keep", type=Path, help="stage into DIR and keep it")
    args = parser.parse_args()

    patterns = expand_braces(
        load_function_config().get("excludeFiles", "node_modules/**")
    )
    work = args.keep or Path(tempfile.mkdtemp(prefix="vercel-fn-"))
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)
    try:
        stage(work)
        files = bundle_files(work, patterns)
        prune(work, files)
        total = sum(p.stat().st_size for p in files)
        zipped = zipped_size(work, files)

        by_top: dict[str, int] = {}
        for p in files:
            top = p.relative_to(work).parts[0]
            by_top[top] = by_top.get(top, 0) + p.stat().st_size
        print(
            f"Function bundle: {len(files)} files, {total / 2**20:.1f} MB "
            f"uncompressed, {zipped / 2**20:.1f} MB zipped"
        )
        print("Largest entries:")
        for top, size in sorted(by_top.items(), key=lambda kv: -kv[1])[:12]:
            print(f"  {size / 2**20:6.2f} MB  {top}")

        failed = False
        if total > args.max_mb * 2**20:
            print(
                f"FAIL: over the {args.max_mb:g} MB budget. Check what grew, "
                "and exclude it in vercel.json or drop the dependency."
            )
            failed = True
        error = check_imports(work)
        if error:
            print("FAIL: the backend does not import from the bundle:\n" + error)
            failed = True
        else:
            print("Backend imports from the bundle with runtime dependencies only.")
        return 1 if failed else 0
    finally:
        if not args.keep:
            shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
