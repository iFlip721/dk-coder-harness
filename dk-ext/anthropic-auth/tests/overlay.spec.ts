import { describe, expect, test } from 'vitest';
import { renderOverlay } from '../../scripts/overlay.ts';

describe('renderOverlay', () => {
  test('generates correct overlay for absolute path', () => {
    const result = renderOverlay('/abs/dk-ext');
    expect(result).toContain('id: dk-anthropic-auth');
    expect(result).toContain('/abs/dk-ext/anthropic-auth/src/index.ts');
  });

  test('throws error for relative path', () => {
    expect(() => renderOverlay('relative/path')).toThrow(
      'dk-ext root must be absolute'
    );
  });

  test('includes absolute path in output', () => {
    const result = renderOverlay('/abs/path');
    expect(result).toMatch(/name: '\/abs\/path\/anthropic-auth\/src\/index\.ts'/);
  });
});
