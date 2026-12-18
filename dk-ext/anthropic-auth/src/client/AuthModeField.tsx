import { useEffect, useState } from 'react'
import type { ProviderCardExtrasOwnerProps } from '@coder-harness/dsh-client-ui-settings-models'
import { SegmentedControl } from '@coder-harness/dsh-client-ui-primitives'
import { Button } from '@coder-harness/dsh-client-ui-primitives'
import type { AuthClient } from './types.js'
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
  client: AuthClient
  t: Translator
}

/**
 * Authentication mode selector field for the Anthropic provider card.
 * @param props - the component props.
 * @returns the rendered component.
 */
export function AuthModeField({ provider, configured, keyConfigured, client, t }: AuthModeFieldProps) {
  // Derive the current auth mode from credentials
  const [status, setStatus] = useState<ReturnType<AuthClient['status']>>({
    signedIn: false,
    inFlight: false,
    flowAvailable: true,
    apiKeySource: undefined,
  })

  const [selectedMode, setSelectedMode] = useState<AuthMode>('api-key')

  // Load initial status
  useEffect(() => {
    client.status().then(setStatus)
  }, [])

  // Derive auth mode on status changes
  const derivedMode = useMemo(
    () => deriveAuthMode(status, keyConfigured),
    [status, keyConfigured]
  )

  // Update selection when derived mode changes (but don't override user choice)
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
  const notices = useMemo(
    () => modeNotices(selectedMode, status, configured),
    [selectedMode, status, configured]
  )

  // Handle mode change
  const handleModeChange = (mode: AuthMode) => {
    setSelectedMode(mode)
  }

  // Handle sign in
  const handleSignIn = async () => {
    // Clear any previous events
    const events: any[] = []
    const onEvent = (e: any) => events.push(e)

    await client.beginSignIn(onEvent)

    // Process events
    for (const event of events) {
      if (event.kind === 'notice' && event.url) {
        // Open sign-in page
        window.open(event.url, '_blank')
      }
      if (event.kind === 'prompt') {
        const value = prompt(event.message, '')
        client.answer(event.promptId, value)
      }
      if (event.kind === 'settled') {
        if (event.outcome === 'authorized') {
          setStatus(prev => ({ ...prev, signedIn: true }))
        }
        if (event.outcome === 'cancelled') {
          // Handle cancellation
        }
      }
      if (event.kind === 'failed') {
        alert(event.message)
      }
    }
  }

  // Handle sign out
  const handleSignOut = async () => {
    await client.signOut()
    setStatus(prev => ({ ...prev, signedIn: false }))
  }

  // Get the action button
  const actionButton = useMemo(() => {
    if (status.inFlight) {
      return (
        <Button variant="secondary" disabled>
          {t('buttons.signIn')}
        </Button>
      )
    }

    if (status.signedIn) {
      return (
        <Button variant="primary" onClick={handleSignOut}>
          {t('buttons.signOut')}
        </Button>
      )
    }

    if (selectedMode === 'subscription') {
      return (
        <Button variant="primary" onClick={handleSignIn}>
          {t('buttons.signIn')}
        </Button>
      )
    }

    return null
  }, [status, selectedMode, t])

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
