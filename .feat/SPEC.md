# Feature development for `build/coder-harness`

This document exists only on `feat/coder-harness`. It defines how fork-only features are developed on `feat/coder-harness` and promoted to `build/coder-harness` without ever conflicting with the merges from `sanitize/coder-harness`. The scripts in [`scripts/`](scripts/) and the workflow [`.github/workflows/promote-feature.yml`](../.github/workflows/promote-feature.yml) implement it; when this document and the scripts disagree, fix whichever is wrong in the same commit.

## Goals

- G1. A merge of `sanitize/coder-harness` into `build/coder-harness` never conflicts because of feature work.
- G2. Feature code reaches `build/coder-harness` only through the promotion workflow, and only after its checks pass on the exact tree that lands.
- G3. This document, the promotion scripts and the workflow stay on `feat/coder-harness`; no promotion copies them to `build/coder-harness`.
- G4. A sanitize run never adds, changes or deletes feature files, and a promotion never changes an upstream-owned file.

## Branch model

| Branch | Written by | Contents |
| --- | --- | --- |
| `master` | the upstream sync workflow | Upstream mirror plus the fork's automation (`sanitize.yml`) |
| `sanitize/coder-harness` | the sanitize workflow only | A full sanitized snapshot of upstream; each run replaces the whole tree |
| `build/coder-harness` | sanitize merges (pull requests) and the promotion workflow | The sanitized product plus the promoted `dk-ext/` |
| `feat/coder-harness` | the owner | `build/coder-harness` plus `dk-ext/` (the feature source) and the feat-only files |
| `feat/coder-harness-<topic>` | the owner | Work in progress; merged into `feat/coder-harness` through a pull request |
| `promote/run-<feat-sha>` | the promotion workflow | One promotion commit; deleted after it lands |

Merges flow in two directions only: `sanitize/coder-harness` into `build/coder-harness`, and `build/coder-harness` into `feat/coder-harness` (through [`sync-from-build.sh`](scripts/sync-from-build.sh)). Nothing is ever merged into `sanitize/coder-harness` or `master` from these branches, and `feat/coder-harness` is never merged into `build/coder-harness` with `git merge`.

## Path ownership

Every path in the repository has exactly one owner.

| Paths | Owner | Exists on |
| --- | --- | --- |
| `dk-ext/` | `feat/coder-harness` | `feat/coder-harness`; `build/coder-harness` holds a copy written by promotions |
| `.feat/`, `.github/workflows/promote-feature.yml` | `feat/coder-harness` | `feat/coder-harness` only |
| Everything else | upstream, through `sanitize/coder-harness` | every branch |

The settings `PROMOTED_PATHS` and `FEAT_ONLY_PATHS` in [`lib.sh`](scripts/lib.sh) list the owned paths. Adding a promoted directory means adding it there and to the table above.

Rules for feature work:

- Change only owned paths. An edit to an upstream-owned file, however small, can conflict with the next sanitize merge; the lockfile `pnpm-lock.yaml` changes on almost every run.
- Keep `dk-ext/` out of the root pnpm workspace. The root `pnpm-workspace.yaml` includes `packages/*/*`, `apps/*` and `vendor/*`, so a feature package there would add entries to the root `pnpm-lock.yaml`. `dk-ext/` has its own `package.json`, `pnpm-workspace.yaml` and `pnpm-lock.yaml`.
- Never edit `dk-ext/` on `build/coder-harness`. The next promotion refuses to run until the edit is ported to `feat/coder-harness` (see [Recovery](#recovery)).
- Choose owned names that upstream cannot produce. The sanitizer renames upstream's `deepseek-harness` names to `coder-harness`, so a fork path containing `coder-harness` could collide with a renamed upstream path. The `dk-` prefix and the `.feat` directory avoid both names.

## Why a promotion copies files instead of merging

A promotion writes one commit on top of `build/coder-harness` whose tree is the build tree with `dk-ext/` replaced by the `feat/coder-harness` version. It does not merge `feat/coder-harness`, for three reasons:

1. A merge would carry `.feat/` and the workflow to `build/coder-harness` (G3). Deleting them on build after the merge does not help: the next `build` → `feat` sync would see the deletion as a change on build and delete them from `feat/coder-harness` too, without a conflict.
2. The copy makes `build/coder-harness`'s `dk-ext/` a pure function of one feat commit. The drift check depends on this: it compares build's `dk-ext/` with the commit named in the last promotion's `Promoted-From` trailer.
3. It follows the sanitize workflow, whose snapshots also replace a tree instead of merging history.

Build history therefore holds one promotion commit per promoted feat commit, and each one names its source in the `Promoted-From: <feat-sha>` trailer. `git log` on `feat/coder-harness` holds the individual feature commits.

Because `build/coder-harness` holds older copies of `dk-ext/`, a plain `git merge` of build into feat reports add/add or content conflicts in `dk-ext/`. [`sync-from-build.sh`](scripts/sync-from-build.sh) resolves them by resetting every owned path to the pre-merge feat version, since feat is the only source of those paths.

## Developing a feature

1. Sync first: on `feat/coder-harness`, run `.feat/scripts/sync-from-build.sh`. It fetches `origin/build/coder-harness`, merges it, keeps feat's owned paths and commits the merge. It stops if an upstream-owned file conflicts, which means feat changed one.
2. Branch: `git switch -c feat/coder-harness-<topic>`.
3. Work under `dk-ext/` only. The feature is a Cordis plugin loaded at startup, so no upstream file has to register it:
   - with an overlay: `pnpm cdh web --patch <overlay.yml>`, where the overlay inserts `- id: <id>` with `name: '<absolute path>/dk-ext/src/<plugin>.ts'` (see `docs/user/develop/basic/index.md`); the loader requires an absolute module path, so generate the overlay from a script inside `dk-ext/` that knows its own location;
   - or into a profile: `pnpm cdh plugin --profile web add <package>` installs into `$DSH_HOME/profiles/web`, outside the repository.
4. If `dk-ext/` has code, give it a `package.json` that declares `packageManager` (for example `pnpm@11.28.5`), `engines.node` and a `check` script, plus its own `pnpm-workspace.yaml` and a committed `pnpm-lock.yaml`. The workflow runs `pnpm install --frozen-lockfile` and `pnpm run check` inside the promoted `dk-ext/`, whose parent directory is the build tree; a `check` script that needs the harness itself installs the root workspace with `pnpm --dir .. install --frozen-lockfile`.
5. Open a pull request into `feat/coder-harness`. The workflow runs the check job on the merge result and does not publish.
6. Merge the pull request. The push to `feat/coder-harness` runs the check job and then the publish job, which lands the promotion on `build/coder-harness`.

To push to `feat/coder-harness` without promoting, put `[skip ci]` in the head commit message; GitHub then starts no workflow for that push. To stop publishing for every push, set the repository variable `PROMOTE_PAUSED` to `true`; checks still run.

## The promotion workflow

Triggers: a push to `feat/coder-harness` (check and publish), a pull request into `feat/coder-harness` (check only), and `workflow_dispatch` with a `publish` input. GitHub offers manual runs only for workflows it lists for the repository; when the Actions page shows no run button for this workflow, push to `feat/coder-harness` or re-run an earlier run instead.

### Check job

Runs with a read-only token and no stored credentials, because it executes the feature's install and check scripts.

1. Checks out the feat commit (on a pull request, the merge of the pull request into feat) with all branches.
2. Runs [`test.sh`](scripts/test.sh), which exercises the promotion scripts in a scratch repository.
3. Runs [`check-scope.sh`](scripts/check-scope.sh): fails if feat changed a path outside the owned paths since its merge base with build, if `sanitize/coder-harness` contains an owned path, or if `build/coder-harness` contains a feat-only path.
4. Runs [`project.sh`](scripts/project.sh): fails on drift; otherwise writes the promotion commit as a Git object and outputs its id, or outputs nothing when build already matches. [`report.sh`](scripts/report.sh) writes the job summary.
5. Checks out the promotion commit in a separate worktree and, when `dk-ext/package.json` exists, runs the feature checks there. The checks therefore run on the tree that lands, including every upstream change already on build.

### Publish job

Runs only for a push to `feat/coder-harness` or a manual run with `publish` on, only when the check job produced a promotion commit, and only while `PROMOTE_PAUSED` is not `true`. It holds `SYNC_TOKEN` and runs only [`publish.sh`](scripts/publish.sh) from the checked feat commit; it executes no feature code.

1. Recomputes the promotion commit and requires the id the check job tested. The commit id is reproducible because the author, committer and dates are fixed by the inputs.
2. Exits without changes when `feat/coder-harness` has moved past the checked commit; the run for the newer commit promotes it.
3. Fails when `build/coder-harness` moved since the check, so an unchecked tree never lands.
4. Pushes `promote/run-<feat-sha>` and opens a pull request into `build/coder-harness` with the report, or updates the open one.
5. Fast-forwards `build/coder-harness` to the promotion commit with a plain push. The remote rejects the push if build moved after step 3, so the check-to-land window has no race.
6. Waits for GitHub to mark the pull request merged, then deletes the run branch.

`SYNC_TOKEN` is the fine-grained token the sanitize workflow already uses. This workflow needs Contents (read and write) and Pull requests (read and write) on this repository. `build/coder-harness` must allow direct pushes from that token; if branch protection is added later, exempt the token or replace step 5 with a merge through the pull request API.

## Invariants and where they are enforced

| Invariant | Enforced by |
| --- | --- |
| feat changes only owned paths | `check-scope.sh`, on every pull request and push |
| upstream does not use an owned path | `check-scope.sh` against `origin/sanitize/coder-harness` |
| feat-only paths never reach build | `project.sh` copies only `PROMOTED_PATHS`; `check-scope.sh` fails if build holds a feat-only path |
| build's `dk-ext/` is never edited by hand without notice | the drift check in `project.sh` |
| the tree that lands is the tree that was checked | the reproducible commit id, the remote-tip checks and the fast-forward push in `publish.sh` |
| the scripts behave as this document says | `test.sh`, run first in every check job |

## Recovery

| Failure | Cause | Recovery |
| --- | --- | --- |
| `feat changed N path(s) owned by upstream` | A commit on feat edited an upstream-owned file | Revert that edit on feat, or move the behavior under `dk-ext/` |
| `now contains paths this fork owns` | Upstream started using an owned name | Rename the owned directory on feat and update `PROMOTED_PATHS`, the overlay and this document; then remove the old directory from build in one hand-made commit |
| `contains feat-only paths` | A feat-only file reached build | Delete it from `build/coder-harness` in a direct commit |
| `differs from the last promotion` | Someone edited `dk-ext/` on build | Port the edit to feat, then commit on feat with the trailer `Promote-Overwrite-Build: true` (for example `git commit --allow-empty -m "Accept build edits" -m "Promote-Overwrite-Build: true"`) |
| `moved since the checks ran` or a rejected fast-forward | A sanitize merge landed during the run | Re-run the workflow; the check job then tests against the new build |
| `sync-from-build.sh` stops on a conflict | feat changed an upstream-owned file | Resolve in favor of build, commit, and remove the edit from feat |
| The pull request stays open after build moved | GitHub did not detect the merge within 60 s | Close the pull request and delete `promote/run-<feat-sha>` by hand |

## Running the scripts locally

All scripts run from anywhere inside the repository and take refs as arguments.

```sh
.feat/scripts/test.sh                                         # scenario tests in a scratch repository
.feat/scripts/sync-from-build.sh                              # merge origin/build/coder-harness into feat
.feat/scripts/check-scope.sh origin/build/coder-harness HEAD origin/sanitize/coder-harness
.feat/scripts/project.sh origin/build/coder-harness HEAD     # prints the promotion commit id, writes no refs
.feat/scripts/report.sh origin/build/coder-harness HEAD "$(.feat/scripts/project.sh origin/build/coder-harness HEAD)"
```

`publish.sh` needs `GH_TOKEN` and `GITHUB_REPOSITORY`; `--dry-run` runs its checks and prints the report without pushing.
