# Coder-Harness sanitizer: design

Date: 2026-12-15. Status: draft for approval (builder check done).

## Intent

`iFlip721/dk-coder-harness` is a fork of `deepseek-ai/deepseek-harness`. The owner wants a derived product, **Coder-Harness**, that:

1. carries no DeepSeek branding or DeepSeek-specific functionality, and
2. sends no telemetry, analytics, tracking, update checks, remote-config requests or session-log uploads to any vendor endpoint.

3. is a **Web-only product, hosted in a Docker container**: the browser client served by `cdh web` (upstream's `dsh web`).

It must stay current with upstream automatically. Hand-maintaining about 90,000 name references and the removal of entire subsystems is not feasible, so the transformation is code: a deterministic, extensible TypeScript sanitizer that a GitHub Actions workflow runs against each upstream sync.

## Goals

- G1. Every run turns the current `master` (an exact upstream mirror) into a sanitized tree and lands it on `sanitize/coder-harness` through a pull request that the workflow merges itself.
- G2. All phone-home paths in the [removal inventory](#removal-inventory) are deleted, together with every piece of code that exists only to serve them or that depends on them.
- G3. The DeepSeek model provider, DeepSeek account, and every DeepSeek-specific feature (web search, speech, chat import, request extensions) are deleted.
- G4. Every remaining `DeepSeek` / `Deep Seek` / `deepseek` reference is renamed to Coder-Harness forms (see [rename map](#rename-map)), in file contents and in file paths. The exceptions are the explicit [allowlist](#allowlist) entries.
- G5. The sanitized tree installs, typechecks and builds. The workflow does not merge if any of these fail.
- G6. New removals or renames are added by writing a rule file, without touching the runner.
- G7. The sanitized tree contains a `Dockerfile` (plus `.dockerignore` and an example `compose.yaml`) that builds a runnable Web image. The workflow builds that image and smoke-tests it before merging.

## Non-goals

- Making upstream's unit, e2e or snapshot test suites pass. They are DeepSeek-dependent and are deleted or left red; repairing them is separate work.
- Supplying a default model. Coder-Harness ships "bring your own provider": `llm-pi-ai` stays mounted and dormant until the user configures a provider in settings.
- Any feature work. That happens on `build/coder-harness`, which this workflow never touches.
- Publishing packages to npm or producing release artifacts. Pushing the Docker image to a registry is also out of scope (D9).
- The interactive CLI/TUI, ACP, SDK and Python surfaces as products. `apps/cli` stays only because it hosts `cdh web`.
- Renaming the `DSH_*` environment variables, the `.dsh/` directories, or the `dsh-` package-name prefix. They abbreviate the old name but do not contain it. (The `dsh` command itself is renamed: D10.)

## Anti-goals (failure even if it "works")

- Any remaining request to a `deepseek.com`, `deepseeksvc.com` or other vendor collector or config endpoint, from any shipped code path.
- Silent partial sanitization: a run that leaves an unexpected `deepseek` match, or whose rule matched nothing, must fail. It must not merge.
- Removing or altering the MIT copyright line in `LICENSE`.
- The sanitizer itself, or upstream's workflows, appearing in the sanitized tree.
- Commits on `master` other than the fork's own tooling (they break the daily sync rebase).

## Constraints

- `master` is rebased onto upstream daily by `.github/workflows/sync-upstream.yml`. Fork-only commits on `master` (this tooling and the two workflows) must never conflict with upstream; they stay in `tools/sanitize/` and `.github/workflows/{sync-upstream,sanitize}.yml`, paths upstream does not use.
- The `LICENSE` copyright notice must be kept (MIT condition).
- External npm packages published under `@deepseek-ai/` that are not in this repository (`@deepseek-ai/libreoffice-kit*`, consumed by `skill-office`) cannot be renamed without republishing them.
- Node `^24.22.3 || >=26.13.1`, pnpm 11.28.5 (from `package.json`).
- The repo's pnpm workspace globs do not include `tools/`. The sanitizer's own install must run with `--ignore-workspace`.

## Branch model

| Branch | Owner | Contents |
|---|---|---|
| `master` | sync workflow | Upstream mirror plus fork tooling: `tools/sanitize/`, `sync-upstream.yml`, `sanitize.yml` |
| `sanitize/coder-harness` | sanitize workflow only | Latest sanitized snapshot; nothing else commits here |
| `build/coder-harness` | the owner | New development; out of scope |

## Approaches

| | Approach | Trade-off | Outcome |
|---|---|---|---|
| A | TypeScript rules engine in `tools/sanitize/`; rule files per concern; structured YAML/JSON edits via parsers; TypeScript code edits via AST | Same language and tooling as the repo; parsers make structural edits robust | **Chosen by the owner** |
| B | The same engine in Python | Slightly terser; a second language, and the repo's YAML/JSON tooling is not reused | Not chosen |
| C | A maintained patch series applied over `master` | Breaks on nearly every upstream commit at this volume | Rejected |

## Decisions

Owner's decisions:

- D1. Approach A, TypeScript.
- D2. The DeepSeek model provider is removed from the project entirely.
- D3. Sanitized output lands on `sanitize/coder-harness`; `build/coder-harness` is out of scope.
- D4. The sanitized tree contains no `.github/workflows/` files.
- D5. Telemetry, analytics, auto-update, mandatory-update check and session-log upload are removed along with all code that depends on them.
- D6. The product is the Web version only, hosted in a Docker container. This settles C1: the Desktop app is deleted.
- D7. `sanitize/coder-harness` restarts with fresh history: no upstream commits are reachable from it.
- D8. `sanitize/coder-harness` has no branch protection; the workflow's gates are the only check before merge.
- D9. The Docker image is built and smoke-tested but not pushed to a registry.
- D10. The `dsh` command is renamed to `cdh`.

Builder's calls, made by Claude and open to correction:

- C1. The Desktop app (`apps/desktop`, `apps/desktop-host`, `apps/desktop-publisher`) is deleted. Its welcome flow, sign-in, account notifications, analytics relay, auto-update and mandatory-update policy are all DeepSeek-dependent (D5). Coder-Harness ships the CLI and the Web app.
- C2. The npm scope `@deepseek-ai/` is renamed to `@coder-harness/`; package names keep their `dsh-` prefix (`@coder-harness/dsh-agent-loop`).
- C3. D10 covers commands only: the executable names and every place a command is invoked or shown to the user. `DSH_*`, `.dsh/` and the `dsh-` package prefix stay (see non-goals).
- C4. Bring your own provider; no default model.
- C5. Each run builds a whole snapshot rather than merging incrementally (see [workflow](#workflow)).
- C6. Upstream test suites that cannot run without DeepSeek are deleted rather than left failing, so the tree has no dead tests. The workflow gate is install + typecheck + build (G5) + Docker image build and smoke test (G7).
- C7. Separate deliverables the Web image does not need are deleted: `python/` (Python SDK and runtime), `website/` (docs site), `apps/plugin-market-generator`, and the Python and exe CI material. Anything the Web build needs, directly or through workspace dependencies, stays, including `native/` if the sandbox needs it. Less surface means fewer renames and fewer upstream breakages.
- C8. The container runs `cdh web --port 3080` with the existing token authentication, and `--trusted-host` values come from an environment variable. No code changes; configuration only. The product refuses wildcard listen addresses (`0.0.0.0`, `::`) at startup, so the container binds its own interface address (the first `hostname -i` address, overridable through `CODER_HARNESS_HOST`); Docker port publishing forwards to that address.

## Removal inventory

This is the acceptance list for G2, from a full scan of `packages/`, `apps/`, `python/`, `native/`, `vendor/` and `website/` source on 2026-12-15. "Vendor endpoint" means a destination operated by DeepSeek (`*.deepseek.com`, `*.deepseeksvc.com`) or any collector, config or update service the user did not ask to contact.

| # | What | Data | Destination | Rule |
|---|---|---|---|---|
| 1 | `session-telemetry-otel`, `session-telemetry`, `otel` | Session-log prefix and anonymous id, on feedback | `dsh-otel-collector.deepseeksvc.com` | 10 |
| 2 | `product-telemetry-otel`, `product-analytics` + 11 client callers | UI events, device/user id, hardware snapshot | same collector | 10, 50 |
| 3 | `remote-config` | Polls every 20 min with anonymous id and account hash | `harness.deepseek.com` | 10 |
| 4 | `anonymous-user-id` | Persistent UUID used by 1, 3, `command-feedback`, `llm-deepseek` | (identifier) | 10, 50 |
| 5 | Desktop auto-update (`update-coordinator.ts`, `updates/`) | Version, platform, device UUID every 10 min | `download.deepseek.com` | 20 |
| 6 | Desktop mandatory-update policy | Account headers every 10 min | DeepSeek origin | 20 |
| 7 | `session-log-deepseek` | Session-log suffix in every model request | `api.deepseek.com` | 10 |
| 8 | `host-environment` | OS, CPU, RAM snapshot feeding 1, 2, 7 | (feeds above) | 10 |
| 9 | `plugin-package-inventory-deepseek` | Installed plugin list in model requests | `api.deepseek.com` | 30 |
| 10 | DeepSeek account, auth, provider, speech, web search, chat import | Account and service traffic | `*.deepseek.com` | 30, 40 |

Kept, because the request is user-initiated or carries no identity: message feedback (stored locally only; with #1 gone it is never uploaded), the plugin manager's npm-registry reachability ping and default registries, plugin-market index fetches, web fetch, MCP, browser-use, `llm-pi-ai` calls to providers the user configured. `web-fetch-http`'s User-Agent URL is renamed to the fork's URL by rule 78.

## Sanitizer architecture

```
tools/sanitize/
  DESIGN.md
  package.json            # private; deps: yaml, jsonc-parser (or similar), ts-morph, fast-glob, picomatch, tsx
  tsconfig.json
  src/
    cli.ts                # sanitize --root <dir> [--dry-run] [--report <file>]
    runner.ts             # loads rules, orders phases, applies, collects report
    context.ts            # RepoContext: file index, read/write/delete/move, git-tracked file list
    rule.ts               # Rule interface + helpers
    audit.ts              # final residual scan against the allowlist
    report.ts             # JSON + Markdown run report
  rules/
    00-workflows.ts
    10-remove-telemetry.ts
    20-remove-desktop.ts
    30-remove-deepseek-provider.ts
    40-remove-deepseek-features.ts
    50-detach-consumers.ts
    60-remove-dead-tests-docs.ts
    80-rename-paths.ts
    85-rename-contents.ts
    86-rename-display-brand.ts
    70-scope-web-only.ts
    75-docker-overlay.ts
    90-lockfile.ts
    99-self-removal.ts
    allowlist.ts
  overlay/                # fork-owned files copied into the sanitized tree
    Dockerfile
    .dockerignore
    compose.yaml
    docker/entrypoint.sh
  tests/                  # vitest: per-rule-type unit tests on fixture trees
```

### Rule interface

```ts
interface Rule {
  id: string                // stable, e.g. 'telemetry/delete-session-telemetry-otel'
  phase: Phase              // 'delete' | 'detach' | 'rename-paths' | 'rename-contents' | 'finalize'
  description: string
  apply(ctx: RepoContext): Promise<RuleResult>
}
interface RuleResult { changed: string[]; matched: number; notes?: string[] }
```

The runner executes phases in a fixed order, and rules within a phase in file then declaration order. Every rule must report `matched > 0` unless it is declared `optional: true`. A required rule that matches nothing fails the run, because that means upstream moved something and the rule needs updating (anti-goal: silent partial sanitization).

### Rule kinds (helpers in `rule.ts`)

1. **deletePaths(globs)**: remove files and directories.
2. **yamlEdit(file, fn)**: parse with the `yaml` library (keeping comments and `!!js` tags), mutate, write. Used to remove `cordis.yml` / `cordis.patch.yml` rows by `id` or `name`, together with their preceding comment blocks.
3. **jsonEdit(file, fn)**: for `package.json`, `tsconfig*.json` (`references`, `paths`), and `pnpm-workspace.yaml` (through yamlEdit). Typical uses: dropping a dependency from every `package.json` that lists it, or dropping tsconfig references to deleted packages.
4. **tsEdit(globs, fn)**: AST edits with `ts-morph`. Built-in transforms:
   - remove import declarations whose module specifier matches a deleted package, and the identifiers bound by them;
   - remove statements or JSX attributes that reference those identifiers (for example `ctx.get('productAnalytics')?.track(...)` calls, the `trackProductEvent` slot prop);
   - remove object properties or array elements by key or predicate.
   A tsEdit that leaves a dangling reference is caught by the typecheck gate.
5. **textReplace(globs, pairs)**: ordered literal or regex replacements, used for renames.
6. **renamePaths(map)**: move files and directories whose path segment contains the old name.
7. **custom(fn)**: escape hatch for anything else, still subject to the matched-count rule.

### Phase order and initial rule catalog

1. **delete**
   - `00-workflows`: delete `.github/workflows/**`. Also delete upstream-only GitHub metadata that references deleted workflows: `.github/actions/**`, `CODEOWNERS` entries, issue templates naming DeepSeek. The builder confirms the exact list.
   - `10-remove-telemetry`: delete packages `session/session-telemetry-otel`, `session/session-telemetry`, `telemetry/otel`, `telemetry/host-environment`, `host/product-telemetry-otel`, `client/product-analytics`, `boot/remote-config`, `identity/anonymous-user-id`, and `session/session-log-deepseek`. Remove their `cordis.patch.yml` rows: `base` rows `otel`, `session-telemetry-otel`, `session-log-deepseek`, `plugin-package-inventory-deepseek`; `web-app` rows `desktop-product-telemetry`, `product-analytics`; `sdk-minimal` row `session-log-deepseek`. Delete `docs/subsystems/{session,product}-telemetry*` and the telemetry comment block in `bundle/base/cordis.patch.yml`.
   - `20-remove-desktop`: delete `apps/desktop`, `apps/desktop-host`, `apps/desktop-publisher`, and `cua-helper` packaging and signing material that exists only for Desktop. Remove Desktop-only bundle rows (anything gated on `profileContext.name === 'desktop'`) and Desktop entries in `scripts/` gates and the root `package.json` scripts (`dev:desktop`, `start:desktop`, Makefile targets).
   - `30-remove-deepseek-provider`: delete `llm/llm-deepseek`, `llm/llm-deepseek-account`, `llm/llm-deepseek-api-key`, `llm/deepseek-llm-api-extensions`, `llm/plugin-package-inventory-deepseek`, `account/deepseek-account`, `account/deepseek-auth`, `account/deepseek-chat-import`. Remove their rows, including `agent-default-model`'s `provider: deepseek-official` / `model: deepseek-flash` config (C4). The builder checks the plugin's schema: optional fields are removed; required fields (the current schema) are set to empty strings and the row is kept. Removing the row left the `agentDefaultModel` service unprovided, so the session and model settings controllers never activated and the Web app could not create a Session. With empty strings a Session is created, and a turn without a model selection fails with the agent's "no provider/model" error.
   - `40-remove-deepseek-features`: delete `web/web-deepseek-api`, `web/web-search-deepseek`, `experimental/speech-to-text-deepseek`, `experimental/text-to-speech-deepseek`, the voice-input and read-aloud client UIs whose only cloud backends are those speech packages, and the `experimental/translator` DeepSeek provider (`src/deepseek.ts` and its registration). Remove settings UI that exists only for these: `client/ui-settings-account`, `client/ui-account-notifications`, and the DeepSeek sections of `ui-settings-models` and `ui-settings-web-search`.
2. **detach**
   - `50-detach-consumers`: for every deleted package, drop it from every `package.json` dependency section, `tsconfig` reference and path, `pnpm-workspace.yaml` override, `scripts/*` policy list (`plugin-entry-existing-exports.ts`, `package-dependency-policy.ts`, `product-package-policy.ts`, `optional-bundles.spec.ts`, and others), `util/official-bundles` list, and cordis row. Then run tsEdit over the remaining consumers named in the inventory (`api/remotes`, `sdk/server`, `test-support/llm-replay`, the 11 product-analytics client callers, `command-feedback`'s anonymous-id import) to remove imports and usages. Also filter DeepSeek out of `llm-pi-ai`: drop the `'deepseek'` entry from `src/provider-data.generated.ts` and the DeepSeek branches in `llm-pi-ai` and `llm-retry` source, so DeepSeek cannot be selected as a provider (D2).
   - `60-remove-dead-tests-docs`: delete tests, fixtures and snapshots that import deleted packages or need `DEEPSEEK_API_KEY` (C6), and docs and Agent Notes whose subject is a deleted feature (for example `docs/deepseek-llm-api-wire-extensions.md`, `.agents/notes/**/*deepseek*`).
   - `70-scope-web-only`: delete the C7 deliverables and remove them from `pnpm-workspace.yaml`, root `package.json` scripts, the Makefile, and `scripts/` gates.
   - `75-docker-overlay`: copy `tools/sanitize/overlay/**` into the tree root. This runs before renaming, but overlay files are written in Coder-Harness terms already.
   - `78-vendor-urls`: before any rename, every remaining URL whose host is `deepseek.com`, `*.deepseek.com`, `deepseeksvc.com` or `*.deepseeksvc.com` is handled by an explicit entry. A link to upstream's repository or docs is rewritten to `https://github.com/iFlip721/dk-coder-harness`. A link to a DeepSeek service or doc page is deleted together with the UI string or config that holds it. A run that finds a vendor URL with no entry fails. This stops the rename from turning `api.deepseek.com` into an unowned `api.coder-harness.com`.
3. **rename-paths**
   - `80-rename-paths`: rename remaining path segments per the rename map.
   - `82-rename-command`: rename the `dsh` executable to `cdh`: the `bin` key in `apps/cli/package.json`, the root `package.json` script `dsh` (so `pnpm cdh ...` works), and other `bin` entries named `dsh` or `dsh-*` (for example `dsh-pack-vfs-image` becomes `cdh-pack-vfs-image`). Rewrite command invocations wherever they appear (docs, READMEs, scripts, Makefile, help and usage strings, error messages, locale files, cordis.yml comments). The rule matches `dsh` only as a command token: at the start of a command line or after `pnpm `, `npx `, `$ `, a backtick or a quote, and followed by a space and a subcommand or flag, or by the end of the token. It never matches `dsh-<package>`, `DSH_`, `.dsh/`, `@coder-harness/dsh-` or `dsh.client`. A second audit fails on any remaining command-style `dsh ` invocation.
4. **rename-contents**
   - `85-rename-contents`: ordered textReplace across all text files except allowlisted paths and binary files.
   - `86-rename-display-brand`: the `DSH` display brand (an abbreviation of "DeepSeek Harness") becomes `Coder-Harness` through exact, fail-loud edits of display strings only: the `apps/web/index.html` `<title>` and `apple-mobile-web-app-title`, the `short_name` in `apps/web/public/manifest.webmanifest`, the default title in `apps/web/vite.config.ts`, `brand.localBuild` in each `packages/client/locale` locale, the experimental LiveShare display keys (`viewer.picker.version`, `dialog.hostUnavailable`, `dialog.ownerStateHeld`) and skill-badge component titles, and the test expectations that read them (the built-boot and pwa-manifest e2e tests, the sidebar snapshot and sidebar-root spec, and the LiveShare and skill-badge specs). Edits whose occurrence count is fixed require that exact count. Identifiers C3 keeps (`dsh-` package prefix, `DSH_*`, `.dsh/`, `dsh.client`) are never matched.
5. **finalize**
   - `90-lockfile`: delete `pnpm-lock.yaml` entries for deleted importers by running `pnpm install --lockfile-only` after the sanitizer. The rule only flags that this step is needed; the regeneration needs pnpm and the network, so `scripts/stage.sh` runs it after a successful CLI run (and the workflow runs the same step). `scripts/gate.sh` and the Dockerfile do not refresh the lockfile: they install with `--frozen-lockfile`, which checks the staged lockfile.
   - `99-self-removal`: the sanitized tree never contains `tools/sanitize/`, `sync-upstream.yml` or `sanitize.yml`.

### Rename map

Applied in this order (longest and most specific first), case-preserving:

| From | To |
|---|---|
| `@deepseek-ai/` | `@coder-harness/` |
| `deepseek-ai/deepseek-harness` (repo slug) | `iFlip721/dk-coder-harness` |
| `deepseek-harness.github.io/deepseek-harness` | removed or replaced: docs site URL, the builder decides |
| `DeepSeek Harness` / `Deep Seek Harness` | `Coder-Harness` |
| `DeepSeekHarness` | `CoderHarness` |
| `deepseek-harness` | `coder-harness` |
| `deepseek_harness` | `coder_harness` |
| `DEEPSEEK_HARNESS` | `CODER_HARNESS` |
| remaining `DeepSeek` / `Deep Seek` | `Coder-Harness` in prose; `CoderHarness` in identifiers |
| remaining `deepseek` | `coder-harness` in kebab contexts; `coderHarness` / `coder_harness` per surrounding identifier style |
| remaining `DEEPSEEK` | `CODER_HARNESS` |
| `深度求索` (Chinese name, in 12 files) | `Coder-Harness` |
| `DSH` display brand (rule `86-rename-display-brand`, listed display strings only) | `Coder-Harness` |

Identifier-safe replacement: inside an identifier, the replacement must stay a valid identifier, so `deepseekAccount` becomes `coderHarnessAccount` and `DeepSeekFileStore` becomes `CoderHarnessFileStore`. In kebab or prose contexts the hyphenated form is used. The rename rule classifies each match by its surrounding characters.

After the provider deletions, the remaining matches are expected to be mostly branding, the npm scope and the session-format identifier. The run report lists counts per pattern so drift is visible.

### Allowlist

The residual audit (`audit.ts`) fails on any case-insensitive `deep[\s_-]?seek` or `深度求索` match outside these entries:

| Entry | Reason |
|---|---|
| `LICENSE`: the copyright line | MIT condition |
| `THIRD_PARTY_NOTICES.md` attribution of upstream | Attribution |
| `@deepseek-ai/libreoffice-kit*` in `package.json` and lockfile | External published package; cannot rename |
| `pnpm-lock.yaml` integrity and resolution entries for the above | Same |
| `llm-pi-ai`: values that `@earendil-works/pi-ai` defines as protocol options, such as `thinkingFormat: 'deepseek'` (a reasoning wire format other providers also use) | Values defined by an external library; renaming them breaks other providers without any error. Each value is listed explicitly |

Every allowlist entry is a path plus a pattern, and must match at least once (stale entries fail the run).

A second audit fails on any URL host matching `deepseek`, `deepseeksvc` or `coder-harness.com` (catching a vendor URL that slipped through and got renamed).

### Persisted data identifiers

Upstream's Session format embeds `deepseek-ai-dsh-session-format-v*` identifiers. Renaming them changes the on-disk format: Coder-Harness cannot read Sessions written by upstream DeepSeek Harness, and vice versa. That is acceptable because Coder-Harness is a new product with no existing Sessions. The identifiers are renamed like everything else.

## Docker image

Multi-stage `Dockerfile`, Node 24 base (Debian slim, because native addons and the Linux sandbox need glibc):

1. **build** stage: `corepack enable`, `pnpm install --frozen-lockfile`, `pnpm run build:artifacts` (or the narrower filter that builds `apps/cli` + `apps/web` and their dependencies; the builder measures both).
2. **runtime** stage: copy the built workspace (`pnpm deploy --prod` for `apps/cli` if it produces a working tree, otherwise the pruned build output), run as a non-root user, `EXPOSE 3080`, `HEALTHCHECK` against the web server, and `ENTRYPOINT ["docker/entrypoint.sh"]`.
3. `entrypoint.sh` runs `cdh web --host <addr> --port ${PORT:-3080} --no-open`, where `<addr>` is `CODER_HARNESS_HOST` or else the first `hostname -i` address (the product refuses wildcard binds, see C8). It adds one `--trusted-host` per comma-separated `CODER_HARNESS_TRUSTED_HOSTS` entry and `--public-url` when `CODER_HARNESS_PUBLIC_URL` is set. `entrypoint.sh healthcheck` is the `HEALTHCHECK` command: it probes the same bound address, because nothing listens on loopback, and accepts any HTTP response.
4. Volumes: the harness home (`DSH_HOME`, holding sessions, settings and credentials) and a `/workspace` directory for user projects.

The builder verifies how the product sandbox (Landlock on Linux) behaves in an unprivileged container, and documents any required `--security-opt` or capability in `compose.yaml`. Disabling the sandbox is not an acceptable fix.

## Workflow

`.github/workflows/sanitize.yml` lives on `master` only.

Triggers: `workflow_run` on successful completion of "Sync fork with upstream", plus `workflow_dispatch`. Concurrency group `sanitize`; a new run waits for the previous one.

Steps:

1. Check out `master` (full history) with `SYNC_TOKEN` (needed to push and merge, and so that the PR merge is attributed to a token that may push to the protected branch).
2. Set up Node 24.22.3+ and pnpm 11.28.5.
3. `pnpm install --ignore-workspace --frozen-lockfile` in `tools/sanitize`, then run its unit tests.
4. Copy the working tree, excluding `.git`, to `$RUNNER_TEMP/out`, and run `tsx tools/sanitize/src/cli.ts --root $RUNNER_TEMP/out --report $RUNNER_TEMP/report.json`. A non-zero exit fails the job.
5. In `$RUNNER_TEMP/out`: `pnpm install --lockfile-only`, then `pnpm install --frozen-lockfile`, `pnpm run typecheck`, `pnpm run build`. Then `docker build -t coder-harness:ci .` and a smoke test: run the container, wait for the healthcheck, fetch `/` and check for the app shell, and grep the container's network log for no egress (see below). Any failure fails the job (G5, G7) and uploads the report and logs as an artifact.
   - **Egress check:** the smoke container runs on a Docker network with no outbound route (`--network` internal) and must still start and serve. A startup that blocks on, or logs failures reaching, an external host fails the gate. This is a runtime backstop for the static audit.
6. Snapshot commit. **Bootstrap (D7):** if `sanitize/coder-harness` shares history with `master` (`git merge-base` succeeds), the run first creates an orphan root commit containing only a `README.md` that states the branch is generated, and force-pushes it with `--force-with-lease` against the branch's current SHA. This happens once. Then check out `sanitize/coder-harness` into a worktree, replace its entire tree with `$RUNNER_TEMP/out` (`git rm -rq . && cp -a out/. . && git add -A`), and commit on a new branch `sanitize/run-<master-short-sha>`. The commit message carries the upstream SHA and the report summary. If the tree is unchanged, stop successfully with no PR.
7. Push the run branch and open a PR into `sanitize/coder-harness` with the Markdown report as the body (via `gh` with `SYNC_TOKEN`).
8. Merge the PR (`gh pr merge --merge --delete-branch`) and verify that `sanitize/coder-harness` now points at the merge.

Because each snapshot replaces the whole tree, there are never merge conflicts, and `sanitize/coder-harness`'s history is one merge per upstream change. Anything committed to `sanitize/coder-harness` by hand is overwritten by the next run, by design.

Required secret: `SYNC_TOKEN` (already created). It needs Contents and Workflows write plus **Pull requests: read and write**, which must be added. The PR's commits come from a separate orphan history; GitHub accepts a PR between branches with unrelated histories only when the base branch has at least one commit from the same root, which the bootstrap guarantees, since every run branch is created from the tip of `sanitize/coder-harness`.

## Failure behavior

| Failure | Result |
|---|---|
| Required rule matched nothing | Job fails before any push; report names the rule |
| Residual audit found unexpected matches | Job fails; report lists file:line for each |
| Install, typecheck or build fails | Job fails; report and logs uploaded as an artifact; no PR |
| PR merge refused | Job fails; the PR stays open for inspection |
| Sync workflow failed | Sanitize does not run (`workflow_run` conclusion filter) |

`sanitize/coder-harness` only ever moves to a tree that passed every gate.

## Left to the builder

- Exact globs for upstream GitHub metadata, Desktop-only scripts, and the tests and docs swept by rule 60. The builder derives these from the repo and keeps them as rule data.
- The tsEdit transforms for each consumer listed in rule 50, and any further consumers the typecheck gate reveals.
- The identifier-classification heuristics in the rename rule.
- Whether the docs site URL is rewritten or removed.
- Choosing the YAML, JSON and AST libraries (the stated ones are suggestions), and the report format.
- Whether `agent-default-model` keeps an empty config or its row is removed.

## Risks

- **Upstream churn.** New DeepSeek-dependent code arriving upstream fails the run (audit or typecheck), so a human has to add a rule. This is intentional: failing loudly beats shipping unsanitized code.
- **Typecheck gate cost.** A full `typecheck` + `build` of this monorepo may take a long time on GitHub-hosted runners; the builder should measure it and raise `timeout-minutes` as needed.
- **Over-broad renames.** Classification mistakes in identifiers surface as typecheck failures. Prose mistakes do not, so the report includes a sample of renamed prose lines for review.
