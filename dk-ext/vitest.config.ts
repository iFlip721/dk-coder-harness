import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['scripts/**/*.spec.ts', 'anthropic-auth/tests/**/*.spec.ts', 'anthropic-auth/**/*.spec.tsx'],
    watch: false,
  },
});
