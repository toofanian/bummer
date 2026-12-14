# Labels v2: Design Spec

**Date:** 2026-12-14
**Issue:** [#210](https://github.com/toofanian/bummer/issues/210)
**Status:** Draft
**Builds on:** [#89](https://github.com/toofanian/bummer/issues/89) / PR #207 (Labels tab, `label` captured at sync)
**Related:** [#208](https://github.com/toofanian/bummer/issues/208) album details sheet, [#211](https://github.com/toofanian/bummer/issues/211) parent-company grouping (out of scope here)

## Goal

Turn the Labels tab from an A–Z list of raw label strings into a browsable view: clean groups, a grid with useful sorts, and a label page with stats and actions.

## Non-Goals

- Parent-company / indie-vs-major grouping (#211).
- "More from this label" discovery via Spotify search (belongs to the Browse & expand initiative, #9–#11).
- Any new Spotify API calls.

## 1. Clean grouping

All grouping logic lives in `frontend/src/lib/labels.js` (pure functions, unit-tested). It replaces today's `groupByLabel`.

### Normalization

`normalizeLabel(raw)` produces the group key and display name:
- Trim; collapse whitespace; case-insensitive key.
- Strip trailing corporate/format suffixes: `Records`, `Recordings`, `Music`, `Entertainment`, `Ltd`, `Ltd.`, `LLC`, `Inc`, `Inc.`, `Co.`, and a trailing year or `(UK)`-style region tag. Only strip when something remains ("Music" alone stays "Music").
- Display name: the most common raw spelling in the group, so "Columbia" vs "Columbia Records" shows whichever the library mostly uses.

### Co-releases

`splitLabels(raw)` splits on ` / `, ` & `, `, `, ` x ` and `;`. Each part is normalized, and an album belongs to every resulting group. Guard: don't split when a part would be shorter than 2 characters, and don't split on `&` when the whole string matches a known label name (for v1, a small allowlist in `labels.js`, e.g. "Mom & Pop").

### Self-released

An album is self-released when its normalized label equals the normalized name of one of its artists (or the label is empty and the copyright line names the artist, once #208 stores `copyright`). Self-released albums go into one **Self-released** group instead of one group per artist.

### Manual merge and rename

Per-user overrides in a new table:

```sql
create table label_aliases (
    user_id uuid not null references auth.users(id) on delete cascade,
    raw_key text not null,        -- normalized key of the source group
    canonical text not null,      -- display name of the target group
    created_at timestamptz not null default now(),
    primary key (user_id, raw_key)
);
-- RLS: owner-only select/insert/update/delete, same pattern as tags.
```

The migration is additive (a new table), so it's backward-compatible with `production`. It's applied with `supabase db push` by the user before merge.

Endpoints in `backend/routers/metadata.py`:
- `GET /labels/aliases` → `{ "aliases": { raw_key: canonical } }`
- `PUT /labels/aliases/{raw_key}` body `{ "canonical": str }` (rename = alias to a new name; merge = alias to another group's name)
- `DELETE /labels/aliases/{raw_key}` (undo)

`groupByLabel(albums, aliases)` applies aliases after normalization. UI: on the label page, a "⋯" menu offers **Rename** and **Merge into…** (a searchable picker of other labels), plus **Undo merge** when the group came from an alias.

### Unknown

Albums with no label at all stay in **Unknown**, which always sorts last.

## 2. Browse screen

- **List / Grid toggle** (persisted in `localStorage`), reusing the view-toggle control from Collections.
  - List: today's row (initial, name, count, art strip), with a stat line added: "12 albums · 2009–2021".
  - Grid: tiles with a 2×2 cover mosaic, reusing the mosaic rendering from `CollectionCard.jsx` (extract a shared `CoverMosaic` component if it isn't one already), label name and count under it. Two per row on phone, matching the Collections grid.
- **Sort** menu (persisted): Most albums (default), Most played, Recently added (newest `added_at` in the group), A–Z, Oldest era (earliest release year).
- **Singletons**: labels with exactly one album collapse into a **Singletons** group, shown after the real labels and before Self-released and Unknown. Opening it lists those albums with their label names. A setting in the sort menu ("Show single-album labels") turns this off.
- Search: keeps today's behavior (matches label, album or artist names).

## 3. Label page

Replaces today's back-button + `AlbumTable` screen.

**Header**
- Mosaic, label name, ⋯ menu (Rename, Merge into…, Undo merge)
- Stats row: albums · artists · era span (min–max release year) · your plays (sum of `listenCounts` for its albums) · top artist (most albums in the label, ties broken by plays)
- Actions: **Play a random album** (picks one at random, weighted toward albums with fewer plays, and calls the existing `onPlay(albumId)`), **Make a collection** (creates a collection named after the label with all its albums via the existing `POST /collections` + bulk-add endpoint, then offers to open it)

**Body**: segmented control, persisted:
- **By artist**: artist sub-headers (sorted by album count), albums under each as the existing mobile cards / table rows
- **Timeline**: albums grouped under release-year headers, oldest first, so a label's eras are visible
- **All**: the current `AlbumTable` (keeps sort columns, selection, collections)

## Data

No sync changes are required. Everything needed is already in the library cache (`label`, `artists`, `release_date`, `added_at`) or loaded by the app (`listenCounts`). Self-release detection uses `copyright` only once #208 adds it, and works without it.

## Components

- `lib/labels.js`: `normalizeLabel`, `splitLabels`, `isSelfReleased`, `groupByLabel(albums, aliases, { singletons })`, `labelStats(group, listenCounts)`
- `LabelsView.jsx`: list/grid, sort, singletons
- `LabelPage.jsx`: header, actions, By artist / Timeline / All
- `LabelActionsMenu.jsx`: rename/merge/undo
- `CoverMosaic.jsx`: extracted from `CollectionCard.jsx` if needed
- `App.jsx`: fetch aliases with the other startup data; pass through

## Testing (TDD)

- `labels.js`: normalization table tests (suffixes, case, whitespace, nothing-left guard); co-release splitting incl. allowlist; self-release detection; aliases applied after normalization; singletons bucket; stats (era span, plays, top artist tie-break).
- Backend: alias endpoints (CRUD, owner isolation, 404 on deleting a missing alias).
- Frontend: grid/list toggle persists; each sort orders correctly; label page renders stats; random-album calls `onPlay` with an album from the label; make-collection calls create + bulk-add; rename/merge update grouping.

## Rollout

The migration must be applied (`supabase db push`) before the PR merges, as usual. Then the normal flow: `main` → `rc` beta → `production`.

## Open questions

- Should merges also be offered from the list (long-press a row) and not only on the label page? Proposed: label page only in v2.
- Weighted random vs. uniform for "Play a random album". Proposed: weighted toward less-played albums, since the app is about rediscovering albums.
