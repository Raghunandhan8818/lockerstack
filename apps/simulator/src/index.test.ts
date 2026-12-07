import { describe, expect, it } from 'vitest';
import { SIMULATOR_PACKAGE_NAME } from './index.js';

describe('package scaffold', () => {
  it('exports a package name constant', () => {
    expect(SIMULATOR_PACKAGE_NAME).toBe('simulator');
  });
});
