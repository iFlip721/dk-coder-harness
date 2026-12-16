import { chmodSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SanitizeError } from '../src/context.ts'
import { defineRule, type Rule } from '../src/rule.ts'

/** The shipped overlay: `tools/sanitize/overlay`, located from this module, not from `--root`. */
const OVERLAY_DIR = fileURLToPath(new URL('../overlay/', import.meta.url))

function overlayFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort()
}

/**
 * Builds the rule that copies every file under `overlayDir` into the sanitized root, keeping file modes.
 * @param overlayDir Directory whose tree is copied.
 * @returns A detach-phase rule; `matched` is the number of files copied.
 * @throws SanitizeError `collision` before writing anything when a destination already exists.
 */
export function dockerOverlayRule(overlayDir: string): Rule {
  return defineRule({
    id: 'docker/overlay',
    phase: 'detach',
    description: 'Add the Web image files: Dockerfile, .dockerignore, compose.yaml and docker/entrypoint.sh',
    apply(ctx) {
      const files = overlayFiles(overlayDir)
      const taken = files.filter((f) => ctx.exists(f))
      if (taken.length > 0) {
        throw new SanitizeError('collision', `overlay would overwrite existing files: ${taken.join(', ')}`)
      }
      for (const f of files) {
        const source = join(overlayDir, f)
        ctx.write(f, readFileSync(source, 'utf8'))
        chmodSync(join(ctx.root, f), statSync(source).mode & 0o777)
      }
      return { changed: files, matched: files.length }
    },
  })
}

export const dockerOverlay = dockerOverlayRule(OVERLAY_DIR)
