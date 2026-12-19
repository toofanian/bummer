# Bummer

An album-first app for your music library. What it does and how to start: **[thedeathofshuffle.com](https://thedeathofshuffle.com)**.

This README is about how Bummer is built and shipped.

## Stack

- **Frontend**: React + Vite (`frontend/`)
- **Backend**: FastAPI on Python 3.12 (`backend/`), served as a Vercel function through `api/index.py`
- **Database and auth**: Supabase (Postgres). It stores only what users add (tags, rotation, plays); the streaming service stays the source of truth for the library
- **Hosting**: one Vercel project for both, in `pdx1` next to the database

## Branches and environments

| Branch | What it is | Deploys to |
|--------|------------|------------|
| `main` | Integration. Every feature lands here first | Nothing |
| `rc` | **Beta**. A snapshot of `main` being soaked | [staging.thedeathofshuffle.com](https://staging.thedeathofshuffle.com) |
| `production` | Live | [thedeathofshuffle.com](https://thedeathofshuffle.com) |
| PR branches | One per issue | A Vercel preview, once the PR is ready for review |

All environments share one database.

## How a change ships

1. **Issue.** Every change starts as a GitHub issue. Bugs get the `bug` label.
2. **Draft PR.** A branch per issue and a draft PR into `main`, opened before the code is written. Work is test-first (red, then green).
3. **CI.** Runs on every push to a PR (see below). It must be green before review.
4. **Ready for review.** Marking the PR ready builds its Vercel preview, and the link is written into the PR description. Drafts get no preview.
5. **Merge to `main`.** Squash merge, after review. `main` is protected and never deploys.
6. **Ship to beta.** A batch of `main` is pushed to `rc` and soaked on phone and desktop with real sign-in.
7. **Fix on beta.** Bugs found while soaking are fixed with PRs into `rc`, then backported to `main` before the next snapshot.
8. **Release.** A PR from `rc` into `production`, merged with a merge commit (the ship event and the revert target), then tagged `vX.Y.Z`. A smoke test polls production's `/health` until it reports the new commit.

Features go to `main` and reach users through beta. Beta and production otherwise take only bug fixes.

Rollback: Vercel's Instant Rollback for speed, then `git revert -m 1 <merge commit>` in a PR into `production`.

## CI checks

Every PR into `main`, `rc` or `production` runs:

| Check | What it covers |
|-------|----------------|
| Lint (ruff) | Backend lint and formatting |
| Backend Tests (pytest) | Backend unit and API tests |
| Lint (eslint) | Frontend lint |
| Frontend Tests (vitest) | Components and app flows |
| E2E (Playwright, demo mode) | The built app, end to end, against seeded demo data |
| RLS policies | Row-level security in a throwaway local Postgres: one user can't touch another's data |
| Vercel function bundle | The backend function stays under size and imports with runtime deps only |

## Previews and demo mode

- A preview opens into a **demo account** with seeded data. Nothing reaches the backend, the database or your streaming service, and changes stay in the browser until you hit Reset. Add `?demo=off` to the URL for real sign-in.
- Demo code is only in preview builds, never in beta or production.
- Vercel's free tier allows 100 deploys a day, so builds are rationed: drafts and `main` don't build, and pushes that only touch tests, docs or CI config are skipped (`scripts/vercel-ignore-build.sh`).

## Database migrations

- SQL files in `supabase/migrations/`, applied by hand with `supabase db push` before the PR that needs them merges.
- Since every environment shares the database, a migration must work with the code already in production: add tables and columns, don't drop or rename in the same release.

## Running locally

```sh
make dev     # backend on :8000, frontend on :5173
make test    # pytest + vitest
make lint
```

Real sign-in needs `backend/.env` and `frontend/.env` (see `.env.example`). Without them, run the demo:

```sh
VITE_DEMO_MODE=true npm --prefix frontend run dev
```

More detail for contributors and agents is in [CLAUDE.md](CLAUDE.md). What's next is in [ROADMAP.md](ROADMAP.md), work items in [BACKLOG.md](BACKLOG.md), specs in `docs/specs/`.

## Feedback

- **Found a bug?** [File an issue](https://github.com/toofanian/bummer/issues/new?template=bug.yml)
- **Have an idea?** [Start a discussion](https://github.com/toofanian/bummer/discussions/categories/ideas)
- **Backlog:** [Project board](https://github.com/users/toofanian/projects/3)
