import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { dockerOverlay, dockerOverlayRule } from '../rules/75-docker-overlay.ts'
import { makeTree } from './helpers.ts'

describe('rule 75: Docker overlay', () => {
  it('copies every overlay file to the root, keeping modes, and counts each file', async () => {
    const overlay = makeTree({ Dockerfile: 'FROM x\n', '.dockerignore': '.git\n', 'docker/entrypoint.sh': '#!/bin/sh\n' })
    const { chmodSync } = await import('node:fs')
    chmodSync(join(overlay, 'docker/entrypoint.sh'), 0o755)
    const root = makeTree({ 'package.json': '{}\n' })
    const ctx = RepoContext.load(root)
    const result = await dockerOverlayRule(overlay).apply(ctx)
    expect(result).toEqual({ changed: ['.dockerignore', 'Dockerfile', 'docker/entrypoint.sh'], matched: 3 })
    expect(readFileSync(join(root, 'Dockerfile'), 'utf8')).toBe('FROM x\n')
    expect(statSync(join(root, 'docker/entrypoint.sh')).mode & 0o777).toBe(0o755)
    expect(ctx.files()).toContain('docker/entrypoint.sh')
  })

  it('refuses to overwrite an existing file', async () => {
    const overlay = makeTree({ Dockerfile: 'FROM x\n' })
    const root = makeTree({ Dockerfile: 'FROM upstream\n' })
    const ctx = RepoContext.load(root)
    await expect(async () => dockerOverlayRule(overlay).apply(ctx)).rejects.toMatchObject({ code: 'collision' })
    expect(readFileSync(join(root, 'Dockerfile'), 'utf8')).toBe('FROM upstream\n')
  })

  it('ships the image files in the detach phase', async () => {
    expect(dockerOverlay.phase).toBe('detach')
    const root = makeTree({ 'package.json': '{}\n' })
    const result = await dockerOverlay.apply(RepoContext.load(root))
    expect(result.changed).toEqual(['.dockerignore', 'Dockerfile', 'compose.yaml', 'docker/entrypoint.sh'])
    expect(statSync(join(root, 'docker/entrypoint.sh')).mode & 0o111).not.toBe(0)
  })
})
