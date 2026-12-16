# Loadable Harness plugin packages

This file is GENERATED from workspace manifests (`scripts/gen-plugin-packages.ts`) and verified fresh by `pnpm run verify-plugin-packages` (part of `doc-sync`); do not edit it by hand.

Every package below exports a Cordis plugin that a bundle patch can name in a Loader row. `Config` marks packages whose row accepts a `config` mapping; read the mounted schema from `Config.listConfigs` through `cordis_inspect` (filter by `name`, then query the `entry` id) when available, otherwise from the package README. Packages under `experimental` are pre-stable.

## account

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-coder-harness-account` | yes | Sign in to Coder-Harness and manage account credentials and notifications |
| `@coder-harness/dsh-coder-harness-auth` | no | Coder-Harness request authentication (ctx.coderHarnessAuth): choose between the API key and the account sign-in for one Coder-Harness API request and release its headers |
| `@coder-harness/dsh-coder-harness-chat-import` | yes | Import Coder-Harness chat exports as stored Sessions in a chosen Workspace |

## acp

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-acp` | yes | Automation-only Agent Client Protocol server for driving Coder-Harness agents over JSON-RPC stdio |

## api

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-api-gateway` | yes | Typert Remote Host dispatcher and Client API endpoint |
| `@coder-harness/dsh-api-job-controller` | yes | Job Remote observation stream and the reference-counted client job-output service |
| `@coder-harness/dsh-api-remote-access` | no | Method-level Remote access control for non-owner Peers and the per-Peer access snapshot |
| `@coder-harness/dsh-api-remotes` | no | Remote BFF assembly for application-selected Host capabilities |
| `@coder-harness/dsh-api-session-controller` | yes | Session Remote commands, cold reads, and live control transport |
| `@coder-harness/dsh-api-settings-controller` | yes | Remote owner for the configuration surfaces over the settings-domain seams |
| `@coder-harness/dsh-api-terminal-controller` | yes | Session-owned interactive terminals with shell discovery, screen recovery and typed Remote control |
| `@coder-harness/dsh-api-workspace-controller` | yes | Workspace Remote commands and reconnect-safe state transport |
| `@coder-harness/dsh-api-workspace-files` | yes | Workspace file service and Client resource provider: bounded reads, directory listing, and live metadata over the workspaceFiles Remote namespace, plus verified native desktop opening over desktopFiles |

## attachment

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-attachment-local` | yes | Private content-addressed DSH_HOME attachment storage |

## boot

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-config-editor` | no | Persist plugin configuration through profile patches and Loader reconciliation |
| `@coder-harness/dsh-hmr` | yes | Coordinated module and profile configuration hot reload |
| `@coder-harness/dsh-plugin-manager` | yes | Current-profile plugin and bundle management shared by dsh CLI, Web and agent tools |
| `@coder-harness/dsh-plugin-market` | yes | Configured plugin market indexes for the Web Discover page and the plugin_market agent tool |
| `@coder-harness/dsh-remote-config` | yes | Periodic remote configuration retrieval with persistent validated snapshots |

## browser-use

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-browser-use` | no | Exclusive named browser-use provider registration |

## bundle

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-acp-app` | no | The dsh ACP profile bundle: automation-only JSON-RPC stdio and process lifecycle over dsh-base |
| `@coder-harness/dsh-headless` | yes | The dsh one-shot bundle: a direct core Agent/Session runner over dsh-base with no Host, HTTP, or browser layer |
| `@coder-harness/dsh-sdk-app` | yes | The dsh SDK profile bundle: stdio JSON-RPC serving and process lifecycle over dsh-base |
| `@coder-harness/dsh-web-app` | yes | The dsh browser-surface bundle: the web patch layer over dsh-base plus the runtime glue plugin (frontend dist serving, bash runtime variables, URL line) |

## client

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-client-config` | no | Types of browser-synced plugin configuration |
| `@coder-harness/dsh-client-connection` | yes | Authenticated RPC transport and generation lifecycle |
| `@coder-harness/dsh-client-file-upload` | no | Agent-scoped browser file upload, streaming intake, and staged receipt service |
| `@coder-harness/dsh-client-hmr` | yes | Web client graph and rebuilt-bundle delivery over an authenticated Remote stream |
| `@coder-harness/dsh-client-locale` | no | Locale plugin: Host-backed preference, extensible language catalog, browser fallback, and typed built-in dictionaries |
| `@coder-harness/dsh-client-modules` | no | Client module system, dual-face: node half composes the __DSH_BOOT__ entry graph (incremental dsh.client scan, bundle route, index tap, webPlugins service); browser half is the lazy-CJS module table the vendored cordis Loader consumes as its internal seam |
| `@coder-harness/dsh-client-product-analytics` | yes | Desktop product event collection and authenticated Host reporting |
| `@coder-harness/dsh-client-remote-connection` | yes | QR login, private login links, and owner-approved browser pairing |
| `@coder-harness/dsh-client-resources` | no | Unified client resource model: protocol-registered providers turn URL addresses into live values, consumed through the useResource global standard hook |
| `@coder-harness/dsh-client-script-realm` | no | Direct-reference script environments and Cordis-owned provider registration |
| `@coder-harness/dsh-client-script-realm-iframe` | no | Optional iframe ScriptRealm provider |
| `@coder-harness/dsh-client-shortcuts` | yes | Application keyboard command registry and physical-key routing |
| `@coder-harness/dsh-client-ui-account-notifications` | yes | Display account notifications and refresh localized content |
| `@coder-harness/dsh-client-ui-action-cards` | no | Action cards below completed answers: the shared card frame, kind bodies and the layer that hides the answer blocks offering them |
| `@coder-harness/dsh-client-ui-agent-preset` | no | Agent-preset surfaces: the default for later sessions, this session's seat, and the composition editor |
| `@coder-harness/dsh-client-ui-agent-team` | no | Web shared task board for a subagent tree |
| `@coder-harness/dsh-client-ui-approval` | no | Approval composer takeover over the scoped Remote Event waterfall |
| `@coder-harness/dsh-client-ui-attachment` | no | Dynamic attachment presentation plugin for conversation input, message-image, and trajectory image slots |
| `@coder-harness/dsh-client-ui-brand-official` | no | Official Coder-Harness brand artwork and click-triggered home background |
| `@coder-harness/dsh-client-ui-chat` | no | Chat Conversation target, node definitions, renderers, and details surface |
| `@coder-harness/dsh-client-ui-commands` | no | Client command surface: global directory cache, '/' source, three command UI kinds, popupSelect registry |
| `@coder-harness/dsh-client-ui-connector-account` | no | Connector account surfaces: the Host registry CLI app plugins and MCP connectors register their accounts with, and the Plugins page section, title tag, activation prompt, and notices it serves over one Remote |
| `@coder-harness/dsh-client-ui-context-menu` | yes | Typed, plugin-extensible context menus with captured targets and shared Web presentation |
| `@coder-harness/dsh-client-ui-conversation` | no | Target-neutral Conversation assembly, shell, composer, queue, and view navigation |
| `@coder-harness/dsh-client-ui-creation-recommendations` | no | Body of the personalized page card: location choice, creation progress, Undo and Restore |
| `@coder-harness/dsh-client-ui-deliverables` | no | Changed-files card with per-file comparison tabs, delivery cards, and clickable final-response file references for Web |
| `@coder-harness/dsh-client-ui-device-info` | no | On-demand browser device information from User-Agent and browser APIs |
| `@coder-harness/dsh-client-ui-directory-picker-browse` | no | In-app directory browsing surface: provider of the `directory.browser.web` Component Factory, rendering the host's listing and creation primitives |
| `@coder-harness/dsh-client-ui-directory-picker-native` | no | Native directory-picker surface: provider of the `directory.browser.native` Component Factory, a renderless driver of the local Desktop or Host OS chooser |
| `@coder-harness/dsh-client-ui-dockkit` | no | Docking layout kit: split-tree engine with invertible operations, and the React components that render and drive it (zero cordis) |
| `@coder-harness/dsh-client-ui-entry-customization` | no | Customize plugin entries in the left sidebar, conversation views, and right sidebar, and quickly create new plugins. |
| `@coder-harness/dsh-client-ui-file-actions` | no | Original-file saving and image clipboard actions for Web and Desktop |
| `@coder-harness/dsh-client-ui-file-drag` | no | Application-owned file drag transfers and localized failure feedback |
| `@coder-harness/dsh-client-ui-goal` | no | Session goal surface: GoalBar docked above the composer, read from the goal session projection |
| `@coder-harness/dsh-client-ui-input-trigger` | no | Input trigger pipeline: '/' and '@' detection, candidate menu, pick routing to registered sources |
| `@coder-harness/dsh-client-ui-jobs` | no | Session panel background-job list with on-demand streaming record panels |
| `@coder-harness/dsh-client-ui-layout` | no | Shell plugin: three-column AppFrame with drag handles, ctx.layout viewing-state service (navigation + panels) |
| `@coder-harness/dsh-client-ui-message-feedback` | no | The Web feedback surface: per-message Like/Dislike in the assistant-message action strip and the feedback dialog behind both ratings and /feedback, backed by the messageFeedback and sessionFeedback Host Remotes |
| `@coder-harness/dsh-client-ui-model-selection` | no | Model selection over the shared model catalog, Session projection, and session.selectModel |
| `@coder-harness/dsh-client-ui-open-in-app` | no | Session application submenus and native opening controls for directories and previewed files |
| `@coder-harness/dsh-client-ui-permission-presets` | no | Permission surfaces: a new-session default in General settings and a current-session /permission popup over the permissions projection |
| `@coder-harness/dsh-client-ui-plan` | no | Plan mode controls, persistent transcript plan cards, and sidebar Markdown previews |
| `@coder-harness/dsh-client-ui-plugin-manager` | yes | Plugin management for the cdh web client: the sidebar Plugins panel installs, enables, disables, retries, and composes installed plugin packages |
| `@coder-harness/dsh-client-ui-plugin-market` | no | Discover tab of the cdh web Plugins page: browse configured plugin market indexes and install their bundles |
| `@coder-harness/dsh-client-ui-plugin-recommendations` | no | Official plugin card body with catalog text and enabling |
| `@coder-harness/dsh-client-ui-primitives` | no | Pure React atoms for the cdh web UI: controls, icons, markdown, and JSON inspectors (zero cordis) |
| `@coder-harness/dsh-client-ui-react` | no | React, React DOM, and TanStack Virtual, provided to the browser module table by one replaceable row |
| `@coder-harness/dsh-client-ui-reference` | no | Unified Web @file and @session reference source |
| `@coder-harness/dsh-client-ui-renderer` | no | Browser UI renderer: React slot bindings, ctx.uiRenderer, and the assembled application root |
| `@coder-harness/dsh-client-ui-responsive` | no | Window media-query answers and mobile-device detection for every Web Client Slot component |
| `@coder-harness/dsh-client-ui-schedule` | no | Host task management page and Session reminder catalog |
| `@coder-harness/dsh-client-ui-secret-mask` | no | Web display masking for recognized credentials in sent user text |
| `@coder-harness/dsh-client-ui-session` | no | Session Controller adapter for React and session-scoped slots |
| `@coder-harness/dsh-client-ui-session-panel` | no | Floating Session panel opened from the Session header, composed of sections that plugins register |
| `@coder-harness/dsh-client-ui-session-status` | no | Client Session status table over Host reading records: running state, the effective pending interaction, and read or unread reminders shared by clients of one Host |
| `@coder-harness/dsh-client-ui-settings` | no | Settings domain base plugin: shared configuration forms and the canonical settings slot-type contract |
| `@coder-harness/dsh-client-ui-settings-account` | yes | Manage Coder-Harness login and open Platform billing pages |
| `@coder-harness/dsh-client-ui-settings-agent-loop` | no | Settings page of the agent loop on the cdh web client's Plugins page: the parallel tool-call cap of the agent-loop namespace |
| `@coder-harness/dsh-client-ui-settings-general` | no | Settings ownerless-copy and product onboarding plugin: the General section, shell trigger/header chrome content, settings dictionaries, and the versioned welcome notice |
| `@coder-harness/dsh-client-ui-settings-models` | yes | Models settings and shared product-onboarding dialogs over existing settings and credential joins |
| `@coder-harness/dsh-client-ui-settings-session-log` | no | General settings control for Session-log upload with Coder-Harness API requests |
| `@coder-harness/dsh-client-ui-settings-shell` | no | Settings page of the shell executor on the cdh web client's Plugins page: the command timeout and the per-stream output cap of the shell namespace |
| `@coder-harness/dsh-client-ui-settings-subagent` | no | Settings page of Subagent delegation on the cdh web client's Plugins page: recursion depth, parallel capacity, the default Subagent model, and the models agents may choose for subagents |
| `@coder-harness/dsh-client-ui-settings-web-search` | no | Settings page for web search and fetch on the cdh web client's Plugins page: the Search and Fetch provider menus, the Coder-Harness Search API result count, Coder-Harness Search and Fetch API billing, and legacy Messages search settings |
| `@coder-harness/dsh-client-ui-shortcuts` | no | Keyboard shortcut reference, recording, and local preference editing |
| `@coder-harness/dsh-client-ui-sidebar` | no | Sidebar plugin: session multi-level tree, search, grouping, state dots |
| `@coder-harness/dsh-client-ui-sidebar-browser` | no | Sandboxed Web browser tabs for the right Sidebar |
| `@coder-harness/dsh-client-ui-sidebar-documentpreview` | yes | Extensible Sidebar previews for Office documents, spreadsheets, Markdown, code, images, PDF, HTML, and plain text |
| `@coder-harness/dsh-client-ui-sidebar-files` | no | The workspace files page and one workspace directory tree per pane beside docked and floating file previews, listed lazily over the workspaceFiles Remote namespace |
| `@coder-harness/dsh-client-ui-sidebar-right` | no | Right Sidebar: the docking surface's session-bound state, its panel and header expand control, and the navigation service over it |
| `@coder-harness/dsh-client-ui-sidebar-terminal` | no | Interactive shell tabs for the right Sidebar |
| `@coder-harness/dsh-client-ui-skill` | no | Web skill references and the dedicated skill tool row |
| `@coder-harness/dsh-client-ui-slots` | no | Slot registry pure core: typed ordinary Slots and reusable Component Factories, derived props, Store seats, and renderer installation |
| `@coder-harness/dsh-client-ui-subagent` | no | Subagent conversation catalog, continuation routing UI, and '@' reference source |
| `@coder-harness/dsh-client-ui-theme` | yes | Theme plugin: Host bootstrap for the pre-plugin palette; ThemeRuntime for light/dark/system state and icon replacements; --dsw-* token styles and Appearance settings row |
| `@coder-harness/dsh-client-ui-tool` | no | Client Tool call-tree renderer and keyed per-tool presentation slot |
| `@coder-harness/dsh-client-ui-trajectory` | yes | Trajectory event ledger and timing overview with live tool-result inspection |
| `@coder-harness/dsh-client-ui-user-questions` | no | Web ask_user_question composer takeover and plan-review presentation UI |
| `@coder-harness/dsh-client-ui-workflow-run` | no | Durable workflow-run Conversation Node and nested member disclosure for cdh web |
| `@coder-harness/dsh-client-ui-workspace` | no | Workspace picker plugin: one WorkspacePicker registered into the sidebar and empty-state workspace slots |

## compaction

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-command-compact` | no | Human-facing slash command for explicit session compaction |
| `@coder-harness/dsh-compaction-basic` | yes | Token-meter-driven compaction policy and LLM summarization backend for the Coder-Harness |
| `@coder-harness/dsh-compaction-image-offload` | no | Durable image offload for image-capable routes: replace over-budget request images with placeholders and retry |
| `@coder-harness/dsh-compaction-tool-result-pruner` | yes | Replay-safe model-free head/middle/tail pruning for tool-result surface nodes |

## computer-use

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-app-cast` | yes | Agent application casting through Desktop shared textures |
| `@coder-harness/dsh-computer-use` | no | Exclusive named computer-use provider registration |
| `@coder-harness/dsh-cua` | yes | Shared Computer Use application objects, authorization, and logged tool execution |
| `@coder-harness/dsh-cua-animations` | yes | Border and pointer animations on the windows that Computer Use operates |
| `@coder-harness/dsh-cua-macos` | yes | macOS native provider for shared Computer Use application and window objects |
| `@coder-harness/dsh-cua-mcp` | yes | Computer Use as an MCP stdio server: a dsh profile bundle that exposes cua_run_code to external agent harnesses |
| `@coder-harness/dsh-cua-windows` | yes | Windows C# computer use through shared application and window objects |

## connector

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-cli-account` | yes | Host Service of CLI app plugins: each plugin registers its third-party CLI and account, and the Service gives the model the CLI's absolute path, runs one account operation at a time, and shows the account on the Plugins page |
| `@coder-harness/dsh-dingtalk` | yes | DingTalk plugin: the official dws CLI with its skills, and sign-in from the Plugins page |
| `@coder-harness/dsh-feishu` | yes | Feishu plugin: the official lark-cli with its embedded skills, and account connection from the Plugins page |
| `@coder-harness/dsh-linear` | yes | Linear plugin: Linear's hosted MCP server, authorized through the shared MCP manager |
| `@coder-harness/dsh-notion` | yes | Notion plugin: Notion's hosted MCP server, authorized through the shared MCP manager |
| `@coder-harness/dsh-tencent-docs` | yes | Tencent Docs plugin: Tencent Docs' hosted MCP server, authorized through the shared MCP manager |
| `@coder-harness/dsh-tencent-meeting` | yes | Tencent Meeting plugin: the official tmeet with its skill, and account connection from the Plugins page |
| `@coder-harness/dsh-upstream-skills` | yes | Host Service of CLI app plugins: each plugin registers its entry skill and a pinned directory of the vendor's GitHub repository, and the Service downloads that directory into the DSH cache and lists the entry skill over it |
| `@coder-harness/dsh-wecom` | yes | WeCom plugin: the official wecom-cli with its skills, and authorization from the Plugins page |

## context

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-agent-instructions` | yes | Workspace context loader for AGENTS.md/CLAUDE.md instruction files |
| `@coder-harness/dsh-file-reference-local` | yes | Local-filesystem ctx.fileReferences provider with bounded fuzzy indexes |
| `@coder-harness/dsh-harness-dev-context` | no | Model context naming the Coder-Harness checkout and Web GUI URL without letting either change the system prompt |
| `@coder-harness/dsh-latest-reminder` | yes | Durable per-turn user metadata in the Coder-Harness chat application's reminder format |
| `@coder-harness/dsh-session-reference` | yes | Cross-session snapshot references and durable untrusted model context (ctx.sessionReferenceResolver) |
| `@coder-harness/dsh-time-context` | yes | Durable per-step context with the current time and elapsed time |
| `@coder-harness/dsh-tmux-context` | yes | Opt-in durable per-step context with this agent's tmux pane and window location |
| `@coder-harness/dsh-working-directory-context` | no | Required runtime context naming the Session's current working directory |

## core

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-agent` | no | Agent interface, registry, initiator scope, and event vocabulary for the Coder-Harness |
| `@coder-harness/dsh-agent-default-model` | yes | Default model selection shared by Agent entry points |
| `@coder-harness/dsh-agent-loop` | yes | The concrete agent loop plugin for the Coder-Harness |
| `@coder-harness/dsh-agent-tool-presentation` | yes | Deprecated tool presentation selector; use dsh-tool-registry-native or dsh-tool-registry-ptc directly |
| `@coder-harness/dsh-session-store` | no | Event-sourced session store for the Coder-Harness: the plugin that provides ctx.sessions |
| `@coder-harness/dsh-system-prompt` | yes | System prompt assembly registry for the Coder-Harness |
| `@coder-harness/dsh-tool-registry-native` | no | Native tool registry plugin |
| `@coder-harness/dsh-tool-registry-ptc` | yes | PTC program execution, tool bindings, and generated SDK prompts |
| `@coder-harness/dsh-tools` | no | Tool registry and execution pipeline for the Coder-Harness |

## credentials

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-authorization` | no | Authorization seam (ctx.authorization): plugin-owned flows that obtain a credential through a conversation with the human |
| `@coder-harness/dsh-credentials-local` | yes | File-backed credentials provider ($DSH_HOME/.env under the live process environment) for the Coder-Harness |

## deliverables

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-deliverable-file-references` | no | Shared model guidance for file links and deliverables across Coder-Harness hosts |
| `@coder-harness/dsh-tool-present` | yes | Explicit workspace file delivery declarations for the Coder-Harness |
| `@coder-harness/dsh-workspace-changes` | yes | Per-turn workspace file changes recorded from git working-tree snapshots and whole-file captures, with per-file comparisons, for the Coder-Harness |

## document

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-office-kit` | yes | Shared Office rendering, conversion, and recalculation with bounded queues and caching |
| `@coder-harness/dsh-tool-document` | yes | Model-facing Office tools for rendering, converting, and recalculating documents |

## experimental

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-client-ui-connectors` | no | Plugins page tab that lists, installs, and opens the official connectors and manages custom MCP servers |
| `@coder-harness/dsh-client-ui-exec-host` | no | New Session option that chooses the execution host and directory the Session's tool calls run on |
| `@coder-harness/dsh-client-ui-im-connector` | no | IM bots page in the sidebar: add Feishu/Lark or QQ bots by QR code or credentials in a dialog, edit access and dispatch, check readiness |
| `@coder-harness/dsh-client-ui-office-frame-forwarding` | yes | Experimental Desktop Office native read-only preview |
| `@coder-harness/dsh-client-ui-read-aloud` | no | Read assistant replies aloud from the message action row |
| `@coder-harness/dsh-client-ui-sidechat` | no | Branch the conversation at its current point into a side conversation that opens in the right Sidebar |
| `@coder-harness/dsh-client-ui-slot-inspector` | no | Experimental Slot and Factory tree inspector tab in the Developer tools bottom panel |
| `@coder-harness/dsh-exec-host` | yes | Runs tool-owned functions in provider-managed execution processes, with calls back to host handlers |
| `@coder-harness/dsh-exec-host-local` | yes | Local execution host provider using a managed Node process |
| `@coder-harness/dsh-exec-host-ssh` | yes | OpenSSH transport for the execution host, with strict host-key checking |
| `@coder-harness/dsh-exec-host-ssh-config` | yes | Execution hosts contributed from OpenSSH configuration aliases |
| `@coder-harness/dsh-experimental-api-speech-to-text` | yes | Authenticated experimental speech transcription for browser clients |
| `@coder-harness/dsh-experimental-auto-review` | no | Per-tool LLM authorization review for the Coder-Harness Auto permission preset |
| `@coder-harness/dsh-experimental-browser-use-chrome-devtools-mcp` | yes | Experimental per-Session Chromium browser tools through chrome-devtools-mcp |
| `@coder-harness/dsh-experimental-browser-use-playwright-mcp` | yes | Experimental per-Session Chromium browser tools through @playwright/mcp |
| `@coder-harness/dsh-experimental-browser-use-stagehand-native` | yes | Experimental Stagehand browser tools with separately configured native models |
| `@coder-harness/dsh-experimental-claude-code-mods` | yes | Experimental bridge: load Claude Code mods (hooks modules) and run their hook chains on Coder-Harness extension points |
| `@coder-harness/dsh-experimental-client-ui-claude-code-mods` | no | Web band above the prompt for Claude Code mods: draws each session's mod tree and sends button presses back to the bridge |
| `@coder-harness/dsh-experimental-client-ui-cot-translation` | yes | Optional machine translation of expanded reasoning, preserving original Session text |
| `@coder-harness/dsh-experimental-client-ui-forge` | yes | Session panel entries for a Session's change requests, with a worktree option for new Sessions and its Host Remote |
| `@coder-harness/dsh-experimental-client-ui-stats` | no | Per-turn and per-step context, timing, cache, and tool-cost table contributed as an experimental conversation View |
| `@coder-harness/dsh-experimental-client-ui-voice-input` | no | Record speech and insert editable text into the conversation draft |
| `@coder-harness/dsh-experimental-computer-use-cua-driver-mcp` | yes | Experimental computer use through an installed Cua Driver MCP executable |
| `@coder-harness/dsh-experimental-computer-use-cua-driver-native` | no | Experimental computer-use provider embedding the Cua Driver native npm SDK |
| `@coder-harness/dsh-experimental-forge` | yes | Provider-neutral change request registry with shared status polling |
| `@coder-harness/dsh-experimental-forge-github` | yes | GitHub provider for the experimental forge registry, read through the GitHub CLI on the host |
| `@coder-harness/dsh-experimental-forge-session` | yes | Binds change requests to the Session that created, pushed, or tracked them |
| `@coder-harness/dsh-experimental-inspector` | yes | Experimental cross-realm CDP hub for Host debugging and Client Runtime inspection |
| `@coder-harness/dsh-experimental-session-inspector` | no | Experimental virtualized Session log and live Chat group/node inspectors |
| `@coder-harness/dsh-experimental-speech-to-text` | yes | Experimental speech recognition with independently selectable providers |
| `@coder-harness/dsh-experimental-speech-to-text-sensevoice` | yes | Local SenseVoice ONNX transcription with a managed sherpa-onnx process |
| `@coder-harness/dsh-experimental-subagent-oar` | yes | Experimental one-shot subagents through OAR runtimes |
| `@coder-harness/dsh-experimental-tool-subagent-oar` | yes | Delegate standalone tasks to configured external subagent providers |
| `@coder-harness/dsh-experimental-tool-worktree` | no | Model tool that creates and enters a new Git worktree |
| `@coder-harness/dsh-experimental-translator` | yes | Machine translation with reusable Session results |
| `@coder-harness/dsh-experimental-worktree` | yes | Creates a named Git worktree and changes the calling Session working directory |
| `@coder-harness/dsh-forge-gitlab` | yes | GitLab provider for the experimental forge registry, read and written through the GitLab CLI on the host |
| `@coder-harness/dsh-hooks-claude-code` | yes | Bridge plugin: run a Claude Code hooks.json / settings hook config on the Coder-Harness interception seams |
| `@coder-harness/dsh-hooks-codex` | yes | Bridge plugin: run a Codex hooks.json hook config on the Coder-Harness interception seams |
| `@coder-harness/dsh-im` | yes | Platform-neutral IM host: intake, message store, im/message waterfall, hosted sessions, send funnel and output renderers |
| `@coder-harness/dsh-im-connector` | no | IM bots created at run time: platform registration, bot records and secrets, adapter lifecycle and admission rules |
| `@coder-harness/dsh-im-connector-lark` | no | Feishu / Lark bots for the IM connector: the lark platform, QR-code app registration and readiness checks |
| `@coder-harness/dsh-im-connector-qq` | no | QQ official bots for the IM connector: the qq platform, QR-code bot binding and credential checks |
| `@coder-harness/dsh-im-session-commands` | yes | Slash-command handling at the head of the dsh-im message waterfall |
| `@coder-harness/dsh-im-telegram-store` | no | Durable session storage of the Telegram IM adapter: authorization keys as credential records, update cursors and caches in a storage domain |
| `@coder-harness/dsh-llm-mock` | yes | Keyless mock model route that answers every call with fixed text |
| `@coder-harness/dsh-read-aloud` | yes | Experimental paced read-aloud of assistant replies for browser clients |
| `@coder-harness/dsh-sandbox-policy-git` | no | Grants a Session that works in a linked Git worktree write access to its repository's Git directory |
| `@coder-harness/dsh-session-auto-resume` | yes | Resume the Sessions a Host restart interrupted, asking first when the previous Host process stopped soon after starting |
| `@coder-harness/dsh-session-title-all-prompts-llm` | yes | All-user-messages LLM provider plugin for Coder-Harness session titles |
| `@coder-harness/dsh-skill-badge` | no | Bundled dsh badge skill provider for Coder-Harness |
| `@coder-harness/dsh-speech-to-text-coder-harness` | yes | Coder-Harness speech recognition through the /v1/tools/asr API, authenticated by the Coder-Harness account or API key |
| `@coder-harness/dsh-terminal-panel` | yes | Persistent Agent terminals shown in the Web sidebar, plus read-only access to the user's terminals |
| `@coder-harness/dsh-text-to-speech` | yes | Experimental speech synthesis with independently registered providers |
| `@coder-harness/dsh-text-to-speech-coder-harness` | yes | Coder-Harness speech synthesis through the /v1/tools/tts API, authenticated by the Coder-Harness account or API key |
| `@coder-harness/dsh-timeline` | yes | Replace Todo in long-running sessions with task trees, a live progress bar, and timed reports |
| `@coder-harness/dsh-tool-exec-host` | yes | Lets the model switch the host that tool calls run on among registered execution hosts |
| `@coder-harness/dsh-tool-ralph` | yes | Model-facing fresh-agent Ralph loop over the workflow and subagent seams |
| `@coder-harness/dsh-tool-session-query` | yes | Workspace-authorized model-facing session history search, trace, and event read tools |
| `@coder-harness/dsh-tool-terminal` | yes | Six model-facing persistent PTY tools with owner isolation and generic background-job integration |
| `@coder-harness/dsh-webhook` | no | Fire-and-forget webhook rule runtime that creates Workspace-backed Coder-Harness Sessions |
| `@coder-harness/dsh-webhook-github` | yes | Signed GitHub HTTP webhook adapter for the Coder-Harness webhook runtime |

## extensions

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-client-ui-cordis` | no | Cordis dynamic-plugin definition card: the keyed cordis_define tool row with its run/stop switch |
| `@coder-harness/dsh-cordis-client-runner` | no | Browser half of dynamic dual-half plugin packages: event subscription, closure evaluation, guard facade, and loader entries |
| `@coder-harness/dsh-cordis-host-runner` | yes | Dynamic package definition registry, host-half sandbox lifecycle, and invoke handler table for model-mounted dual-half packages |
| `@coder-harness/dsh-creation-recommendations` | no | Create persistent removable interface plugins from explicit conversation needs |
| `@coder-harness/dsh-plugin-recommendations` | no | Official plugin suggestions with explicit user activation and persistent conversation decisions |
| `@coder-harness/dsh-tool-cordis` | no | Read-only runtime API inspection for Harness plugin development |

## feedback

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-command-feedback` | no | Log-only session feedback: the record event, the sessionFeedback Host Remote, and the human-facing slash command |
| `@coder-harness/dsh-message-feedback` | yes | Canonical Session-log ratings and notes for finalized assistant messages |

## fs

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-fs-local` | yes | Local-filesystem implementation of the Coder-Harness filesystem seam (ctx.fs) |
| `@coder-harness/dsh-fs-observation-policy` | no | File-context policy plugin for the Coder-Harness — observed-state, read-before-edit, and version-guarded write/edit added over the ctx.fs provider seam through the fs/* event gate (no service API) |
| `@coder-harness/dsh-fs-sandbox` | yes | Sandbox-enforcing implementation of the Coder-Harness filesystem seam: fences write/edit by the per-call sandbox mode (read-only denies mutation, workspace-write contains it to the workspace + temp roots) while reads pass through |
| `@coder-harness/dsh-tool-fs` | yes | Model-facing filesystem tools (read, write, edit) over the Coder-Harness filesystem seam (ctx.fs) |
| `@coder-harness/dsh-tool-fs-search` | yes | Model-facing filesystem discovery tools (glob, grep) backed by the packaged ripgrep binary (@vscode/ripgrep) |
| `@coder-harness/dsh-tool-str-replace-editor` | yes | Model-facing view, create, literal replace, and line insert tool over the Harness filesystem service |

## goal

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-command-goal` | no | Human-facing slash command for persisted same-session goals |
| `@coder-harness/dsh-goal` | yes | Event-sourced same-session goal state and lifecycle service for the Coder-Harness |
| `@coder-harness/dsh-goal-round-driver` | no | Race-fenced same-session goal-round driver |
| `@coder-harness/dsh-tool-goal` | yes | Model-facing same-session goal tools with execution-time authority checks |

## guard

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-repeat-tool-reminder` | yes | Repeat-tool-call guard plugin: advisory reminders when an agent loops on identical tool calls |
| `@coder-harness/dsh-tool-call-timeout-policy` | no | Tool-call timeout policy: a tools/execute wrapper that arms a per-tool deadline on exec.signal and returns TOOL_TIMEOUT when it wins |

## host

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-device-hub` | yes | Host device identities, authenticated presence, and the device directory |
| `@coder-harness/dsh-host-authentication-desktop` | yes | Desktop private-channel authentication provider |
| `@coder-harness/dsh-host-authentication-token` | yes | Default token authentication provider and HTTP cookie exchange |
| `@coder-harness/dsh-host-directory-picker-auto` | no | Adaptive directory picker: resolves the host situation at boot, mounts the native or browse backend, and advertises that choice to its browser half, which fills ui-workspace's directory flows with the matching surface Factory |
| `@coder-harness/dsh-host-directory-picker-browse` | yes | In-app browsing backend of the directory-picker seam (listing/creation primitives over the host filesystem) |
| `@coder-harness/dsh-host-directory-picker-native` | no | Native-OS-chooser backend of the directory-picker seam for the Coder-Harness web GUI host |
| `@coder-harness/dsh-host-frontend-static` | yes | SPA dist server for the Web shell: owns the webserver fallback seat, serving explicit index entries and static assets with traversal rejection and 404 misses |
| `@coder-harness/dsh-host-open-in-app` | yes | Host half of open-in-app: resolved application catalog, icons, and the launch endpoint as three webServer routes |
| `@coder-harness/dsh-host-plugin-inventory` | no | Read-only Remote projection of current Cordis Loader plugin state |
| `@coder-harness/dsh-host-product-telemetry-otel` | yes | Explicit product usage events exported through OpenTelemetry HTTP logs |
| `@coder-harness/dsh-host-webserver` | yes | Web route-registration plugin: HTTP and upgrade routes, per-Peer index transform taps, and static dist fallback |

## interaction

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-action-cards` | yes | Optional action cards below answers: card state, user actions and status notices |
| `@coder-harness/dsh-commands` | no | Plugin-owned human command registry for Coder-Harness UIs |
| `@coder-harness/dsh-permission-presets` | yes | User-facing permission presets (ctx.permissionPresets) for the Coder-Harness: one product-level Permissions select bundling the sandbox-mode and approval-policy knobs, written through to their own session events |
| `@coder-harness/dsh-tool-ask-user` | yes | Model-facing ask_user_question tool over the ctx.userQuestions seam |
| `@coder-harness/dsh-user-approval` | yes | User-approval seam (ctx.approval) for the Coder-Harness: one-shot permission decisions dispatched to composed answerers over the approval/request waterfall, fail-closed by default |
| `@coder-harness/dsh-user-questions` | no | Abstract user-questions seam (ctx.userQuestions) for asking the human during agent runs |

## jobs

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-jobs-local` | yes | Process-local implementation of the Coder-Harness background job registry seam |
| `@coder-harness/dsh-tool-jobs` | yes | Model-facing background job control tools (job_output, job_list, job_kill) over the ctx.jobs registry |

## llm

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-coder-harness-llm-api-extensions` | no | Additive request-field registry for the official Coder-Harness LLM API adapter |
| `@coder-harness/dsh-llm` | no | Provider-neutral LLM service interface for the Coder-Harness |
| `@coder-harness/dsh-llm-coder-harness-account` | yes | Coder-Harness account provider authentication and discovery |
| `@coder-harness/dsh-llm-coder-harness-api-key` | yes | Coder-Harness api-key provider authentication and discovery |
| `@coder-harness/dsh-llm-pi-ai` | yes | pi-ai-backed Coder-Harness adapter for the Coder-Harness LLM seam (design-verification twin of dsh-llm-coder-harness) |
| `@coder-harness/dsh-llm-retry` | yes | Provider-routed LLM request retry policy for the Coder-Harness |
| `@coder-harness/dsh-plugin-package-inventory-coder-harness` | yes | Active Loader-backed plugin package inventory for official Coder-Harness LLM API requests |
| `@coder-harness/dsh-token-meter` | yes | Replay-aware token measurement service (ctx.tokenMeter) for the Coder-Harness |

## lsp

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-lsp` | no | Abstract LSP capability seam (ctx.lsp) for the Coder-Harness — language-server provider registry keyed by branded id and extension mapping, order-independent per-query selection, normalized definition/references/implementation/hover requests and results, and the LspError taxonomy |
| `@coder-harness/dsh-lsp-stdio` | yes | Generic stdio language-server provider for the Coder-Harness LSP capability seam (ctx.lsp) — spawns configured servers, translates JSON-RPC, and serves transient-open goToDefinition/findReferences/goToImplementation/hover queries in the host filesystem namespace |
| `@coder-harness/dsh-tool-lsp` | yes | Model-facing lsp tool over the Coder-Harness LSP capability seam (ctx.lsp) — one read-only tool with goToDefinition/findReferences/goToImplementation/hover operations, one-based UTF-16 cursor coordinates, bounded location rendering, and hover normalization |

## mcp

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-mcp-account` | no | MCP connector accounts on the Plugins page: each connector's OAuth server in the connector account registry, authorized through the MCP manager |
| `@coder-harness/dsh-mcp-client` | yes | MCP client bridge: connects to MCP servers and registers their tools on ctx.tools |
| `@coder-harness/dsh-mcp-manager` | yes | MCP server manager: a settings-driven fleet of mcp-client instances with runtime status, restart, and probe |
| `@coder-harness/dsh-mcp-resources` | no | Scoped MCP resource discovery and reading through shared model tools |

## plan

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-plan-mode` | yes | Logged per-agent plan mode with deployment guidance, a direct slash command, and a user-reviewed exit |

## preset

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-agent-preset` | yes | Declare an Agent capability composition in Cordis YAML |
| `@coder-harness/dsh-agent-preset-registry` | yes | Declarative Agent preset registry and profile-backed editing |
| `@coder-harness/dsh-persona` | yes | Composition-authored deployment persona section for the Coder-Harness |

## ptc-runtime

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-ptc-runtime-node` | yes | Node PTC execution with async function, REPL, scoped REPL and VM Script evaluators and optional retained state |

## sandbox

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-sandbox-local` | yes | Local process-sandbox backends for the Coder-Harness sandbox seam: bwrap, the npm-distributed landlock-run launcher, macOS Seatbelt, or the Windows ACL restricted-token runner — functionally probed, fail-closed |
| `@coder-harness/dsh-sandbox-policy` | yes | Per-call sandbox policy resolver and current model context: deployment fallbacks plus each session's mode and workspace root, shared by every enforcing capability family |

## schedule

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-schedule` | yes | Host-wide durable reminders with shared management and delivery to existing or new Sessions |
| `@coder-harness/dsh-tool-schedule` | no | Model-facing scheduled task tools (schedule_create, schedule_list, schedule_view, schedule_edit) over the Host ctx.schedule service |

## sdk

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-sdk-jsonrpc-server` | yes | Stdio JSON-RPC server plugin for out-of-process Coder-Harness SDK clients |

## session

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-message-quotes` | no | Selected-text quotation and Markdown blockquote presentation |
| `@coder-harness/dsh-session-checkpoint-policy` | no | Semantic session durability checkpoints before model requests and tool side effects |
| `@coder-harness/dsh-session-data-persisted` | no | Persisted SessionData service (ctx.sessionData): in-memory Session logs stored through the mounted session persistence backend |
| `@coder-harness/dsh-session-log-coder-harness` | yes | Incremental lossless session-log request extension for the official Coder-Harness LLM API |
| `@coder-harness/dsh-session-persistence-jsonl` | yes | JSONL durable session persistence backend for the Coder-Harness |
| `@coder-harness/dsh-session-persistence-sqlite` | yes | SQLite Session event storage backend for the Coder-Harness |
| `@coder-harness/dsh-session-projection` | no | Session-projection seam: the merge-extensible projection type table, the provider contract, and the ctx.sessionProjections registry serving whole current values of log-derived per-session state |
| `@coder-harness/dsh-session-projection-cache` | yes | Persisted projection cache (ctx.sessionProjectionCache): durable per-session checkpoint records on the session_projcache storage domain (per-record layout), throttled write-behind, and the cached listing read |
| `@coder-harness/dsh-session-stats` | no | Whole-log conversation counts and wall times projection (sessionStats) for the Coder-Harness |
| `@coder-harness/dsh-session-telemetry-otel` | yes | Feedback-authorized Session logs over byte-bounded OpenTelemetry HTTP requests |
| `@coder-harness/dsh-session-title` | yes | Log-backed session title service and provider registry for the Coder-Harness |
| `@coder-harness/dsh-session-title-first-prompt-llm` | yes | First-message LLM provider plugin for Coder-Harness session titles |
| `@coder-harness/dsh-session-turn-outline` | no | Whole-log turn outline projection (turnOutline) for the Coder-Harness |
| `@coder-harness/dsh-tool-session-control` | no | Send model-authored messages to ordinary Web Sessions with acceptance receipts |
| `@coder-harness/dsh-working-directory` | yes | Session working directories with durable changes and change notices |

## session-query

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-session-log-export` | yes | Web Session-log ZIP export and Session Markdown copy |
| `@coder-harness/dsh-session-query-sqlite` | yes | Concrete ctx.sessionQuery backend with SQLite FTS5 search |
| `@coder-harness/dsh-tool-session-list` | no | Read-only paginated Workspace and Session metadata tools |

## settings

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-settings` | no | Abstract user-settings seam (ctx.settings) for the Coder-Harness |

## shared-texture

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-frame-forwarding` | yes | Native frame forwarding: transferable channels whose producer processes present frames through Desktop shared textures |
| `@coder-harness/dsh-shared-texture` | no | Host and Client shared-texture Cordis services (ctx.sharedTexture) and renderer bridge types |

## shell

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-bash-local` | yes | Local-subprocess implementation of the Coder-Harness bash executor seam |
| `@coder-harness/dsh-bash-sandbox` | yes | Sandbox-consuming implementation of the Coder-Harness bash executor seam (confines every command via ctx.sandbox, reports denial/enforcement result facts) |
| `@coder-harness/dsh-pwsh-local` | yes | Local PowerShell implementation of the Coder-Harness bash executor seam |
| `@coder-harness/dsh-pwsh-sandbox` | yes | Sandbox-consuming implementation of the Coder-Harness PowerShell executor seam (confines every command via ctx.sandbox, reports denial/enforcement result facts) |
| `@coder-harness/dsh-shell-env` | yes | Tool-independent managed DSH_* shell environment registry |
| `@coder-harness/dsh-tool-bash` | yes | Model-facing bash tool with optional generic background-job and sandbox-escalation support |
| `@coder-harness/dsh-tool-bash-persistent` | yes | Model-facing owner-scoped persistent Bash tool backed by the Harness PTY service |
| `@coder-harness/dsh-tool-pwsh` | yes | Model-facing pwsh tool over the bash executor seam |
| `@coder-harness/dsh-tool-pwsh-persistent` | yes | Model-facing owner-scoped persistent PowerShell tool backed by the Harness PTY service |

## skill

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-skill` | yes | Agent skill provider registry for the Coder-Harness |
| `@coder-harness/dsh-skill-filesystem` | yes | Local filesystem skill provider for the Coder-Harness |
| `@coder-harness/dsh-skill-office` | yes | Bundled Word, PowerPoint, and Excel workflows and Office operation guidance |
| `@coder-harness/dsh-tool-skill` | yes | Model-facing skill loading tool for the Coder-Harness |
| `@coder-harness/dsh-tool-workspace-dependencies` | yes | The load_workspace_dependencies tool: absolute paths into a bundled Python, Node.js, and pnpm payload |

## spill

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-spill-local` | yes | Local-filesystem implementation of the Coder-Harness spill storage seam (private session-scoped files) |
| `@coder-harness/dsh-spill-policy` | yes | Token-budgeted tool-result retention with recoverable text and image paths |

## ssh

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-fs-ssh` | no | Filesystem provider over the shared POSIX SSH helper |
| `@coder-harness/dsh-sandbox-ssh` | no | Remote POSIX sandbox argv provider over the shared SSH helper |
| `@coder-harness/dsh-ssh` | yes | Shared OpenSSH connection and versioned POSIX remote helper |
| `@coder-harness/dsh-subprocess-ssh` | no | Subprocess and terminal provider over the shared POSIX SSH helper |

## storage

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-storage` | no | Storage hub (ctx.storage): named backend registry plus mounted data-form facilities for the Coder-Harness |
| `@coder-harness/dsh-storage-domain` | yes | Domain data form (ctx.storage.domain): schema-validated, event-emitting KV domains over storage backends for the Coder-Harness |
| `@coder-harness/dsh-storage-json` | yes | JSON file KV storage backend for the Coder-Harness storage hub |
| `@coder-harness/dsh-storage-sqlite` | yes | SQLite storage backend (kv facet) for the Coder-Harness storage hub |

## subagent

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-subagent` | yes | Abstract subagent seam (ctx.subagents): named-provider registry for delegating to child agents |
| `@coder-harness/dsh-subagent-acp` | yes | Out-of-process ACP subagent backend: drives a child agent in a spawned subprocess over the Agent Client Protocol |
| `@coder-harness/dsh-subagent-claude-code` | yes | One-shot Claude Code subagent provider over the official Agent SDK |
| `@coder-harness/dsh-subagent-codex` | yes | One-shot Codex subagent provider over the official app-server protocol |
| `@coder-harness/dsh-subagent-dsh-sdk` | yes | Out-of-process SDK subagent backend: drives a child Coder-Harness runtime subprocess over stdio JSON-RPC through the TypeScript SDK client |
| `@coder-harness/dsh-subagent-fork-in-process` | yes | In-process fork subagent backend: runs a child agent seeded with a prefix of the parent's log |
| `@coder-harness/dsh-subagent-spawn-in-process` | yes | In-process spawn subagent backend: runs a fresh child agent on ctx.agents |
| `@coder-harness/dsh-tool-subagent` | yes | Model-facing subagent delegation tool over the ctx.subagents seam |
| `@coder-harness/dsh-tool-subagent-control` | yes | Shared messaging, interruption, and child discovery tools for subagents |

## subprocess

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-subprocess-local` | no | Local-subprocess implementation of the Coder-Harness subprocess seam |

## team

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-agent-team` | yes | Shared task DAG and change waits for subagent trees |
| `@coder-harness/dsh-tool-agent-team` | yes | Scoped model-facing Agent Teams tools over ctx.agentTeams |

## telemetry

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-otel` | yes | Cordis service for independent ordinary-event and byte-bounded Session-log OTLP channels |

## terminal

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-terminal` | no | Persistent PTY session seam for the Coder-Harness — owner-scoped ids, backend registry, interactive sends, reads, signals, and awaited cleanup |
| `@coder-harness/dsh-terminal-bash` | yes | Persistent shell PTY backend over the Coder-Harness subprocess terminal primitive |

## test-support

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-llm-replay` | yes | Replay LLM plugin: short-circuits llm/stream with model chunks reconstructed from a recorded session JSONL (keyless snapshot tests) |

## todo

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-tool-todo` | yes | Model-facing todo_write tool over the Coder-Harness event-sourced session log |

## typert

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-typert-loader` | yes | Loader integration for generated Typert package contributions |

## web

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-tool-web` | yes | Model-facing web tools (web_search, web_fetch) over the Coder-Harness web capability seam (ctx.web) |
| `@coder-harness/dsh-web` | yes | Abstract web access capability seam (ctx.web) for the Coder-Harness — search/fetch provider registry, registration-order-independent selection, request/result vocabulary, and the WebError taxonomy |
| `@coder-harness/dsh-web-coder-harness-api` | yes | Coder-Harness Search and Fetch API providers for the Coder-Harness web capability seam (ctx.web) |
| `@coder-harness/dsh-web-fetch-http` | yes | Anonymous HTTP(S) fetch provider for the Coder-Harness web capability seam (ctx.web) |
| `@coder-harness/dsh-web-search-coder-harness` | yes | Coder-Harness-backed search provider (native web_search via the Anthropic-compatible API) for the Coder-Harness web capability seam (ctx.web) |

## workflow

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-tool-workflow` | yes | Model-facing workflow tool: run a JavaScript orchestration script over ctx.workflowEngine |
| `@coder-harness/dsh-workflow-ptc` | yes | Workflow orchestration in the shared sandboxed Node PTC runtime |

## workspace

| Package | Config | Description |
|---|---|---|
| `@coder-harness/dsh-workspace` | yes | Workspace entity registry (ctx.workspaceRegistry): durable workspace records with validated session attachment over the domain data form for the Coder-Harness |
