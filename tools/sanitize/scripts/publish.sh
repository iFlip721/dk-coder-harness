#!/usr/bin/env bash
# Publishes a staged, gated tree to the generated branch `sanitize/coder-harness` through a pull request.
# Usage: scripts/publish.sh --out <dir> --report-md <file> --upstream-sha <sha> [--files <list>] [--dry-run]
# Run from a checkout of master whose `origin` is the fork; GH_TOKEN must hold push and pull-request rights.
#
# 1. Fetch origin/master and origin/sanitize/coder-harness.
# 2. Bootstrap (D7): while the branch still shares history with master, make an orphan commit holding only
#    README.md and force-push it with --force-with-lease against the branch's current SHA.
# 3. Build a commit whose tree is exactly the files listed in <dir>.files (written by stage.sh; ignore rules do
#    not apply, <dir>/.git is never read) with the branch tip as its only parent. A temporary index is used, so
#    no checkout or copy is needed. No local branch ref is left behind.
#    The root README*, SAFETY* and LICENSE files are maintained on the branch itself and never come from a PR: the
#    snapshot keeps them exactly as the tip has them (a fresh bootstrap is seeded with the sanitized copies).
# 4. Same tree as the tip: print "No changes" and exit 0.
# 5. Push `sanitize/run-<sha7>`, open a PR into the branch with <file> as its body, merge it with a merge commit
#    and verify the branch now points at the merge.
# Before step 1 the tree is checked against the list (scripts/verify-tree.sh): with <dir>/.git its tracked files must be
# unchanged since gate.sh committed them; an extracted artifact must hold every listed file. Nothing from <dir> is
# executed, and git hooks are disabled for every git command.
# --dry-run performs steps 1, 3 and 4 locally (the bootstrap commit is created but not pushed) and prints the
# network writes it skips; it only reads from the remote.
set -euo pipefail

branch=sanitize/coder-harness
out='' files='' report_md='' upstream_sha='' dry_run=false
while [ "$#" -gt 0 ]; do
  case "$1" in
    --out) out="${2:?--out needs a value}"; shift 2 ;;
    --files) files="${2:?--files needs a value}"; shift 2 ;;
    --report-md) report_md="${2:?--report-md needs a value}"; shift 2 ;;
    --upstream-sha) upstream_sha="${2:?--upstream-sha needs a value}"; shift 2 ;;
    --dry-run) dry_run=true; shift ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done
if [ -z "$out" ] || [ -z "$report_md" ] || [ -z "$upstream_sha" ]; then
  echo "usage: $0 --out <dir> --report-md <file> --upstream-sha <sha> [--dry-run]" >&2
  exit 2
fi
[ -f "$out/package.json" ] || { echo "not a staged tree (no package.json): $out" >&2; exit 2; }
[ -n "$files" ] || files="$out.files"
[ -f "$files" ] || { echo "no staged file list: $files (scripts/stage.sh writes it)" >&2; exit 2; }
files="$(cd "$(dirname "$files")" && pwd -P)/$(basename "$files")"
[ -f "$report_md" ] || { echo "no report: $report_md" >&2; exit 2; }
# D4: the output carries no CI definitions (rule 00 deletes them), and rule 99 removes the sanitizer.
for refused in .github/workflows .gitlab-ci.yml tools/sanitize; do
  if [ -e "$out/$refused" ] || [ -L "$out/$refused" ]; then
    echo "refusing to publish: $out contains $refused" >&2
    exit 2
  fi
done
out="$(cd "$out" && pwd -P)"
"$(dirname "${BASH_SOURCE[0]}")/verify-tree.sh" "$out" "$files"
# No repository hook runs with the push credentials.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null
short="$(printf '%s' "$upstream_sha" | cut -c1-7)"
run_branch="sanitize/run-$short"
git_name="${GIT_AUTHOR_NAME:-github-actions[bot]}"
git_email="${GIT_AUTHOR_EMAIL:-41898283+github-actions[bot]@users.noreply.github.com}"
export GIT_AUTHOR_NAME="$git_name" GIT_AUTHOR_EMAIL="$git_email" GIT_COMMITTER_NAME="$git_name" GIT_COMMITTER_EMAIL="$git_email"
# Snapshots must not depend on the machine's line-ending or ignore configuration.
snap=(-c core.autocrlf=false -c core.safecrlf=false -c core.excludesFile=/dev/null -c core.fileMode=true -c core.symlinks=true)
say() { if [ "$dry_run" = true ]; then echo "[dry-run] $*"; else echo "$*"; fi; }

git_dir="$(git rev-parse --absolute-git-dir)"
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT

# 1. Fetch.
git fetch --quiet origin master
remote_tip=''
if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
  echo "refusing to run in a shallow clone: the bootstrap check needs full history (fetch-depth: 0)" >&2
  exit 1
fi
ls_status=0
git ls-remote --exit-code --heads origin "$branch" >"$scratch/ls" 2>"$scratch/ls.err" || ls_status=$?
if [ "$ls_status" -ne 0 ] && [ "$ls_status" -ne 2 ]; then
  echo "git ls-remote origin $branch failed (exit $ls_status): $(cat "$scratch/ls.err")" >&2
  exit 1
fi
if [ "$ls_status" -eq 0 ]; then
  git fetch --quiet origin "+refs/heads/$branch:refs/remotes/origin/$branch"
  remote_tip="$(git rev-parse "refs/remotes/origin/$branch")"
fi

# 2. Bootstrap.
base="$remote_tip"
bootstrapped=false
shares_history=false
if [ -n "$remote_tip" ]; then
  mb_status=0
  git merge-base origin/master "$remote_tip" >/dev/null 2>"$scratch/mb.err" || mb_status=$?
  case "$mb_status" in
    0) shares_history=true ;;
    1) ;;
    *) echo "git merge-base failed (exit $mb_status): $(cat "$scratch/mb.err")" >&2; exit 1 ;;
  esac
fi
if [ -z "$remote_tip" ] || [ "$shares_history" = true ]; then
  printf '%s\n' 'This branch is generated by tools/sanitize on master. Commit only the root README*, SAFETY* and LICENSE files here; runs never change them.' >"$scratch/README.md"
  blob="$(git hash-object -w "$scratch/README.md")"
  tree="$(printf '100644 blob %s\tREADME.md\n' "$blob" | git mktree)"
  base="$(git commit-tree "$tree" -m 'sanitize: bootstrap generated branch')"
  bootstrapped=true
  if [ -z "$remote_tip" ]; then lease="--force-with-lease=$branch:"; else lease="--force-with-lease=$branch:$remote_tip"; fi
  if [ "$dry_run" = true ]; then
    say "would bootstrap $branch: orphan commit $base (README.md only), then: git push $lease origin $base:refs/heads/$branch"
    say "  current remote tip: ${remote_tip:-<none>}"
  else
    echo "bootstrapping $branch with orphan commit $base"
    git push "$lease" origin "$base:refs/heads/$branch"
  fi
fi

# 3. Snapshot commit with a temporary index.
export GIT_INDEX_FILE="$scratch/index"
(cd "$out" && GIT_DIR="$git_dir" GIT_WORK_TREE="$out" \
  git --literal-pathspecs "${snap[@]}" add -f --pathspec-from-file="$files" --pathspec-file-nul)
# The branch owns its root README*, SAFETY* and LICENSE files: no PR adds, changes or deletes them. The snapshot takes
# them exactly as the tip has them; only a freshly bootstrapped branch is seeded with the sanitized copies.
is_branch_owned() { case "$1" in */*) return 1 ;; README* | SAFETY* | LICENSE) return 0 ;; *) return 1 ;; esac; }
if [ "$bootstrapped" = false ]; then
  while IFS= read -r -d '' path; do
    if is_branch_owned "$path"; then git update-index --force-remove -- "$path"; fi
  done < <(git ls-files -z)
  while IFS=$'\t' read -r -d '' meta path; do
    is_branch_owned "$path" || continue
    read -r entry_mode entry_type entry_blob <<<"$meta"
    [ "$entry_type" = blob ] || continue
    git update-index --add --cacheinfo "$entry_mode,$entry_blob,$path"
    echo "keeping $path from $branch ($entry_blob)"
  done < <(git ls-tree -z "$base")
fi
new_tree="$(git write-tree)"
unset GIT_INDEX_FILE
base_tree="$(git rev-parse "$base^{tree}")"

# 4. No-op.
if [ "$new_tree" = "$base_tree" ]; then
  echo "No changes: the sanitized tree equals the tip of $branch ($base_tree)"
  exit 0
fi
{
  echo "sanitize: upstream $short"
  echo
  echo "Upstream: $upstream_sha"
  echo
  head -n 40 "$report_md"
} >"$scratch/message"
commit="$(git commit-tree "$new_tree" -p "$base" -F "$scratch/message")"
echo "snapshot commit $commit for $run_branch (tree $new_tree, parent $base)"
git diff --shortstat "$base" "$commit" || true

# 5. Push, PR, merge, verify.
# Pull-request calls use the REST API with an explicit repository: fine-grained tokens are refused by the GraphQL
# createPullRequest mutation that `gh pr create` sends, and an implicit repository could resolve to a fork's parent.
repo="${GITHUB_REPOSITORY:-}"
if [ -z "$repo" ]; then
  url="$(git remote get-url origin)"
  repo="${url#*github.com[:/]}"
  repo="${repo%.git}"
fi
if [ "$dry_run" = true ]; then
  say "would push $run_branch ($commit) to origin"
  say "would run: gh api -X POST repos/$repo/pulls (base $branch, head $run_branch, title 'Sanitize upstream $short', body $report_md)"
  say "would run: gh api -X PUT repos/$repo/pulls/<pr>/merge (merge_method merge), then delete $run_branch"
  say "would verify: git ls-remote origin $branch equals the PR merge commit"
  exit 0
fi
case "$repo" in */*) ;; *) echo "cannot determine the GitHub repository (set GITHUB_REPOSITORY=owner/name)" >&2; exit 2 ;; esac
owner="${repo%%/*}"
stale="$(git ls-remote origin "refs/heads/$run_branch" | cut -f1)"
if [ -n "$stale" ]; then
  git push "--force-with-lease=$run_branch:$stale" origin "$commit:refs/heads/$run_branch"
else
  git push origin "$commit:refs/heads/$run_branch"
fi
open_pr() { gh api "repos/$repo/pulls?state=open&base=$branch&head=$owner:$run_branch" --jq '.[0].number // empty'; }
pr="$(open_pr)"
if [ -z "$pr" ]; then
  if ! gh api -X POST "repos/$repo/pulls" -f "base=$branch" -f "head=$run_branch" -f "title=Sanitize upstream $short" \
    -F "body=@$report_md" --include >"$scratch/pr-create" 2>&1; then
    echo "pull request create failed:" >&2
    cat "$scratch/pr-create" >&2
    exit 1
  fi
  pr="$(open_pr)"
fi
[ -n "$pr" ] || { echo "no open pull request from $run_branch into $branch after create" >&2; exit 1; }
# GitHub computes mergeability asynchronously after create.
mergeable=''
for _ in 1 2 3 4 5 6 7 8 9 10; do
  mergeable="$(gh api "repos/$repo/pulls/$pr" --jq .mergeable)"
  [ "$mergeable" = true ] && break
  sleep 3
done
[ "$mergeable" = true ] || { echo "PR #$pr is not mergeable (mergeable: $mergeable)" >&2; exit 1; }
merge="$(gh api -X PUT "repos/$repo/pulls/$pr/merge" -f merge_method=merge --jq .sha)"
git push origin --delete "$run_branch"
head_sha="$(git ls-remote origin "refs/heads/$branch" | cut -f1)"
if [ -z "$merge" ] || [ "$merge" != "$head_sha" ]; then
  echo "verification failed: PR #$pr merge commit '$merge' != origin/$branch '$head_sha'" >&2
  exit 1
fi
echo "published: $branch is at $merge (PR #$pr)"
