import { describe, expect, it } from 'vitest';
import { DEMO_WEB_PACKAGE_NAME } from './index.js';

describe('package scaffold', () => {
  it('exports a package name constant', () => {
    expect(DEMO_WEB_PACKAGE_NAME).toBe('demo-web');
  });
});
