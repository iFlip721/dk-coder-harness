/**
 * Register into the provider-card slot for Anthropic.
 */

import type { ClientContext } from '@coder-harness/cordis'
import { AuthModeField } from './AuthModeField.js'
import { getEnLocale, getZhLocale } from './locales.js'
import type { Translator } from './AuthModeField.js'

/**
 * Slot registration ID (the key used to dispatch this extension).
 */
export const SLOT_KEY = 'dk-anthropic-auth-mode'

/**
 * Apply the client plugin by registering into the provider-card slot.
 */
export function apply(ctx: ClientContext): void {
  // Register locale dictionary
  ctx.effect(() => ctx.locale.register(NS, { en, zh }), `${NS}: copy dictionaries`)

  // Register into the provider-card slot for Anthropic (keyed slot)
  ctx.effect(() =>
    ctx.slots.inject('settings.models.provider-card', () =>
      ctx.slots.register(
        { name: 'settings.models.provider-card', key: SLOT_KEY },
        ({ provider, configured, keyConfigured }) => {
          const t: Translator = key => {
            const locales = { en, zh }
            return locales.en[key] || key
          }

          return <AuthModeField provider={provider} configured={configured} keyConfigured={keyConfigured} ctx={ctx} t={t} />
        }
      )
    )
  )
}

/**
 * Dictionary namespace.
 */
const NS = 'settings.models'
