/** The overlay inserts this package's Host entry, by absolute path, into a profile tree that lacks it. */
import { existsSync } from 'node:fs'
import { applyEntryPatches } from '@coder-harness/cordis-plugin-include'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import { packageRoot, renderOverlay } from '../scripts/overlay.ts'

type Patches = Parameters<typeof applyEntryPatches>[1]

/** Apply the rendered overlay to a tree with one unrelated entry, as a profile patch layer does. */
function mount(root: string): { entries: readonly { id?: string; name: string }[]; warnings: unknown[][] } {
  const warnings: unknown[][] = []
  const patches = parse(renderOverlay(root)) as Patches
  const { data } = applyEntryPatches([{ id: 'other', name: '@scope/other' }], patches, (...args: unknown[]) => {
    warnings.push(args)
  })
  return { entries: data, warnings }
}

describe('packageRoot', () => {
  it('resolves the directory that contains scripts/', () => {
    expect(packageRoot('file:///abs/anthropic-auth/scripts/overlay.ts')).toBe('/abs/anthropic-auth/')
  })
})

describe('renderOverlay', () => {
  it('inserts the Host entry under the plugin id into a tree that lacks it', () => {
    const { entries, warnings } = mount('/abs/anthropic-auth/')
    expect(warnings).toEqual([])
    expect(entries).toContainEqual({ id: 'dk-anthropic-auth', name: '/abs/anthropic-auth/src/index.ts' })
  })

  it('names a Host entry that exists for the real package root', () => {
    const name = mount(packageRoot()).entries.find(entry => entry.id === 'dk-anthropic-auth')?.name
    expect(name !== undefined && existsSync(name)).toBe(true)
  })

  it('rejects a relative root', () => {
    expect(() => renderOverlay('relative/path')).toThrow('must be absolute')
  })
})
