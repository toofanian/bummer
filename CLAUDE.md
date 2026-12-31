# Bummer

A personal music library management app that syncs with Spotify and adds custom organization (sorting, tags, ratings, collections) missing from Spotify's native UI. Supports playback control via Spotify Connect.

## Architecture

- **Backend**: FastAPI (Python 3.12) — Spotify OAuth, API sync, custom metadata CRUD
- **Frontend**: React (Vite, JavaScript) — album grid UI, sorting/filtering, playback controls
- **Database**: Supabase (managed Postgres) — stores only user-added metadata; Spotify is source of truth for library data
- **Hosting**: Single Vercel project (monorepo). Backend FastAPI runs via `api/index.py` ASGI shim on Vercel Python 3.12; frontend is the Vite build from `frontend/dist/`. Supabase provides Postgres + Auth + branching.
- **Function region**: `pdx1` (Portland, `regions` in `vercel.json`), next to the Supabase project in AWS `us-west-2`. Vercel's default `iad1` added ~250 ms to every DB query (#234). Keep them in the same region.
- **Playback**: Spotify Connect API (controls the native Spotify client on phone/Mac)
- **Album plays** (#419): a play is not logged on Play. `POST /home/history/sync` reads Spotify's recently played list (scope `user-read-recently-played`) and logs an album once three tracks in a row played through from the album, with nothing between (pauses fine; albums under three tracks need every track). Rule in `backend/album_listens.py`. The app calls it on open, when shown again and on each track change (`frontend/src/useHistorySync.js`). A token without the scope gets `401 spotify_reauth_required`, which sends the user through Spotify connect once
- **App startup**: the app loads everything it needs on open in one request, `GET /startup` (`backend/routers/startup.py`, #317): library cache, tags and their album index, folders, folder memberships, label aliases, listen counts, cached label logos and the ones due a new lookup (#425, #444; the Labels tab shows every cached answer at once, warms the logo images in the background, and asks `POST /library/label-logos` only for new labels and, quietly, the due ones). Each part is `null` if its query fails. To load something new on open, add a part there, to `frontend/src/demo/backend.js`, and to the test helpers that build `/startup` from per-route mocks (`frontend/src/test/startupMock.js`, `STARTUP_PARTS` in `frontend/src/test/demoHarness.js`). Playback state is polled adaptively (`frontend/src/usePlayback.js`: 5 s playing, 10 s paused or idle, backoff on errors), straight from Spotify in the browser (`frontend/src/lib/spotifyDirect.js`, #533: `GET api.spotify.com/v1/me/player` with the stored access token, so polls cost no Vercel invocations; falls back to `GET /playback/state` for 5 min when it has no usable token; Apple Music always uses the backend; player commands always go through the backend); the progress bars advance on their own between polls (`useLiveProgress`)

- **How it works** (#446): Settings → How it works explains, in plain words, the rules users can notice (what counts as a play, listening gaps, Home sections, library sync, duplicates, genres, label logos, rotation, stored data). Entries live in `frontend/src/lib/howItWorks.js`, each listing the code it describes in `sources`. **A PR that changes one of those rules updates its entry**; a new user-noticeable rule gets an entry. Platform-agnostic copy ("your music service"), no explanatory copy anywhere else in the UI

## Project Structure

```
bummer/
├── backend/        FastAPI app
│   ├── main.py
│   ├── requirements.txt
│   └── .env        (never commit)
└── frontend/       Vite + React app
    ├── src/
    └── package.json
```

## Backlog and specs

- **Backlog**: `BACKLOG.md` — all open and completed work items, grouped by impact tier
- **Design specs**: `docs/specs/` — each medium+ impact item gets a spec before implementation
- **Implementation plans**: `docs/plans/` — generated from specs before coding begins
- Backlog items must always link to their spec and plan when available
- **Tier ratings (S/A/B/C/D)**: backend fully built and tested, intentionally hidden from UI until the concept is fleshed out more. Do not remove backend code.

## Development approach

- Strict red/green TDD: write a failing test first, then write the minimum code to pass it
- Backend tests: `backend/.venv/bin/python -m pytest` from `backend/` (use `-C` flag or absolute path, never `cd`)
- Frontend tests: `npx vitest --run` from `frontend/` (use `--prefix` or absolute path, never `cd`)
- Never write implementation code without a failing test first
- **Linting (CI-enforced)**: before every commit that touches backend Python files, run both `backend/.venv/bin/ruff check backend/` and `backend/.venv/bin/ruff format --check backend/`. Fix any issues with `ruff check --fix` and `ruff format`. CI runs both checks and will fail the PR if either reports errors.

## Database migrations

- Migrations live in `supabase/migrations/` as timestamped SQL files
- Managed by the Supabase CLI (`brew install supabase/tap/supabase`), tested with v2.84.2
- The baseline (`20260411000000_remote_schema.sql`) was generated via `pg_dump` against the session pooler — `supabase db pull` itself requires Docker, which we're not using
- To add a new migration: `supabase migration new <descriptive_name>`, edit the generated file, commit on a feature branch, push, open a PR
- **How migrations reach prod:** manually, by the user running `supabase db push` from the repo root once the PR is merged (check first with `supabase db push --dry-run`). We are not on Supabase Pro, so automatic branch-per-PR application is not available (tracked in `BACKLOG.md` Platform section)
- **Never apply migrations with the Supabase MCP `apply_migration` tool.** It records the migration under its own timestamp instead of the file's, so prod's history stops matching `supabase/migrations/` and `supabase db push` refuses to run (this happened with `create_tags`, fixed in #181). Use the MCP only for read-only checks (`list_migrations`, `list_tables`, `SELECT` queries)
- Always apply migrations to prod BEFORE merging a PR that depends on them — previews share the prod DB, so a pending migration on an open PR will break prod's preview deploy until applied
- **Migrations under the release flow:** there is one DB for previews, `rc` and `production`, so a migration is live for every environment the moment it is applied — before merge to `main`, which can be days or weeks before that code ships via `rc` → `production`. So every migration must be **backward-compatible with the code currently on `production`** (additive: new tables, new nullable/defaulted columns, new indexes). Destructive changes (drop/rename a column or table, tighten a constraint) are a two-release job: release 1 stops using the old shape; once release 1 is on `production`, a later migration removes it. Applying a migration needs no extra step at release time.
- **RLS regression checks**: `supabase/tests/run_rls_tests.sh` loads the schema and every migration into a throwaway local Postgres and tries cross-user writes as a signed-in user (CI job `RLS policies`). Add a case there when a migration adds or changes a policy. It never touches the shared DB
- Source of truth for what's applied: the remote `supabase_migrations.schema_migrations` table, viewable via the Supabase MCP's `list_migrations` tool

## TOKEN_ENCRYPTION_KEY and rotation

- `TOKEN_ENCRYPTION_KEY` (Fernet key, Vercel Production + Preview) encrypts `music_tokens.refresh_token` at rest (`backend/crypto.py`). Encrypted values start with `gAAAAA`; legacy plaintext rows start with `AQ` and are passed through unchanged.
- A missing, empty, malformed, or wrong key makes `decrypt_token` raise `TokenDecryptError` for every encrypted row. The refresh token is only decrypted when the access token is due for refresh, so requests keep working until the access token expires (~1 hour); after that, Spotify-backed endpoints return 500 and log `Cannot decrypt music_tokens.refresh_token for user <id>`. The ciphertext is never sent to Spotify and rows are **not** deleted automatically — restoring the correct key restores service.
- Refresh failures: `400 invalid_grant` (refresh tokens expire 6 months after authorization) deletes that user's `music_tokens` row and returns `401 {"code": "spotify_reauth_required"}`, which sends the frontend to the Spotify connect screen. Any other refresh failure (network error, `invalid_client`, 5xx) keeps the row and returns `401 "Spotify session expired. Reconnect Spotify."`. Both log the Spotify status and error body.
- **Changing the key invalidates every encrypted row.** There is no dual-key support. To rotate, pick one:
  1. **Re-encrypt**: with both keys in hand, decrypt each `gAAAAA` row with the old key and write it back encrypted with the new key, then swap the env var and redeploy. Do it in one window — requests served between the row rewrite and the deploy will fail.
  2. **Wipe**: set the new key, redeploy, then delete the `gAAAAA` rows from `music_tokens`. Affected users get `401 spotify_reauth_required` and are sent through the Spotify connect flow on their next request.
- If the old key is lost, option 2 is the only option.
- Never set the key to an empty string: `encrypt_token` then stores new tokens as plaintext.

## Preview deploys

- **Previews build only for PRs that are ready for review** (#305). Draft PRs and branches with no open PR get no preview: `scripts/vercel-ignore-build.sh` looks up the branch's open PR on the public GitHub API and skips the build while it's a draft (fails open: a lookup error builds; optional Vercel env var `GITHUB_TOKEN` lifts the anonymous rate limit). `rc` and `production` don't depend on a PR (and `main` never builds). Marking a PR ready doesn't push anything, so `.github/workflows/preview-on-ready.yml` starts the preview through the Vercel API on `ready_for_review` (repo secret `VERCEL_TOKEN`; without it, push a commit after marking ready). Workflow for every session: open the PR as a draft, push as you work (no previews spent), get CI green, then mark ready; the preview builds then, and its link lands in the PR body a few minutes later. Report the PR to the user once that link is there. Turning a PR back to draft stops further previews.
- A ready PR gets an automatic Vercel preview deploy on each push, unless the push only changes files that never reach the deployment. We're on Vercel Hobby: 100 deployments a day (previews included) and about 10 GB of deployment storage, and every preview stores its own copy of the Python function. `scripts/vercel-ignore-build.sh` (vercel.json `ignoreCommand`) skips a preview when everything changed since the branch's last deployment is tests, e2e specs, docs/markdown, `.github/`, `.claude/`, `supabase/`, or dev/lint config; `rc` and `production` always build, `main` never builds (merged work is checked on beta, so a main deploy would only spend a deployment; there is no live main URL), and any error builds. Vercel shows a skipped commit as "Canceled", with no preview link. When you add a new kind of non-deployed file, add it to the script's `NOT_DEPLOYED` list and its tests (`backend/tests/test_vercel_ignore_build.py`). To push without spending a deploy, batch changes and push once
- **Function bundle**: the CI job `Vercel function bundle` runs `scripts/check_function_bundle.py`, which rebuilds the function like `@vercel/python` (repo minus `.vercelignore`, `pip install` of `api/requirements.txt`, minus `excludeFiles`), fails over 40 MB uncompressed, and imports the backend with runtime deps only. About 37 MB / 11.5 MB zipped as of #259, 15 MB of it `cryptography` (needed for token encryption and JWTs). `api/requirements.txt` is the runtime list; `backend/requirements.txt` is dev/CI only. Don't add the `supabase` meta-package back to the runtime: the backend uses `postgrest` and `supabase_auth` directly. Vercel caps `excludeFiles` at 256 characters and fails every deployment over it, so files the build never needs go in `.vercelignore` instead
- The preview link (`bummer-git-<branch>-toofanians-projects.vercel.app`) is written into the PR description, between `<!-- preview-link -->` markers, by the `preview-link` workflow (`.github/workflows/preview-link.yml`) on each successful preview deploy. Vercel PR comments are silenced (`"github": {"silent": true}` in `vercel.json`) so PR watchers such as desktop Auto-fix do not wake on them. Edit the PR body around that block, not inside it.
- Preview deploys share the **prod Supabase DB** (no per-PR branch DB — Supabase branching is Pro-only and we're on the free tier)
- **Demo mode (default on previews)**: preview deploys open straight into a fake signed-in demo account with seeded data (`frontend/src/demo/`). The fake Supabase client and a `fetch` wrapper answer every backend call in the browser from `seed.js`; nothing reaches the backend, Supabase or Spotify. Changes persist in `localStorage` until **Reset** in the secret demo menu (tap Settings five times quickly; `frontend/src/demo/secretMenu.js`). Gated twice in `frontend/src/demo/gate.js`: at build time (`__DEMO_MODE__`: Vercel `VERCEL_ENV=preview` + `VITE_DEMO_MODE=true`, set in `vercel.json`'s `buildCommand`, never the `rc`/`production` branches; the demo code is dropped from every other build) and at run time (`*.vercel.app`/localhost only, never `thedeathofshuffle.com` domains or `-git-rc-`/`-git-production-` URLs). **Beta (`rc`) has the demo opt-in only** (#418): `rc` builds include the demo code (`__DEMO_BETA__`, `demoBetaBuild` in `gate.js`) but open in the real account; the secret menu's "Demo account" puts the real account's localStorage aside and "Your account" restores it (`frontend/src/demo/betaDemo.js`; a tab closed mid-demo is restored on next open by `demo/boot.js`). Runs only on `staging.thedeathofshuffle.com`, the `-git-rc-` URL and localhost; `production` builds still drop all demo code. Local: `VITE_DEMO_MODE=beta`. Add `?demo=off` to a preview URL for the real login below (sticks for the tab; `?demo=on` switches back). When adding a backend route the frontend calls, add it to `frontend/src/demo/backend.js` too. Local: `VITE_DEMO_MODE=true npm --prefix frontend run dev` (no `.env` needed).
- With `?demo=off`, preview deploys use **real authentication** — Google OAuth login and real Spotify OAuth via the callback proxy. Full integration testing with real login happens on staging (`rc`), which never runs demo mode
- The Spotify OAuth callback proxy (`backend/routers/auth_proxy.py`) lets preview deploys complete Spotify OAuth by proxying the callback through the prod backend, since Spotify only allows one redirect URI
- `IS_PREVIEW` (computed from `VITE_VERCEL_ENV`) is used only in `useSpotifyAuth.js` to route Spotify OAuth through the proxy; it does not bypass authentication
- Preview users' data lives in the prod DB alongside real users, isolated by `user_id`
- Prod (`VERCEL_ENV=production`) is unaffected: Vercel injects `VERCEL_ENV=production` for prod deploys, which cannot be overridden from the Vercel env-var UI in the Production scope
- The `rc` branch deploys to `staging.thedeathofshuffle.com` (via Vercel branch deploy + custom domain). Unlike preview deploys, `rc` uses **direct Spotify OAuth** (its callback URI is registered in the Spotify Dashboard) — not the callback proxy. RC shares the prod Supabase DB, same as preview deploys. `rc` is a Preview-environment deploy in Vercel, so it needs `rc`-branch-scoped overrides of `VITE_VERCEL_ENV` (anything but `preview`, or the frontend routes Spotify OAuth through the proxy) and `VITE_SPOTIFY_REDIRECT_URI` (the staging callback).

## Conventions

- Python 3.12 (`/opt/homebrew/bin/python3.12`)
- Backend uses a virtualenv at `backend/.venv`; run tools via `backend/.venv/bin/python`, `backend/.venv/bin/ruff`, etc.
- Use `pip` for Python packages; keep `requirements.txt` up to date
- Use `npm` for frontend packages (no bun, no yarn)
- Never commit `.env` files — use `.env.example` to document required vars

## Shell commands

Avoid patterns that trigger sandbox approval prompts:

- **Never `source`** — use venv binaries directly: `backend/.venv/bin/python -m pytest` not `source .venv/bin/activate && pytest`
- **Never `cd`** — use absolute paths or tool flags: `git -C <repo-root> add` not `cd <repo-root> && git add`
- **Avoid `&&` chains** — use separate Bash tool calls instead of chaining commands. Each call can run in parallel if independent.
- **`npm`/`npx`** — use `--prefix <path>` or run from the correct `path` parameter instead of `cd frontend &&`

These must run outside the Bash sandbox (it fails them with TLS, port or `/tmp` errors): `gh`, `git push`/`fetch`/`pull`, `vercel`, `npm install`, `make dev-bg`/`make stop`, and anything reading `/tmp/bsi-*.log`. `.claude/skills/` is write-protected for shell commands; edit skills with the Edit tool.

## Git workflow

- **`production` is production** — merging to `production` triggers a Vercel production deploy to live users. Treat every merge to `production` as a release. Never push, force-push, or merge to `production` without passing CI and user approval. `main` is the integration branch; PRs into it get preview deploys, but `main` itself is not deployed anywhere (not even a preview). Merges to `main` do NOT deploy to prod. Shipping is the `rc` → `production` step (see "Release flow" below).
- **Issue-first**: every code change starts from a GitHub issue. File issues with the `create-issue` skill (it adds the issue to the GitHub Project and sets Area/Priority/Type/Status).
- **Branch from issue**: branch name is `<issue-number>-<short-title>`, e.g. `18-library-sync-wipes-cache`. No `feat/` prefix.
- **Session bootstrap**: at the start of any session, check `git branch --show-current`. If the branch name starts with `<digits>-` (e.g. `152-collection-open-crash`), that prefix is the GitHub issue number for the work in this worktree. Fetch the issue body via `gh issue view <num> --repo toofanian/bummer` before doing anything else, and treat it as the source of truth for what to build/fix. This applies even if the user's first message is terse or seems unrelated — confirm scope against the issue first.
- **Auto-named worktree branches**: sessions started from terminal agent view (`claude agents`) get a `worktree-<name>` branch; sessions started from the desktop app get `claude/<name>`. Before the first commit, find or create the GitHub issue for the task and rename the branch to the issue convention: `git branch -m <issue-number>-<short-title>`. Never push a `worktree-*` or `claude/*` branch (exception: cloud sessions, see "Cloud sessions" below).
- **Draft PR immediately**: push branch and open a draft PR linking the issue before writing code. This gives visibility and a place for discussion. Drafts get no Vercel preview; marking the PR ready builds it (see "Preview deploys").
- **Auto-commit** when all tests pass — no need to ask permission
- **One commit per task** — each session commits its own work when done. Deleting a session (agent view) or archiving it (desktop app) can delete its worktree, so uncommitted work there is lost.
- **Never commit directly to `main`** — `main` is branch-protected. All changes go through a PR, no matter how small.
- Commit message format: concise imperative summary + bullet points for details + a `Co-Authored-By:` line naming the Claude model that wrote it
- **Local preview check**: after tests pass, run `make dev-bg` (pass `MAIN_REPO=<path-to-main-repo>` if in a worktree) to start dev servers in the background. In the desktop app, open `http://localhost:5173` in the built-in browser pane and check the screen and console errors yourself. Then run `make stop`, push, update the PR and mark it ready once CI is green (that starts the preview build). Do not wait for the user to review the local preview; they review the PR and its Vercel preview. If ports 5173/8000 are already in use (another agent's preview is running), do NOT kill them — skip the local check and say so in the PR description.
- **Never merge without the user's approval** — pushing and marking a PR ready need no approval; merging does (see below).
- **Merging PRs** — follow the `merge-pr` skill: after the user approves, wait for required checks, then `gh pr merge --squash --repo toofanian/bummer`. Never `--auto` or `--admin`. Do not ask the user to merge manually. **Exception:** `rc` → `production` PRs use a merge commit (`gh pr merge --merge`), not squash — the merge commit is the ship event and the revert target.
- Never commit `.env` files or secrets

### Release flow (rc + production)

Three long-lived branches: `main` (integration), `rc` (release candidate, deploys to `staging.thedeathofshuffle.com`), `production` (live).

**Naming:** the `rc` stage is called **beta** in conversation and in the app ("Bummer Beta", red BETA icon). "Ship to beta" or "promote to beta" means snapshotting `main` to the `rc` branch (step 2). The branch, Vercel settings and domain keep the `rc` name.

1. Feature work merges to `main` via PR (current behavior).
2. When a batch is ready to ship, snapshot `rc` from current `main` HEAD: `git fetch origin && git push origin origin/main:rc`. This is the code freeze. If `rc` got an rc-only fix during the last soak, this push is rejected as non-fast-forward (the backport on `main` is a different commit). Check that every commit in `git log origin/main..origin/rc` has its backport on `main`, backport any that don't, then snapshot with `git push --force-with-lease=rc:origin/rc origin origin/main:rc`.
3. Soak the staging URL (`staging.thedeathofshuffle.com`) on phone + Mac with real Spotify auth.
4. Bug found during soak → fix on `rc` directly (PR `fix/x` → `rc`), then backport to `main` (PR or cherry-pick). Soak continues — no reset. **Every rc-only fix MUST land on `main` before the next `rc` snapshot, or it gets clobbered.**
5. Stable → open PR `rc` → `production`. CI runs (lint + tests). Merge with a merge commit (no squash, no rebase — the merge commit is the ship event and the revert target).
6. The `Release` workflow (`.github/workflows/release.yml`, #382) tags the merge commit and creates the GitHub release with notes: `scripts/release_notes.py` lists the issues shipped since the last `vX.Y.Z` tag, grouped New (label `feature`: a new app feature, like rotation levels), Improved (everything else: UX/UI changes) and Fixed (label `bug`, or a title starting "Fix"), skipping commits that only touch non-deployed files and anything labelled `internal`. Minor bump when a `feature` ships, patch otherwise; a commit someone already tagged is skipped. Users see the notes in Settings → Release notes and on the landing site's `/releases` page (backend `GET /release-notes`, cached 10 min); edit a release's notes on GitHub to change them. Before shipping, label new app features `feature` and user-invisible issues `internal`.
7. Vercel auto-deploys `production`. The `Production Smoke Test` workflow polls `/health` until it reports the merge commit's SHA, and fails loudly if it never does.

**Rollback:**
- Fast: Vercel UI → Instant Rollback to prior production deployment.
- Durable: `git revert -m 1 <merge-sha>` on a branch off `production`, PR it into `production` (protected). Then fix or revert the bad change on `main` too, or the next `rc` snapshot ships it again.

Roles: worker sessions only ever open PRs into `main` (or `fix/x` → `rc` during a soak). The `rc` snapshot, the `rc` → `production` PR merge and the release tag are PM-session steps, each needing the user's approval (see the `merge-pr` skill).

## Cloud sessions (Claude Code on the web)

Sessions started from claude.ai/code or the Claude app run in a fresh Linux container, not on the Mac. Everything above still applies (issue-first, TDD, ruff, draft PR, no merge without approval) except where this section says otherwise. Local-only rules (`/opt/homebrew` paths, "never `cd`", sandbox notes, `make dev-bg`) do not apply here.

- **Environment**: use the `bummer` cloud environment. Its setup script creates `backend/.venv` (Python 3.12) and runs `npm --prefix frontend ci`, so tests run right away. If either is missing, run those commands by hand. No `.env` files or secrets are in the container.
- **Branch**: the session can only push to the `claude/<name>` branch it was assigned, so it keeps that name; do not rename to `<issue>-<title>`. Link the issue instead: PR title `#<issue>: <summary>`, PR body starts with `Closes #<issue>`. Session bootstrap: read the issue named in the first message or the open PR for the branch.
- **GitHub**: only `gh api` (REST) works; `gh pr`, `gh issue` and `gh api graphql` are blocked. Equivalents:
  - view issue: `gh api repos/toofanian/bummer/issues/<n>`
  - create issue: `gh api repos/toofanian/bummer/issues -f title=... -f body=...`
  - create draft PR: `gh api repos/toofanian/bummer/pulls -f title=... -f head=<branch> -f base=main -f body=... -F draft=true`
  - mark ready (starts the preview build): `gh api -X POST repos/toofanian/bummer/pulls/<n>/ccr/ready_for_review`
  - checks: `gh api repos/toofanian/bummer/commits/<sha>/check-runs --jq '.check_runs[] | [.name,.status,.conclusion]'`
  - update branch: `gh api -X PUT repos/toofanian/bummer/pulls/<n>/update-branch`
  - merge (after user approval and green checks): `gh api -X PUT repos/toofanian/bummer/pulls/<n>/merge -f merge_method=squash` (`merge` for `rc` → `production`)
- **GitHub Project fields** (Area/Priority/Type/Status) need GraphQL, so the `create-issue` skill cannot set them from a cloud session. Create the issue via REST and tell the user the fields are unset.
- **CI and reviews**: after opening the PR the session subscribes to PR activity and is woken by CI results and comments; no polling.
- **No local preview**: there is no real-auth local run. Say "local preview skipped (cloud session)" in the PR and rely on the Vercel preview link.
- **Not installed**: `supabase` and `vercel` CLIs. Write migration files by hand in `supabase/migrations/` (`YYYYMMDDHHMMSS_name.sql`); the user still runs `supabase db push`. Use the Supabase and Vercel MCPs for read-only checks.
- **npm in the container**: the bundled npm 10.9 can crash on `npm install`/`npm update` with `Cannot read properties of null (reading 'edgesOut')`. Run `npx -y npm@11 install ...` from `frontend/` instead; `npm ci` afterwards works with either version.
- **Ephemeral container**: commit and push before ending; uncommitted work is lost when the container is reclaimed.

## Local dev setup

Running locally requires env vars that aren't committed.

### Main repo

1. **Backend `.env`** — must exist at `backend/.env` with `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_ANON_KEY`, `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REDIRECT_URI=http://127.0.0.1:8000/auth/callback`.
2. **Frontend `.env`** — pull from Vercel preview scope: `vercel env pull frontend/.env --environment=preview --cwd <project-root>`. The project must be linked (`.vercel/project.json`). After pulling, fix these values:
   - `VITE_API_URL` → `"http://127.0.0.1:8000"` (pulled value is `/api` for Vercel)
   - `VITE_VERCEL_ENV` → `"development"` (pulled value `preview` triggers preview auth short-circuit which skips real Google OAuth)
   - `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` — remove any trailing `\n` (Vercel CLI bug)
3. **Backend venv** — if `backend/.venv` doesn't exist: `/opt/homebrew/bin/python3.12 -m venv backend/.venv && backend/.venv/bin/pip install -r backend/requirements.txt`
4. **Frontend node_modules** — if `frontend/node_modules` doesn't exist: `npm --prefix frontend install`
5. **Vite entry point** — the app entry is `frontend/app.html`, not `index.html`. A Vite dev server plugin rewrites `/` and `/auth/*` to `app.html`. Browse to `http://localhost:5173` (not `127.0.0.1` — Vite binds to localhost by default).
6. **Spotify redirect URI** — Spotify Dashboard must have `http://127.0.0.1:8000/auth/callback` registered. Spotify rejects `localhost` as insecure; use `127.0.0.1`.

### Worktree setup

Worktrees that Claude Code creates (agent view sessions, `claude --worktree`, subagent worktrees) live under `.claude/worktrees/<name>/` and branch from a fresh `origin/main`. `.worktreeinclude` copies `backend/.env`, `frontend/.env`, and `.vercel/project.json` from the main repo into each one at creation, if they exist there. Worktrees made by hand with `git worktree add` do not get these copies.

In a worktree, complete ALL of these steps before running `make dev-bg`:

1. `npm --prefix frontend install` — node_modules are not shared across worktrees and not symlinked by `make dev-bg`. Without this, Vite fails with `vite: command not found`.
2. Check that `frontend/.env` and `.vercel/project.json` exist. If `.worktreeinclude` did not copy them (hand-made worktree, or the main repo has no `frontend/.env`), copy `.vercel/project.json` from the main repo, then pull and fix `frontend/.env` (see main repo step 2).
3. Run: `make dev-bg MAIN_REPO=<path-to-main-repo>` — symlinks `backend/.venv` (and `backend/.env` if missing) from main repo. For a worktree under `.claude/worktrees/<name>/`, the main repo is three directories up.
4. Verify both ports before telling user to check: `lsof -i :5173 -i :8000 | grep LISTEN`

Ports 5173 and 8000 are shared by every worktree, so only one local preview can run at a time no matter how many sessions are active.

### Troubleshooting

- **Black screen** at localhost:5173 → missing or broken `frontend/.env` (no Supabase URL → app can't initialize)
- **`vite: command not found`** in frontend log → `npm --prefix frontend install` was skipped
- **Backend 8000 up but frontend 5173 missing** → check `/tmp/bsi-frontend.log` for errors
- **CORS errors / 401 "Spotify session expired" on every API call** → usually a failed Spotify token refresh, not CORS. Check `/tmp/bsi-backend.log`. Local `backend/.env` has no `TOKEN_ENCRYPTION_KEY` (Vercel sensitive var, can't be pulled), so once the access token expires the encrypted refresh token from the shared DB can't be decrypted: the backend logs `Cannot decrypt music_tokens.refresh_token` and returns a 500, which the browser reports as a CORS error. The row is left alone. Workaround: open the prod app so prod refreshes the access token; local dev then works for about an hour. Do NOT rotate the key — it would invalidate every user's stored token in the shared DB.

## Key APIs

- Supabase Personal Access Token in .env expires ~2026-03-29 — regenerate at supabase.com/dashboard/account/tokens
- Spotify redirect URI must use `http://127.0.0.1:8000/auth/callback` — Spotify Dashboard rejects `localhost` as non-secure; 127.0.0.1 is accepted
- Spotify Web API: library sync, metadata (albums, tracks, artists)
- **Spotify API changelog** — `https://developer.spotify.com/documentation/web-api/references/changes/<month>-<year>` (e.g. `july-2026`); the month list is in each page's sidebar. Not every month has an entry (missing months return 404). **Last reviewed: 2026-12-13, through December 2026.** Bummer is a **Personal tier** app (Spotify renamed Development Mode to Personal in December 2026). Of the February 2026 removals, these still apply: `/me/albums` save/remove → `/me/library` with URIs, search `limit` ≤ 10, no `GET /artists/{id}/top-tracks`. December 2026 restored batch `GET /albums`/`/artists`/`/tracks`, album `label`, `album_group` and `available_markets`, and added search `best_match`. Cloud sessions reach the changelog through the `bummer` environment's allowlist (`developer.spotify.com`). Whenever a new changelog entry appears: grep the code for every affected endpoint/field, file an issue per real impact (with an "API status (checked <date>)" section linking the changelog), add the same section to any backlog issue it changes, and update the "Last reviewed" line here.
- Spotify Connect API: remote playback control (requires Premium)
- Supabase client: custom metadata persistence

## Testing gotchas

- jsdom has no `setPointerCapture`/`hasPointerCapture` — use optional chaining (`?.`) in pointer event handlers so tests don't crash

## User preferences

- Deployment target: iPhone (mobile browser/PWA) + Mac (desktop browser)
- The user is primarily a Python developer with basic JS/TS exposure

## Collaboration style

Parallel work runs through separate sessions: **agent view** (`claude agents`) in the terminal, or the session sidebar in the Claude desktop app (where the PM session starts workers as new sessions, each in its own worktree). A session's role depends on where it is running:

- **PM session** — on `main` in the main checkout. This is the space for talking things through, triaging, filing and updating GitHub issues, checking prod (Vercel, Supabase), polling CI, and merging approved PRs. It does not edit code; code changes go to a worker session for the relevant issue.
  - Exception: the PM session may make small docs/config changes itself (`CLAUDE.md`, `.gitignore`, `.claude/skills/`, `.env.example`), still via issue → branch → PR. Anything under `backend/`, `frontend/`, `api/` or `supabase/` goes to a worker session.
- **Worker session** — on an issue branch or a `worktree-*` / `claude/*` branch, in its own worktree. One per GitHub issue. It does its task directly: do not hand the task off to background subagents by default, the session is already the worker. Use subagents only when the task itself splits into independent pieces or the user asks for them.
- **Worker session names** start with the PR number and a delimiter: `PR <n>: <short description>` (e.g. `PR 162: Spotify re-auth`). Before a PR exists, use `Issue <n>: <short description>`. No verb prefixes like "Rebase" or "Finish".
- If a worker is asked for something that belongs to a different issue, say so and suggest a separate session rather than widening this one
- Keep responses brief. When blocked on the user (merge approval), say exactly what is needed so it reads clearly from the agent view peek panel or the desktop app's sidebar
