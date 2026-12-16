import { describe, expect, it, vi } from 'vitest'
import type { SettingsPathOpView } from '@coder-harness/dsh-api-remotes/client'
import { RemoteError, stubConfigForm, type StubConfigForm } from '@coder-harness/dsh-client-test-runtime'
import {
  WebSearchCardController,
  type WebProviderSelection,
} from '../src/client/web-search-card-controller.ts'

/** Make the stub behave like a Host that accepts every write. */
function acceptWrites<T>(host: StubConfigForm<T>): void {
  const section = (): Record<string, unknown> => ({ ...host.scope.getSnapshot().value as object })
  const layer = (): Record<string, unknown> => ({ ...host.scope.getSnapshot().user as object })
  host.mutate.mockImplementation((ops: readonly SettingsPathOpView[]) => {
    const value = { ...section() }
    const user = { ...layer() }
    for (const op of ops) {
      const field = op.path[0]!
      if (op.op === 'set') {
        value[field] = op.value
        user[field] = op.value
      } else {
        Reflect.deleteProperty(user, field)
        value[field] = (host.scope.getSnapshot().base as Record<string, unknown> | undefined)?.[field]
      }
    }
    host.publish({ value: value as T, user })
    return Promise.resolve(true)
  })
}

/** The card plugin's context, scripted down to the namespaces a card reaches. */
function ctxWith(namespaces: object) {
  return { remote: namespaces } as never
}

/** Providers the shipped composition registers, in registration order. */
const SHIPPED_PROVIDERS = {
  search: [{ id: 'brave' }, { id: 'tavily' }],
  fetch: [{ id: 'http' }, { id: 'firecrawl' }],
}

type ProviderEntry = { id: string; title?: string; description?: { en: string; [locale: string]: string } }
type ProviderList = { search: ProviderEntry[]; fetch: ProviderEntry[] }
type ProviderResponse = { ok: true; value: ProviderList } | { ok: false; error: RemoteError }

function remoteApi(configured: boolean | Record<string, boolean>) {
  const answer = (ref: string) => typeof configured === 'boolean' ? configured : configured[ref] ?? false
  const describe = vi.fn((refs: readonly string[]) => Promise.resolve({
    ok: true as const,
    value: Object.fromEntries(refs.map(ref => [ref, { configured: answer(ref), writable: true }])),
  }))
  const set = vi.fn(() => Promise.resolve({ ok: true as const, value: undefined }))
  const listProviders = vi.fn((): Promise<ProviderResponse> => Promise.resolve({ ok: true, value: SHIPPED_PROVIDERS }))
  return { ctx: ctxWith({ credentials: { describe, set }, web: { listProviders } }), describe, set, listProviders }
}

/** A registered Search provider and local HTTP fetch. */
const SHIPPED_SELECTION = { searchProvider: 'brave', fetchProvider: 'http' }

/**
 * Mount the controller over a stub selection scope.
 * @param options - whether the Host accepts writes, the credential answer, and a replacement context.
 * @returns the scope, the controller, its face, and a state reader.
 */
function bench(options: { accept?: boolean; configured?: boolean | Record<string, boolean>; ctx?: never } = {}) {
  const web = stubConfigForm<WebProviderSelection>()
  if (options.accept === true) acceptWrites(web)
  const remote = remoteApi(options.configured ?? true)
  const controller = new WebSearchCardController({ web: web.scope }, options.ctx ?? remote.ctx)
  const face = controller.inject()
  return { web, credentials: remote, controller, face, state: () => face.hooks.webSearchCard.getSnapshot() }
}

/** Selection layers a scenario overrides. */
type SelectionLayers = { value?: WebProviderSelection; base?: WebProviderSelection; user?: WebProviderSelection }

/** Serve the selection, with the shipped selection unless one is given, and no user layer. */
function serve(b: ReturnType<typeof bench>, selection: SelectionLayers = {}): void {
  b.web.publish({ status: 'ready', writable: true, value: SHIPPED_SELECTION, base: SHIPPED_SELECTION, user: {}, ...selection })
}

/** The shipped providers plus the plugin providers `exa` (Search) and `jina` (Fetch). */
const WITH_PLUGINS = {
  search: [...SHIPPED_PROVIDERS.search, { id: 'exa' }],
  fetch: [...SHIPPED_PROVIDERS.fetch, { id: 'jina' }],
}

describe('WebSearchCardController providers', () => {
  it('omits an official provider the Host does not register from the fixed order', async () => {
    const b = bench()
    try {
      b.credentials.listProviders.mockResolvedValue({ ok: true, value: { search: [{ id: 'exa' }], fetch: [{ id: 'http' }] } })
      b.controller.refreshProviders()
      serve(b, { value: { searchProvider: 'exa', fetchProvider: 'http' } })
      await vi.waitFor(() => { expect(b.state().search.options.map(option => option.id)).toEqual(['exa']) })
      expect(b.state().fetch.options.map(option => option.id)).toEqual(['http'])
    } finally { b.controller.dispose() }
  })

  it('resolves a provider description through the locale service', () => {
    const { describe, set, listProviders } = remoteApi(false)
    const resolveText = vi.fn(() => 'resolved')
    const b = bench({ ctx: { remote: { credentials: { describe, set }, web: { listProviders } }, locale: { resolveText } } as never })
    try {
      const description = { en: 'English.', zh: '中文' }
      expect(b.face.resolveText(description)).toBe('resolved')
      expect(resolveText).toHaveBeenCalledExactlyOnceWith(description)
    } finally { b.controller.dispose() }
  })
  it('adds a selected provider the Host does not register without changing the selection', async () => {
    const b = bench()
    try {
      serve(b, { value: { searchProvider: 'perplexity', fetchProvider: 'jina' } })
      await vi.waitFor(() => { expect(b.credentials.listProviders).toHaveBeenCalled() })
      await vi.waitFor(() => { expect(b.state().search.options).toHaveLength(3) })
      expect(b.state().search).toMatchObject({ selected: 'perplexity', kind: 'none', options: [{}, {}, { id: 'perplexity', missing: true }] })
      expect(b.state().fetch).toMatchObject({ selected: 'jina', kind: 'none', options: [{}, {}, { id: 'jina', missing: true }] })
      expect(b.state().dirty).toBe(false)
    } finally { b.controller.dispose() }
  })
  it('reports a failed first read without claiming the menu is complete, and recovers on retry', async () => {
    const b = bench()
    try {
      b.credentials.listProviders.mockResolvedValue({ ok: false, error: new RemoteError('gateway/internal', 'down', {}) })
      b.controller.refreshProviders()
      serve(b, { value: { searchProvider: 'exa', fetchProvider: 'http' } })
      await vi.waitFor(() => { expect(b.state().providersFailed).toBe(true) })
      expect(b.state().search).toMatchObject({ options: [{ id: 'exa', missing: false }], kind: 'none' })
      expect(b.state().fetch).toMatchObject({ options: [{ id: 'http', missing: false }], kind: 'local' })
      b.credentials.listProviders.mockResolvedValue({ ok: true, value: WITH_PLUGINS })
      b.face.retryProviders()
      await vi.waitFor(() => { expect(b.state()).toMatchObject({ providersFailed: false, search: { kind: 'plugin' } }) })
      expect(b.state().search.options).toHaveLength(3)
    } finally { b.controller.dispose() }
  })

  it('ignores a failure answered for a superseded read', async () => {
    const stale = Promise.withResolvers<ProviderResponse>()
    const b = bench()
    try {
      serve(b)
      b.credentials.listProviders.mockImplementationOnce(() => stale.promise)
      b.controller.refreshProviders()
      b.face.retryProviders()
      await vi.waitFor(() => { expect(b.state().fetch.options).toHaveLength(2) })
      stale.resolve({ ok: false, error: new RemoteError('gateway/internal', 'down', {}) })
      await Promise.resolve()
      expect(b.state().providersFailed).toBe(false)
    } finally { b.controller.dispose() }
  })

  it('renders an unread list as the selected id alone', () => {
    const listProviders = vi.fn(() => new Promise<ProviderResponse>(() => {}))
    const describe = vi.fn(() => new Promise(() => {}))
    const b = bench({ ctx: ctxWith({ credentials: { describe, set: vi.fn() }, web: { listProviders } }) })
    try {
      serve(b, { value: { searchProvider: 'exa', fetchProvider: 'http' } })
      expect(b.state().search).toMatchObject({ options: [{ id: 'exa', missing: false }], kind: 'none' })
      expect(b.state().fetch).toMatchObject({ options: [{ id: 'http', missing: false }], kind: 'local' })
      b.web.publish({ value: { fetchProvider: 'jina' } })
      expect(b.state().search).toMatchObject({ selected: '', options: [], kind: 'none' })
      expect(b.state().fetch).toMatchObject({ options: [{ id: 'jina', missing: false }], kind: 'none' })
    } finally { b.controller.dispose() }
  })
  it('re-reads the providers when the Host starts serving the selection', async () => {
    const b = bench()
    try {
      await Promise.resolve()
      expect(b.credentials.listProviders).toHaveBeenCalledTimes(1)
      serve(b)
      expect(b.credentials.listProviders).toHaveBeenCalledTimes(2)
      serve(b)
      expect(b.credentials.listProviders).toHaveBeenCalledTimes(2)
      b.web.publish({ status: 'unavailable' })
      b.web.publish({ status: 'ready' })
      expect(b.credentials.listProviders).toHaveBeenCalledTimes(3)
    } finally { b.controller.dispose() }
  })
})

describe('WebSearchCardController provider selection', () => {
  it('saves nothing before the selection is served or while a save runs', async () => {
    const b = bench({ accept: true })
    b.face.save()
    expect(b.state().available).toBe(false)
    serve(b)
    let release: (accepted: boolean) => void = () => {}
    b.web.mutate.mockImplementation(() => new Promise<boolean>((resolve) => { release = resolve }))
    b.face.selectProvider('searchProvider', 'tavily')
    b.face.save()
    await vi.waitFor(() => { expect(b.state().saving).toBe(true) })
    b.face.save()
    release(true)
    await vi.waitFor(() => { expect(b.state().saving).toBe(false) })
    expect(b.web.mutate).toHaveBeenCalledTimes(1)
    expect(b.web.mutate.mock.calls[0]?.[0]).toEqual([{ op: 'set', path: ['searchProvider'], value: 'tavily' }])
    b.controller.dispose()
  })
  it('releases every subscription on dispose', () => {
    const b = bench()
    serve(b)
    b.controller.dispose()
    expect(b.web.listenerCount()).toBe(0)
  })
})

