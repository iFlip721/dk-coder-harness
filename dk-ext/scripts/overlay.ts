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

  // Use the package name instead of absolute path so the client half loads correctly
  const overlay = `# Auto-generated overlay for @dk-ext/anthropic-auth
- id: dk-anthropic-auth
  name: '@dk-ext/anthropic-auth'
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
