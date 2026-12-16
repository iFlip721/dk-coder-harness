/**
 * Test-only client roster of the assembled viewer page.
 *
 * A served viewer page is the owner's own Web shell with the owner's client plugins; this roster is the
 * subset the viewer page specs need: the wire plugin, the Gateway, remote access, the Session/Workspace controllers,
 * Session status, the menu service, presentation plugins, and the Liveshare `./client` face, which mounts the viewer
 * surfaces when the carrier names a share. Every row is the package's own `/client` face registered as a module-table
 * factory. It must be imported only after {@link prepareViewerRemoteFaces} answered the generated
 * `/remote` faces these plugins import.
 *
 * @module @coder-harness/dsh-experimental-liveshare/tests/viewer-page-roster
 */

import * as apiGateway from '@coder-harness/dsh-api-gateway/client'
import * as apiRemoteAccess from '@coder-harness/dsh-api-remote-access/client'
import * as apiRemotes from '@coder-harness/dsh-api-remotes/client'
import * as apiSessionController from '@coder-harness/dsh-api-session-controller/client'
import * as apiWorkspaceController from '@coder-harness/dsh-api-workspace-controller/client'
import * as clientConnection from '@coder-harness/dsh-client-connection/client'
import * as clientFileUpload from '@coder-harness/dsh-client-file-upload/client'
import * as clientLocale from '@coder-harness/dsh-client-locale/client'
import * as clientModules from '@coder-harness/dsh-client-modules/client'
import * as clientResources from '@coder-harness/dsh-client-resources/client'
import * as clientShortcuts from '@coder-harness/dsh-client-shortcuts/client'
import * as uiAttachment from '@coder-harness/dsh-client-ui-attachment/client'
import * as uiChat from '@coder-harness/dsh-client-ui-chat/client'
import * as uiContextMenu from '@coder-harness/dsh-client-ui-context-menu/client'
import * as uiConversation from '@coder-harness/dsh-client-ui-conversation/client'
import * as uiDeliverables from '@coder-harness/dsh-client-ui-deliverables/client'
import * as uiFileDrag from '@coder-harness/dsh-client-ui-file-drag/client'
import * as uiLayout from '@coder-harness/dsh-client-ui-layout/client'
import * as uiRenderer from '@coder-harness/dsh-client-ui-renderer/client'
import * as uiResponsive from '@coder-harness/dsh-client-ui-responsive/client'
import * as uiSession from '@coder-harness/dsh-client-ui-session/client'
import * as uiSessionStatus from '@coder-harness/dsh-client-ui-session-status/client'
import * as uiSettings from '@coder-harness/dsh-client-ui-settings/client'
import * as uiSidebar from '@coder-harness/dsh-client-ui-sidebar/client'
import * as uiSidebarRight from '@coder-harness/dsh-client-ui-sidebar-right/client'
import * as uiTheme from '@coder-harness/dsh-client-ui-theme/client'
import * as uiTool from '@coder-harness/dsh-client-ui-tool/client'
import * as uiTrajectory from '@coder-harness/dsh-client-ui-trajectory/client'
import * as uiWorkspace from '@coder-harness/dsh-client-ui-workspace/client'
import * as typertRegistry from '@coder-harness/dsh-typert-registry/client'
import * as liveshare from '../src/client/index.ts'

/** One module-table row: the entry id the Loader creates, and that plugin's client exports. */
export interface ViewerPageRosterRow {
  readonly id: string
  readonly exports: Readonly<Record<string, unknown>>
}

/** Entry id of the module-system bootstrap whose exports the facade hands to the module system. */
export const VIEWER_PAGE_BOOTSTRAP_ID = '@coder-harness/dsh-client-modules'

/** The viewer page roster; Cordis composes these entries by service injection, so order is irrelevant. */
export const VIEWER_PAGE_ROSTER: readonly ViewerPageRosterRow[] = [
  { id: '@coder-harness/dsh-typert-registry', exports: typertRegistry },
  { id: '@coder-harness/dsh-experimental-liveshare', exports: liveshare },
  { id: VIEWER_PAGE_BOOTSTRAP_ID, exports: clientModules },
  { id: '@coder-harness/dsh-client-connection', exports: clientConnection },
  { id: '@coder-harness/dsh-api-gateway', exports: apiGateway },
  { id: '@coder-harness/dsh-api-remote-access', exports: apiRemoteAccess },
  { id: '@coder-harness/dsh-api-remotes', exports: apiRemotes },
  { id: '@coder-harness/dsh-api-session-controller', exports: apiSessionController },
  { id: '@coder-harness/dsh-api-workspace-controller', exports: apiWorkspaceController },
  { id: '@coder-harness/dsh-client-file-upload', exports: clientFileUpload },
  { id: '@coder-harness/dsh-client-locale', exports: clientLocale },
  { id: '@coder-harness/dsh-client-resources', exports: clientResources },
  { id: '@coder-harness/dsh-client-shortcuts', exports: clientShortcuts },
  { id: '@coder-harness/dsh-client-ui-renderer', exports: uiRenderer },
  { id: '@coder-harness/dsh-client-ui-theme', exports: uiTheme },
  { id: '@coder-harness/dsh-client-ui-settings', exports: uiSettings },
  { id: '@coder-harness/dsh-client-ui-layout', exports: uiLayout },
  { id: '@coder-harness/dsh-client-ui-responsive', exports: uiResponsive },
  { id: '@coder-harness/dsh-client-ui-session', exports: uiSession },
  { id: '@coder-harness/dsh-client-ui-session-status', exports: uiSessionStatus },
  { id: '@coder-harness/dsh-client-ui-sidebar', exports: uiSidebar },
  { id: '@coder-harness/dsh-client-ui-conversation', exports: uiConversation },
  { id: '@coder-harness/dsh-client-ui-chat', exports: uiChat },
  { id: '@coder-harness/dsh-client-ui-context-menu', exports: uiContextMenu },
  { id: '@coder-harness/dsh-client-ui-tool', exports: uiTool },
  { id: '@coder-harness/dsh-client-ui-attachment', exports: uiAttachment },
  { id: '@coder-harness/dsh-client-ui-file-drag', exports: uiFileDrag },
  { id: '@coder-harness/dsh-client-ui-sidebar-right', exports: uiSidebarRight },
  { id: '@coder-harness/dsh-client-ui-trajectory', exports: uiTrajectory },
  { id: '@coder-harness/dsh-client-ui-deliverables', exports: uiDeliverables },
  { id: '@coder-harness/dsh-client-ui-workspace', exports: uiWorkspace },
]
