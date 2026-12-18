import { useEffect, useState } from 'react'
import type { ProviderCardExtrasOwnerProps } from '@coder-harness/dsh-client-ui-settings-models'
import { SegmentedControl } from '@coder-harness/dsh-client-ui-primitives'
import { Button } from '@coder-harness/dsh-client-ui-primitives'
import type { ClientContext } from '@coder-harness/cordis'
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
  remote: {
    authorization: {
      list(): Promise<Array<{
        key: string
        label: string
        methods: Array<{ id: string; label: string }>
        inFlight: boolean
        signedIn: boolean
      }>>
      begin(key: string, method?: string): Promise<{ id: string; key: string; status: string; notices: any[] }>
      watch(attemptId: string, signal: AbortSignal): AsyncIterableIterator<any>
      answer(attemptId: string, promptId: string, value: string): void
      decline(attemptId: string, promptId: string): void
      cancel(attemptId: string): void
      signOut(key: string): Promise<void>
    }
    credentials: {
      describe(ref: string): Promise<{ configured: boolean; source?: string; writable: boolean }>
      readRecord(key: string): Promise<any>
      deleteRecord(key: string): Promise<void>
    }
  }
  t: Translator
}

/**
 * Authentication mode selector field for the Anthropic provider card.
 * @param props - the component props.
 * @returns the rendered component.
 */
export function AuthModeField({ provider, configured, keyConfigured, remote, t }: AuthModeFieldProps) {
  const [status, setStatus] = useState({
    signedIn: false,
    inFlight: false,
    flowAvailable: true,
    apiKeySource: undefined as string | undefined,
  })

  const [selectedMode, setSelectedMode] = useState<AuthMode>('api-key')
  const [currentAttempt, setCurrentAttempt] = useState<{ id: string } | null>(null)

  // Load initial status
  useEffect(() => {
    const loadStatus = async () => {
      // Check if signed in
      const list = await remote.authorization.list()
      const anthropicEntry = list.find(e => e.key === 'llm-pi-ai/anthropic')
      const signedIn = anthropicEntry?.signedIn ?? false

      // Check if in flight
      const inFlight = anthropicEntry?.inFlight ?? false

      // Check API key source
      const apiKeyInfo = await remote.credentials.describe('ANTHROPIC_API_KEY')
      const apiKeySource = apiKeyInfo?.source

      setStatus({ signedIn, inFlight, flowAvailable: !!anthropicEntry, apiKeySource })
    }
    loadStatus()
  }, [])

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
    const attempt = await remote.authorization.begin('llm-pi-ai/anthropic', 'oauth')
    setCurrentAttempt(attempt)

    const abort = new AbortController()
    const watchStream = remote.authorization.watch(attempt.id, abort.signal)

    try {
      for await (const view of watchStream) {
        if (view.status === 'running') {
          if (view.prompt) {
            // Show prompt and wait for answer
            const value = window.prompt(view.prompt.message, '')
            if (value === null) {
              remote.authorization.decline(attempt.id, view.prompt.id)
            } else {
              remote.authorization.answer(attempt.id, view.prompt.id, value)
            }
          }
          if (view.notices?.length) {
            for (const notice of view.notices) {
              if (notice.url) {
                window.open(notice.url, '_blank')
              }
            }
          }
        } else {
          // Attempt settled
          if (view.status === 'authorized') {
            setStatus(prev => ({ ...prev, signedIn: true }))
          }
          setCurrentAttempt(null)
          break
        }
      }
    } catch (e) {
      // Stream ended or error
      setCurrentAttempt(null)
    }
  }

  // Handle sign out
  const handleSignOut = async () => {
    await remote.authorization.signOut('llm-pi-ai/anthropic')
    setStatus(prev => ({ ...prev, signedIn: false }))
  }

  // Handle cancel
  const handleCancel = () => {
    if (currentAttempt) {
      remote.authorization.cancel(currentAttempt.id)
      setCurrentAttempt(null)
    }
  }

  // Get the action button
  const actionButton = status.inFlight ? (
    <Button variant="secondary" disabled>
      {t('buttons.signIn')}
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

        {currentAttempt && (
          <Button variant="secondary" onClick={handleCancel}>
            {t('buttons.cancel')}
          </Button>
        )}

        {actionButton}
      </div>
    </div>
  )
}
