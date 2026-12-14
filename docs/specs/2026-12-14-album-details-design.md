# Album Page: Design Spec

**Date:** 2026-12-14
**Issue:** [#208](https://github.com/toofanian/bummer/issues/208)
**Status:** Draft
**Depends on:** [#89](https://github.com/toofanian/bummer/issues/89) / PR #207 (album `label` captured during sync)

## Goal

Make album metadata visible. Today the release date only shows as the "Year" column in the desktop list view (`AlbumTable`). Grid tiles, mobile cards and the Home rows show none of it, and no view shows an album's details.

**Revised 2026-12-14:** the first version used a details sheet opened from an ⓘ button on every album. Alex found the ⓘ on every tile too cluttered and asked for a dedicated album page instead: clicking an album anywhere opens its page, and playback starts from there. This spec describes the page.

## Non-Goals

- No release year on grid tiles or Home tiles (decided 2026-12-14: keep tiles clean).
- No editing of metadata from the page in v1 (adding to a collection stays in the existing flows).
- No tier ratings: they stay hidden from the UI (see CLAUDE.md).
- No new Spotify calls beyond the existing tracks endpoint.

## Decisions

| Decision | Choice |
|---|---|
| Entry point | Clicking an album anywhere opens its page (it no longer plays). No ⓘ buttons, long-press or right-click |
| Layout | A page in the main content area, over the current view, with the tab bar and playback bar still visible. Back returns to the view as it was (scroll kept) |
| Back | A `‹ <screen>` link at the top of the sidebar, named after the screen it returns to (Home, Library, Collections, Digest, or the collection's name). No top bar |
| Widths | Chosen from two prototypes (sidebar vs compact header): the sidebar. From `md` (768px): a 340px sidebar with Back, art filling its width, title, artist, Play, About and Your library, scrolling on its own; the tracks fill the right column (rows capped at 760px) and scroll on their own. Phones: a large centred cover, title, artist, full-width Play, the tracks, then the details. The album name appears once |
| Playback | A Play button on the page plays the album; tapping a track plays that track |
| Leaving | Back, or any navigation (tab, artist, collection) |
| Year on tiles | No |
| Data loading | Library-cache fields render instantly; tracks and play stats load lazily when the page opens |

## Where clicking an album opens its page

- **Album lists** (Library, Artists and Labels album lists, collection detail, mobile search results): tapping a mobile card or clicking a desktop row. On desktop, Enter on a focused row opens it too; the row's chevron still expands the inline track list, and artist links still open the artist.
- **Home tiles** (Played, Added, Related, Lost).
- **Digest rows** (Changes, History, Top albums).
- **Now playing**: the desktop playback bar's album area, the full-screen now playing art, and the album name in the desktop now-playing pane. The mobile mini bar keeps expanding to full screen. Albums not in the library open with what the playback state knows (name, artists, art).

Not album links: the Collections Added/Played strip (tapping selects albums to add to a collection), the cover strips in artist, label and collection rows (tapping opens that artist, label or collection), collection and folder mosaics, and artist images.

## Page contents

Header: Back, large cover art, album name, artists (tappable → artist view), Play button.

**Tracks**
- Full track list with tap-to-play per track; the playing track is highlighted.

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


## Data

### Library cache (sync)

`_normalize_album` in `backend/routers/library.py` already stores `release_date`, `total_tracks`, `added_at` and (after #207) `label`. Add:
- `release_date_precision`
- `album_type`
- `copyright`: text of the first `copyrights` entry, or null

These live in the `library_cache.albums` JSONB, so **no migration**. Albums cached before this ships lack the new fields until the next sync; the page hides rows whose value is missing.

### Play stats

New endpoint `GET /library/albums/{album_id}/stats` → `{ "play_count": int, "last_played_at": iso | null }` from `play_history` (filtered by `user_id` and `album_id`). It's a small query, so there's no need to load the whole listen-count map for one album.

### Collections membership

Use the app-level album index from `GET /collections/album-index` (added in #154), which already maps albums to collections. Folder (tag) names come from the collections' tags.

### Tracks

Reuse `GET /library/albums/{album_id}/tracks` and its existing frontend fetch in `App.jsx`. Total length = sum of track durations; the endpoint currently returns a formatted `duration` string, so add `duration_ms` to its response rather than parsing strings.

## Components

- `AlbumPage.jsx`: presentational; props: `album`, `tracks`, `stats`, `collections`, `folders`, `playingTrackName`, `onBack`, `onPlay`, `onPlayTrack`, `onArtistClick`, `onOpenCollection`. Absolutely positioned over the main content area with its own scroll, so the view underneath keeps its scroll position.
- State lives in `App.jsx` (`detailsAlbumId`); `openAlbum(id, album)` is passed to every list as `onOpenAlbum`. Opening it closes the search overlay and full-screen now playing; changing `view` or tapping a tab closes it.
- iOS: don't put `overscroll-behavior` / `overflow-x` on `html`/`body` (see #201). Contain scrolling inside the page.

## Testing (TDD)

- Backend: `_normalize_album` includes the new fields; `/stats` returns count and last played, and zero/null for an unplayed album; tracks response includes `duration_ms`.
- Frontend: page renders each About row only when its value exists; release-date formatting for each precision; total length summed correctly; clicking an album in each list opens the page without playing; Play and track taps play; Back and tab changes close it; collection chip calls `onOpenCollection`.

## Rollout

Normal flow: PR into `main` → `rc` beta → `production`. No migration. A library sync fills in the new fields for existing users.

## Open questions

- ~~Should the sheet replace the mobile card's inline expand once it ships?~~ **Resolved 2026-12-14: yes.** Mobile cards open the album page; the inline track list on mobile cards is removed. The desktop list keeps its inline expand (chevron on the left, keyboard navigation).
