/** Experimental package identities, publication policy, and npm names. */

/**
 * Experimental packages whose npm names omit the experimental prefix, by directory. Every new experimental package
 * belongs here so that promotion keeps its name; isolation checks and plugin-record ownership recognize an unprefixed
 * experimental name only through this map.
 */
export const EXPERIMENTAL_PACKAGE_NAME_EXCEPTIONS: Readonly<Record<string, string>> = {
  'packages/experimental/exec-host-local': '@coder-harness/dsh-exec-host-local',
  'packages/experimental/exec-host-ssh-config': '@coder-harness/dsh-exec-host-ssh-config',
  'packages/experimental/exec-host': '@coder-harness/dsh-exec-host',
  'packages/experimental/exec-host-ssh': '@coder-harness/dsh-exec-host-ssh',
  'packages/experimental/tool-exec-host': '@coder-harness/dsh-tool-exec-host',
  'packages/experimental/timeline': '@coder-harness/dsh-timeline',
  'packages/experimental/client-ui-office-frame-forwarding': '@coder-harness/dsh-client-ui-office-frame-forwarding',
  'packages/experimental/office-frame-forwarding-bundle': '@coder-harness/dsh-office-frame-forwarding-bundle',
  'packages/experimental/tool-session-query': '@coder-harness/dsh-tool-session-query',
  'packages/experimental/session-title-all-prompts-llm': '@coder-harness/dsh-session-title-all-prompts-llm',
  'packages/experimental/tool-terminal': '@coder-harness/dsh-tool-terminal',
  'packages/experimental/terminal-panel': '@coder-harness/dsh-terminal-panel',
  'packages/experimental/tool-ralph': '@coder-harness/dsh-tool-ralph',
  'packages/experimental/skill-badge': '@coder-harness/dsh-skill-badge',
  'packages/experimental/hook-protocol': '@coder-harness/dsh-hook-protocol',
  'packages/experimental/hooks-claude-code': '@coder-harness/dsh-hooks-claude-code',
  'packages/experimental/hooks-codex': '@coder-harness/dsh-hooks-codex',
  'packages/experimental/webhook': '@coder-harness/dsh-webhook',
  'packages/experimental/webhook-github': '@coder-harness/dsh-webhook-github',
  'packages/experimental/forge-gitlab': '@coder-harness/dsh-forge-gitlab',
  'packages/experimental/session-auto-resume': '@coder-harness/dsh-session-auto-resume',
  'packages/experimental/im': '@coder-harness/dsh-im',
  'packages/experimental/im-connector': '@coder-harness/dsh-im-connector',
  'packages/experimental/im-connector-lark': '@coder-harness/dsh-im-connector-lark',
  'packages/experimental/im-connector-qq': '@coder-harness/dsh-im-connector-qq',
  'packages/experimental/client-ui-im-connector': '@coder-harness/dsh-client-ui-im-connector',
  'packages/experimental/im-bundle': '@coder-harness/dsh-im-bundle',
  'packages/experimental/im-session-commands': '@coder-harness/dsh-im-session-commands',
  'packages/experimental/im-telegram-store': '@coder-harness/dsh-im-telegram-store',
  'packages/experimental/sandbox-policy-git': '@coder-harness/dsh-sandbox-policy-git',
  'packages/experimental/client-ui-connectors': '@coder-harness/dsh-client-ui-connectors',
  'packages/experimental/client-ui-exec-host': '@coder-harness/dsh-client-ui-exec-host',
  'packages/experimental/text-to-speech': '@coder-harness/dsh-text-to-speech',
  'packages/experimental/read-aloud': '@coder-harness/dsh-read-aloud',
  'packages/experimental/client-ui-sidechat': '@coder-harness/dsh-client-ui-sidechat',
  'packages/experimental/client-ui-slot-inspector': '@coder-harness/dsh-client-ui-slot-inspector',
  'packages/experimental/llm-mock': '@coder-harness/dsh-llm-mock',
} satisfies Record<`packages/experimental/${string}`, `@coder-harness/dsh-${string}`>

/** Legacy npm namespace, allowed only in `LEGACY_PREFIXED_EXPERIMENTAL_PACKAGE_DIRECTORIES`. */
export const EXPERIMENTAL_PACKAGE_NAME_PREFIX = '@coder-harness/dsh-experimental-'

/** Existing experimental packages that keep the legacy prefix until a rename; this list must not grow. */
export const LEGACY_PREFIXED_EXPERIMENTAL_PACKAGE_DIRECTORIES: readonly string[] = [
  'packages/experimental/api-speech-to-text',
  'packages/experimental/auto-review',
  'packages/experimental/badge-skill-bundle',
  'packages/experimental/browser-use-chrome-devtools-mcp',
  'packages/experimental/browser-use-playwright-mcp',
  'packages/experimental/browser-use-runtime',
  'packages/experimental/browser-use-stagehand-native',
  'packages/experimental/claude-code-mods',
  'packages/experimental/client-ui-claude-code-mods',
  'packages/experimental/client-ui-cot-translation',
  'packages/experimental/client-ui-forge',
  'packages/experimental/client-ui-stats',
  'packages/experimental/client-ui-voice-input',
  'packages/experimental/computer-use-cua-driver-mcp',
  'packages/experimental/computer-use-cua-driver-native',
  'packages/experimental/cot-translation-bundle',
  'packages/experimental/forge',
  'packages/experimental/forge-bundle',
  'packages/experimental/forge-github',
  'packages/experimental/forge-session',
  'packages/experimental/inspector',
  'packages/experimental/inspector-profile',
  'packages/experimental/liveshare',
  'packages/experimental/liveshare-protocol',
  'packages/experimental/plugin-market-bundle',
  'packages/experimental/ralph-bundle',
  'packages/experimental/session-inspector',
  'packages/experimental/session-search',
  'packages/experimental/session-titles-bundle',
  'packages/experimental/speech-to-text',
  'packages/experimental/speech-to-text-sensevoice',
  'packages/experimental/subagent-oar',
  'packages/experimental/terminal-bundle',
  'packages/experimental/tool-subagent-oar',
  'packages/experimental/tool-worktree',
  'packages/experimental/translator',
  'packages/experimental/voice-input-bundle',
  'packages/experimental/webworker-packer',
  'packages/experimental/webworker-runtime',
  'packages/experimental/worktree',
]
const unprefixedNames = new Set(Object.values(EXPERIMENTAL_PACKAGE_NAME_EXCEPTIONS))

/**
 * Identify an experimental npm package independently of its installed directory.
 * @param name - complete npm package name, without a version or subpath.
 * @returns Whether the name uses the legacy prefix or appears in `EXPERIMENTAL_PACKAGE_NAME_EXCEPTIONS`.
 */
export function isExperimentalPackageName(name: string): boolean {
  return name.startsWith(EXPERIMENTAL_PACKAGE_NAME_PREFIX) || unprefixedNames.has(name)
}

/**
 * Find experimental identities in module ids, paths, subpaths, or npm alias specifications.
 * @param reference - package reference or bundler/runtime module identifier.
 * @returns Whether a delimited package name identifies an experimental capability.
 */
export function hasExperimentalPackageReference(reference: string): boolean {
  const normalized = reference.replaceAll('\\', '/')
  return [...normalized.matchAll(/(?:^|[/:\u0000])(@coder-harness\/[^/@?#:\s]+)(?=$|[/@?#:])/g)]
    .some(([, name]) => name !== undefined && isExperimentalPackageName(name))
}

/**
 * Derive the package-owned plugin record namespace without changing persisted names.
 * @param name - complete experimental npm package name.
 * @returns Capability suffix, or undefined for a non-experimental name.
 */
export function experimentalPackageRecordNamespace(name: string): string | undefined {
  if (!isExperimentalPackageName(name)) return undefined
  return name.slice(name.startsWith(EXPERIMENTAL_PACKAGE_NAME_PREFIX) ? EXPERIMENTAL_PACKAGE_NAME_PREFIX.length : '@coder-harness/dsh-'.length)
}

/** Experimental packages excluded from public releases and npm baselines. */
export const PRIVATE_EXPERIMENTAL_PACKAGE_DIRECTORIES: readonly string[] = []

/**
 * Whether an experimental package publishes under the default-public policy.
 * @param directory - repository-relative package directory.
 * @param privateDirectories - experimental directories excluded from publication.
 * @returns Whether the package publishes with the dsh family.
 */
export function isPublicExperimentalPackageDirectory(
  directory: string,
  privateDirectories: readonly string[] = PRIVATE_EXPERIMENTAL_PACKAGE_DIRECTORIES,
): boolean {
  return /^packages\/experimental\/[^/]+$/.test(directory)
    && !privateDirectories.includes(directory)
}
