import { describe, expect, it } from 'vitest'
import { deriveAuthMode, modeNotices } from '../src/client/mode.ts'
import type { AnthropicAuthStatus } from '../src/types.ts'

describe('deriveAuthMode', () => {
  it('signed in and no key → subscription', () => {
    const status: AnthropicAuthStatus = {
      signedIn: true,
      inFlight: false,
      flowAvailable: true,
      apiKeySource: undefined,
    }
    expect(deriveAuthMode(status, true)).toBe('subscription')
  })

  it('signed in but stored key → api-key', () => {
    const status: AnthropicAuthStatus = {
      signedIn: true,
      inFlight: false,
      flowAvailable: true,
      apiKeySource: 'file',
    }
    expect(deriveAuthMode(status, true)).toBe('api-key')
  })

  it('not signed in → api-key', () => {
    const status: AnthropicAuthStatus = {
      signedIn: false,
      inFlight: false,
      flowAvailable: true,
      apiKeySource: undefined,
    }
    expect(deriveAuthMode(status, true)).toBe('api-key')
  })
})

describe('modeNotices', () => {
  it('env key shadows subscription', () => {
    const status: AnthropicAuthStatus = {
      signedIn: true,
      inFlight: false,
      flowAvailable: true,
      apiKeySource: 'env',
    }
    const notices = modeNotices('subscription', status, true)
    expect(notices).toContain('env-key-shadows-subscription')
  })

  it('stored key shadows subscription', () => {
    const status: AnthropicAuthStatus = {
      signedIn: true,
      inFlight: false,
      flowAvailable: true,
      apiKeySource: 'file',
    }
    const notices = modeNotices('subscription', status, true)
    expect(notices).toContain('stored-key-shadows-subscription')
  })

  it('draft card', () => {
    const status: AnthropicAuthStatus = {
      signedIn: false,
      inFlight: false,
      flowAvailable: true,
      apiKeySource: undefined,
    }
    const notices = modeNotices('api-key', status, false)
    expect(notices).toContain('save-provider-first')
  })

  it('no flow', () => {
    const status: AnthropicAuthStatus = {
      signedIn: false,
      inFlight: false,
      flowAvailable: false,
      apiKeySource: undefined,
    }
    const notices = modeNotices('subscription', status, true)
    expect(notices).toContain('flow-unavailable')
  })

  it('draft card shows save hint', () => {
    const status: AnthropicAuthStatus = {
      signedIn: false,
      inFlight: false,
      flowAvailable: true,
      apiKeySource: undefined,
    }
    const notices = modeNotices('subscription', status, false)
    expect(notices).toContain('save-provider-first')
  })
})
