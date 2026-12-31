"""In-memory stand-in for the PostgREST client, for behaviour tests.

Supports the query subset the MCP server uses: select (plain column lists),
eq, neq, in_, is_(col, "null"), order, range, limit, insert, upsert
(on_conflict), update, delete and execute. It does not apply RLS: the code
under test filters by user_id itself, and tests seed other users' rows to
check it does.
"""

import copy
import uuid
from types import SimpleNamespace


class MissingTable(Exception):
    """Raised like PostgREST does for a table that doesn't exist."""

    def __init__(self, table):
        super().__init__(
            f"{{'code': 'PGRST205', 'message': \"Could not find the table "
            f"'public.{table}' in the schema cache\"}}"
        )
        self.code = "PGRST205"


class FakeDb:
    def __init__(self, tables=None, missing=()):
        self.tables = {
            name: [dict(r) for r in rows] for name, rows in (tables or {}).items()
        }
        self.missing = set(missing)
        self.fail_on = {}  # (table, op) -> exception to raise once
        self.log = []  # (table, op) for every executed query

    def table(self, name):
        return _Query(self, name)

    def rows(self, name):
        return self.tables.setdefault(name, [])


class _Query:
    def __init__(self, db, table):
        self.db = db
        self.name = table
        self.op = "select"
        self.columns = None
        self.filters = []
        self.orders = []
        self.window = None
        self.payload = None
        self.on_conflict = None
        self.count = None

    # --- builders ---
    def select(self, columns="*", count=None):
        self.op, self.columns, self.count = "select", columns, count
        return self

    def insert(self, rows):
        self.op, self.payload = "insert", rows
        return self

    def upsert(self, rows, on_conflict=None):
        self.op, self.payload, self.on_conflict = "upsert", rows, on_conflict
        return self

    def update(self, values):
        self.op, self.payload = "update", values
        return self

    def delete(self):
        self.op = "delete"
        return self

    def eq(self, col, value):
        self.filters.append(lambda r: _norm(r.get(col)) == _norm(value))
        return self

    def neq(self, col, value):
        self.filters.append(lambda r: _norm(r.get(col)) != _norm(value))
        return self

    def in_(self, col, values):
        wanted = {_norm(v) for v in values}
        self.filters.append(lambda r: _norm(r.get(col)) in wanted)
        return self

    def is_(self, col, value):
        assert value == "null"
        self.filters.append(lambda r: r.get(col) is None)
        return self

    def not_(self):  # pragma: no cover - not used
        raise NotImplementedError

    def order(self, col, desc=False):
        self.orders.append((col, desc))
        return self

    def range(self, start, end):
        self.window = (start, end + 1)
        return self

    def limit(self, n):
        self.window = (0, n)
        return self

    # --- execution ---
    def execute(self):
        db = self.db
        if self.name in db.missing:
            raise MissingTable(self.name)
        failure = db.fail_on.pop((self.name, self.op), None)
        if failure is not None:
            raise failure
        db.log.append((self.name, self.op))
        rows = db.rows(self.name)
        if self.op == "select":
            found = [r for r in rows if all(f(r) for f in self.filters)]
            for col, desc in reversed(self.orders):
                found.sort(key=lambda r: (r.get(col) is None, r.get(col)), reverse=desc)
            total = len(found)
            if self.window:
                found = found[self.window[0] : self.window[1]]
            data = [_project(r, self.columns) for r in found]
            return SimpleNamespace(data=data, count=total if self.count else None)
        if self.op == "insert":
            new = [self._with_defaults(r) for r in _as_list(self.payload)]
            for r in new:
                self._check_unique(r)
            rows.extend(new)
            return SimpleNamespace(data=copy.deepcopy(new), count=None)
        if self.op == "upsert":
            keys = (self.on_conflict or "id").split(",")
            out = []
            for r in _as_list(self.payload):
                match = next(
                    (
                        x
                        for x in rows
                        if all(_norm(x.get(k)) == _norm(r.get(k)) for k in keys)
                    ),
                    None,
                )
                if match is not None:
                    match.update(r)
                    out.append(copy.deepcopy(match))
                else:
                    r = self._with_defaults(r)
                    rows.append(r)
                    out.append(copy.deepcopy(r))
            return SimpleNamespace(data=out, count=None)
        if self.op == "update":
            hit = [r for r in rows if all(f(r) for f in self.filters)]
            for r in hit:
                r.update(self.payload)
            return SimpleNamespace(data=copy.deepcopy(hit), count=None)
        if self.op == "delete":
            hit = [r for r in rows if all(f(r) for f in self.filters)]
            db.tables[self.name] = [r for r in rows if r not in hit]
            return SimpleNamespace(data=copy.deepcopy(hit), count=None)
        raise AssertionError(self.op)

    def _with_defaults(self, row):
        row = dict(row)
        if self.name in {"collections", "tags", "mcp_changes"}:
            row.setdefault("id", str(uuid.uuid4()))
        if self.name == "mcp_changes":
            row.setdefault("created_at", "2026-12-27T10:00:00+00:00")
            row.setdefault("undone_at", None)
        return row

    def _check_unique(self, row):
        unique = {
            "collection_albums": ("collection_id", "service_id"),
            "collection_tags": ("collection_id", "tag_id"),
            "tags": ("user_id", "parent_tag_id", "name"),
            "collections": ("user_id", "name"),
        }.get(self.name)
        if not unique:
            return
        for r in self.db.rows(self.name):
            if all(_norm(r.get(k)) == _norm(row.get(k)) for k in unique):
                raise Exception(
                    "{'code': '23505', 'message': 'duplicate key value violates unique constraint'}"
                )


def _as_list(payload):
    return payload if isinstance(payload, list) else [payload]


def _norm(value):
    return str(value) if value is not None else None


def _project(row, columns):
    if columns in (None, "*"):
        return copy.deepcopy(row)
    names = [c.strip() for c in columns.split(",")]
    return {n: copy.deepcopy(row.get(n)) for n in names}
