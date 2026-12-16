import { defineRule } from '../src/rule.ts'

/**
 * Flags that `pnpm-lock.yaml` still lists the importers this run deleted. The rule edits nothing: regenerating
 * the lockfile needs pnpm and the network, so `scripts/stage.sh` runs `pnpm install --lockfile-only` after a
 * successful CLI run. `scripts/gate.sh` and the Dockerfile only check it with `--frozen-lockfile`.
 */
export const lockfile = defineRule({
  id: 'lockfile/refresh',
  phase: 'finalize',
  description: 'Require a lockfile refresh by scripts/stage.sh',
  optional: false,
  apply(ctx) {
    const present = ctx.exists('pnpm-lock.yaml')
    return {
      changed: [],
      matched: present ? 1 : 0,
      notes: present ? ['pnpm-lock.yaml needs `pnpm install --lockfile-only`; scripts/stage.sh runs it after this run'] : [],
    }
  },
})
