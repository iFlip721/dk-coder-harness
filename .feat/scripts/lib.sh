# shellcheck shell=bash
# Shared settings and helpers for the feature-promotion scripts. Sourced, never executed.
# The strategy these scripts implement is described in .feat/SPEC.md.

# shellcheck disable=SC2034 # The scripts that source this file read these settings.
BUILD_BRANCH=build/coder-harness
FEAT_BRANCH=feat/coder-harness
SANITIZE_BRANCH=sanitize/coder-harness

# Directories copied from feat/coder-harness onto build/coder-harness by a promotion.
PROMOTED_PATHS=(dk-ext)
# Paths that exist only on feat/coder-harness and are never copied to build/coder-harness.
FEAT_ONLY_PATHS=(.feat .github/workflows/promote-feature.yml)

# Trailers written into each promotion commit, and read back for the drift check.
TRAILER_FROM=Promoted-From
# A feat commit carrying this trailer (value `true`) may overwrite hand edits found on build/coder-harness.
TRAILER_OVERWRITE=Promote-Overwrite-Build

# A fixed identity makes a promotion commit reproducible: the same build and feat commits give the same commit id.
export GIT_AUTHOR_NAME="github-actions[bot]"
export GIT_AUTHOR_EMAIL="41898283+github-actions[bot]@users.noreply.github.com"
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME"
export GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"

die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

# Resolves a ref to a full commit id, or fails naming the ref.
resolve_commit() {
  git rev-parse --verify --quiet "$1^{commit}" || die "cannot resolve '$1' to a commit"
}

# Prints the tree id of <path> in <commit>, or nothing when the path is absent.
path_tree() {
  git rev-parse --verify --quiet "$1:$2" 2>/dev/null || true
}

# Succeeds when <path> equals one of the owned prefixes or lies under one.
is_under() {
  local path="$1"
  shift
  local prefix
  for prefix in "$@"; do
    if [ "$path" = "$prefix" ] || [ "${path#"$prefix"/}" != "$path" ]; then
      return 0
    fi
  done
  return 1
}
