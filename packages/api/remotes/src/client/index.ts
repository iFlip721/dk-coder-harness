/** Platform-neutral assembly of generated Host Remote contributions. */

import type { Context } from '@coder-harness/cordis'
import agentPresetsRemote from '@coder-harness/dsh-agent-preset-registry/remote'
import userQuestionsRemote from '@coder-harness/dsh-user-questions/remote'
import commandsRemote from '@coder-harness/dsh-commands/remote'
import agentTeamsRemote from '@coder-harness/dsh-agent-team/remote'
export type {} from '@coder-harness/dsh-agent-team/remote'
import settingsControllerRemote from '@coder-harness/dsh-api-settings-controller/remote'
import officeKitRemote from '@coder-harness/dsh-office-kit/remote'
import goalsRemote from '@coder-harness/dsh-goal/remote'
import scheduleRemote from '@coder-harness/dsh-schedule/remote'
import llmRemote from '@coder-harness/dsh-llm/remote'
import dynamicRemote from '@coder-harness/dsh-cordis-host-runner/remote'
import pluginManagerRemote from '@coder-harness/dsh-plugin-manager/remote'
import mcpManagerRemote from '@coder-harness/dsh-mcp-manager/remote'
import toolResultsRemote from '@coder-harness/dsh-client-ui-trajectory/remote'
import pluginRegistryProbeRemote from '@coder-harness/dsh-client-ui-plugin-manager/remote'
import connectorAccountsRemote from '@coder-harness/dsh-client-ui-connector-account/remote'
import pluginMarketRemote from '@coder-harness/dsh-plugin-market/remote'
import actionCardsRemote from '@coder-harness/dsh-action-cards/remote'
import pluginRecommendationsRemote from '@coder-harness/dsh-plugin-recommendations/remote'
import pluginInventoryRemote from '@coder-harness/dsh-host-plugin-inventory/remote'
import messageFeedbackRemote from '@coder-harness/dsh-message-feedback/remote'
import permissionPresetsRemote from '@coder-harness/dsh-permission-presets/remote'
import sessionFeedbackRemote from '@coder-harness/dsh-command-feedback/remote'
import fileUploadsRemote from '@coder-harness/dsh-client-file-upload/remote'
import fileReferencesRemote from '@coder-harness/dsh-file-reference/remote'
import sessionReferencesRemote from '@coder-harness/dsh-session-reference/remote'
import subagentsRemote from '@coder-harness/dsh-subagent/remote'
import sessionStatusRemote from '@coder-harness/dsh-client-ui-session-status/remote'
export type {} from '@coder-harness/dsh-client-ui-session-status/remote'
import sessionRemote from '@coder-harness/dsh-api-session-controller/remote'
import jobRemote from '@coder-harness/dsh-api-job-controller/remote'
import workspaceRemote from '@coder-harness/dsh-api-workspace-controller/remote'
import terminalRemote from '@coder-harness/dsh-api-terminal-controller/remote'
import workspaceFilesRemote from '@coder-harness/dsh-api-workspace-files/remote'
import webRemote from '@coder-harness/dsh-web/remote'
import type { ClientRemote } from '@coder-harness/dsh-api-gateway/client'

export type { ClientRemote } from '@coder-harness/dsh-api-gateway/client'
export type {
  BundleDetail, BundleInfo, BundleRowInfo, ChangeResult, IncompatiblePlugin, InspectOptions, InstallBundleOptions, InstallSpecKind,
  ManagementError, PackageResult,
  PluginChange, PluginEntryId, PluginInfo, PluginInspectProblem, PluginInstallCancellation, PluginInstallFailureKind,
  PluginInstallLogChunk, PluginInstallProgress, PluginInstallRequestId, PluginRegistries, PluginSpecInspection,
  PluginUpdateProgress, PluginUpdateResult, PluginUpdateStep, PluginVersion, PluginVersionList, RegistryAttempt,
  ReadOnlyReason, Registry, RestartReason,
} from '@coder-harness/dsh-plugin-manager/types'
export type { McpManagedServerStatus, McpManagedServerView } from '@coder-harness/dsh-mcp-manager/types'
export type {} from '@coder-harness/dsh-plugin-manager/remote'
export type {} from '@coder-harness/dsh-mcp-manager/remote'
export type {} from '@coder-harness/dsh-client-ui-plugin-manager/remote'
export type {} from '@coder-harness/dsh-client-ui-connector-account/remote'
export type {} from '@coder-harness/dsh-client-ui-trajectory/remote'
export type {} from '@coder-harness/dsh-plugin-market/remote'
export type {} from '@coder-harness/dsh-action-cards/remote'
export type {} from '@coder-harness/dsh-plugin-recommendations/remote'
export type {
  MarketCompatibility, MarketIndexSummary, MarketInstallation, MarketInstallationStatus, MarketListingEntry, MarketListingVersion,
  MarketQuery, MarketSearchResult, MarketSort, PluginDetail, PluginDetailDocumentId, PluginDetailOrigin,
} from '@coder-harness/dsh-plugin-market/types'
export type { PluginInventorySnapshot } from '@coder-harness/dsh-host-plugin-inventory/types'
export type {} from '@coder-harness/dsh-agent-preset-registry/remote'
export type {} from '@coder-harness/dsh-user-questions/remote'
export type {} from '@coder-harness/dsh-commands/remote'
export type {} from '@coder-harness/dsh-web/remote'
export type {} from '@coder-harness/dsh-api-settings-controller/remote'
export type {} from '@coder-harness/dsh-goal/remote'
export type {} from '@coder-harness/dsh-schedule/remote'
export type {} from '@coder-harness/dsh-office-kit/remote'
export type {} from '@coder-harness/dsh-llm/remote'
export type {} from '@coder-harness/dsh-host-plugin-inventory/remote'
export type {} from '@coder-harness/dsh-message-feedback/remote'
export type {} from '@coder-harness/dsh-permission-presets/remote'
export type {} from '@coder-harness/dsh-command-feedback/remote'
export type {} from '@coder-harness/dsh-client-file-upload/remote'
export type {} from '@coder-harness/dsh-file-reference/remote'
export type {} from '@coder-harness/dsh-session-reference/remote'
export type {} from '@coder-harness/dsh-subagent/remote'
export type * from '@coder-harness/dsh-subagent/client'
export type {} from '@coder-harness/dsh-api-session-controller/remote'
export type * from '@coder-harness/dsh-api-session-controller/types'
export type {} from '@coder-harness/dsh-api-job-controller/remote'
export type * from '@coder-harness/dsh-api-job-controller/types'
export type {} from '@coder-harness/dsh-api-workspace-controller/remote'
export type * from '@coder-harness/dsh-api-workspace-controller/types'
export type {} from '@coder-harness/dsh-api-workspace-files/remote'
export type * from '@coder-harness/dsh-api-workspace-files/types'
export type {} from '@coder-harness/dsh-api-terminal-controller/remote'
export type * from '@coder-harness/dsh-api-terminal-controller/types'
// The forwarded-event allowlist's selection seat: without it in the consumer's
// compilation face `TypertRemoteEvent` is `never` and every `$on` call fails.
export type { ApiRemoteForwardedEvent } from '../types.ts'
// The owner packages' client-safe `./types` exports supply the `Events`
// signatures `$on` hands to a listener, so a consumer reads the very
// declaration the Host emits rather than a flattened restatement of it.
export type {} from '@coder-harness/dsh-commands/types'
export type {} from '@coder-harness/dsh-web/types'
export type {} from '@coder-harness/dsh-cordis-host-runner/types'
export type {} from '@coder-harness/dsh-credentials/types'
export type {} from '@coder-harness/dsh-llm/types'
export type {} from '@coder-harness/dsh-agent-preset-registry/types'
export type {} from '@coder-harness/dsh-permission-presets/types'
export type {} from '@coder-harness/dsh-settings/types'
export type {} from '@coder-harness/dsh-user-approval/types'
export type {} from '@coder-harness/dsh-user-questions/types'
export type {} from '@coder-harness/dsh-api-session-controller/types'

/**
 * The carrier's Client-facing types, re-exported so a business package names one
 * assembly package instead of both this facade and the Connection plugin. Type-only:
 * the carrier's runtime values stay behind their own module edge.
 */
export type {
  ConnectionHandle, ConnectionSinks, ContentBlock,
  MessageId,
  RpcId, RpcRequest, RpcResponse, RpcResult, SessionId,
  StreamChunk,
} from '@coder-harness/dsh-client-connection/client'
export type {} from '@coder-harness/dsh-api-gateway/client'
export type {} from '@coder-harness/dsh-cordis-host-runner/remote'

// The payload vocabulary of the selected namespaces, re-exported so a Client
// contribution can name what it sends and receives without importing a Host
// package: this assembly is the one place both planes legitimately meet.
export type {
  ApprovalRequestId,
  CordisHalfState,
  CordisDynamicPackageId,
  CordisDynamicPluginId,
  CordisDynamicPluginRunId,
  CordisDynamicRunMode,
  CordisInspectMethodManifest,
  CordisInspectPlatform,
  CordisInspectProviderManifest,
  CordisInspectProviderView,
  CordisInspectQueryRequest,
  CordisInspectQueryResolution,
  CordisInspectQueryResolved,
  CordisInspectRequestId,
  CordisInspectResolveAck,
  CordisRunDiagnostic,
  CordisRunStatus,
  DynamicCordisClientSource,
  DynamicCordisHostHalfResult,
  DynamicCordisInventoryRow,
  DynamicCordisInvokeResult,
  DynamicCordisPackage,
  DynamicCordisRequestResolved,
  DynamicCordisResolveAck,
  DynamicCordisRetracted,
  DynamicCordisRunRequest,
  DynamicCordisRunResolution,
  DynamicCordisRunAttempt,
  DynamicCordisRunResponse,
  DynamicCordisStopResponse,
  DynamicCordisUndefineReceipt,
  RequestRunOutcome,
} from '@coder-harness/dsh-cordis-host-runner/types'
// Credential state vocabulary for the credentials namespace (values never ride it).
export type { CredentialInfo } from '@coder-harness/dsh-credentials/types'
// Redacted namespace vocabulary for the settings namespace (secrets never ride
// it). It travels with its seam, whose `./types` the Client face already reads.
export type {
  SettingsDescribeValue, SettingsNamespaceView, SettingsPathOpView, SettingsSecretView,
} from '@coder-harness/dsh-settings/types'
// Provider registry and discovery vocabulary for the llm namespace.
export type {
  LlmConfigurableProvider, LlmDiscoveredModel,
  LlmModelDiscoveryRequest, LlmNativeAuth, LlmProviderInfo,
} from '@coder-harness/dsh-llm/types'
// Reference-discovery result vocabulary for the fileReferences and
// sessionReferenceResolver namespaces.
export type { FileReferenceCandidate } from '@coder-harness/dsh-file-reference/types'
export type { SessionReferenceMentionCandidate } from '@coder-harness/dsh-session-reference/types'

// The Remote failure vocabulary, re-exported so business packages keep naming
// this assembly alone. Types only: a value export would make spec imports load
// this module's owner /remote artifacts; specs take RemoteError from
// dsh-client-test-runtime instead.
export type {
  RemoteErrorCode, RemoteErrorDetailsMap, RemoteFailure, RemoteResult,
} from '@coder-harness/dsh-typert-protocol'
export type { RemoteHostFacts } from '@coder-harness/dsh-api-gateway/client'

declare module '@coder-harness/cordis' {
  interface Context {
    /** Generated Remote namespaces selected by this Client assembly. */
    remote: ClientRemote
  }
}

/** Required service: the typed Client Remote contribution mount. */
export const inject = ['remote']

/**
 * Mount the Host capabilities explicitly selected for this Client assembly.
 * @param ctx - Client Cordis root carrying the typed API service.
 * @returns disposer after every selected Remote namespace is ready.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  const disposers: Array<() => Promise<void>> = []
  try {
    for (const contribution of [
      agentPresetsRemote, commandsRemote, agentTeamsRemote, settingsControllerRemote,
      goalsRemote, llmRemote, dynamicRemote, scheduleRemote,
      pluginInventoryRemote, pluginManagerRemote, mcpManagerRemote, pluginMarketRemote, pluginRegistryProbeRemote,
      connectorAccountsRemote,
      toolResultsRemote,
      messageFeedbackRemote, sessionFeedbackRemote,
      fileUploadsRemote, fileReferencesRemote, sessionReferencesRemote,
      permissionPresetsRemote, subagentsRemote, sessionRemote, sessionStatusRemote, jobRemote,
      workspaceRemote, workspaceFilesRemote, terminalRemote,
      officeKitRemote, userQuestionsRemote, webRemote, actionCardsRemote, pluginRecommendationsRemote,
    ]) {
      disposers.push(await ctx.remote.$mount(contribution))
    }
  } catch (error) {
    for (const dispose of disposers.reverse()) await dispose()
    throw error
  }
  // Unwound in reverse mount order, so a namespace never outlives one mounted
  // after it.
  return async () => {
    for (const dispose of disposers.reverse()) await dispose()
  }
}
