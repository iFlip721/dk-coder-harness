// @vitest-environment jsdom
/** The Anthropic provider card's authentication field: mode choice, sign-in, prompts, and sign-out. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector, makeTranslate } from '@coder-harness/dsh-client-test-runtime'
import { createSnapshotStore } from '@coder-harness/dsh-client-store'
import { brandString } from '@coder-harness/dsh-brand'
import type { ProviderCardExtrasOwnerProps } from '@coder-harness/dsh-client-ui-settings-models/client'
import { AuthModeField } from '../src/client/AuthModeField.tsx'
import { en } from '../src/client/locales.ts'
import type { AnthropicAuthPromptId, AnthropicAuthView } from '../src/types.ts'

afterEach(cleanup)

const promptId = (id: string): AnthropicAuthPromptId => brandString<AnthropicAuthPromptId>(id)
const entry = (provider: string): ProviderCardExtrasOwnerProps['provider'] => ({
  provider, displayName: provider, settingsNs: 'llm-pi-ai', settingsPath: ['providers', provider], active: true,
})

function show(initial: AnthropicAuthView | null, owner: { provider?: string; configured?: boolean } = {}) {
  const store = createSnapshotStore<AnthropicAuthView | null>(initial)
  const accepted = { value: true }
  const calls = {
    signIn: vi.fn(() => Promise.resolve(accepted.value)),
    answer: vi.fn((_id: AnthropicAuthPromptId, _value: string) => Promise.resolve(accepted.value)),
    cancel: vi.fn(() => Promise.resolve(accepted.value)),
    signOut: vi.fn(() => Promise.resolve(accepted.value)),
  }
  render(<AuthModeField provider={entry(owner.provider ?? 'anthropic')} configured={owner.configured ?? true} keyConfigured={false}
    useAnthropicAuth={bindSnapshotSelector(store)} {...calls} t={makeTranslate(en)} />)
  return { store, calls, accepted }
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const choose = (name: string) => { fireEvent.click(screen.getByRole('tab', { name })) }

describe('placement', () => {
  it('renders nothing on another provider card', () => {
    show({ flowAvailable: true, signedIn: false }, { provider: 'openai' })
    expect(screen.queryByRole('tablist')).toBeNull()
  })

  it('starts on the API key with no sign-in controls', () => {
    show({ flowAvailable: true, signedIn: false })
    expect(screen.getByRole('tablist', { name: 'Authentication' })).not.toBeNull()
    expect(screen.getByRole('tab', { name: 'API key' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByRole('button', { name: 'Sign in with Claude' })).toBeNull()
  })
})

describe('subscription sign-in', () => {
  it('starts the sign-in from the subscription mode', async () => {
    const run = show({ flowAvailable: true, signedIn: false })
    choose('Claude subscription')
    await act(async () => { fireEvent.click(button('Sign in with Claude')) })
    expect(run.calls.signIn).toHaveBeenCalledOnce()
  })

  it('signs in from the add-provider form before the provider is saved', async () => {
    const run = show({ flowAvailable: true, signedIn: false }, { configured: false })
    choose('Claude subscription')
    expect(screen.queryAllByRole('note')).toEqual([])
    await act(async () => { fireEvent.click(button('Sign in with Claude')) })
    expect(run.calls.signIn).toHaveBeenCalledOnce()
  })

  it('links the sign-in page, shows the code, and submits the typed answer', async () => {
    const run = show({
      flowAvailable: true, signedIn: false,
      attempt: {
        notice: { message: 'Open the page to authorize', url: 'https://claude.ai/oauth', code: 'AB-12' },
        prompt: { id: promptId('p1'), kind: 'secret', message: 'Paste the authorization code' },
      },
    })
    expect(screen.getByText('Open the page to authorize')).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Open sign-in page' }).getAttribute('href')).toBe('https://claude.ai/oauth')
    expect(screen.getByText('Code: AB-12')).not.toBeNull()

    const input = screen.getByLabelText<HTMLInputElement>('Paste the authorization code')
    expect(input.type).toBe('password')
    expect(button('Submit').disabled).toBe(true)
    fireEvent.change(input, { target: { value: 'code#state' } })
    await act(async () => { fireEvent.click(button('Submit')) })
    expect(run.calls.answer).toHaveBeenCalledWith(promptId('p1'), 'code#state')
  })

  it('answers a select prompt with the chosen option', async () => {
    const run = show({
      flowAvailable: true, signedIn: false,
      attempt: { prompt: { id: promptId('p2'), kind: 'select', message: 'Choose a plan', options: [{ id: 'max', label: 'Max' }] } },
    })
    await act(async () => { fireEvent.click(button('Max')) })
    expect(run.calls.answer).toHaveBeenCalledWith(promptId('p2'), 'max')
  })

  it('does not link a page on an untrusted origin', () => {
    show({ flowAvailable: true, signedIn: false, attempt: { notice: { message: 'Go', url: 'http://example.com/' } } })
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('cancels the running attempt', async () => {
    const run = show({ flowAvailable: true, signedIn: false, attempt: {} })
    expect(screen.getByText(en['status.waiting'])).not.toBeNull()
    await act(async () => { fireEvent.click(button('Cancel')) })
    expect(run.calls.cancel).toHaveBeenCalledOnce()
  })

  it('reports a failed attempt and a request that did not reach the Host', async () => {
    const run = show({ flowAvailable: true, signedIn: false, result: { outcome: 'failed', message: 'token exchange refused' } })
    choose('Claude subscription')
    expect(screen.getByRole('alert').textContent).toBe('Sign-in failed: token exchange refused')

    run.accepted.value = false
    await act(async () => { fireEvent.click(button('Sign in with Claude')) })
    expect(screen.getByText(en['result.unreachable'])).not.toBeNull()
  })
})

describe('signed in', () => {
  it('starts on the subscription and signs out', async () => {
    const run = show({ flowAvailable: true, signedIn: true })
    expect(screen.getByRole('tabpanel', { name: 'Claude subscription' })).not.toBeNull()
    expect(screen.getByText(en['status.signedIn'])).not.toBeNull()
    await act(async () => { fireEvent.click(button('Sign out')) })
    expect(run.calls.signOut).toHaveBeenCalledOnce()
  })

  it('warns that a stored API key takes precedence', () => {
    show({ flowAvailable: true, signedIn: true, apiKeySource: 'file' })
    choose('Claude subscription')
    expect(screen.getByText(en['warning.storedKey'])).not.toBeNull()
  })

  it('follows the Host view as it changes', () => {
    const run = show({ flowAvailable: true, signedIn: false })
    choose('Claude subscription')
    act(() => { run.store.set({ flowAvailable: true, signedIn: true }) })
    expect(screen.getByText(en['status.signedIn'])).not.toBeNull()
  })
})
