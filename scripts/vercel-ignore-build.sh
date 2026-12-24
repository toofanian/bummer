#!/usr/bin/env bash
# Vercel "Ignored Build Step" (vercel.json `ignoreCommand`), issue #259.
#
# Exit 0 = skip this build, exit 1 = build.
#
# We're on the Vercel Hobby plan: 100 deployments a day and limited function
# storage, and every preview stores its own copy of the Python function. So a
# preview is skipped when the commits since the branch's last deployment only
# touch files that never reach the deployment (tests, docs, CI config, Claude
# skills, Supabase migrations, editor and lint config).
#
# Rules:
#   - `production` and `rc` (beta) always build, as does VERCEL_ENV=production.
#   - `main` never builds: merged work is checked on beta (rc), so a main
#     deploy would only spend one of the day's 100 deployments.
#   - Other branches only build once their PR is ready for
#     review (#305): no open PR, or a draft PR, skips. Marking a PR ready
#     starts its preview through .github/workflows/preview-on-ready.yml.
#     The lookup uses the public GitHub API; set GITHUB_TOKEN in Vercel to
#     lift the anonymous rate limit (optional).
#   - Fail open: anything unexpected (no git, unknown base commit, a fetch
#     that fails, an empty diff, a bug in this script) builds.
#
# To force a build of a skipped commit: redeploy it from the Vercel dashboard
# (the diff is then empty, which builds; a draft PR still skips), or push a
# change to a deployed file.

build() {
  echo "vercel-ignore-build: building ($1)"
  exit 1
}

skip() {
  echo "vercel-ignore-build: skipping ($1)"
  exit 0
}

# Any command failing unexpectedly ends in a build, never a skip.
trap 'build "script error on line $LINENO"' ERR
set -E -o pipefail

# Paths (from the repo root) that never affect the deployed app. Keep this in
# step with .vercelignore and the function's excludeFiles in vercel.json.
NOT_DEPLOYED='^(docs|\.claude|\.github|\.vscode|supabase|backend/tests|backend/scripts|frontend/e2e|frontend/src/test|frontend/scripts)/'
NOT_DEPLOYED+='|\.md$'
NOT_DEPLOYED+='|^frontend/.*\.(test|spec)\.(js|jsx|mjs|cjs|ts|tsx)$'
NOT_DEPLOYED+='|^(backend/requirements\.txt|backend/pyproject\.toml|backend/\.env\.example|frontend/eslint\.config\.js|vitest\.config\.js|Makefile|\.gitignore|\.worktreeinclude|\.mcp\.json)$'

branch="${VERCEL_GIT_COMMIT_REF:-}"

if [ "${VERCEL_ENV:-}" = "production" ]; then
  build "production deployment"
fi
case "$branch" in
  production | rc) build "$branch branch always builds" ;;
  main) skip "main is not deployed; ship to beta (rc) to see it" ;;
  "") build "unknown branch" ;;
esac

# Feature branches: only preview a PR that is ready for review (#305).
owner="${VERCEL_GIT_REPO_OWNER:-toofanian}"
repo="${VERCEL_GIT_REPO_SLUG:-bummer}"
url="https://api.github.com/repos/${owner}/${repo}/pulls?head=${owner}:${branch}&state=open"
auth=()
if [ -n "${GITHUB_TOKEN:-}" ]; then
  auth=(-H "Authorization: Bearer ${GITHUB_TOKEN}")
fi
prs="$(curl -fsS --max-time 10 -H "Accept: application/vnd.github+json" "${auth[@]}" "$url")" \
  || build "PR lookup for $branch failed"
compact="$(printf '%s' "$prs" | tr -d ' \n\r\t')"
if [ "$compact" = "[]" ]; then
  skip "no open PR for $branch yet"
elif printf '%s' "$compact" | grep -q '"draft":false'; then
  echo "vercel-ignore-build: PR for $branch is ready for review"
elif printf '%s' "$compact" | grep -q '"draft":true'; then
  skip "PR for $branch is a draft; mark it ready for review to build"
else
  build "unexpected PR lookup response for $branch"
fi

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || build "not a git checkout"

# Base: the commit of this branch's last successful deployment. Skipped
# builds don't move it, so changes accumulate until one needs a build.
base="${VERCEL_GIT_PREVIOUS_SHA:-}"
if [ -n "$base" ]; then
  if ! git cat-file -e "${base}^{commit}" 2>/dev/null; then
    # Vercel clones shallowly; try to fetch the base commit.
    git fetch --quiet --depth=50 origin "$base" 2>/dev/null || build "last deployed commit $base not available"
    git cat-file -e "${base}^{commit}" 2>/dev/null || build "last deployed commit $base not available"
  fi
else
  # First deployment of this branch: compare with where it left main.
  git fetch --quiet --depth=100 origin main 2>/dev/null || build "first deploy of $branch, can't fetch main"
  base="$(git merge-base HEAD FETCH_HEAD 2>/dev/null)" || build "first deploy of $branch, no merge base with main"
  [ -n "$base" ] || build "first deploy of $branch, no merge base with main"
fi

changed="$(git diff --name-only --no-renames "$base" HEAD)" || build "git diff failed"
[ -n "$changed" ] || build "no changes since $base (manual redeploy)"

deployed="$(printf '%s\n' "$changed" | grep -Ev "$NOT_DEPLOYED" || true)"
if [ -n "$deployed" ]; then
  echo "vercel-ignore-build: deployed files changed since ${base:0:12}:"
  printf '%s\n' "$deployed" | head -20 | sed 's/^/  /'
  build "app files changed"
fi

echo "vercel-ignore-build: only non-deployed files changed since ${base:0:12}:"
printf '%s\n' "$changed" | head -20 | sed 's/^/  /'
skip "nothing deployed changed"
