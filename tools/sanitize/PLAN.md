# Coder-Harness Sanitizer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A fork-only TypeScript sanitizer and GitHub Actions workflow that turns each upstream sync on `master` into a Web-only, Docker-hosted Coder-Harness snapshot, merged into `sanitize/coder-harness` through a pull request.

**Architecture:** `tools/sanitize/` is a standalone private package (outside the pnpm workspace). A runner applies ordered rule files to a copy of the repo produced by `git archive`. Generic helpers do the work: path deletion, YAML/JSON edits, AST import removal, renames. Audits enforce the allowlist. Shell scripts gate the result (install, typecheck, build, Docker smoke test) and publish it as a snapshot commit, a PR and a merge.

**Tech Stack:** Node 24 (≥24.22.3), TypeScript 6.0.3, tsx 4.23.13, vitest 4.1.11, `yaml` 2.9.0, `jsonc-parser`, `ts-morph` (the release that supports TypeScript 6; pin it exactly), `tinyglobby` 0.2.17, `picomatch` 4.0.4, Docker, `gh`.

**Spec:** `tools/sanitize/DESIGN.md` (read it first; decisions D1–D10 and C2–C8 are binding).

## Global Constraints

- All new files live under `tools/sanitize/` or `.github/workflows/sanitize.yml`. Nothing else on `master` changes (anti-goal: sync-rebase conflicts).
- `tools/sanitize` installs with `pnpm install --ignore-workspace`; it is never added to `pnpm-workspace.yaml`.
- Node `^24.22.3 || >=26.13.1`, pnpm `11.28.5`. The dev machine has Node 24.16.0, so use 24.22.3+ locally (for example through `fnm`/`nvm`) before running root `typecheck`/`build`.
- Rename map, allowlist and command-token rule exactly as in DESIGN.md §Rename map, §Allowlist, rule `82-rename-command`.
- Scope renames: `@deepseek-ai/` → `@coder-harness/`; package names keep `dsh-`. Keep `DSH_*`, `.dsh/` and `dsh.client`; rename the `dsh` command to `cdh`.
- The `LICENSE` copyright line is never modified.
- `@deepseek-ai/libreoffice-kit*` is never renamed (external npm package).
- A required rule with `matched === 0` fails the run. Stale allowlist entries fail the run.
- Telemetry is removed by deleting packages, never by disabling rows.
- The sandbox is never disabled to make Docker work.
- Branches: output goes only to `sanitize/coder-harness`; never touch `build/coder-harness`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Binary files containing the name** (fonts, images, `.gz` fixtures, the binary match in `webworker-runtime/tests/node/shim-diff.spec.ts`): renames must never rewrite binaries, and the audit must still report a binary hit (failing unless the file is deleted or allowlisted). Owned by Task 1 and Task 6.
2. **Symlinks** (`CLAUDE.md` → `AGENTS.md` at the root and in `packages/`, `vendor/`): content is edited once through the target, the link survives, and a renamed target gets its link re-pointed. Owned by Task 1 and Task 5.
3. **Path-rename collisions** (a `deepseek-x` whose renamed form `coder-harness-x` already exists): the run fails with a `collision` error and never overwrites. Owned by Task 5.
4. **Determinism:** two runs over the same input produce byte-identical trees, so an unchanged upstream yields "no PR". This requires sorted iteration and no timestamps in written files. Owned by Task 2 and Task 12.
5. **Line endings and trailing newlines:** CRLF files stay CRLF, and files without a final newline stay that way, so diffs only contain real changes. Owned by Task 5.

---

## File structure

```
tools/sanitize/
  DESIGN.md  PLAN.md
  package.json  tsconfig.json  vitest.config.ts  pnpm-lock.yaml
  src/
    cli.ts            # argument parsing, exit codes
    context.ts        # RepoContext, SanitizeError
    rule.ts           # Phase, Rule, RuleResult, defineRule
    runner.ts         # runRules
    report.ts         # RunReport JSON + Markdown
    audit.ts          # runAudits, AllowEntry
    rename.ts         # renameText, renamePathSegment, renameCommands
    helpers/
      paths.ts        # deletePaths, deleteWorkspacePackages
      yaml.ts         # removeCordisRows, editYaml
      json.ts         # removeDependency, removeTsconfigRefs, editJson
      ts.ts           # removeImportsOf
      text.ts         # replaceText
  rules/
    index.ts                       # ordered export of all rules
    00-workflows.ts  10-remove-telemetry.ts  20-remove-desktop.ts
    30-remove-deepseek-provider.ts  40-remove-deepseek-features.ts
    50-detach-consumers.ts  60-remove-dead-tests-docs.ts
    70-scope-web-only.ts  75-docker-overlay.ts  78-vendor-urls.ts
    80-rename-paths.ts  82-rename-command.ts  85-rename-contents.ts
    90-lockfile.ts  99-self-removal.ts
    allowlist.ts
  overlay/
    Dockerfile  .dockerignore  compose.yaml  docker/entrypoint.sh
  scripts/
    stage.sh          # git archive HEAD → out dir, run CLI
    gate.sh           # lockfile, install, typecheck, build in out dir
    docker-smoke.sh   # build image, smoke test on an internal network
    publish.sh        # bootstrap, snapshot commit, PR, merge
  tests/
    fixtures/ (small trees built in-test via helper)  *.test.ts
.github/workflows/sanitize.yml
```

---

### Task 1: Package scaffold and RepoContext

**Files:**
- Create: `tools/sanitize/package.json`, `tsconfig.json`, `vitest.config.ts`, `src/context.ts`, `tests/helpers.ts`, `tests/context.test.ts`

**Interfaces:**
- Produces:
  - `type SanitizeErrorCode = 'collision' | 'no-match' | 'audit' | 'binary' | 'parse' | 'usage'`
  - `class SanitizeError extends Error { constructor(code: SanitizeErrorCode, message: string, ruleId?: string); readonly code; readonly ruleId? }`
  - `class RepoContext`:
    - `static load(root: string): RepoContext`
    - `readonly root: string`
    - `readonly deleted: { names: Set<string>; dirs: Set<string> }`: workspace packages removed during this run (filled by `deleteWorkspacePackages`, read by rule 50)
    - `files(): readonly string[]`: repo-relative POSIX paths, sorted, excluding `.git/`; symlinks are listed as themselves
    - `glob(patterns: string | string[], ignore?: string[]): string[]`: sorted, over `files()`, using tinyglobby/picomatch semantics, `dot: true`
    - `exists(p: string): boolean`, `isSymlink(p: string): boolean`, `isText(p: string): boolean` (false if a NUL byte appears in the first 8192 bytes)
    - `read(p: string): string` (UTF-8; throws `SanitizeError('binary')` for non-text; follows symlinks)
    - `write(p: string, content: string): void` (writes through a symlink to its target)
    - `delete(p: string): void` (file, symlink or directory, recursive; updates the index)
    - `move(from: string, to: string): void` (throws `SanitizeError('collision')` if `to` exists; moves directories; keeps symlinks as symlinks)
  - `tests/helpers.ts`: `makeTree(spec: Record<string, string | Buffer | { link: string }>): string` creates a temporary directory and returns its path.

- [ ] **Step 1:** Create `package.json` (`"private": true`, `"type": "module"`, scripts `test: vitest run`, `typecheck: tsc --noEmit`, `sanitize: tsx src/cli.ts`; deps listed in Tech Stack with exact versions), a strict `tsconfig.json` (`noEmit`, `module`/`moduleResolution` `NodeNext`, `allowImportingTsExtensions`), and run `pnpm install --ignore-workspace` in `tools/sanitize`. Expected: a `pnpm-lock.yaml` is created in `tools/sanitize`, and the root lockfile is unchanged (`git diff --quiet -- pnpm-lock.yaml`).
- [ ] **Step 2: Write failing tests** in `tests/context.test.ts`:
  - `files() is sorted and excludes .git`: tree `{ 'b.txt':'', 'a/c.txt':'', '.git/HEAD':'' }` → `['a/c.txt','b.txt']`
  - `isText detects NUL`: `Buffer.from([0x50,0x00])` → `false`; `'hello'` → `true`
  - `read on binary throws SanitizeError binary`
  - `write through symlink edits target and keeps link`: `{ 'AGENTS.md':'x', 'CLAUDE.md':{link:'AGENTS.md'} }`, `write('CLAUDE.md','y')` → `AGENTS.md` reads `y` and `isSymlink('CLAUDE.md')`
  - `move refuses collision`: `move('a','b')` with both existing → `code === 'collision'`, and both files are unchanged
  - `delete directory updates index`
- [ ] **Step 3:** Run `pnpm test` in `tools/sanitize`. Expected: FAIL (module not found).
- [ ] **Step 4:** Implement `src/context.ts` with synchronous `node:fs`. Build the index once in `load` by walking the tree with `lstat` (do not follow directory symlinks).
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit `chore(sanitize): scaffold package and RepoContext`.

### Task 2: Rule model, runner, report, CLI

**Files:**
- Create: `src/rule.ts`, `src/runner.ts`, `src/report.ts`, `src/cli.ts`, `rules/index.ts` (empty array for now), `tests/runner.test.ts`, `tests/cli.test.ts`

**Interfaces:**
- Consumes: `RepoContext`, `SanitizeError`
- Produces:
  - `type Phase = 'delete' | 'detach' | 'rename-paths' | 'rename-contents' | 'finalize'`; `const PHASES: readonly Phase[]` in that order
  - `interface RuleResult { changed: string[]; matched: number; notes?: string[] }`
  - `interface Rule { id: string; phase: Phase; description: string; optional?: boolean; apply(ctx: RepoContext): RuleResult | Promise<RuleResult> }`
  - `defineRule(rule: Rule): Rule`
  - `interface RuleRecord { id: string; phase: Phase; matched: number; changed: number; notes: string[]; ms: number }`
  - `interface RunReport { upstreamSha?: string; rules: RuleRecord[]; audit?: AuditResult }` (`AuditResult` comes from Task 6; until then type it as `unknown` in a single place, `report.ts`)
  - `runRules(ctx: RepoContext, rules: Rule[], opts?: { until?: Phase; only?: string[] }): Promise<RunReport>`
  - `renderMarkdown(report: RunReport): string`; `writeReport(report: RunReport, jsonPath: string): void` (also writes `<jsonPath minus .json>.md`)
  - CLI: `tsx src/cli.ts --root <dir> [--report <file.json>] [--until <phase>] [--only <id,id>] [--upstream-sha <sha>]`. Exit codes: `0` ok, `1` `SanitizeError` (prints `code`, `ruleId`, message), `2` usage error.

- [ ] **Step 1: Write failing tests** (`tests/runner.test.ts`):
  - `runs phases in PHASES order regardless of array order`: rules declared `[finalize, delete]` record `['delete','finalize']`
  - `keeps declaration order within a phase`
  - `fails on required rule with zero matches`: rejects with `code === 'no-match'` and `ruleId === 'x'`
  - `optional rule with zero matches passes`
  - `until stops after the named phase`
  - `report is deterministic`: `renderMarkdown` output contains no timestamps or durations; `ms` appears only in the JSON
- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement `rule.ts`, `runner.ts`, `report.ts`. The Markdown has a table of rule id, phase, matched and changed, followed by audit sections (filled in by Task 6).
- [ ] **Step 4: Write failing tests** in `tests/cli.test.ts`: `exits 2 without --root` and `exits 0 on empty rule set and writes report json+md`. Run the CLI with `spawnSync('npx', ['tsx', 'src/cli.ts', ...])`.
- [ ] **Step 5:** Implement `cli.ts` with `node:util` `parseArgs`. Run `pnpm test`. Expected: PASS.
- [ ] **Step 6:** Commit `feat(sanitize): rule runner, report and CLI`.

### Task 3: Structural helpers (paths, YAML, JSON)

**Files:**
- Create: `src/helpers/paths.ts`, `src/helpers/yaml.ts`, `src/helpers/json.ts`, `tests/helpers-structural.test.ts`

**Interfaces:**
- Produces:
  - `deletePaths(ctx, globs: string[]): RuleResult` (`matched` = number of paths deleted)
  - `removeCordisRows(ctx, file: string, match: { id?: string[]; name?: string[] }): RuleResult` handles both plain `cordis.yml` (top-level list or `plugins:` list) and patch files (`- insert: [...]` / `- id:` override entries). It removes the row together with the comment block directly above it, and keeps every other comment, every `!!js` tag and the original quoting. `matched` = rows removed.
  - `editYaml(ctx, file, fn: (doc: yaml.Document) => number): RuleResult`
  - `removeDependency(ctx, names: string[]): RuleResult` covers every `package.json` (`dependencies`, `devDependencies`, `peerDependencies`, `optionalDependencies`, `peerDependenciesMeta`) and `pnpm-workspace.yaml` `overrides` keys. Formatting is kept through `jsonc-parser` `modify`/`applyEdits`.
  - `removeTsconfigRefs(ctx, deletedDirs: string[]): RuleResult` removes `references[].path` entries and `compilerOptions.paths` keys or values that resolve into a deleted directory, in every `tsconfig*.json` (JSONC).
  - `deleteWorkspacePackages(ctx, dirs: string[]): RuleResult & { names: string[] }` reads each `dirs[i]/package.json` `name`, deletes the directories, then runs `removeDependency(names)` and `removeTsconfigRefs(dirs)`. It records the names and directories in `ctx.deleted`. It throws `no-match` naming any directory that does not exist.

- [ ] **Step 1: Write failing tests**:
  - `removeCordisRows removes patch row and its comment`: input
    ```yaml
    - insert:
        # keep me
        - id: a
          name: '@x/a'
        # telemetry row
        - id: otel
          name: '@x/otel'
          config:
            url: !!js process.env.X ?? 'y'
    ```
    `match {id:['otel']}` → output keeps `# keep me` and row `a`, and contains neither `otel` nor `# telemetry row`; `matched === 1`.
  - `removeCordisRows preserves !!js tags on surviving rows`
  - `removeDependency drops from all sections and keeps 2-space formatting`
  - `removeTsconfigRefs drops reference into deleted dir`: `{"references":[{"path":"../a"},{"path":"../b"}]}` with `a` deleted → only `../b` remains
  - `deleteWorkspacePackages returns names and detaches dependents`
  - `deleteWorkspacePackages throws no-match on missing dir`
- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the three helper files. For YAML use `yaml.parseDocument` with `keepSourceTokens`, and register `!!js` as a custom scalar tag that round-trips unchanged.
- [ ] **Step 4:** Run `pnpm test`. Expected: PASS. Then run a real-file check: `removeCordisRows` on a temporary copy of `packages/bundle/base/cordis.patch.yml` with `{id:['otel']}` must produce `git diff --no-index --stat` touching only the otel row and its comment.
- [ ] **Step 5:** Commit `feat(sanitize): path, YAML and JSON helpers`.

### Task 4: TypeScript import-removal helper

**Files:**
- Create: `src/helpers/ts.ts`, `tests/helpers-ts.test.ts`

**Interfaces:**
- Produces: `removeImportsOf(ctx, globs: string[], modules: (string | RegExp)[]): RuleResult`. For each `.ts`/`.tsx` file:
  1. remove import and export-from declarations whose specifier equals a string or matches a RegExp, including subpaths (`'@x/a'` also matches `'@x/a/client'`);
  2. collect the local bindings those imports introduced;
  3. remove top-level and nested statements that reference a removed binding: expression statements, variable statements, type aliases or interfaces that only reference it, JSX attributes, object-literal properties, array elements, `case` clauses, and `if` statements whose condition references it (the whole `if`);
  4. repeat step 3 until nothing changes.

  Anything else that references a removed binding is left alone, for the root typecheck to catch. `matched` = import declarations removed.

- [ ] **Step 1: Write failing tests**, one per removal kind:
  - `removes import and call statement`: `import { track } from '@x/analytics'\ntrack('a')\nkeep()` → `keep()`
  - `removes subpath import`: `'@x/analytics/client'`
  - `removes JSX attribute`: `<Sidebar trackProductEvent={track} title="t" />` → `<Sidebar title="t" />`
  - `removes object property and array element`
  - `removes if-statement on removed binding`
  - `leaves unrelated code byte-identical` (whitespace and comments elsewhere untouched)
  - `optional-chain call through ctx.get is removed`: `ctx.get('productAnalytics')?.track('x')` when it is passed as `removeCallsMatching: [/productAnalytics/]`. Add the parameter `opts?: { removeCallsMatching?: RegExp[] }`, which removes expression statements whose source text matches.
- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement with `ts-morph` `Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false })`, adding only the glob matches. Save only the files that changed.
- [ ] **Step 4:** Run `pnpm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(sanitize): TypeScript import-removal helper`.

### Task 5: Rename engine

**Files:**
- Create: `src/rename.ts`, `src/helpers/text.ts`, `tests/rename.test.ts`

**Interfaces:**
- Produces:
  - `renameText(text: string, protect: RegExp[]): { text: string; counts: Record<string, number> }` implements DESIGN §Rename map in order. Spans that match any `protect` RegExp are left untouched.
  - `renamePathSegment(segment: string): string` uses the same map with path rules: `deepseek` → `coder-harness` in kebab segments, `deepseek_` → `coder_harness_`, `DeepSeek` → `CoderHarness`.
  - `renameCommands(text: string): { text: string; count: number }` implements the `82-rename-command` token rule.
  - `replaceText(ctx, globs: string[], fn: (text: string, path: string) => { text: string; count: number }): RuleResult` skips binary files. It keeps CRLF versus LF and the presence or absence of a final newline. `matched` = total count. `notes` carries up to 20 sample changed prose lines (`path:line: before → after`), which the Markdown report shows under "Prose rename samples" for human review (DESIGN §Risks).

- [ ] **Step 1: Write failing tests** as table-driven cases (input → output):
  - `'@deepseek-ai/dsh-agent-loop'` → `'@coder-harness/dsh-agent-loop'`
  - `'DeepSeek Harness'` → `'Coder-Harness'`; `'Deep Seek Harness'` → `'Coder-Harness'`
  - `'DeepSeekHarness'` → `'CoderHarness'`; `'deepseek-harness'` → `'coder-harness'`; `'deepseek_harness_runtime'` → `'coder_harness_runtime'`; `'DEEPSEEK_HARNESS'` → `'CODER_HARNESS'`
  - identifiers: `'deepseekAccount'` → `'coderHarnessAccount'`; `'DeepSeekFileStore'` → `'CoderHarnessFileStore'`; `'LlmDeepSeek'` → `'LlmCoderHarness'`; `'svc_deepseek'` → `'svc_coder_harness'`; `'DEFAULT_DEEPSEEK_X'` → `'DEFAULT_CODER_HARNESS_X'`; `'Deepseek'` → `'CoderHarness'` in an identifier, `'Coder-Harness'` in prose
  - prose: `'Use DeepSeek to'` → `'Use Coder-Harness to'`
  - `'深度求索'` → `'Coder-Harness'`
  - protect: `'@deepseek-ai/libreoffice-kit-linux-x64-glibc'` unchanged when `protect` includes `/@deepseek-ai\/libreoffice-kit[\w-]*/`
  - commands: `` '`dsh web`' `` → `` '`cdh web`' ``; `'pnpm dsh --profile headless'` → `'pnpm cdh --profile headless'`; `'$ dsh'` → `'$ cdh'`; unchanged: `'dsh-agent-loop'`, `'DSH_HOME'`, `'.dsh/'`, `'dsh.client'`, `'@coder-harness/dsh-x'`
  - `replaceText keeps CRLF and missing final newline`
  - `replaceText notes include prose samples, capped at 20`
- [ ] **Step 2: Write failing test** for path collisions in `tests/rename.test.ts` → `renamePaths refuses collision` (uses `RepoContext.move`, expects `code === 'collision'`). Add `renamePaths(ctx, ignore: string[]): RuleResult` to `src/rename.ts`. It renames the deepest paths first, and re-points a symlink whose target was renamed.
- [ ] **Step 3:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 4:** Implement. Classify by neighbouring characters: if the character before and after is `[A-Za-z0-9]`, the match is inside an identifier (camel/Pascal); `_` neighbours mean snake case; `-` or `/` mean kebab; anything else is prose.
- [ ] **Step 5:** Run `pnpm test`. Expected: PASS.
- [ ] **Step 6:** Commit `feat(sanitize): rename engine`.

### Task 6: Audits and allowlist

**Files:**
- Create: `src/audit.ts`, `rules/allowlist.ts`, `tests/audit.test.ts`
- Modify: `src/report.ts` (replace the `unknown` audit type), `src/cli.ts` (run audits after the rules unless `--until` is set; a failed audit exits 1 with `code 'audit'`)

**Interfaces:**
- Produces:
  - `interface AllowEntry { path: string /* glob */; pattern: RegExp; reason: string }`
  - `interface Hit { path: string; line: number; text: string; kind: 'name' | 'url' | 'command' | 'binary' }`
  - `interface AuditResult { hits: Hit[]; staleAllow: AllowEntry[]; ok: boolean }`
  - `runAudits(ctx, allow: AllowEntry[]): AuditResult` runs three scans:
    - name: `/deep[\s_-]?seek|深度求索/i`
    - URL host: `/https?:\/\/[^\s'"`)]*(deepseek|deepseeksvc|coder-harness\.com)[^\s'"`)]*/i`
    - command: `renameCommands` finds any remaining invocation

    A binary file whose bytes contain `deepseek` (case-insensitive ASCII) is a `binary` hit. A hit is allowed when some entry's `path` glob matches and its `pattern` matches the line. An entry that allows nothing goes into `staleAllow`. `ok` requires no unallowed hits and no stale entries.
  - `rules/allowlist.ts`: `export const allowlist: AllowEntry[]` containing exactly the DESIGN §Allowlist rows (`LICENSE` copyright line, `THIRD_PARTY_NOTICES.md` upstream attribution, `@deepseek-ai/libreoffice-kit*` in `**/package.json` and `pnpm-lock.yaml`, `llm-pi-ai` pi-ai option values, each listed individually once Task 9 finds them).
  - `export const renameProtect: RegExp[]`: the subset of allowlist patterns that the rename must skip (libreoffice-kit, the pi-ai option values, the LICENSE line).
- [ ] **Step 1: Write failing tests**: `reports name hit with line number`, `binary hit reported`, `allowlisted hit passes`, `stale entry fails`, `renamed vendor url api.coder-harness.com is a url hit`, `leftover dsh command is a command hit`, and `Markdown report lists hits as path:line`.
- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(sanitize): residual, URL and command audits`.

### Task 7: Local staging script and deletion rules 00, 10, 20, 70

**Files:**
- Create: `scripts/stage.sh`, `rules/00-workflows.ts`, `rules/10-remove-telemetry.ts`, `rules/20-remove-desktop.ts`, `rules/70-scope-web-only.ts`
- Modify: `rules/index.ts`

**Interfaces:**
- Produces: `scripts/stage.sh <out-dir> [cli args...]` deletes `<out-dir>`, then runs `git archive HEAD | tar -x -C <out-dir>`, then `pnpm --dir tools/sanitize sanitize --root <out-dir> --report <out-dir>.report.json "$@"`. Later tasks and the workflow use this script.
- Rule contents (exact lists in DESIGN §Phase order; use `deleteWorkspacePackages` for package directories, `removeCordisRows` for rows, `deletePaths` for the rest):
  - `workflows/delete`: `.github/workflows/**`, `.github/actions/**`, and upstream issue/PR templates. Keep nothing under `.github/` except files the builder confirms are not upstream-CI-specific (expected: none).
  - `telemetry/delete-packages`: the nine packages in rule 10, plus their rows in `bundle/base`, `bundle/web-app` and `bundle/sdk-minimal`, plus `apps/cli/tests/fixtures/dsh-badge/cordis.yml`'s telemetry row, plus `docs/subsystems/{session,product}-telemetry*`.
  - `desktop/delete`: `apps/desktop`, `apps/desktop-host`, `apps/desktop-publisher`; Desktop-only `cua-helper` packaging workflow material; `web-app` rows gated on `profileContext.name !== 'desktop'`; root scripts `dev:desktop`, `start:desktop`; Makefile targets `desktop`, `dev-desktop`.
  - `scope/web-only`: `python/`, `website/`, `apps/plugin-market-generator`; their `pnpm-workspace.yaml` globs; root scripts `website*`, `docs:*`, Python and exe scripts; Makefile references.
- [ ] **Step 1:** Implement the four rules and register them in `rules/index.ts`.
- [ ] **Step 2: Verify:** run `scripts/stage.sh /tmp/ch-out --until delete`, using the scratchpad directory instead of `/tmp` when one exists. Expected:
  - exit 0, and every rule `matched > 0` in the report;
  - `test ! -e /tmp/ch-out/.github/workflows && test ! -e /tmp/ch-out/apps/desktop && test ! -e /tmp/ch-out/python`;
  - `grep -rl 'deepseeksvc\|harness.deepseek.com\|download.deepseek.com' /tmp/ch-out --include=*.ts --include=*.yml --include=*.mjs` prints nothing outside the packages that rule 30 deletes.
- [ ] **Step 3:** Commit `feat(sanitize): workflow, telemetry, desktop and scope deletion rules`.

### Task 8: Provider and feature deletion rules 30, 40

**Files:**
- Create: `rules/30-remove-deepseek-provider.ts`, `rules/40-remove-deepseek-features.ts`
- Modify: `rules/index.ts`

- [ ] **Step 1:** Implement rule 30 (the eight packages in DESIGN rule 30 and their rows, including `plugin-package-inventory-deepseek`). Edit `agent-default-model`'s config with `editYaml`: read `packages/core/*/agent-default-model*` (find the package) for its config schema. If `provider`/`model` are optional, remove those two keys; otherwise remove the row. Record which one applied in `notes`.
- [ ] **Step 2:** Implement rule 40 (packages `web/web-deepseek-api`, `web/web-search-deepseek`, `experimental/speech-to-text-deepseek`, `experimental/text-to-speech-deepseek`; voice-input and read-aloud client UIs whose only backends are those packages; `client/ui-settings-account`, `client/ui-account-notifications`; the translator's `src/deepseek.ts` with its registration removed through `removeImportsOf`). Remove the DeepSeek sections of `ui-settings-models` and `ui-settings-web-search` with `removeImportsOf` plus `editJson`/`replaceText` on their locale entries. Delete locale keys whose value names a DeepSeek URL, together with their usages.
- [ ] **Step 3: Verify:** `scripts/stage.sh /tmp/ch-out --until delete`. Expected: exit 0; `ls /tmp/ch-out/packages/*/ | grep -i deepseek` prints nothing.
- [ ] **Step 4:** Commit `feat(sanitize): remove DeepSeek provider, account and features`.

### Task 9: Detach consumers and dead tests (rules 50, 60) until typecheck passes

**Files:**
- Create: `rules/50-detach-consumers.ts`, `rules/60-remove-dead-tests-docs.ts`, `scripts/gate.sh`
- Modify: `rules/index.ts`, `rules/allowlist.ts` (pi-ai option values)

**Interfaces:**
- Produces: `scripts/gate.sh <out-dir> [--skip-build]` runs, in `<out-dir>`: `pnpm install --lockfile-only`, `pnpm install --frozen-lockfile`, `pnpm run typecheck`, then `pnpm run build` unless `--skip-build`. It exits non-zero on the first failure.

- [ ] **Step 1:** Implement rule 50:
  - `removeDependency` and `removeTsconfigRefs` for every package in `ctx.deleted` (filled by rules 10–40 through `deleteWorkspacePackages`); deletion already detaches direct dependents, so this pass covers source imports and policy lists;
  - remove deleted names from `scripts/*.ts` policy lists (`plugin-entry-existing-exports.ts`, `package-dependency-policy.ts`, `product-package-policy.ts`, `optional-bundles.spec.ts`) and `packages/util/official-bundles/src/bundles.ts`, using `replaceText` with exact string-literal removal;
  - `removeImportsOf` over `packages/**/src/**/*.{ts,tsx}` and `apps/**/src/**/*.{ts,tsx}` for all deleted names, with `removeCallsMatching: [/productAnalytics/, /trackProductEvent/]`;
  - drop the `'deepseek'` provider entry from `packages/llm/llm-pi-ai/src/provider-data.generated.ts` and DeepSeek branches in `llm-pi-ai`/`llm-retry` source;
  - drop `command-feedback`'s anonymous-id import.
- [ ] **Step 2:** Implement rule 60: delete every `tests/**`, `*.spec.ts`, `*.e2e.ts`, `*.test.ts` file and fixture that imports a deleted package or reads `DEEPSEEK_API_KEY`; delete `snapshots/**` cases that reference a deleted package or a `deepseek` model id; delete docs and Agent Notes whose path or title contains `deepseek` or whose subject is a deleted package (`docs/deepseek-llm-api-wire-extensions.md`, `.agents/notes/**/*deepseek*`, deleted packages' entries in `docs/config-catalog.md` and `docs/capability-seams.md` through `replaceText` on their table rows).
- [ ] **Step 3: Verify (iterate):** run `scripts/stage.sh /tmp/ch-out --until detach && scripts/gate.sh /tmp/ch-out --skip-build`. On each typecheck error in a surviving file, extend rule 50 (a new module pattern or a `removeCallsMatching` entry) or rule 60 (a test or doc to delete), never by editing `/tmp/ch-out` by hand. Repeat until `pnpm run typecheck` exits 0. Expected final output: typecheck passes.
- [ ] **Step 4:** Commit `feat(sanitize): detach consumers and remove dead tests and docs`.

### Task 10: Vendor URLs and renames (rules 78, 80, 82, 85) until audit and build pass

**Files:**
- Create: `rules/78-vendor-urls.ts`, `rules/80-rename-paths.ts`, `rules/82-rename-command.ts`, `rules/85-rename-contents.ts`
- Modify: `rules/index.ts`, `rules/allowlist.ts`

Phases: rule 78 → `detach` (runs before every rename); rule 80 → `rename-paths`; rules 82 and 85 → `rename-contents`, with 82 declared first.

- [ ] **Step 1:** Implement rule 78 as a table `vendorUrls: Array<{ match: RegExp; action: 'fork' | 'delete-line' | 'delete-key'; files?: string }>`:
  - upstream repo and docs links (`github.com/deepseek-ai/deepseek-harness`, `deepseek-harness.github.io/deepseek-harness`) → `fork` (`https://github.com/iFlip721/dk-coder-harness`);
  - service and doc links → `delete-line`/`delete-key`.

  Any `*.deepseek.com` or `deepseeksvc.com` URL left after the table throws `no-match` style `SanitizeError('audit')` listing them.
- [ ] **Step 2:** Implement rule 80 (`renamePaths`, ignoring `LICENSE`), rule 82 (`bin` keys in every `package.json` named `dsh` or `dsh-*` → `cdh`/`cdh-*`; root script `dsh` → `cdh`; `replaceText(ctx, ['**/*'], renameCommands)`), and rule 85 (`replaceText(ctx, ['**/*'], t => renameText(t, renameProtect))`, ignoring `LICENSE`).
- [ ] **Step 3: Verify (iterate):** `scripts/stage.sh /tmp/ch-out && scripts/gate.sh /tmp/ch-out`. Expected:
  - the CLI exits 0 and the report's audit section shows `ok: true`;
  - `grep -rniE 'deep[ _-]?seek' /tmp/ch-out | grep -v -f <(allowlisted paths)` prints nothing;
  - typecheck and build pass.

  Fix failures by refining classification in `src/rename.ts` (add a test case first in `tests/rename.test.ts` for each misclassification found), or by adding allowlist entries only for DESIGN-sanctioned categories.
- [ ] **Step 4:** Run the determinism check: stage twice into `/tmp/ch-a` and `/tmp/ch-b`. `diff -r /tmp/ch-a /tmp/ch-b` must print nothing (Review Focus 4).
- [ ] **Step 5:** Commit `feat(sanitize): vendor URL handling, path, command and content renames`.

### Task 11: Docker overlay and smoke test (rule 75)

**Files:**
- Create: `overlay/Dockerfile`, `overlay/.dockerignore`, `overlay/compose.yaml`, `overlay/docker/entrypoint.sh`, `rules/75-docker-overlay.ts`, `scripts/docker-smoke.sh`
- Modify: `rules/index.ts`

**Interfaces:**
- Produces: `scripts/docker-smoke.sh <out-dir>` builds `coder-harness:ci`, creates the internal network `ch-smoke-<random>`, runs the container as `ch-smoke` with `CODER_HARNESS_TRUSTED_HOSTS=ch-smoke`, waits up to 120s for the startup URL in the logs, fetches that URL with token from a `curlimages/curl` container on the same network, asserts HTTP 200 and that the body contains the `<title>` from `apps/web/index.html` (post-rename), asserts the logs contain no `ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED` for a non-local host, and always removes the container and network. Exit 0 only if everything passes.
- Image contract (DESIGN §Docker image):
  - base `node:24-bookworm-slim`, multi-stage;
  - pnpm 11.28.5 through corepack;
  - runs as a non-root user `coder` (uid 10001);
  - `EXPOSE 3080`;
  - `VOLUME ["/home/coder/.dsh", "/workspace"]`, with `DSH_HOME` set to `/home/coder/.dsh` if the harness reads it (check `packages/boot/app-boot` for the home resolution);
  - `HEALTHCHECK` hits `http://127.0.0.1:${PORT:-3080}/` and accepts any HTTP response;
  - `entrypoint.sh` execs `cdh web --host 0.0.0.0 --port "${PORT:-3080}" --no-open`, plus `--trusted-host <h>` for each comma-separated `CODER_HARNESS_TRUSTED_HOSTS` entry.

- [ ] **Step 1:** Write the overlay files and rule 75 (a `custom` rule that copies `tools/sanitize/overlay/**` relative to the CLI's own location into `--root`; `matched` = files copied). Register it in the `detach` phase after rule 70.
- [ ] **Step 2:** Run `scripts/stage.sh /tmp/ch-out && scripts/gate.sh /tmp/ch-out && scripts/docker-smoke.sh /tmp/ch-out`. Expected: smoke passes.
- [ ] **Step 3:** Check the sandbox: in the running smoke container, ask the agent API (or run the sandbox package's self-check, whichever `packages/sandbox` documents) to run a confined command. If Landlock or user namespaces are refused, add only the narrowest `security_opt` or `cap_add` to `compose.yaml` and the matching `docker run` flags to `docker-smoke.sh`, and document why in a comment. Never set a sandbox-disable variable.
- [ ] **Step 4:** Commit `feat(sanitize): Docker overlay and smoke test`.

### Task 12: Finalize rules, publish script, workflow

**Files:**
- Create: `rules/90-lockfile.ts`, `rules/99-self-removal.ts`, `scripts/publish.sh`, `.github/workflows/sanitize.yml`
- Modify: `rules/index.ts`

**Interfaces:**
- Produces: `scripts/publish.sh --out <dir> --report-md <file> --upstream-sha <sha> [--dry-run]`. Run from the `master` checkout with `GH_TOKEN` set:
  1. `git fetch origin sanitize/coder-harness`.
  2. **Bootstrap:** if `git merge-base origin/master origin/sanitize/coder-harness` succeeds, create an orphan commit holding only `README.md` ("This branch is generated by tools/sanitize on master. Do not commit here."), and push it with `--force-with-lease=sanitize/coder-harness:<current sha>`.
  3. Create a worktree of `origin/sanitize/coder-harness` on a new branch `sanitize/run-<sha7>`, then `git rm -rq .`, `cp -a <out>/. .`, `git add -A`.
  4. If `git diff --cached --quiet`, print `No changes` and exit 0.
  5. Commit `sanitize: upstream <sha7>`, with the report summary in the commit body.
  6. Push the branch, then `gh pr create --base sanitize/coder-harness --head sanitize/run-<sha7> --title "Sanitize upstream <sha7>" --body-file <report-md>`.
  7. `gh pr merge --merge --delete-branch`.
  8. Verify that `git ls-remote origin sanitize/coder-harness` equals the PR's `mergeCommit.oid`.

  `--dry-run` runs steps 1–5 (step 2 only reports what it would do) and pushes nothing.
- Rule 90: `optional: false`; `matched = 1` when `pnpm-lock.yaml` exists; adds a note that `gate.sh` regenerates the lockfile. Rule 99: deletes `tools/sanitize/**`; `matched` = files removed.
- Workflow `sanitize.yml`:
  - `name: Sanitize Coder-Harness`
  - triggers: `workflow_run: { workflows: ["Sync fork with upstream"], types: [completed] }` and `workflow_dispatch: { inputs: { publish: { type: boolean, default: true } } }`
  - job `if: github.repository == 'iFlip721/dk-coder-harness' && (github.event_name == 'workflow_dispatch' || github.event.workflow_run.conclusion == 'success')`
  - `concurrency: { group: sanitize, cancel-in-progress: false }`, `timeout-minutes: 180`, `permissions: { contents: write, pull-requests: write }`
  - steps:
    1. checkout `master` with `fetch-depth: 0` and `token: ${{ secrets.SYNC_TOKEN }}`
    2. set up Node `24.x` and pnpm `11.28.5`
    3. `pnpm install --ignore-workspace --frozen-lockfile` and `pnpm test` in `tools/sanitize`
    4. `scripts/stage.sh "$RUNNER_TEMP/out" --upstream-sha "$(git rev-parse HEAD)"`
    5. `scripts/gate.sh "$RUNNER_TEMP/out"`
    6. `scripts/docker-smoke.sh "$RUNNER_TEMP/out"`
    7. `scripts/publish.sh ...`, adding `--dry-run` when `inputs.publish == false`, with `GH_TOKEN: ${{ secrets.SYNC_TOKEN }}`
    8. always: upload `$RUNNER_TEMP/out.report.json`, the `.md` report and the gate logs as an artifact
  - git identity: `github-actions[bot]`.
- [ ] **Step 1:** Implement rules 90 and 99 and register them.
- [ ] **Step 2:** Write `publish.sh` and the workflow.
- [ ] **Step 3: Verify locally:** `actionlint .github/workflows/sanitize.yml` (install through `brew install actionlint`) exits 0. `shellcheck tools/sanitize/scripts/*.sh tools/sanitize/overlay/docker/entrypoint.sh` exits 0. `scripts/publish.sh --out /tmp/ch-out --report-md /tmp/ch-out.report.md --upstream-sha $(git rev-parse HEAD) --dry-run` reports "would bootstrap" (the branch still shares history), creates a local commit, pushes nothing, and `git ls-remote origin sanitize/coder-harness` is unchanged.
- [ ] **Step 4:** Run the full local pipeline end to end (stage, gate, smoke, publish `--dry-run`). Expected: all pass. Then run `cd tools/sanitize && pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(sanitize): finalize rules, publish script and workflow`.

### Task 13: First live run (owner confirmation required)

- [ ] **Step 1:** Ask the owner to confirm `SYNC_TOKEN` has **Pull requests: read and write**, and get explicit approval to (a) push `master` and (b) let the first run replace `sanitize/coder-harness` with fresh history.
- [ ] **Step 2:** After approval, run `git pull --rebase` then `git push origin master`.
- [ ] **Step 3:** The owner triggers **Actions → Sanitize Coder-Harness → Run workflow** with `publish: false`. Expected: green, and the artifact report shows `audit ok: true`.
- [ ] **Step 4:** The owner re-runs with `publish: true`. Expected: one merged PR into `sanitize/coder-harness`; the branch has no history in common with `master` (`git merge-base origin/master origin/sanitize/coder-harness` fails); `git grep -iE 'deep[ _-]?seek' origin/sanitize/coder-harness` shows only allowlisted lines.
- [ ] **Step 5:** Trigger once more with no upstream change. Expected: the run ends with `No changes` and opens no PR.
