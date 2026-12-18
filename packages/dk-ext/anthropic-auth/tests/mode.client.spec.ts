/** The field's initial mode, its warnings, and which sign-in pages it links to. */
import { describe, expect, it } from 'vitest'
import { initialMode, modeWarnings, signInPageUrl } from '../src/client/mode.ts'
import type { AnthropicAuthView } from '../src/types.ts'

const view = (extra: Partial<AnthropicAuthView> = {}): AnthropicAuthView => ({ flowAvailable: true, signedIn: false, ...extra })

describe('initialMode', () => {
  it('starts on the subscription only when signed in and no API key resolves', () => {
    expect(initialMode(view({ signedIn: true }))).toBe('subscription')
    expect(initialMode(view({ signedIn: true, apiKeySource: 'env' }))).toBe('api-key')
    expect(initialMode(view())).toBe('api-key')
    expect(initialMode(null)).toBe('api-key')
  })

  it('starts on the subscription while a sign-in runs', () => {
    expect(initialMode(view({ attempt: {} }))).toBe('subscription')
  })
})

describe('modeWarnings', () => {
  it('warns about nothing in API key mode', () => {
    expect(modeWarnings('api-key', view({ flowAvailable: false, apiKeySource: 'env' }))).toEqual([])
  })

  it('warns when an API key takes precedence over the subscription', () => {
    expect(modeWarnings('subscription', view({ apiKeySource: 'env' }))).toEqual(['envKey'])
    expect(modeWarnings('subscription', view({ apiKeySource: 'file' }))).toEqual(['storedKey'])
  })

  it('warns when the Host offers no sign-in', () => {
    expect(modeWarnings('subscription', view({ flowAvailable: false }))).toEqual(['flowUnavailable'])
  })

  it('warns about nothing before the first view arrives', () => {
    expect(modeWarnings('subscription', null)).toEqual([])
  })
})

describe('signInPageUrl', () => {
  it('links HTTPS pages and HTTP pages on a loopback host', () => {
    expect(signInPageUrl('https://claude.ai/oauth/authorize?x=1')).toBe('https://claude.ai/oauth/authorize?x=1')
    expect(signInPageUrl('http://localhost:54545/callback')).toBe('http://localhost:54545/callback')
    expect(signInPageUrl('http://127.0.0.1:8080/')).toBe('http://127.0.0.1:8080/')
  })

  it('links nothing else', () => {
    expect(signInPageUrl(undefined)).toBeUndefined()
    expect(signInPageUrl('http://example.com/')).toBeUndefined()
    expect(signInPageUrl('javascript:alert(1)')).toBeUndefined()
    expect(signInPageUrl('not a url')).toBeUndefined()
  })
})
