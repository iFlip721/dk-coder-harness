/**
 * The Anthropic provider card's authentication field: choose the API key or the Claude subscription, and sign in or
 * out of the subscription through the `dkAnthropicAuth` Remote.
 */
import { useCallback, useMemo, useState, type ChangeEvent, type ReactNode, type SyntheticEvent } from 'react'
import { Button, Input, SegmentedControl } from '@coder-harness/dsh-client-ui-primitives/client'
import type { ObservableSnapshot } from '@coder-harness/dsh-client-store'
import type { InjectFace, OwnerOf, PropsLocale } from '@coder-harness/dsh-client-ui-slots/client'
import type {} from '@coder-harness/dsh-client-ui-settings-models/client'
import type {
  AnthropicAuthAttempt, AnthropicAuthPrompt, AnthropicAuthPromptId, AnthropicAuthPromptOption, AnthropicAuthView,
} from '../types.ts'
import type { AnthropicAuthKey } from './locales.ts'
import { initialMode, modeWarnings, signInPageUrl, type AuthMode } from './mode.ts'

declare module '@coder-harness/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Anthropic authentication field copy. */
    dkAnthropicAuth: AnthropicAuthKey
  }
}

/** The provider id of the Anthropic route; the field renders on no other card. */
export const ANTHROPIC_PROVIDER = 'anthropic'

/** What the plugin apply closure injects into the field. Each call resolves `false` when the Remote call failed. */
export interface AnthropicAuthInjected {
  readonly hooks: {
    /** The latest Host view, or null while no stream delivers one; bound as `useAnthropicAuth`. */
    readonly anthropicAuth: ObservableSnapshot<AnthropicAuthView | null>
  }
  /** Start the subscription sign-in. */
  readonly signIn: () => Promise<boolean>
  /** Answer the prompt the attempt waits on. */
  readonly answer: (id: AnthropicAuthPromptId, value: string) => Promise<boolean>
  /** Withdraw the running attempt. */
  readonly cancel: () => Promise<boolean>
  /** Delete the subscription record. */
  readonly signOut: () => Promise<boolean>
}

/** Props of the `settings.models.provider-card` entry: the card's owner props, the injected face, and the translator. */
export type AuthModeFieldProps =
  OwnerOf<'settings.models.provider-card'>
  & InjectFace<AnthropicAuthInjected>
  & PropsLocale<'dkAnthropicAuth'>

type Translate = AuthModeFieldProps['t']
/** Answer the waiting prompt through the field's busy and failure tracking. */
type Answer = (id: AnthropicAuthPromptId, value: string) => void

function OptionButton({ promptId, option, busy, answer }: {
  promptId: AnthropicAuthPromptId
  option: AnthropicAuthPromptOption
  busy: boolean
  answer: Answer
}): ReactNode {
  const choose = useCallback((): void => { answer(promptId, option.id) }, [answer, promptId, option.id])
  return <Button disabled={busy} onClick={choose}>{option.label}</Button>
}

function PromptForm({ prompt, busy, answer, t }: {
  prompt: AnthropicAuthPrompt
  busy: boolean
  answer: Answer
  t: Translate
}): ReactNode {
  const [value, setValue] = useState('')
  const edit = useCallback((event: ChangeEvent<HTMLInputElement>): void => { setValue(event.target.value) }, [])
  const submit = useCallback((event: SyntheticEvent): void => {
    event.preventDefault()
    answer(prompt.id, value)
  }, [answer, prompt.id, value])
  if (prompt.kind === 'select') {
    return (
      <div role="group" aria-label={prompt.message}>
        <p>{prompt.message}</p>
        {(prompt.options ?? []).map(option => (
          <OptionButton key={option.id} promptId={prompt.id} option={option} busy={busy} answer={answer} />
        ))}
      </div>
    )
  }
  const inputId = `dk-anthropic-auth-${prompt.id}`
  return (
    <form onSubmit={submit}>
      <label htmlFor={inputId}>{prompt.message}</label>
      <Input id={inputId} type={prompt.kind === 'secret' ? 'password' : 'text'} autoComplete="off" value={value}
        placeholder={prompt.placeholder} onChange={edit} />
      <Button type="submit" variant="primary" disabled={busy || value === ''}>{t('action.submit')}</Button>
    </form>
  )
}

function AttemptPanel({ attempt, busy, answer, onCancel, t }: {
  attempt: AnthropicAuthAttempt
  busy: boolean
  answer: Answer
  onCancel: () => void
  t: Translate
}): ReactNode {
  const { notice, prompt } = attempt
  const page = signInPageUrl(notice?.url)
  return (
    <>
      {notice !== undefined && <p>{notice.message}</p>}
      {page !== undefined && <a href={page} target="_blank" rel="noopener noreferrer">{t('notice.openPage')}</a>}
      {notice?.code !== undefined && <p>{t('notice.code', { code: notice.code })}</p>}
      {prompt === undefined
        ? <p role="status">{t('status.waiting')}</p>
        : <PromptForm key={prompt.id} prompt={prompt} busy={busy} answer={answer} t={t} />}
      <Button disabled={busy} onClick={onCancel}>{t('action.cancel')}</Button>
    </>
  )
}

/**
 * Render the authentication field on the Anthropic card; every other card renders nothing.
 * @param props - the card's owner props, the injected Remote calls and view, and the translator.
 * @returns the field, or null on another provider's card.
 */
export function AuthModeField({
  provider, useAnthropicAuth, signIn, answer, cancel, signOut, t,
}: AuthModeFieldProps): ReactNode {
  const view = useAnthropicAuth(current => current)
  const [chosen, setChosen] = useState<AuthMode | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [unreachable, setUnreachable] = useState(false)
  const run = useCallback((call: () => Promise<boolean>): void => {
    setBusy(true)
    setUnreachable(false)
    void call().then((ok) => {
      setBusy(false)
      setUnreachable(!ok)
    })
  }, [])
  const onSignIn = useCallback((): void => { run(signIn) }, [run, signIn])
  const onSignOut = useCallback((): void => { run(signOut) }, [run, signOut])
  const onCancel = useCallback((): void => { run(cancel) }, [run, cancel])
  const onAnswer = useCallback<Answer>((id, value) => { run(() => answer(id, value)) }, [run, answer])
  const options = useMemo(() => [
    { value: 'api-key' as const, label: t('option.apiKey') },
    { value: 'subscription' as const, label: t('option.subscription') },
  ], [t])
  if (provider.provider !== ANTHROPIC_PROVIDER) return null

  const mode = chosen ?? initialMode(view)
  const id = `dk-anthropic-auth-${provider.settingsNs}`
  const result = view?.attempt === undefined ? view?.result : undefined
  let action: ReactNode = null
  if (mode === 'subscription' && view !== null) {
    if (view.attempt !== undefined) {
      action = <AttemptPanel attempt={view.attempt} busy={busy} answer={onAnswer} onCancel={onCancel} t={t} />
    } else if (view.signedIn) {
      action = (
        <>
          <p>{t('status.signedIn')}</p>
          <Button disabled={busy} onClick={onSignOut}>{t('action.signOut')}</Button>
        </>
      )
    } else {
      const disabled = busy || !view.flowAvailable
      action = <Button variant="primary" disabled={disabled} onClick={onSignIn}>{t('action.signIn')}</Button>
    }
  }

  return (
    <div>
      <SegmentedControl id={id} value={mode} label={t('label')} onChange={setChosen} options={options} />
      <div role="tabpanel" id={`${id}-${mode}-panel`} aria-labelledby={`${id}-${mode}`}>
        {modeWarnings(mode, view).map(warning => <p key={warning} role="note">{t(`warning.${warning}`)}</p>)}
        {action}
        {mode === 'subscription' && result?.outcome === 'failed' && (
          <p role="alert">{t('result.failed', { message: result.message ?? '' })}</p>
        )}
        {mode === 'subscription' && result?.outcome === 'cancelled' && <p>{t('result.cancelled')}</p>}
        {unreachable && <p role="alert">{t('result.unreachable')}</p>}
      </div>
    </div>
  )
}
