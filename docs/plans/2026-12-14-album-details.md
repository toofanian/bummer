# Album Details Sheet: Implementation Plan

**Issue:** [#208](https://github.com/toofanian/bummer/issues/208)
**Spec:** [`docs/specs/2026-12-14-album-details-design.md`](../specs/2026-12-14-album-details-design.md)

Strict red/green TDD for every step. No migration.

## Backend (`backend/routers/library.py`)

1. **`_normalize_album` new fields** (`tests/test_library.py`)
   - Test: normalized album has `release_date_precision`, `album_type`, `copyright` (text of first `copyrights` entry).
   - Test: missing/empty `copyrights` → `copyright: None`; missing precision/type → `None`.
   - Implement: three extra keys.
2. **Tracks `duration_ms`** (`tests/test_tracks.py`)
   - Test: each track in `GET /library/albums/{id}/tracks` has integer `duration_ms`.
   - Implement: add the key next to the formatted `duration`.
3. **`GET /library/albums/{album_id}/stats`** (`tests/test_album_stats.py`)
   - Query `play_history` `select("played_at")` filtered by `user_id` and `album_id`, ordered `played_at desc`.
   - Returns `{play_count, last_played_at}`; `{0, null}` when no rows.
   - Tests: counts and newest `played_at`; empty history; filters by user and album.
4. `ruff check` + `ruff format --check` on `backend/`.

## Frontend

5. **`src/utils/albumDetails.js`** (pure helpers, `albumDetails.test.js`)
   - `formatReleaseDate(date, precision)`: `year` → `1997`, `month` → `Jun 1997`, `day` → `Jun 16, 1997`; missing precision inferred from string length.
   - `formatAlbumType(type)`: `album` → Album, `single` → Single / EP, `compilation` → Compilation.
   - `totalDurationMs(tracks)` and `formatTotalLength(ms)` (`42 min`, `1 hr 5 min`).
6. **`src/components/AlbumDetailsSheet.jsx`** (`AlbumDetailsSheet.test.jsx`)
   - Presentational, props per spec: `album`, `tracks` (`null` while loading), `stats` (`null` while loading), `collections` (`[{id, name}]`), `folders` (`[{id, name}]`), `onClose`, `onPlayTrack`, `onArtistClick`, `onOpenCollection`.
   - Built on Base UI Dialog from `ui/dialog.jsx` primitives (`Dialog`, `DialogPortal`, `DialogOverlay`, Popup), styled: bottom sheet (`inset-x-0 bottom-0`, rounded top, max-h 85dvh) below `md`, right side panel (`right-0 inset-y-0 w-[400px]`) at `md`+. Scrolling contained inside the popup (`overflow-y-auto overscroll-contain`), nothing on `html`/`body`.
   - Tests: About rows render only when the value exists; release date per precision; total length summed; ✕, Esc, backdrop call `onClose`; track tap → `onPlayTrack('spotify:track:<id>')`; collection chip → `onOpenCollection(id)`; artist tap → `onArtistClick`.
   - Drag-down-to-close on phone: simple pointer handler on the grab handle (close when dragged > 80px). Tested with pointer events.
7. **ⓘ entry points** (`AlbumTable.test.jsx`)
   - `AlbumTable` gets optional `onShowDetails(albumId)`; passed to `MobileAlbumCard` (button before the chevron) and `DesktopAlbumRow` (trailing button in the Collections cell, hidden until row hover on hover-capable devices, always visible on touch / keyboard focus).
   - Tests: clicking ⓘ calls `onShowDetails` and not `onPlay`; no button when the prop is absent.
   - `ArtistsView`, `LabelsView`, `SearchOverlay` forward the prop.
8. **`App.jsx` wiring** (small, self-contained block to limit overlap with #210)
   - State `detailsAlbumId`; `handleShowDetails` sets it.
   - Lazy loads on open: tracks via existing `handleFetchTracks`; stats via new `/library/albums/{id}/stats`.
   - Album looked up in `albums` then `collectionAlbums`.
   - Collections: `albumCollectionMap[id]` → `collections` names. Folders: union of `collectionTagsMap[cid]` → `tags` names.
   - `onOpenCollection` → close sheet, `handleEnterCollection(collection)`; `onArtistClick` → close sheet, `handleArtistClick`.
   - Pass `onShowDetails` to every `AlbumTable` / `ArtistsView` / `LabelsView` / `SearchOverlay` in both mobile and desktop layouts.
   - Test in `App.test.jsx`: ⓘ in library opens the sheet and fetches `/stats`.

## Full-scope follow-up (same PR)

9. **Mobile card: chevron → details.** `MobileAlbumCard` drops `isExpanded` / `exp` / `onExpand` / `onPlayTrack` and the inline track list; the chevron (44px) calls `onShowDetails`. `AlbumTable` mobile path and `SearchOverlay` drop their expand state. Desktop rows keep inline expand; their ⓘ is always visible.
10. **Tile gestures.** `hooks/useAlbumDetailsGesture` (long-press 500ms with 10px move tolerance, right-click, suppresses the click after a long-press) and `AlbumInfoButton` (corner ⓘ, `md` / `sm` sizes, stops pointerdown so it doesn't start a long-press).
11. **Tiles.** `HomePage` tiles and `AlbumPromptRow` (Collections Added/Played strip, threaded through `AlbumPromptBar` and `CollectionsPane`).
12. **Fallback album.** `onShowDetails(albumId, album?)`: App prefers the library copy and falls back to the passed album (Home tiles). The sheet accepts artists as strings or `{name, id}`.

13. **Digest, now playing, strips.** `AlbumInfoButton` gains an `inline` variant (Digest rows, now-playing pane). `AlbumDetailsTarget` wraps art with the gesture and an optional corner ⓘ (mini bar, playback bar, full-screen, pane vinyl, each strip cover). App builds `nowPlayingDetailsAlbum` (library copy, else name/artists/art from the playback track) and closes full-screen now playing when the sheet navigates away.

## Rollout

No migration. Existing users see the new About rows after the next library sync (runs automatically on app open). Local preview skipped (cloud session); verify on the Vercel preview.
