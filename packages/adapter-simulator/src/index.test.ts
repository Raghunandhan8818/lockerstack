import { describe, expect, it } from 'vitest';
import { ADAPTER_SIMULATOR_PACKAGE_NAME } from './index.js';

describe('package scaffold', () => {
  it('exports a package name constant', () => {
    expect(ADAPTER_SIMULATOR_PACKAGE_NAME).toBe('@lockerstack/adapter-simulator');
  });
});
