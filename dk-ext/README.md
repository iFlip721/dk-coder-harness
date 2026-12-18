# dk-ext

Fork-only extensions for coder-harness.

## Package structure

- `anthropic-auth/` - Anthropic authentication mode plugin

## Development

```sh
pnpm install
pnpm run check          # typecheck + test
pnpm run overlay        # generate overlay YAML to dk-ext/.overlay.yml
```

## Generated files

- `.overlay.yml` - Auto-generated overlay YAML (gitignored)
