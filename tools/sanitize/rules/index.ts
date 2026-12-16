import type { Rule } from '../src/rule.ts'
import { deleteWorkflows } from './00-workflows.ts'
import { deleteTelemetryDocs, deleteTelemetryPackages, removeTelemetryRows } from './10-remove-telemetry.ts'
import { deleteDesktopApps, removeDesktopRows } from './20-remove-desktop.ts'
import { defaultModel, deleteProviderPackages, removeProviderRows } from './30-remove-deepseek-provider.ts'
import {
  deleteFeaturePackages,
  dropDeepSeekSpeechOrder,
  removeFeatureRows,
  removeLocaleLinks,
  removeTranslatorProvider,
  removeUiImports,
  removeVoiceGuideLink,
} from './40-remove-deepseek-features.ts'
import { scopeWebOnly } from './70-scope-web-only.ts'

/** All sanitizer rules, in declaration order. */
export const rules: Rule[] = [
  deleteWorkflows,
  deleteTelemetryPackages,
  removeTelemetryRows,
  deleteTelemetryDocs,
  deleteDesktopApps,
  removeDesktopRows,
  deleteProviderPackages,
  removeProviderRows,
  defaultModel,
  deleteFeaturePackages,
  removeFeatureRows,
  dropDeepSeekSpeechOrder,
  removeUiImports,
  removeTranslatorProvider,
  removeLocaleLinks,
  removeVoiceGuideLink,
  scopeWebOnly,
]
