import { describe, expect, it } from 'vitest';
import { CORE_PACKAGE_NAME } from './index.js';

describe('package scaffold', () => {
  it('exports a package name constant', () => {
    expect(CORE_PACKAGE_NAME).toBe('@lockerstack/core');
  });
});
