# Album Details Sheet: Design Spec

**Date:** 2026-12-14
**Issue:** [#208](https://github.com/toofanian/bummer/issues/208)
**Status:** Draft
**Depends on:** [#89](https://github.com/toofanian/bummer/issues/89) / PR #207 (album `label` captured during sync)

## Goal

Make album metadata visible. Today the release date only shows as the "Year" column in the desktop list view (`AlbumTable`). Grid tiles, mobile cards and the Home rows show none of it, and no view shows an album's details.

## Non-Goals

- No release year on grid tiles or Home tiles (decided 2026-12-14: keep tiles clean).
- No change to what tapping an album does (it still plays).
- No editing of metadata from the sheet in v1 (adding to a collection stays in the existing flows).
- No tier ratings: they stay hidden from the UI (see CLAUDE.md).
- No new Spotify calls beyond the existing tracks endpoint.

## Decisions

| Decision | Choice |
|---|---|
| Entry point | Dedicated ⓘ button; tap still plays |
| Phone layout | Bottom sheet, drag down / tap backdrop to close |
| Mac layout | Right-side panel overlaying the content, Esc / ✕ to close |
| Year on tiles | No |
| Data loading | Library-cache fields render instantly; tracks and play stats load lazily when the sheet opens |

## Where the ⓘ button appears

One consistent way in everywhere an album appears. Tapping the album itself still plays it (or, in the Added/Played strip, still selects it).

- **Mobile album card** (`MobileAlbumCard`): the chevron slot at the right edge is the details trigger, shown as ⓘ (44px hit target). A ▸ read as a play button. It replaces the old inline expand (resolved 2026-12-14; see Open questions).
- **Desktop list row** (`AlbumTable`): a trailing ⓘ in the Collections cell, always visible.
- **Tiles** (Home page Played / Added / Related / Lost, Collections Added/Played strip): long-press on touch and right-click on desktop. On desktop a small ⓘ appears in the top-right corner of the art while the tile is hovered; it is never shown on touch screens (decided 2026-12-14: an always-visible ⓘ on every tile was too cluttered).
- **Digest rows** (Changes, History, Top albums): trailing ⓘ, plus long-press / right-click on the row. Tap still plays.
- **Now playing** (desktop playback bar, mobile mini bar, full-screen now playing, desktop now-playing pane): hover ⓘ on the art (always-visible ⓘ next to the album name in the pane), plus long-press / right-click on the art. Taps keep their current actions (jump to album, expand). Albums not in the library open with what the playback state knows (name, artists, art).
- **Cover strips** (artist, label, collection-list and search-artist rows, bulk-add bar): long-press / right-click on an individual cover. No corner ⓘ: the covers overlap and are too small; tapping the row keeps opening the artist / label / collection.

Lists covered: Library albums, Artists and Labels album lists, collection detail, and search results (all via `AlbumTable` / `MobileAlbumCard`), plus the tiles, Digest, now-playing views and cover strips above. Not entry points: collection and folder mosaics (they are the collection's cover) and artist images.

## Sheet contents

Header: cover art, album name, artists (tappable → artist view, same as today).

**About**
- Released: full date, formatted to the precision Spotify gives (`release_date_precision`: year / month / day)
- Label (from #89; omitted if missing)
- Type: Album / EP / Single / Compilation (`album_type`; Spotify reports EPs as `single`, so show "Single / EP")
- Tracks: count and total length (length summed from the tracks response)
- ℗/© line: first `copyrights` entry, small and dim

**Your library**
- Added: `added_at`
- Plays: count and last played (`play_history`)
- In: collections and folders this album belongs to, as chips (tap → open that collection)

**Tracks**
- Full track list with tap-to-play per track.

## Data

### Library cache (sync)

`_normalize_album` in `backend/routers/library.py` already stores `release_date`, `total_tracks`, `added_at` and (after #207) `label`. Add:
- `release_date_precision`
- `album_type`
- `copyright`: text of the first `copyrights` entry, or null

These live in the `library_cache.albums` JSONB, so **no migration**. Albums cached before this ships lack the new fields until the next sync; the sheet hides rows whose value is missing.

### Play stats

New endpoint `GET /library/albums/{album_id}/stats` → `{ "play_count": int, "last_played_at": iso | null }` from `play_history` (filtered by `user_id` and `album_id`). It's a small query, so there's no need to load the whole listen-count map for one album.

### Collections membership

Use the app-level album index from `GET /collections/album-index` (added in #154), which already maps albums to collections. Folder (tag) names come from the collections' tags.

### Tracks

Reuse `GET /library/albums/{album_id}/tracks` and its existing frontend fetch in `App.jsx`. Total length = sum of track durations; the endpoint currently returns a formatted `duration` string, so add `duration_ms` to its response rather than parsing strings.

## Components

- `AlbumDetailsSheet.jsx`: presentational; props: `album`, `tracks`, `stats`, `collections`, `onClose`, `onPlayTrack`, `onArtistClick`, `onOpenCollection`. Responsive: bottom sheet below the `md` breakpoint, side panel at and above it.
- State lives in `App.jsx` (`detailsAlbumId`), like the other overlays, so any list can open it.
- Build on the existing shadcn/ui `dialog.jsx` (Radix Dialog gives focus trap, Esc and backdrop close), styled as a bottom sheet / side panel. There is no `Sheet` component yet; add one via shadcn if that is simpler.
- iOS: don't put `overscroll-behavior` / `overflow-x` on `html`/`body` (see #201). Contain scrolling inside the sheet.

## Testing (TDD)

- Backend: `_normalize_album` includes the new fields; `/stats` returns count and last played, and zero/null for an unplayed album; tracks response includes `duration_ms`.
- Frontend: sheet renders each About row only when its value exists; release-date formatting for each precision; total length summed correctly; ⓘ opens the sheet without triggering play; close via backdrop, ✕ and Esc; track tap calls `onPlayTrack`; collection chip calls `onOpenCollection`.

## Rollout

Normal flow: PR into `main` → `rc` beta → `production`. No migration. A library sync fills in the new fields for existing users.

## Open questions

- ~~Should the sheet replace the mobile card's inline expand once it ships?~~ **Resolved 2026-12-14: yes.** The mobile card's chevron opens the details sheet; the inline track list on mobile cards is removed. The desktop list keeps its inline expand (chevron on the left, keyboard navigation).
