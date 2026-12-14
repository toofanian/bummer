# Artists v2: Design Spec

**Date:** 2026-12-14
**Issue:** [#222](https://github.com/toofanian/bummer/issues/222)
**Builds on:** [Labels v2](2026-12-14-labels-v2-design.md) (#210, PR #214)

## Goal

Give the Artists tab the same browse screen and group page as Labels v2, sharing the components. Albums is unchanged.

## Browse screen

- **Sort** (persisted, `bummer.artistsSort`): Most albums, Most played, Recently added, A–Z, Oldest era. Same list and logic as Labels. Default **A–Z**, since artists are looked up by name.
- **List / Grid toggle** (persisted, `bummer.artistsViewMode`), the Collections `ViewToggle`.
  - List: today's row (profile photo, name, art strip) with the stat line "12 albums · 2009–2021".
  - Grid: round tiles with the artist photo, or a `CoverMosaic` of their covers when there's no photo; name and stat line under it.
- **Group single-album artists** (persisted, `bummer.artistsSingletons`, default off): one-album artists collapse into a **Single-album artists** group at the end.
- Search unchanged (artist or album name).

## Artist page

Replaces the back button + `AlbumTable` screen.

- Header: profile photo, name, stats row: albums · labels · era span · your plays · top label (most albums, ties by plays). Label counts use the cleaned grouping and aliases from Labels v2.
- Actions: **Play a random album** (weighted toward less-played), **Make a collection** (named after the artist).
- Body (persisted, `bummer.artistPageView`): **Timeline** (default, release-year sections), **By label** (cleaned label sections with aliases, most albums first, Self-released / Unknown last), **All** (the `AlbumTable`).
- The Single-album artists group shows **By artist** instead of By label, and an artist count instead of labels / top label.

Rename/merge came later: see [Artist rename and merge](2026-12-14-artist-aliases-design.md) (#228).

## Shared components

- `lib/libraryGroups.js`: sorts, era, plays, random pick, year/artist sections (moved from `labels.js`, which re-exports them).
- `GroupPage.jsx`: header, stats, actions, view switch, sections. Used by `LabelPage` and `ArtistPage`.
- `GroupGrid.jsx`, `GroupBrowseToolbar.jsx`, `hooks/useStoredState.js`.
- The Labels list/grid toggle and grid from #214 now render through the shared `GroupBrowseToolbar` and `GroupGrid`.

## Data

No backend or sync changes. Uses `label_aliases` from #214.
