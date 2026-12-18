import { useEffect, useState } from 'react'
import type { ProviderCardExtrasOwnerProps } from '@coder-harness/dsh-client-ui-settings-models'
import { SegmentedControl } from '@coder-harness/dsh-client-ui-primitives'
import { Button } from '@coder-harness/dsh-client-ui-primitives'
import type { ClientContext } from '@coder-harness/cordis'
import type { AuthorizationEntry } from '@coder-harness/dsh-authorization'
import { deriveAuthMode, modeNotices } from './mode.js'
import type { AuthMode, ModeNotice } from './mode.js'
import type { AuthLocaleKey } from './locales.ts'

/**
 * Locale access function type.
 */
export type Translator = (key: AuthLocaleKey) => string

/**
 * Properties for the AuthModeField component.
 */
export interface AuthModeFieldProps extends ProviderCardExtrasOwnerProps {
  ctx: ClientContext
  t: Translator
}

/**
 * Authentication mode selector field for the Anthropic provider card.
 * @param props - the component props.
 * @returns the rendered component.
 */
export function AuthModeField({ provider, configured, keyConfigured, ctx, t }: AuthModeFieldProps) {
  const [status, setStatus] = useState({
    signedIn: false,
    inFlight: false,
    flowAvailable: true,
    apiKeySource: undefined as string | undefined,
  })

  const [selectedMode, setSelectedMode] = useState<AuthMode>('api-key')
  const [authEntry, setAuthEntry] = useState<AuthorizationEntry | undefined>(undefined)

  // Load initial status
  useEffect(() => {
    const loadStatus = async () => {
      // Check authorization flow
      const auth = ctx.authorization
      const entry = auth.describe('llm-pi-ai/anthropic')
      setAuthEntry(entry)

      const signedIn = entry?.signedIn ?? false
      const inFlight = entry?.inFlight ?? false
      const flowAvailable = !!entry

      // Check API key source
      try {
        const apiKeyRef = ctx.credentials.credentialRef('ANTHROPIC_API_KEY')
        const apiKeyInfo = await ctx.credentials.describe(apiKeyRef)
        const apiKeySource = apiKeyInfo?.source

        setStatus({ signedIn, inFlight, flowAvailable, apiKeySource })
      } catch {
        setStatus({ signedIn, inFlight, flowAvailable, apiKeySource: undefined })
      }
    }
    loadStatus()
  }, [ctx])

  // Derive auth mode on status changes
  const derivedMode = deriveAuthMode(status, keyConfigured)

  // Update selection when derived mode changes
  useEffect(() => {
    if (selectedMode === 'api-key' && derivedMode === 'subscription') {
      setSelectedMode('subscription')
    }
  }, [derivedMode, selectedMode])

  const authModes = ['api-key', 'subscription'] as const
  const modeLabels = {
    'api-key': t('options.apiKey'),
    'subscription': t('options.subscription'),
  }

  // Get notices for current selection
  const notices = modeNotices(selectedMode, status, configured)

  // Handle mode change
  const handleModeChange = (mode: AuthMode) => {
    setSelectedMode(mode)
  }

  // Handle sign in
  const handleSignIn = async () => {
    if (!authEntry) return

    // Find the oauth method
    const oauthMethod = authEntry.methods.find(m => m.id === 'oauth')
    if (!oauthMethod) {
      alert('OAuth method not available for Anthropic')
      return
    }

    try {
      // Start the authorization flow
      const outcome = await ctx.authorization.begin({
        key: 'llm-pi-ai/anthropic',
        method: 'oauth',
        interaction: {
          notify: async notice => {
            if (notice.url) {
              window.open(notice.url, '_blank')
            }
          },
          prompt: async prompt => {
            const value = window.prompt(prompt.message, '')
            if (value === null) {
              throw new Error('Prompt declined')
            }
            return value
          },
        },
      })

      if (outcome.status === 'authorized') {
        setStatus(prev => ({ ...prev, signedIn: true }))
      }
    } catch (e) {
      console.error('Sign-in failed:', e)
      alert('Sign-in failed: ' + (e instanceof Error ? e.message : String(e)))
    }
  }

  // Handle sign out
  const handleSignOut = async () => {
    try {
      await ctx.credentials.deleteRecord('llm-pi-ai/anthropic')
      setStatus(prev => ({ ...prev, signedIn: false }))
    } catch (e) {
      console.error('Sign-out failed:', e)
      alert('Sign-out failed: ' + (e instanceof Error ? e.message : String(e)))
    }
  }

  // Handle cancel
  const handleCancel = () => {
    ctx.authorization.cancel('llm-pi-ai/anthropic')
  }

  // Get the action button
  const actionButton = status.inFlight ? (
    <Button variant="secondary" onClick={handleCancel}>
      {t('buttons.cancel')}
    </Button>
  ) : status.signedIn ? (
    <Button variant="primary" onClick={handleSignOut}>
      {t('buttons.signOut')}
    </Button>
  ) : selectedMode === 'subscription' ? (
    <Button variant="primary" onClick={handleSignIn}>
      {t('buttons.signIn')}
    </Button>
  ) : null

  // Render
  return (
    <div className="dk-anthropic-auth-mode">
      <SegmentedControl
        id="dk-anthropic-auth-mode"
        value={selectedMode}
        options={authModes.map(mode => ({
          value: mode,
          label: modeLabels[mode],
        }))}
        onChange={handleModeChange}
        label={t('label')}
      />

      <div className="dk-anthropic-auth-status">
        {status.signedIn && (
          <div className="dk-anthropic-auth-signed-in">
            {t('status.signedIn')}
          </div>
        )}

        {notices.map((notice, index) => (
          <div key={index} className={`dk-anthropic-auth-notice ${notice}`}>
            {t(`notices.${notice}` as AuthLocaleKey)}
          </div>
        ))}

        {actionButton}
      </div>
    </div>
  )
}
