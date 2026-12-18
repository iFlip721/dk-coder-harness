import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts', '**/*.spec.tsx'],
    globals: true,
    watch: false,
  },
});
