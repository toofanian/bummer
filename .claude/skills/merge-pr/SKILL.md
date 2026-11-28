---
name: merge-pr
description: Workflow for merging PRs — check CI first, handle conflicts in worktree, never auto-merge
---

# PR Merge Workflow

When merging a PR, follow this sequence strictly. Never skip steps.

## Step 1: Check CI status

```bash
gh pr checks <PR_NUMBER>
```

- If any check is **pending** or **failing** → STOP. Tell user checks aren't ready. Do NOT attempt merge.
- If all checks **pass** → proceed to Step 2.

## Step 2: Attempt merge

```bash
gh pr merge <PR_NUMBER> --merge
```

- **Never use `--auto`** — user wants manual review before every merge.
- **Never use `--admin`** — never bypass branch protection.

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
