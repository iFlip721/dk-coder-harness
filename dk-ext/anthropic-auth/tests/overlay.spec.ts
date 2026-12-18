import { describe, expect, test } from 'vitest';
import { renderOverlay } from '../../scripts/overlay.ts';

describe('renderOverlay', () => {
  test('generates correct overlay for package name', () => {
    const result = renderOverlay('/abs/dk-ext');
    expect(result).toContain('id: dk-anthropic-auth');
    expect(result).toContain('@dk-ext/anthropic-auth');
  });

  test('throws error for relative path', () => {
    expect(() => renderOverlay('relative/path')).toThrow(
      'dk-ext root must be absolute'
    );
  });

  test('includes package name in output', () => {
    const result = renderOverlay('/abs/path');
    expect(result).toContain('@dk-ext/anthropic-auth');
  });
});
