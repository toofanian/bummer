# Connected apps: let your own Claude manage your Bummer library (#453)

Status: built in PR #454, **switched off**. Nothing about beta or production changes when it merges.

## What it does

A user adds Bummer as a connector in Claude (or any MCP client), signs in with their Bummer account, approves once, and can then ask things like:

- "Tag everything on Dischord as DC hardcore"
- "Which of my Core albums aren't tagged yet?"
- "Make a Moods folder and file Calm and Late night in it"

The AI does chores in a collection the user curates, on request. It fits the anti-algorithm ethos: nothing is suggested or fed to the user unasked.

Every change is logged before it happens and can be undone, from the AI ("undo that") or from Settings → Connected apps. v1 never deletes a tag, folder or album, and has no playback.

## Spotify's terms (checked 2026-12-27)

The current [Developer Policy](https://developer.spotify.com/policy) (effective 7 January 2027) and [Developer Terms](https://developer.spotify.com/terms) say:

- Policy III.14: do not "use the Spotify Platform or any Spotify Content to train a machine learning or AI model or otherwise ingest Spotify Content into a machine learning or AI model."
- Terms: do not use Spotify Content "to train, fine-tune, or otherwise improve a machine learning or AI model or otherwise ingesting Spotify Content into a machine learning or AI model".
- "Spotify Content" means "any content, data, information or material made available through or obtained by using the Spotify Platform … metadata, playlists, and user data".
- Policy III.3: do not create "an agent or assistant (including any AI agent or AI assistant) or any SDA that enables a user to control Spotify with their voice…". Bummer's server is not an agent and doesn't control Spotify (no playback tools), but it is close enough to this clause to keep playback out.

Sending album names, artists or labels that came from Spotify to Claude is "ingesting Spotify Content into an AI model" on a plain reading. So by default the server shares only:

- what the user made: tags, folders, tag-in-folder links, rotation;
- albums saved from the MusicBrainz catalogue (`user_albums`, #397, CC0 data).

Albums synced from Spotify and play history (it comes from Spotify's recently played list) are left out. The AI is told how many albums are hidden and why. `MCP_SPOTIFY_CONTENT=allow` shares them; that is a decision for Alex, not a default.

What this means in practice: until the catalogue work (#397, PR #436) lands and libraries have MusicBrainz albums, a Spotify-only library looks empty to the AI except for tag and folder names. #397's planned `album_links` (Spotify ↔ MusicBrainz) would let the server describe a Spotify-synced album with its MusicBrainz data instead. That's the natural follow-up and needs no change to this server's tools.

## How it works

```
Claude ──POST /api/mcp (Bearer token)──▶ Bummer backend (Vercel, pdx1)
   │                                         │ verifies the JWT with Supabase's keys,
   │                                         │ checks client_id + live session,
   │                                         │ queries Postgres as the user (RLS)
   └──OAuth 2.1 + PKCE──▶ Supabase Auth OAuth server
                              │ authorize → Bummer /oauth/consent (Allow / Cancel)
                              └ token: Supabase JWT with client_id
```

### Transport (`backend/mcp_server/protocol.py`, `backend/routers/mcp.py`)

- One endpoint, `POST /mcp` (served at `/api/mcp`). Stateless JSON responses, no SSE, no session ids: fits a serverless function.
- Protocol `2026-07-28` (current): no handshake, version in `_meta` and the `MCP-Protocol-Version` header, `Mcp-Method` / `Mcp-Name` headers must match the body (`-32020` otherwise, Base64 sentinel decoded), `server/discover`, `resultType` and `serverInfo` on results, `ttlMs`/`cacheScope` on lists, unknown versions get `-32022` with the supported list, unknown methods 404.
- Protocols `2025-11-25`, `2025-06-18`, `2025-03-26`: the `initialize` handshake, so current Claude clients work either way.
- `GET`/`DELETE /mcp` answer 405. A browser `Origin` other than claude.ai, claude.com or the app's own origins gets 403 (DNS-rebinding rule). Bodies over 256 KB get 413.

### Sign-in (`backend/mcp_server/auth.py`)

- Supabase Auth's OAuth 2.1 server is the authorization server (authorization code + PKCE, dynamic client registration). `GET /.well-known/oauth-protected-resource` (RFC 9728) names it; every 401 carries `WWW-Authenticate: Bearer resource_metadata=…`, so clients find it without any rewrite.
- A token must verify against the project's signing keys, have `aud=authenticated`, the project's `iss`, role `authenticated` and a `client_id` claim (only OAuth-issued tokens have one).
- The app's own API refuses tokens with a `client_id` (`auth_middleware.get_current_user`), and the MCP endpoint refuses session tokens without one, so a token works in one place.
- Revocation: Settings → Disconnect calls Supabase's `revokeGrant`, which deletes the app's sessions. The server asks Supabase Auth (`GET /auth/v1/user`) whether the session still exists and caches a yes for 60 s, so a revoked app loses access within a minute instead of when its token expires (an hour). If Auth can't be reached, the request is refused.
- Queries run with the user's token on the shared PostgREST pool, so RLS applies; every query also filters by the user id.

Known gap: Supabase doesn't support RFC 8707 resource indicators yet, so a token isn't bound to this server's URL, and an OAuth token could also be used directly against Supabase's REST API with the user's own RLS rights. It can't reach anyone else's data. If that matters, a later migration can add RESTRICTIVE policies that refuse writes from tokens with a `client_id`, and switch the MCP server's writes to the service role.

### Tools (`backend/mcp_server/tools.py`)

Read: `get_library_overview`, `search_albums` (text, artist, label, genre, years, tag, untagged, rotation, not-played-since when plays are shared; sort; pages of up to 200), `get_album`, `list_tags` (folder tree with tags and counts), `list_changes`.

Change: `create_tag`, `rename_tag`, `tag_albums`, `untag_albums` (up to 500 albums a call), `set_rotation` (core/high/low/niche, null clears), `create_folder`, `rename_folder`, `file_tag` (set a tag's folders), `move_folder` (no cycles), `undo_change`.

Tags and folders can be named by id or exact name (folders also by path, "Genres / Punk"). Album ids must be in the library the AI can see. Mistakes come back as tool results with `isError`, so the model can correct itself. Schemas refuse unknown arguments. All tools are marked non-destructive; reads are read-only and idempotent.

Rotation's stored `situational` is called `niche`, the app's word (#363).

### Undo (`backend/mcp_server/changes.py`, migration `20261227110000_create_mcp_changes.sql`)

- Every change writes an `mcp_changes` row first: user, app (`client_id`, name from the request's `clientInfo`), tool, summary ("Tagged 34 albums "DC hardcore""), album count, and the exact steps that reverse it. If that row can't be written, nothing changes. If the change fails, the row is removed.
- Undo reverses only what the call did and keeps the user's later edits: it untags only albums the call added, restores a rotation or name only if it is still what the call set, and deletes a tag or folder the call created only while it's empty (otherwise it says to undo the later change first).
- Each user keeps their newest 200 changes. The table has owner-only RLS (cases added to `supabase/tests/run_rls_tests.sh`), cascades from `auth.users`, and account deletion clears it (skipped while the table doesn't exist).
- Settings uses `GET /mcp/changes` and `POST /mcp/changes/{id}/undo` with the normal session; after an undo the app reloads its data quietly.

### Screens

- **Consent** (`/oauth/consent`, `ConsentScreen.jsx`): app logo or initial beside the Bummer mark, "Connect Claude", the host it returns to (phishing check), what it can do, Allow / Cancel, account email with Switch account. Comes before onboarding, so it needs only a Bummer account. Signing in from it returns to it. Already-approved apps go straight back; expired requests say "Link expired".
- **Settings → Connected apps** (`ConnectedAppsDialog.jsx`; bottom sheet on phone, panel on desktop like Release notes): the server URL with Copy, connected apps with Disconnect, and the change list with Undo.
- Both are hidden unless `VITE_MCP_ENABLED=true`. Demo builds show them with a connected demo Claude whose changes are real in the demo data; the secret menu has "Connect an app" for the consent screen.

## Switching it on

Nothing here has been done. In order:

1. **Decide on Spotify data** (above). Default is to leave `MCP_SPOTIFY_CONTENT` unset.
2. **Apply the migration** `supabase/migrations/20261227110000_create_mcp_changes.sql` (`supabase db push --dry-run`, then `supabase db push`). Additive, safe with production code.
3. **Supabase dashboard → Authentication → OAuth Server**: enable it; Authorization Path `/oauth/consent` (with the Site URL `https://app.thedeathofshuffle.com`); enable Dynamic Client Registration (Claude registers itself; without it, register a client by hand with redirect URIs `https://claude.ai/api/mcp/auth_callback` and `https://claude.com/api/mcp/auth_callback`, and give users its id and secret).
4. **Supabase → Authentication → URL Configuration → Redirect URLs**: add `https://app.thedeathofshuffle.com/oauth/consent**` (and the staging host to test on beta), so signing in from the consent screen comes back to it.
5. **Signing keys**: the server verifies ES256/RS256 tokens with the project's JWKS, like the rest of the backend. Check OAuth tokens are signed with the same asymmetric key.
6. **Vercel env vars** (Production, and Preview scoped to `rc` to test on beta first): `MCP_ENABLED=true`, `VITE_MCP_ENABLED=true`, optionally `MCP_PUBLIC_ORIGIN=https://app.thedeathofshuffle.com`. Redeploy.
7. Optional: a `vercel.json` rewrite of `/.well-known/oauth-protected-resource/(.*)` to `/api/index`, for clients that look there before trying the endpoint. The 401 header already points to `/api/.well-known/oauth-protected-resource`.
8. **Try it**: Claude → Settings → Connectors → Add custom connector → `https://app.thedeathofshuffle.com/api/mcp`. Sign in, Allow, ask for the library overview, tag something, undo it in Settings, Disconnect and check the next call fails within a minute.

To switch it off again: unset `MCP_ENABLED` and `VITE_MCP_ENABLED` (endpoint and screens disappear), and optionally disable the OAuth server in Supabase (revokes nothing by itself; Disconnect or disabling does).

## Decisions made without Alex (2026-12-27, overnight)

- Supabase's OAuth server instead of Bummer issuing its own tokens: far less security-critical code, tokens work with RLS as-is.
- A hand-written stateless JSON-RPC handler instead of the `mcp` Python SDK: the SDK adds several MB and a session task group to a function already near its 40 MB budget, and Vercel functions are stateless anyway.
- Spotify-sourced data off by default (terms above).
- No deleting and no playback in v1; tags and folders can be created, renamed, filed and moved, albums tagged and untagged, rotation set.
- Server URL shown in Settings, since that's what Claude's "Add custom connector" asks for.
- Change log kept per user to the newest 200.
