# No streaming service needed: Design Spec

**Date:** 2026-12-27
**Issues:** [#397](https://github.com/toofanian/bummer/issues/397) (account-first), [#433](https://github.com/toofanian/bummer/issues/433) (onboarding revamp), [#365](https://github.com/toofanian/bummer/issues/365) (discovery, PR #366 on hold)
**Status:** Draft
**Release:** the one after Tags, before Apple Music (roadmap order agreed 2026-12-27)

## Goal

A new person signs in with Google, lands in the app with an empty library, and saves albums from a shared album catalogue. Connecting Spotify is optional and happens later, from Settings: it imports their albums and turns on playback. The onboarding is rebuilt around that, with far less reading.

## Decisions taken

- **Google sign-in only.** No email or passwords (Alex, 2026-12-27: "i dont wanna handle password security").
- **MusicBrainz only** as the catalogue to start, with Cover Art Archive for covers. Discogs can be added later.
- **Discovery folds in.** PR #366's screens carry over, but search reads our catalogue, not Spotify.
- Social features (profiles, following, reviews) are out of scope.

## Non-goals

- Apple Music (next release, #389). The design keeps a slot for it (`album_links`, opaque album keys).
- Saving an album in Bummer does **not** also save it to Spotify. Bummer's library is its own. (Open question in #397, defaulted to no; easy to add later.)
- Rewriting existing users' data. See "Album keys" for why none is needed.

## What changed from the #397 plan

**No MusicBrainz dump in our database.** The plan proposed seeding a catalogue table from the CC0 dump. MusicBrainz has about 4.3 million release groups (mirror stats, May 2026), plus artists and labels. With a search index that is well over Supabase's free 500 MB database, which locks read-only when full. So the catalogue is **on demand**: search goes to the live MusicBrainz API from our backend, and we keep only the albums someone has saved or opened.

**No rewrite of existing keys.** The plan proposed re-keying all user data (tags, rotation, plays, folders) to a new Bummer album ID. Instead, album keys stay opaque text, and catalogue albums get a prefixed key (below). Existing rows never change, so there is no destructive migration and no two-release dance.

## 1. Album keys

Every table that stores an album today stores it as text: `album_metadata.service_id`, `collection_albums.service_id`, `play_history.album_id`, `library_changes.added_ids/removed_ids`, `deduped_albums`, the `library_cache` JSON. Today that text is always a Spotify album ID (22 base62 characters, never a colon).

New rule: an album key is one of

- a Spotify album ID, for albums that came from Spotify (all of today's data), or
- `mb:<release-group MBID>`, for albums saved from the catalogue.

Apple Music later adds `am:<id>`. Because Spotify IDs never contain `:`, the forms can't collide. Code that calls Spotify with a key must check the form first (a helper `album_key.py` / `albumKey.js`: `kind(key)`, `spotify_id(key)`, `mbid(key)`).

The same album can have different keys for different users (one has it from Spotify, one from the catalogue). That's fine: all user data is per user. `album_links` (section 3) connects them where it matters (import and playback).

## 2. Catalogue (MusicBrainz, on demand)

New backend module `backend/catalog_mb.py`, used by the `/catalog` router.

- **Search:** `GET /ws/2/release-group?query=...&fmt=json` (Lucene syntax: `releasegroup:`, `artist:`, `primarytype:album|ep`). Artist search: `GET /ws/2/artist?query=`. Label search: `GET /ws/2/label?query=`.
- **Album page:** `GET /ws/2/release-group/<mbid>?inc=artist-credits+releases+url-rels+genres`, then the representative release (earliest official, preferring Digital Media then CD) with `inc=recordings+labels` for the track list and label.
- **Artist page "All":** `GET /ws/2/release-group?artist=<mbid>&type=album|ep&limit=100`.
- **Label page "All":** `GET /ws/2/release?label=<mbid>` grouped to release groups.
- **Covers:** Cover Art Archive URLs straight in `<img>`: `https://coverartarchive.org/release-group/<mbid>/front-250` (and `-500` for album pages). They redirect to archive.org; we don't store images. A missing cover falls back to the app's existing placeholder.
- **Rules MusicBrainz sets:** about 1 request a second per client and a real `User-Agent` (`Bummer/<version> ( https://thedeathofshuffle.com )`). The backend has one shared limiter (token bucket, 1/s, small burst) and caches responses: search results 1 day, album lookups 30 days, in a `catalog_cache` table (key = request path, JSON body, fetched_at). On 503 it retries once after 1 s, then answers `503 catalog_busy`; the frontend shows the usual quiet failure state, not a toast (error-notice rule).
- **Search UX:** the frontend debounces search (400 ms) and asks only once there are 2+ characters, so typing doesn't spend the 1/s budget.
- **Genres:** MusicBrainz genres are supplementary data (CC BY-NC-SA). Fine to show while Bummer is free; revisit if it ever charges.
- **Artist images:** MusicBrainz has none. Catalogue artist pages use the artist's newest album cover, the same way artist tiles already fall back.

Album JSON from the catalogue is shaped like today's Spotify album objects (`id`, `name`, `artists[{id,name}]`, `images[{url,width,height}]`, `release_date`, `label`, `total_tracks`, `genres`, `album_type`), with `id = "mb:<mbid>"` and artist ids `mb:<artist mbid>`. That keeps the album grid, pages, sorting and filters unchanged.

## 3. New tables (one additive migration)

```sql
-- Albums a user saved in Bummer (not from a service sync)
create table public.user_albums (
  user_id uuid not null references auth.users(id) on delete cascade,
  album_key text not null,
  album jsonb not null,          -- Spotify-shaped snapshot (section 2)
  saved_at timestamptz not null default now(),
  primary key (user_id, album_key)
);

-- Shared links between a catalogue album and service albums
create table public.album_links (
  mbid uuid not null,            -- release group
  service text not null,         -- 'spotify' | 'apple_music'
  service_album_id text not null,
  source text not null,          -- 'mb_url_rel' | 'upc' | 'search'
  created_at timestamptz not null default now(),
  primary key (service, service_album_id)
);
create index on public.album_links (mbid);

create table public.catalog_cache (
  key text primary key,
  body jsonb not null,
  fetched_at timestamptz not null default now()
);
```

RLS: `user_albums` owner-only (add cases to `supabase/tests/run_rls_tests.sh`). `album_links` and `catalog_cache` hold no user data; service role writes, nobody else reads directly (backend only). All three are new tables, so the migration is backward-compatible with production code.

Saving and removing a `user_albums` row also writes a `library_changes` row, so Digest → Changes works with no service.

## 4. The library with and without a service

- **No service:** the library is `user_albums`.
- **Spotify connected:** the library is today's `library_cache` (synced) **plus** `user_albums`. Where a saved catalogue album links to a synced Spotify album (`album_links`), only the synced copy shows, and its tags/rotation are unaffected because they're on the synced key. (Edge case: a user who tagged the `mb:` copy before connecting. On first sync after connecting, the backend copies that album's metadata, folder memberships and plays to the Spotify key, then deletes the `user_albums` row. Additive per row, no schema change.)
- `GET /startup` gets a new part `saved_albums` (and the demo backend and test helpers per CLAUDE.md). The frontend merges it into the library list.
- `POST /library/albums` (body: album key) saves from the catalogue; `DELETE /library/albums/{key}` removes. Removing a synced Spotify album still goes through today's path.

## 5. Running with no service connected

Today the app assumes Spotify. New state: **no service connected** (no `music_tokens` row). It is a normal state, not an error.

- `GET /startup` returns `services: []` (or `["spotify"]`). The frontend keeps it in context.
- With no service, the frontend doesn't call Spotify-backed endpoints at all: no playback polling (`usePlayback`), no history sync (`useHistorySync`), no library sync.
- If a Spotify-backed endpoint is called anyway, the backend answers `409 {"code": "no_service"}`, which the frontend ignores quietly. `spotify_reauth_required` stays only for a real expired connection.
- Hidden with no service: mini player, now-playing screen, device sheet, play buttons, listen counts, Digest History and Stats (Changes stays). Album pages show **Open in** links instead of Play, from MusicBrainz URL relations (Spotify, Apple Music, Bandcamp, YouTube Music where present).
- `profiles.service_type` (defaults to `spotify`) is no longer read to decide whether onboarding runs. Connected services come from `music_tokens`. The column stays for now (dropping it is a later release).

## 6. Sign-up and first run

1. **Landing → Open Bummer → Sign in.** One screen: the wordmark, one line saying what Bummer is, and **Continue with Google**. (The supabase.co domain on Google's screen is fixed separately by Google branding verification, already planned.)
2. **Straight into the app.** No wizard, no service picker. Home and Library with zero albums show one empty state built around the search field, so the first thing a person does is find an album they love and save it. No instruction copy (UI rule); the search field with a placeholder like "Search albums" is the whole message.
3. **Tour.** Starts after the first album is saved, not on arrival (nothing to point at in an empty app). Cut from 14 cards to the non-obvious features that work without a service: tags and folders, rotation, long-press menus, Digest Changes, Settings → Help. Each card says what the feature is for (walkthrough rules in memory). No "1 of 14" counter on the opener and no "Tap anywhere or Next…" copy. Playback cards (mini player, devices, plays) move to a short second tour shown once after connecting a service.
4. **Existing users** are connected already and see no change, apart from the restyled screens if they ever reconnect.

The current wizard (`OnboardingWizard.jsx`) is no longer part of first run. `onboarding_progress` stays for resuming a half-done Spotify setup.

## 7. Connecting Spotify (Settings)

Settings gets **Streaming service**: "Not connected · Connect" or "Spotify · Disconnect". Connect opens the Spotify setup, revamped from the review (`/mnt/project-files/onboarding-review/notes.md`):

- **Service list** shows only services that work. No Apple Music "coming soon".
- **Intro:** two short lines, no "That's Spotify's rule, not ours".
- **Developer dashboard sign-in:** one step, with one quiet **Need help?** fold that merges today's "Don't know your Spotify login?" and "Stuck?" boxes.
- **Create the app: one screen, not three.** Today's steps 2–4 are one Spotify form. Show its fields in the order Spotify does, each with a copy button (App name, Description, Redirect URI), then "Tick Web API and the terms, then Save". One round trip.
- **Client ID**, **Approve**: as today, with errors shortened. Approve drops the permission list (Spotify shows it on its own screen).
- **No Test screen.** A good connection goes straight to the import. Wrong account shows one line and one **Reconnect** button.
- **After connecting:** library sync runs (today's code), synced albums are linked to the catalogue in the background (section 8), playback features appear, and the playback tour shows once.

Styling for all these screens: sentence-case titles that fit one line on a phone, body text at normal size and contrast, buttons right under the content, progress counting only real steps.

## 8. Linking Spotify albums to the catalogue

Needed for: hiding duplicates (section 4) and playing catalogue albums.

- **Spotify → MusicBrainz** (after a sync, background, a few albums a minute so it stays inside 1/s): `GET /ws/2/url?resource=https://open.spotify.com/album/<id>&inc=release-group-rels`; if none, search by barcode (`external_ids.upc` from Spotify's batch `GET /albums`, restored in December 2026). Unmatched albums simply stay unlinked; nothing breaks.
- **MusicBrainz → Spotify** (when a connected user plays an `mb:` album): MusicBrainz URL relation first; else Spotify search `album:<title> artist:<artist>` with `best_match` (added December 2026), accepted only on a normalized title and artist match. The result is stored in `album_links` for everyone.
- Only the backlog of existing users' libraries needs the Spotify → MusicBrainz pass, and nothing waits on it.

## 9. Discovery (PR #366) on the catalogue

Carries over as is: the "In your library · N / All · M" switch on artist and label pages, ✓ and + on tiles, type chips; the Library search "Your library / everywhere" switch and its results; pages for artists, labels and albums not in the library with **Add to library**; `lib/catalog.js`, `components/catalog/*`, demo catalogue routes.

Changes: `/catalog` routes keep their shapes but read MusicBrainz (section 2). "All on Spotify" becomes "All". **Add to library** writes `user_albums`, so the `user-library-modify` scope and its "Reconnect Spotify" prompt are dropped. Label lists use MusicBrainz labels, not Spotify's undocumented `label:` filter. Artist and label pages for Spotify albums map to MusicBrainz via the album's link; unlinked ones show only "In your library".

PR #366 is not merged; its code is ported into the PRs below and #366 is closed when the port lands.

## 10. Demo mode and landing page

- Demo seed keeps today's connected account. A new `?demo=new` starts an empty, unconnected account with a canned catalogue (`demo/catalog.js` reshaped to `mb:` albums) so the first run is reviewable in previews.
- Landing page copy: drop "connect your Spotify" framing; Bummer is a place to keep albums, services plug in (platform-agnostic copy rule).

## 11. Build order (one issue per PR)

Each is a small PR into `main`, reviewable on its own Claude preview.

1. **Catalogue backend**: `catalog_mb.py`, limiter, `catalog_cache` migration, `/catalog` search and album routes on MusicBrainz. Tests with recorded MusicBrainz JSON.
2. **Saved albums**: `user_albums` migration, save/remove routes, `library_changes` logging, `/startup` part, frontend merge, album key helpers.
3. **Discovery UI** ported from #366 onto the catalogue (search switch, artist/label "All", unowned album pages, Add to library).
4. **No-service mode**: `services` in startup, `no_service` code, hide playback features, Open in links, Digest without plays.
5. **Account-only sign-up and empty first run**: wizard out of first run, empty states, `?demo=new`.
6. **Settings → Connect a streaming service** and the revamped Spotify setup (#433).
7. **Tour**: trimmed first-run tour plus the playback tour after connecting.
8. **Linking and dedupe**: `album_links` migration, Spotify ↔ MusicBrainz linking, hide duplicates, move metadata from `mb:` to Spotify keys on connect, play `mb:` albums.
9. **Landing page copy.**

Migrations in PRs 1, 2 and 8 are additive and need Alex's OK before they're applied (project rule).

## Risks

- **MusicBrainz rate limit** is shared by all users through our backend. Fine at today's scale; caching and debounce keep it low. If Bummer grows, the fix is a paid MetaBrainz plan or our own mirror on a bigger database.
- **Cover gaps** on small releases (Cover Art Archive is community-uploaded). Placeholder covers will be more common for catalogue albums than for Spotify ones.
- **Two copies of an album** for a connected user before linking finishes. Section 4 hides the catalogue copy once linked; until then both may show.
- **Track lists** on catalogue albums come from one representative release and may differ from the streaming version.

## Testing

- Backend: MusicBrainz client against recorded responses (no network in CI), limiter, cache expiry, save/remove, `no_service`, startup parts, RLS cases for `user_albums`.
- Frontend: empty first run, search → save → album in library, no-service hiding, Settings connect flow, tour step lists, demo `?demo=new`.
- E2E (demo mode): new account first run end to end.

## Sources (checked 2026-12-27)

- MusicBrainz API rate limiting: https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting
- MusicBrainz release group count (~4.29 M, May 2026): https://musicbrainz-mirror.music-assistant.io/statistics
- Supabase free database 500 MB, read-only when exceeded: https://supabase.com/changelog/33121-relaxing-database-size-limit-on-free-plan-0-5-gb-database-size-per-project
- Cover Art Archive API: https://musicbrainz.org/doc/Cover_Art_Archive/API
