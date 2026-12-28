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

**No MusicBrainz dump in our database.** The plan proposed seeding a catalogue table from the CC0 dump. MusicBrainz has about 4.3 million release groups (mirror stats, May 2026), plus artists and labels. With a search index that is well over Supabase's free 500 MB database, which locks read-only when full. So the catalogue is **on demand**: the live MusicBrainz API, and we keep only the albums someone has saved.

**MusicBrainz is called from the browser, not from our backend.** MusicBrainz limits each IP to about 1 request a second and answers 503 past it, and blocks an IP that keeps going over. Vercel functions leave from shared cloud IPs, so a backend client would share that budget with every Bummer user and with strangers on the same IPs. We've seen it: label-logo lookups through MusicBrainz from Vercel (PR #278) got only 9 labels through on Alex's real library, and #294 dropped MusicBrainz for that reason. The `ws/2` API sends `Access-Control-Allow-Origin: *`, so the browser can call it directly: each person searches from their own IP with their own 1/s budget, and adding users doesn't add load to any shared IP. Our backend never calls MusicBrainz.

**No rewrite of existing keys.** The plan proposed re-keying all user data (tags, rotation, plays, folders) to a new Bummer album ID. Instead, album keys stay opaque text, and catalogue albums get a prefixed key (below). Existing rows never change, so there is no destructive migration and no two-release dance.

## 1. Album keys

Every table that stores an album today stores it as text: `album_metadata.service_id`, `collection_albums.service_id`, `play_history.album_id`, `library_changes.added_ids/removed_ids`, `deduped_albums`, the `library_cache` JSON. Today that text is always a Spotify album ID (22 base62 characters, never a colon).

New rule: an album key is one of

- a Spotify album ID, for albums that came from Spotify (all of today's data), or
- `mb:<release-group MBID>`, for albums saved from the catalogue.

Apple Music later adds `am:<id>`. Because Spotify IDs never contain `:`, the forms can't collide. Code that calls Spotify with a key must check the form first (a helper `album_key.py` / `albumKey.js`: `kind(key)`, `spotify_id(key)`, `mbid(key)`).

The same album can have different keys for different users (one has it from Spotify, one from the catalogue). That's fine: all user data is per user. `album_links` (section 3) connects them where it matters (import and playback).

## 2. Catalogue (MusicBrainz, on demand)

New frontend module `frontend/src/lib/musicbrainz.js`. All calls below go from the browser to `https://musicbrainz.org/ws/2/...` with `fmt=json`. The CSP in `vercel.json` gets `https://musicbrainz.org` in `connect-src`. Covers need no change today because `img-src` already allows any `https:` host, which covers `coverartarchive.org` and the `*.archive.org` hosts its images redirect to. If `img-src` is ever narrowed, list `https://coverartarchive.org https://archive.org https://*.archive.org`.

- **Search:** `GET /ws/2/release-group?query=...&fmt=json` (Lucene syntax: `releasegroup:`, `artist:`, `primarytype:album|ep`). Artist search: `GET /ws/2/artist?query=`. Label search: `GET /ws/2/label?query=`.
- **Album page:** `GET /ws/2/release-group/<mbid>?inc=artist-credits+releases+url-rels+genres`, then the representative release (earliest official, preferring Digital Media then CD) with `inc=recordings+labels` for the track list and label.
- **Artist page "All":** `GET /ws/2/release-group?artist=<mbid>&type=album|ep&limit=100`.
- **Label page "All":** `GET /ws/2/release?label=<mbid>` grouped to release groups.
- **Covers:** Cover Art Archive URLs straight in `<img>`: `https://coverartarchive.org/release-group/<mbid>/front-250` (and `-500` for album pages). They redirect to archive.org; we don't store images. A missing cover falls back to the app's existing placeholder.
- **Rules MusicBrainz sets:** about 1 request a second per IP. The client has one queue for all MusicBrainz calls: at most one request in flight and one per 1.1 s, newest search wins (older queued searches are dropped). On 503 it waits 2 s, then 4 s, then shows the quiet "can't search right now" state, not a toast (error-notice rule). Browsers don't let pages set `User-Agent`, so the browser's own is sent; MusicBrainz's user-agent check targets generic library agents, and the 503 handling covers it if that changes.
- **Search as you type:** debounced 500 ms, 2+ characters, so a typed query costs one or two requests. Results and album lookups are cached in memory for the session and album lookups in `localStorage` for 30 days, so going back and forth costs nothing.
- **Shared IPs on the user's side** (an office, carrier NAT on mobile) can still hit the limit. That's the same queue and backoff; nothing breaks, search is just slower.
- **Genres:** MusicBrainz genres are supplementary data (CC BY-NC-SA). Fine to show while Bummer is free; revisit if it ever charges.
- **Artist images:** MusicBrainz has none. Catalogue artist pages use the artist's newest album cover, the same way artist tiles already fall back.

Album JSON from the catalogue is shaped like today's Spotify album objects (`id`, `name`, `artists[{id,name}]`, `images[{url,width,height}]`, `release_date`, `label`, `total_tracks`, `genres`, `album_type`), with `id = "mb:<mbid>"` and artist ids `mb:<artist mbid>`. That keeps the album grid, pages, sorting and filters unchanged.

**Saving** sends that snapshot to our backend (`POST /library/albums`), which checks its shape and size (key form, required fields, under 16 KB) and stores it. The snapshot is the user's own data, so the backend doesn't re-fetch it from MusicBrainz.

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

```

RLS: `user_albums` owner-only (add cases to `supabase/tests/run_rls_tests.sh`). `album_links` holds no user data; service role writes, nobody else reads directly (backend only). Both are new tables, so the migration is backward-compatible with production code.

Saving and removing a `user_albums` row also writes a `library_changes` row, so Digest → Changes works with no service.

## 4. The library with and without a service

- **No service:** the library is `user_albums`.
- **Spotify connected: kept in step with Spotify both ways** (Alex, 2026-12-28: "synced with the spotify library both ways"). Saving a catalogue album finds it in Spotify (MusicBrainz's Spotify link, then the barcode, then a near-exact title and first-artist search), saves it there (`PUT /me/library`, scope `user-library-modify`) and adds the Spotify album to `library_cache`: one copy, keyed by the Spotify id. Only an album Spotify doesn't have is kept in `user_albums`. Remove from library (album page, long-press menu) removes a Spotify album from Spotify (`DELETE /me/library`) and `library_cache`, or deletes a `user_albums` row; tags and rotation are never deleted, so they return if the album comes back. An album saved in Spotify later joins its `user_albums` copy on the next sync: same title and first artist, its tags and rotation move to the Spotify id and the row goes. Removals made in Spotify reach Bummer through the sync, which only applies them when it saw at least as many albums as Spotify reported (`expected_total`); a short sync keeps what it missed. A token without the new scope gets `401 spotify_reauth_required` on its first save or remove, and nothing is stored.
- `GET /startup` gets a new part `saved_albums` (and the demo backend and test helpers per CLAUDE.md). The frontend merges it into the library list.
- `POST /library/albums` (body: album key) saves from the catalogue; `DELETE /library/albums/{key}` removes. Removing a synced Spotify album still goes through today's path.

## 5. Running with no service connected

Today the app assumes Spotify. New state: **no service connected** (no `music_tokens` row). It is a normal state, not an error.

- `GET /startup` returns `services: []` (or `["spotify"]`). The frontend keeps it in context.
- With no service, the frontend doesn't call Spotify-backed endpoints at all: no playback polling (`usePlayback`), no history sync (`useHistorySync`), no library sync.
- If a Spotify-backed endpoint is called anyway, the backend answers `409 {"code": "no_service"}`, which the frontend ignores quietly. `spotify_reauth_required` stays only for a real expired connection.
- **Playback stays front and centre, as an invitation** (Alex, 2026-12-27). With no service, the mini player, Play buttons, the now-playing screen and the device sheet stay where they are and invite the person to connect a streaming service, rather than disappearing:
  - The mini player shows the album last opened (or nothing playing yet) with a short line such as "Connect a streaming service to play", and its play button opens the connect screen in Settings.
  - Play on an album page or a long-press menu opens the same connect screen. After connecting, the person comes back to that album.
  - The now-playing screen and device sheet show one short line and one **Connect** button.
  - Copy is very short and names no single service as the default ("a streaming service", never "Spotify"). The controls keep their normal style, not greyed out or crossed out, so it looks ready, not broken. No instructional copy beyond that one line (UI rule).
- Listen counts and Digest History and Stats have nothing to show yet: they show their normal empty state (Changes works). Album pages also show **Open in** links from MusicBrainz URL relations (Spotify, Apple Music, Bandcamp, YouTube Music where present).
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
- **After connecting:** library sync runs (today's code), synced albums are linked to the catalogue in the background (section 8), the playback controls come alive, and the playback tour shows once.

Styling for all these screens: sentence-case titles that fit one line on a phone, body text at normal size and contrast, buttons right under the content, progress counting only real steps.

## 8. Linking Spotify albums to the catalogue

Needed for: hiding duplicates (section 4) and playing catalogue albums.

- **Spotify → MusicBrainz** runs in the browser while the app is open, through the same MusicBrainz queue at low priority (searches go first): `GET /ws/2/url?resource=https://open.spotify.com/album/<id>&inc=release-group-rels`; if none, a barcode search with the album's UPC (the backend adds `external_ids.upc` from Spotify's batch `GET /albums`, restored December 2026). If neither finds it, a release-group search by artist and title, accepted only on a near-exact match: normalized title and artist equal (lowercase, punctuation and edition words like "Remastered" or "Deluxe Edition" stripped) and first-release year within one year. Anything less stays unlinked. A 1,000-album library links in about 20 to 40 minutes of app use, spread over visits and run once per album; already-linked albums (anyone's) are skipped. Unmatched albums stay unlinked; nothing breaks.
- **Editions:** a deluxe and an original are different Spotify albums with different barcodes, but one MusicBrainz release group. Both link to it. If you saved both, both stay in your library as separate albums; linking never merges two of your own albums.
- **MusicBrainz → Spotify** (when a connected user plays an `mb:` album): MusicBrainz URL relation first (browser); else the backend runs Spotify search `album:<title> artist:<artist>` with `best_match` (added December 2026), accepted only on a normalized title and artist match.
- **Writing a link:** the browser sends `(mbid, spotify id)` to the backend, which fetches the Spotify album and the MusicBrainz release-group title the browser sent, and stores the link only on a normalized title and artist match. So one user can't point everyone's playback at the wrong album.
- Only the backlog of existing users' libraries needs the Spotify → MusicBrainz pass, and nothing waits on it.

## 9. Discovery (PR #366) on the catalogue

Carries over as is: the "In your library · N / All · M" switch on artist and label pages, ✓ and + on tiles, type chips; the Library search "Your library / everywhere" switch and its results; pages for artists, labels and albums not in the library with **Add to library**; `lib/catalog.js`, `components/catalog/*`. Demo builds search the real MusicBrainz; only saving is faked.

**Hiding the wait** (Alex on the build-step-1 preview, 2026-12-27: results right, "bit slow"): matches from your own library show at once while MusicBrainz answers; the previous results stay on screen, dimmed, while a new search runs; tiles show title and artist straight away with a cover placeholder until the image loads; skeleton tiles on the first search; searches and albums already seen answer from the cache.

Changes: PR #366's backend `/catalog` router (Spotify search through the user's token) is dropped; `lib/catalog.js` keeps its function names but calls `lib/musicbrainz.js` in the browser (section 2). "All on Spotify" becomes "All". **Add to library** saves in Spotify when it's connected and has the album (section 4), else writes `user_albums`. Label lists use MusicBrainz labels, not Spotify's undocumented `label:` filter. Artist and label pages for Spotify albums map to MusicBrainz via the album's link; unlinked ones show only "In your library".

PR #366 is not merged; its code is ported into the PRs below and #366 is closed when the port lands.

## 10. Demo mode and landing page

- Demo seed keeps today's connected account. A new `?demo=new` starts an empty, unconnected account with a canned catalogue (`demo/catalog.js` reshaped to `mb:` albums) so the first run is reviewable in previews.
- Landing page copy: drop "connect your Spotify" framing; Bummer is a place to keep albums, services plug in (platform-agnostic copy rule).

## 11. Build order (one issue per PR)

Each is a small PR into `main`, reviewable on its own Claude preview.

1. **Catalogue client**: `lib/musicbrainz.js` (queue, backoff, cache, Spotify-shaped mapping), CSP `connect-src` entry, demo fake. Tests with recorded MusicBrainz JSON. Its preview is also the live proof that search works from a phone. Claude artifact previews may block calls to outside sites, so this PR is reviewed on its Vercel preview instead (marked ready once CI is green). In demo mode the fetch wrapper lets `musicbrainz.org` through, so Alex can really search on his phone.
2. **Saved albums**: `user_albums` migration, save/remove routes, `library_changes` logging, `/startup` part, frontend merge, album key helpers.
3. **Discovery UI** ported from #366 onto the catalogue (search switch, artist/label "All", unowned album pages, Add to library).
4. **No-service mode**: `services` in startup, `no_service` code, playback controls that invite connecting (section 5), Open in links, Digest without plays.
5. **Account-only sign-up and empty first run**: wizard out of first run, empty states, `?demo=new`.
6. **Settings → Connect a streaming service** and the revamped Spotify setup (#433).
7. **Tour**: trimmed first-run tour plus the playback tour after connecting.
8. **Linking and dedupe**: `album_links` migration, Spotify ↔ MusicBrainz linking, hide duplicates, move metadata from `mb:` to Spotify keys on connect, play `mb:` albums.
9. **Landing page copy.**

Migrations in PRs 2 and 8 are additive and need Alex's OK before they're applied (project rule).

## Risks

- **MusicBrainz availability.** Calls come from each user's own IP, so the limit doesn't grow with users. If MusicBrainz ever blocks browser use or goes down, search and catalogue album pages stop working (saved albums still show from their snapshots). **Fallback:** our own trimmed copy (release groups, artist credits, labels, years; about 1–1.5 GB with a full-text index) refreshed monthly from the CC0 dump by a GitHub Action, hosted on Cloudflare D1 behind a small Worker. That needs Workers Paid, about $5 a month (D1's free plan caps a database at 500 MB, Paid at 10 GB). Supabase Pro ($25/month, 8 GB) would also hold it. Not built unless needed; the frontend client has one function per call so the source can switch.
- **Cover gaps** on small releases (Cover Art Archive is community-uploaded). Placeholder covers will be more common for catalogue albums than for Spotify ones.
- **Two copies of an album** for a connected user before linking finishes. Section 4 hides the catalogue copy once linked; until then both may show.
- **Track lists** on catalogue albums come from one representative release and may differ from the streaming version.

## Testing

- Frontend: MusicBrainz client against recorded responses (no network in CI), queue and backoff, cache expiry.
- Backend: save/remove and snapshot validation, link verification, `no_service`, startup parts, RLS cases for `user_albums`.
- Frontend: empty first run, search → save → album in library, no-service hiding, Settings connect flow, tour step lists, demo `?demo=new`.
- E2E (demo mode): new account first run end to end.

## Sources (checked 2026-12-27)

- MusicBrainz API rate limiting (per user agent, then per IP, then global; 503 past it): https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting
- MusicBrainz `ws/2` CORS (`Access-Control-Allow-Origin: *`): https://community.metabrainz.org/t/cross-origin-trouble/413968
- Cloudflare D1 limits (500 MB per database Free, 10 GB Paid): https://developers.cloudflare.com/d1/platform/limits/
- MusicBrainz release group count (~4.29 M, May 2026): https://musicbrainz-mirror.music-assistant.io/statistics
- Supabase free database 500 MB, read-only when exceeded: https://supabase.com/changelog/33121-relaxing-database-size-limit-on-free-plan-0-5-gb-database-size-per-project
- Cover Art Archive API: https://musicbrainz.org/doc/Cover_Art_Archive/API
