import { describe, expect, it } from 'vitest'
import { AnthropicAuthBridge } from '../src/bridge.js'

describe('AnthropicAuthBridge', () => {
  const ANTHROPIC_KEY = 'llm-pi-ai/anthropic'

  describe('status', () => {
    it('reports signedIn from the record', async () => {
      let record: any = { token: 'test' }
      const mockBridge = new AnthropicAuthBridge(
        {
          authorization: {
            describe: () => ({ inFlight: false, methods: [] }) as any,
            list: () => [],
            cancel: () => {},
          } as any,
          credentials: {
            readRecord: async () => record,
            describe: async () => ({ source: 'file' }),
            deleteRecord: async () => { record = undefined },
          } as any,
          logger: { debug: () => {} } as any,
          inject: {} as any,
          plugin: {} as any,
          get: {} as any,
          set: {} as any,
          extend: {} as any,
          isolate: {} as any,
          intercept: {} as any,
          reflect: {} as any,
          registry: {} as any,
          events: {} as any,
          baseUrl: undefined,
        } as any,
        () => {}
      )
      expect((await mockBridge.status()).signedIn).toBe(true)

      await mockBridge.signOut()
      expect((await mockBridge.status()).signedIn).toBe(false)
    })

    it('reports inFlight from describe', async () => {
      const mockBridge = new AnthropicAuthBridge(
        {
          authorization: {
            describe: () => ({ inFlight: true, methods: [{ id: 'oauth' }] }) as any,
            list: () => [],
            cancel: () => {},
          } as any,
          credentials: {
            readRecord: async () => undefined,
            describe: async () => undefined,
            deleteRecord: async () => {},
          } as any,
          logger: { debug: () => {} } as any,
          inject: {} as any,
          plugin: {} as any,
          get: {} as any,
          set: {} as any,
          extend: {} as any,
          isolate: {} as any,
          intercept: {} as any,
          reflect: {} as any,
          registry: {} as any,
          events: {} as any,
          baseUrl: undefined,
        } as any,
        () => {}
      )
      expect((await mockBridge.status()).inFlight).toBe(true)
    })

    it('reports flowAvailable', async () => {
      const mockBridge = new AnthropicAuthBridge(
        {
          authorization: {
            describe: () => ({ inFlight: false, methods: [{ id: 'oauth' }] }) as any,
            list: () => [],
            cancel: () => {},
          } as any,
          credentials: {
            readRecord: async () => undefined,
            describe: async () => undefined,
            deleteRecord: async () => {},
          } as any,
          logger: { debug: () => {} } as any,
          inject: {} as any,
          plugin: {} as any,
          get: {} as any,
          set: {} as any,
          extend: {} as any,
          isolate: {} as any,
          intercept: {} as any,
          reflect: {} as any,
          registry: {} as any,
          events: {} as any,
          baseUrl: undefined,
        } as any,
        () => {}
      )
      expect((await mockBridge.status()).flowAvailable).toBe(true)
    })
  })

  describe('beginSignIn', () => {
    it('no flow fails loud', async () => {
      const events: unknown[] = []
      const bridge = new AnthropicAuthBridge(
        {
          authorization: {
            describe: () => undefined,
            list: () => [],
            cancel: () => {},
          } as any,
          credentials: {
            readRecord: async () => undefined,
            describe: async () => undefined,
            deleteRecord: async () => {},
          } as any,
          logger: { debug: () => {} } as any,
          inject: {} as any,
          plugin: {} as any,
          get: {} as any,
          set: {} as any,
          extend: {} as any,
          isolate: {} as any,
          intercept: {} as any,
          reflect: {} as any,
          registry: {} as any,
          events: {} as any,
          baseUrl: undefined,
        } as any,
        event => events.push(event)
      )
      await bridge.beginSignIn()
      const failedEvents = events.filter((e: unknown): e is { kind: string } => typeof e === 'object' && e !== null && (e as any).kind === 'failed')
      expect(failedEvents).toHaveLength(1)
      expect((failedEvents[0] as any).message).toContain('llm-pi-ai/anthropic')
    })
  })

  describe('cancel', () => {
    it('calls authorization.cancel', () => {
      let called = false
      const mockBridge = new AnthropicAuthBridge(
        {
          authorization: {
            describe: () => undefined,
            list: () => [],
            cancel: () => { called = true },
          } as any,
          credentials: {
            readRecord: async () => undefined,
            describe: async () => undefined,
            deleteRecord: async () => {},
          } as any,
          logger: { debug: () => {} } as any,
          inject: {} as any,
          plugin: {} as any,
          get: {} as any,
          set: {} as any,
          extend: {} as any,
          isolate: {} as any,
          intercept: {} as any,
          reflect: {} as any,
          registry: {} as any,
          events: {} as any,
          baseUrl: undefined,
        } as any,
        () => {}
      )
      mockBridge.cancel()
      expect(called).toBe(true)
    })
  })
})
