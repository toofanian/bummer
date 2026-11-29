---
name: merge-pr
description: Workflow for merging PRs — check CI first, handle conflicts in worktree, never auto-merge
---

# PR Merge Workflow

When merging a PR, follow this sequence strictly. Never skip steps.

Which base is the PR targeting?

- **`main`** (feature work) or **`rc`** (a `fix/x` during a soak) → Steps 1–4 below. Once the release flow is live, merging to `main` is not a prod deploy; it ships with the next release. Until then (`gh api repos/toofanian/bummer/branches/production` returns 404), `main` still deploys to prod, so treat the merge as a release. After merging a fix into `rc`, make sure it is backported to `main` (PR or cherry-pick) before the next snapshot.
- **`production`** (a ship PR from `rc`) → "Shipping a release" at the end. Never squash it.

## Step 1: Check CI status

Only merge after the user has approved the merge. Then wait for checks:

```bash
gh pr checks <PR_NUMBER> --repo toofanian/bummer --watch --interval 15 --required
```

- If any check is **pending** → keep waiting; don't hand the merge back to the user.
- If any check is **failing** → STOP. Fix it (or report it). Do NOT attempt merge.
- If all checks **pass** → proceed to Step 2.

## Step 2: Attempt merge

```bash
gh pr merge <PR_NUMBER> --squash --repo toofanian/bummer
```

- Always pass `--repo` — `gh pr merge` fails from worktrees without it.
- **Never use `--auto`** — user wants manual review before every merge.
- **Never use `--admin`** — never bypass branch protection.

If the merge fails with "Repository rule violations ... required status checks are expected", the branch is behind `main` (usually because another PR just merged). Update it and go back to Step 1:

```bash
gh pr update-branch <PR_NUMBER> --repo toofanian/bummer
```

## Step 3: Handle merge conflicts (if Step 2 fails)

If merge fails due to conflicts:

1. Switch to the PR's worktree (should already exist via `wt`)
2. From the worktree:
   ```bash
   git fetch origin main && git merge origin/main
   ```
3. Resolve conflicts, commit the merge
4. Push to the PR branch
5. Wait for CI to pass again (go back to Step 1)
6. Then retry Step 2

**Do NOT resolve conflicts on main or in the main repo checkout.**

## Step 4: Clean up

After successful merge:
- Update project board status to Done if applicable
- Remove worktree if user confirms: `wt remove <branch>`

## Shipping a release (`rc` → `production`)

This is the only step that deploys to live users. Full flow and rationale: CLAUDE.md "Release flow". Each numbered step needs the user's go-ahead; one approval to "ship" covers steps 2–5 for that release only.

1. **Snapshot** (code freeze, when the user says a batch is ready to soak):
   ```bash
   git fetch origin
   git push origin origin/main:rc
   ```
   If rejected as non-fast-forward: list `git log origin/main..origin/rc`, confirm each rc-only fix is backported on `main` (backport any that aren't), then `git push --force-with-lease=rc:origin/rc origin origin/main:rc`. Never force without that check.
2. **Open the ship PR** after the user reports the soak on `staging.thedeathofshuffle.com` is good:
   ```bash
   gh pr create --base production --head rc --title "Release vX.Y.Z" --body "<merged PRs since last tag>" --repo toofanian/bummer
   ```
3. **Wait for checks** as in Step 1. Do not run `gh pr update-branch` on a ship PR — it merges `production` into `rc` and breaks the next snapshot.
4. **Merge with a merge commit** — not squash, not rebase. The merge commit is the ship event and the revert target:
   ```bash
   gh pr merge <PR_NUMBER> --merge --repo toofanian/bummer
   ```
5. **Tag** the merge commit:
   ```bash
   git fetch origin
   git tag vX.Y.Z origin/production
   git push origin vX.Y.Z
   ```
6. **Confirm the deploy**: the `Production Smoke Test` workflow runs on the push to `production` and passes once `/health` reports the merge commit's SHA. If it fails, tell the user right away; rollback options are in CLAUDE.md.

Migrations need no step here: they were applied to the shared DB before their PR merged to `main`, and must be backward-compatible with the code on `production` (CLAUDE.md "Database migrations").
