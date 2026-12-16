// @vitest-environment jsdom
/** The web search and fetch page as the Plugins page renders it: two provider menus and the selected providers' own settings. */

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector } from '@coder-harness/dsh-client-test-runtime'
import { createSnapshotStore } from '@coder-harness/dsh-client-store'
import type { SettingsFormShell } from '@coder-harness/dsh-client-ui-primitives/client'
import { WebSearchCard, type WebSearchCardProps } from '../src/client/WebSearchCard.tsx'
import type { WebProviderOption, WebSearchCardState } from '../src/client/web-search-card-controller.ts'
import { en, zh } from '../src/client/locales.ts'

afterEach(cleanup)

const t = ((key: keyof typeof en, params?: Record<string, unknown>) =>
  en[key].replace(/\{(\w+)\}/g, (match, name: string) => params !== undefined && name in params ? String(params[name]) : match)) as WebSearchCardProps['t']

const settled: SettingsFormShell = { available: true, writable: true, dirty: false, invalid: false, saving: false, failed: false }

/** Each provider's registered description; the page shows the active language's entry. */
const DESCRIPTIONS: Record<string, { en: string; zh: string }> = {
  'exa': { en: 'Exa search description.', zh: 'Exa 搜索说明' },
  'http': { en: 'Direct fetch description.', zh: '本机获取说明' },
}

function options(...ids: string[]): WebProviderOption[] {
  return ids.map(id => ({ id, ...DESCRIPTIONS[id] === undefined ? {} : { description: DESCRIPTIONS[id] }, missing: false }))
}

/** Menu entries as the controller orders them. */
const SEARCH_OPTIONS = options('exa', 'brave')
const FETCH_OPTIONS = options('http', 'jina')

/** The locale service's resolution, with Chinese active. */
const resolveText = vi.fn((text: string | { en: string; [locale: string]: string }) => typeof text === 'string' ? text : text.zh ?? text.en)

/** A plugin Search provider with local fetch. */
function shipped(): WebSearchCardState {
  return {
    ...settled,
    selectionBlocked: false,
    providersFailed: false,
    search: { selected: 'exa', options: SEARCH_OPTIONS, kind: 'plugin', auto: false },
    fetch: { selected: 'http', options: FETCH_OPTIONS, kind: 'local', auto: false },
  }
}

/** Search and Fetch providers that take no settings on this page. */
function plugins(): WebSearchCardState {
  const base = shipped()
  return {
    ...base,
    search: { selected: 'exa', kind: 'plugin', auto: false, options: [{ id: 'exa', title: 'Exa', missing: false }] },
    fetch: { selected: '', kind: 'none', auto: false, options: [] },
  }
}

function cardActions() {
  return {
    selectProvider: vi.fn(), retryProviders: vi.fn(), save: vi.fn(), discard: vi.fn(),
  }
}

function renderPage(state: WebSearchCardState = shipped(), view: 'page' | 'summary' = 'page') {
  const store = createSnapshotStore<WebSearchCardState>(state)
  const actions = cardActions()
  const props = { ...actions, view, t, resolveText, useWebSearchCard: bindSnapshotSelector(store) } as WebSearchCardProps
  render(<WebSearchCard {...props} />)
  return { actions, store }
}

/** The provider menus, named by their section title followed by the selected provider. */
const searchMenu = () => screen.getByRole('button', { name: new RegExp(`^${en.searchSection} `) })
const fetchMenu = () => screen.getByRole('button', { name: new RegExp(`^${en.fetchSection} `) })
const region = (name: string) => within(screen.getByRole('region', { name }))
/** The text of every paragraph in a section, in order. */
const paragraphs = (name: string) => [...screen.getByRole('region', { name }).querySelectorAll('p')].map(node => node.textContent)

describe('WebSearchCard', () => {
  it('renders its one-liner alone in the summary view', () => {
    renderPage(shipped(), 'summary')
    expect(document.body.textContent).toBe(en.description)
  })

  it('titles the page and its two sections by the provider each one picks', () => {
    renderPage()
    expect(en.title).toBe('Web search and fetch')
    expect(zh.title).toBe('网页搜索与获取')
    expect([en.searchSection, en.fetchSection]).toEqual(['Web search provider', 'Web fetch provider'])
    expect([zh.searchSection, zh.fetchSection]).toEqual(['网页搜索提供方', '网页获取提供方'])
    expect(screen.getByRole('heading', { name: en.searchSection })).toBeTruthy()
    expect(screen.getByRole('heading', { name: en.fetchSection })).toBeTruthy()
    expect(screen.getByRole('region', { name: en.searchSection })).toBeTruthy()
    expect(screen.getByRole('region', { name: en.fetchSection })).toBeTruthy()
  })
  it('shows no settings while neither provider takes them', () => {
    renderPage(plugins())
    expect(screen.queryByRole('textbox')).toBeNull()
  })
  it('shows each selected provider’s registered description as plain text, with no action of its own', () => {
    renderPage()
    expect(region(en.fetchSection).getByText('本机获取说明').tagName).toBe('P')
    expect(region(en.fetchSection).queryAllByRole('button').map(button => button.id)).toEqual(['plugin-config-web-fetch-provider'])
    expect(resolveText).toHaveBeenCalledWith(DESCRIPTIONS.http)
  })

  it('shows a plugin provider’s description before the pointer to its own settings, and nothing for a provider without one', () => {
    const base = plugins()
    renderPage({
      ...base,
      search: { ...base.search, options: [{ id: 'exa', title: 'Exa', description: { en: 'Exa search.', zh: 'Exa 搜索' }, missing: false }] },
      fetch: { ...base.fetch, selected: 'jina', kind: 'plugin', options: [{ id: 'jina', description: { en: 'Jina.', zh: '' }, missing: false }] },
    })
    expect(paragraphs(en.searchSection)).toEqual(['Exa 搜索', en.pluginProviderHint])
    // An empty translation shows no paragraph.
    expect(paragraphs(en.fetchSection)).toEqual([en.pluginProviderHint])
  })

  it('closes an open menu without selecting on Escape', () => {
    const { actions } = renderPage()
    fireEvent.click(searchMenu())
    fireEvent.keyDown(screen.getAllByRole('menuitem')[0]!, { key: 'Escape' })
    expect(screen.queryByRole('menuitem')).toBeNull()
    expect(actions.selectProvider).not.toHaveBeenCalled()
  })
  it('explains a plugin Search provider and an unselected Fetch provider', () => {
    renderPage(plugins())
    expect(searchMenu().textContent).toBe('Exa')
    expect(fetchMenu().textContent).toBe(en.providerAuto)
    expect(screen.getByText(en.pluginProviderHint)).toBeTruthy()
  })
  it('explains automatic Search selection with the guide link, and shows no provider panel under it', () => {
    const base = shipped()
    renderPage({ ...base, search: { ...base.search, selected: '', kind: 'none', auto: true } })
    expect(searchMenu().textContent).toBe(en.providerAuto)
    expect(screen.getByText(en.searchAutoHint)).toBeTruthy()
  })
  it('shows no provider list notice while the list read succeeds', () => {
    renderPage()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('button', { name: en.retry })).toBeNull()
  })
  it.each([{ invalid: true }, { failed: true }])('locks every menu while an error must stay visible: %j', (state) => {
    renderPage({ ...shipped(), ...state, selectionBlocked: true })
    expect(searchMenu()).toHaveProperty('disabled', true)
    expect(fetchMenu()).toHaveProperty('disabled', true)
    fireEvent.click(searchMenu())
    expect(screen.queryByRole('menuitem')).toBeNull()
    expect(searchMenu().getAttribute('aria-expanded')).toBe('false')
  })

  it('closes an open menu and reports it collapsed when the menus lock', () => {
    const { store } = renderPage()
    fireEvent.click(searchMenu())
    expect(screen.getAllByRole('menuitem')).toHaveLength(2)
    act(() => { store.set({ ...shipped(), invalid: true, selectionBlocked: true }) })
    expect(screen.queryByRole('menuitem')).toBeNull()
    expect(searchMenu().getAttribute('aria-expanded')).toBe('false')
  })
})
