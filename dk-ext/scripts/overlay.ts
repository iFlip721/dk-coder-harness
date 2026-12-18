import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Render the overlay YAML for loading the anthropic-auth plugin.
 * @param root Absolute path to the dk-ext directory.
 * @returns cordis.yml patch YAML string.
 */
export function renderOverlay(root: string): string {
  if (!root.startsWith('/')) {
    throw new Error('dk-ext root must be absolute');
  }

  // Use absolute path since dk-ext is outside the root workspace
  const path = root.endsWith('/') ? root : root + '/';
  const overlay = `# Auto-generated overlay for @dk-ext/anthropic-auth
- id: dk-anthropic-auth
  name: '${path}anthropic-auth/src/index.ts'
`;

  return overlay;
}

if (import.meta.url.startsWith('file:')) {
  const root = fileURLToPath(new URL('../..', import.meta.url).href);
  if (process.argv[1] === fileURLToPath(import.meta.url)) {
    // Running as script
    console.log(renderOverlay(root));
  }
}
