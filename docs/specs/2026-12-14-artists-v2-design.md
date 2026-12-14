# Artists v2: Design Spec

**Date:** 2026-12-14
**Issue:** [#222](https://github.com/toofanian/bummer/issues/222)
**Builds on:** [Labels v2](2026-12-14-labels-v2-design.md) (#210, PR #214)

## Goal

Give the Artists tab the same browse screen and group page as Labels v2, sharing the components. Albums is unchanged.

## Browse screen

- **Sort** (persisted, `bummer.artistsSort`): Albums, Plays, Recent, A–Z, Era (most albums, most played, recently added, A–Z, oldest era). Same list and logic as Labels, shown as mono caps tab-style labels (active one underlined, like the Added | Played switch), not a dropdown. Default **A–Z**, since artists are looked up by name.
- **List only** (no grid). Rows keep today's look (profile photo, name, art strip) with the stat line "12 albums · 2009–2021".
- Search unchanged (artist or album name).

## Artist page

Replaces the back button + `AlbumTable` screen.

- Header: profile photo, name, stats row: albums · labels · era span · your plays · top label (most albums, ties by plays). Label counts use the cleaned grouping and aliases from Labels v2.
- Actions: **Play a random album** (weighted toward less-played), **Make a collection** (named after the artist).
- Body (persisted, `bummer.artistPageView`): **Timeline** (default, release-year sections), **By label** (cleaned label sections with aliases, most albums first, Self-released / Unknown last), **All** (the `AlbumTable`).

No rename/merge: Spotify artist names are already clean.

## Shared components

- `lib/libraryGroups.js`: sorts, era, plays, random pick, year/artist sections (moved from `labels.js`, which re-exports them).
- `GroupPage.jsx`: header, stats, actions, view switch, sections. Used by `LabelPage` and `ArtistPage`.
- `GroupGrid.jsx` (Labels only), `GroupBrowseToolbar.jsx` (sort labels shared by Labels and Artists), `hooks/useStoredState.js`.
- The Labels list/grid toggle and grid from #214 now render through the shared `GroupBrowseToolbar` and `GroupGrid`.

## Data

No backend or sync changes. Uses `label_aliases` from #214.
