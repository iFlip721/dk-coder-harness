import { afterEach, describe, expect, it, vi } from 'vitest'
import { bundledOfficialPreviews, officialPreviewFile, type OfficialPreviewMap } from '../src/client/official-previews.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('official preview convention lookup', () => {
  it('returns an empty map when the build-time define is absent and reads it when present', () => {
    expect(bundledOfficialPreviews()).toEqual({})
    const map: OfficialPreviewMap = { '@coder-harness/dsh-experimental-forge-bundle': { default: true, zh: true } }
    vi.stubGlobal('__DSH_OFFICIAL_PREVIEWS__', map)
    expect(bundledOfficialPreviews()).toEqual(map)
  })

  it('selects preview.zh.svg for Chinese locales and falls back to preview.svg or zh-only', () => {
    const previews: OfficialPreviewMap = {
      '@coder-harness/both': { default: true, zh: true },
      '@coder-harness/default-only': { default: true },
      '@coder-harness/zh-only': { zh: true },
      '@coder-harness/empty': {},
    }
    expect(officialPreviewFile('@coder-harness/both', 'zh-CN', previews)).toBe('preview.zh.svg')
    expect(officialPreviewFile('@coder-harness/both', 'zh', previews)).toBe('preview.zh.svg')
    expect(officialPreviewFile('@coder-harness/both', 'en-US', previews)).toBe('preview.svg')
    expect(officialPreviewFile('@coder-harness/default-only', 'zh-CN', previews)).toBe('preview.svg')
    expect(officialPreviewFile('@coder-harness/zh-only', 'en', previews)).toBe('preview.zh.svg')
    expect(officialPreviewFile('@coder-harness/empty', 'en', previews)).toBeUndefined()
    expect(officialPreviewFile('@coder-harness/unknown', 'en', previews)).toBeUndefined()
  })
})
