/** The package names the plugin manager protects, hides, orders, or marks experimental. */

/**
 * Plugin packages the plugin manager refuses to disable or remove, because management itself needs them; a bundle that
 * contains one is read-only as well. Removing a name drops only this `management-required` refusal; the manager's own
 * entry, installation-carried bundles, and unaddressable rows stay protected by their own rules.
 */
export const PROTECTED_PLUGINS: ReadonlySet<string> = new Set([
  '@coder-harness/dsh-plugin-manager', '@coder-harness/cordis-plugin-loader',
  '@coder-harness/cordis-plugin-include', '@coder-harness/dsh-api-gateway',
  '@coder-harness/dsh-host-webserver', '@coder-harness/dsh-client-modules',
  '@coder-harness/dsh-client-ui-plugin-manager',
  '@coder-harness/dsh-host-plugin-inventory', '@coder-harness/dsh-typert-registry',
  '@coder-harness/dsh-api-remotes', '@coder-harness/dsh-api-remote-access',
  '@coder-harness/cordis-plugin-timer', '@coder-harness/dsh-client-connection',
  '@coder-harness/dsh-host-frontend-static', '@coder-harness/dsh-tools',
  '@coder-harness/dsh-hmr',
])

/**
 * Built-in profile bundles, the standalone worktree tool, and the execution host option,
 * which have no plugin manager page, also while enabled. Their Host availability and activation stay intact, so a deployment's
 * configuration still enables them.
 */
export const HIDDEN_BUNDLES: ReadonlySet<string> = new Set([
  '@coder-harness/dsh-base',
  '@coder-harness/dsh-web-app',
  '@coder-harness/dsh-headless',
  '@coder-harness/dsh-sdk-app',
  '@coder-harness/dsh-sdk-preset',
  '@coder-harness/dsh-acp-app',
  '@coder-harness/dsh-sdk-minimal',
  '@coder-harness/dsh-cua-mcp',
  '@coder-harness/dsh-experimental-tool-worktree',
  '@coder-harness/dsh-client-ui-exec-host',
])

/** Bundles whose plugin manager cards and details require the Desktop renderer. */
export const DESKTOP_ONLY_BUNDLES: ReadonlySet<string> = new Set([
  '@coder-harness/dsh-office-frame-forwarding-bundle',
])

/**
 * The optional bundles the plugin manager's main and More lists rank first, in this order. {@link MORE_BUNDLES}, not
 * this list, decides whether a bundle appears on the main list.
 */
export const EXTENSION_BUNDLES: readonly string[] = [
  '@coder-harness/dsh-experimental-voice-input-bundle',
  '@coder-harness/dsh-experimental-plugin-market-bundle',
  '@coder-harness/dsh-experimental-auto-review',
]

/**
 * The optional bundles the plugin manager's main list leaves out until the profile enables them; its More list,
 * which includes every eligible bundle, ranks them last in this order.
 */
export const MORE_BUNDLES: readonly string[] = [
  '@coder-harness/dsh-experimental-inspector-profile',
  '@coder-harness/dsh-timeline',
  '@coder-harness/dsh-experimental-terminal-bundle',
  '@coder-harness/dsh-experimental-cot-translation-bundle',
  '@coder-harness/dsh-experimental-session-search',
  '@coder-harness/dsh-experimental-session-titles-bundle',
  '@coder-harness/dsh-experimental-badge-skill-bundle',
  '@coder-harness/dsh-experimental-ralph-bundle',
  '@coder-harness/dsh-office-frame-forwarding-bundle',
  '@coder-harness/dsh-session-auto-resume',
  '@coder-harness/dsh-subagent-codex',
  '@coder-harness/dsh-subagent-claude-code',
]

/** Official bundles the plugin manager marks with the Experimental badge. */
export const EXPERIMENTAL_BUNDLES: ReadonlySet<string> = new Set([
  '@coder-harness/dsh-timeline',
  '@coder-harness/dsh-experimental-terminal-bundle',
  '@coder-harness/dsh-experimental-voice-input-bundle',
  '@coder-harness/dsh-experimental-auto-review',
  '@coder-harness/dsh-experimental-inspector-profile',
  '@coder-harness/dsh-experimental-forge-bundle',
  '@coder-harness/dsh-experimental-tool-worktree',
  '@coder-harness/dsh-experimental-cot-translation-bundle',
  '@coder-harness/dsh-experimental-session-search',
  '@coder-harness/dsh-experimental-session-titles-bundle',
  '@coder-harness/dsh-experimental-badge-skill-bundle',
  '@coder-harness/dsh-experimental-ralph-bundle',
  '@coder-harness/dsh-experimental-plugin-market-bundle',
  '@coder-harness/dsh-experimental-liveshare',
  '@coder-harness/dsh-session-auto-resume',
  '@coder-harness/dsh-client-ui-connectors',
  '@coder-harness/dsh-client-ui-exec-host',
  '@coder-harness/dsh-office-frame-forwarding-bundle',
])
