"""Every Spotify-backed dependency costs a token lookup (and maybe a refresh)
per request. A route that never calls Spotify must not declare one (#234)."""

import ast
from pathlib import Path

ROUTERS = Path(__file__).resolve().parent.parent / "routers"


def _unused_spotify_params():
    found = []
    for path in sorted(ROUTERS.glob("*.py")):
        tree = ast.parse(path.read_text())
        for fn in ast.walk(tree):
            if not isinstance(fn, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            args = fn.args.args[len(fn.args.args) - len(fn.args.defaults) :]
            for arg, default in zip(args, fn.args.defaults):
                if "get_user_spotify" not in ast.unparse(default):
                    continue
                used = any(
                    isinstance(node, ast.Name) and node.id == arg.arg
                    for stmt in fn.body
                    for node in ast.walk(stmt)
                )
                if not used:
                    found.append(f"{path.name}:{fn.name}")
    return found


def test_routes_only_look_up_spotify_tokens_they_use():
    assert _unused_spotify_params() == []
