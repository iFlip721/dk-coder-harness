/** The bundle package names the dsh installation selects, offers, installs on demand, or retires. */

/** Installation-owned defaults used when a shipped profile is first opened. */
export interface ProfileTemplate {
  /** Ordered bundle layer list. */
  bundles: readonly string[]
}

/** The shipped profile templates auto-initialized on first use, by name. */
export const PROFILE_TEMPLATES = {
  acp: {
    bundles: ['@coder-harness/dsh-base', '@coder-harness/dsh-acp-app'],
  },
  web: {
    bundles: ['@coder-harness/dsh-base', '@coder-harness/dsh-web-app'],
  },
  headless: {
    bundles: ['@coder-harness/dsh-base', '@coder-harness/dsh-headless'],
  },
  sdk: {
    bundles: ['@coder-harness/dsh-base', '@coder-harness/dsh-sdk-app'],
  },
  'sdk-preset': {
    bundles: ['@coder-harness/dsh-base', '@coder-harness/dsh-sdk-app', '@coder-harness/dsh-sdk-preset'],
  },
  'sdk-minimal': {
    bundles: ['@coder-harness/dsh-sdk-minimal'],
  },
  'cua-mcp': {
    bundles: ['@coder-harness/dsh-cua-mcp'],
  },
} as const satisfies Record<string, ProfileTemplate>

/**
 * Installation-owned bundle tuples that an earlier release wrote into a shipped profile; app-boot replaces an exact
 * match with the {@link PROFILE_TEMPLATES} entry of the same name and leaves every other list untouched.
 */
export const INSTALLATION_OWNED_PROFILE_TUPLES: Readonly<Record<string, readonly string[]>> = {
  headless: ['@coder-harness/dsh-base', '@coder-harness/dsh-web-app', '@coder-harness/dsh-headless'],
}

/** Bundles an earlier release shipped and the installation no longer carries; app-boot removes them from profiles. */
export const RETIRED_BUNDLES: ReadonlySet<string> = new Set([
  // The Web composition mounts Schedule itself
  // ([upgrade guide](../../../../docs/upgrade-guide/v0.2.0-rc.2/schedule-bundle-retired/guide.md)).
  '@coder-harness/dsh-experimental-schedule-bundle',
  '@coder-harness/dsh-experimental-agent-team-profile',
  '@coder-harness/dsh-experimental-ralph-bundle',
  // The Web composition mounts personalized recommendations itself
  // ([upgrade guide](../../../../docs/upgrade-guide/v0.2.2-rc.5/personalized-recommendations-bundle-retired/guide.md)).
  '@coder-harness/dsh-personalized-recommendations',
  // The Web composition mounts the Coder-Harness chat import row itself; the package stays installed as its plugin
  // ([upgrade guide](../../../../docs/upgrade-guide/v0.2.3-alpha.4/coder-harness-chat-import-bundle-retired/guide.md)).
])

/** The bundle list a `cdh plugin` init uses for a name with no shipped template. */
export const DEFAULT_PROFILE_BUNDLES: readonly string[] = ['@coder-harness/dsh-base']

/**
 * The bundles the dsh installation ships for a person to switch on: each a
 * runtime dependency of the installation that declares `dsh.bundle.patch`,
 * an `icon`, and `./locale/*.json` display metadata, selected by no shipped
 * template, and offered switched off by the plugin manager when listed
 * ([rationale](../../../../.agents/notes/archived/process/2026-09-15-shipped-optional-bundles.md),
 * [admission](../../../../.agents/notes/implemented/architecture/2026-09-21-experimental-capabilities-as-optional-bundles.md)).
 */
export const OPTIONAL_BUNDLES = [
  '@coder-harness/dsh-timeline',
  '@coder-harness/dsh-office-frame-forwarding-bundle',
  '@coder-harness/dsh-experimental-session-search',
  '@coder-harness/dsh-experimental-terminal-bundle',
  '@coder-harness/dsh-experimental-badge-skill-bundle',
  '@coder-harness/dsh-experimental-session-titles-bundle',
  '@coder-harness/dsh-experimental-voice-input-bundle',
  '@coder-harness/dsh-experimental-cot-translation-bundle',
  '@coder-harness/dsh-experimental-auto-review',
  '@coder-harness/dsh-experimental-inspector-profile',
  '@coder-harness/dsh-experimental-liveshare',
  '@coder-harness/dsh-experimental-plugin-market-bundle',
  '@coder-harness/dsh-experimental-tool-worktree',
  '@coder-harness/dsh-experimental-forge-bundle',
  '@coder-harness/dsh-session-auto-resume',
  '@coder-harness/dsh-client-ui-connectors',
  '@coder-harness/dsh-client-ui-exec-host',
] as const satisfies readonly string[]

/** Public DSH release members available through the ordinary on-demand bundle installer. */
export const ON_DEMAND_BUNDLES = [
  '@coder-harness/dsh-subagent-claude-code',
  '@coder-harness/dsh-subagent-codex',
] as const satisfies readonly string[]

/**
 * The official connector bundles: public DSH release members published at the DSH version and installed separately.
 * The installation does not ship them, and the plugin manager does not list one until a profile installs it.
 * `OFFICIAL_CONNECTOR_CATALOG` embeds their metadata in this order.
 */
export const CONNECTOR_BUNDLES = [
  '@coder-harness/dsh-feishu',
  '@coder-harness/dsh-wecom',
  '@coder-harness/dsh-dingtalk',
  '@coder-harness/dsh-tencent-meeting',
  '@coder-harness/dsh-notion',
  '@coder-harness/dsh-tencent-docs',
  '@coder-harness/dsh-linear',
] as const satisfies readonly string[]
