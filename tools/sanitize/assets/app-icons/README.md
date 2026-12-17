# Placeholder Web app icons

Rule `brand/replace-app-icons` (`rules/79-remove-whale-artwork.ts`) copies these files over the upstream whale icons in `apps/web/public/`. The paths match upstream's, so `index.html` and `manifest.webmanifest` need no edits.

- `favicon.svg` and `favicon-dark.svg`: fixed-color browser tab icons. Each file sets its color in exactly one `fill` attribute, which `apps/web/tests/pwa-manifest.e2e.ts` requires.
- `tile.svg`: the source of the four PNGs. It keeps the canvas, tile inset, group filters and definitions of upstream's `apps/desktop/resources/icon.svg`, which the sanitizer deletes, so the Web generator's tile, rounded and maskable rewrites apply to it unchanged. Only the artwork group's glyph, its filter region and its gradient differ.
- `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` and `apple-touch-icon.png`: rendered from `tile.svg` by `renderAppIcons` in `apps/web/scripts/render-app-icons.ts` on an upstream checkout.

To regenerate the PNGs after editing `tile.svg`, save the script below as `apps/web/render.mts` in an upstream checkout with installed dependencies, then run this from `apps/web`:

```sh
node --import tsx/esm render.mts ../../tools/sanitize/assets/app-icons
```

```ts
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { renderAppIcons } from './scripts/render-app-icons.ts'

const dir = process.argv[2]!
for (const { variant, png } of await renderAppIcons(await readFile(join(dir, 'tile.svg'), 'utf8'))) {
  await writeFile(join(dir, variant.file), png)
}
```
