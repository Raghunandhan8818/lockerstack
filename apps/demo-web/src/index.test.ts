import { describe, expect, it } from 'vitest';
import { createDemoStore, DEMO_WEB_PACKAGE_NAME, startDemo } from './index.js';

describe('public surface', () => {
  it('re-exports the session store and startDemo from the barrel', () => {
    expect(DEMO_WEB_PACKAGE_NAME).toBe('demo-web');
    expect(createDemoStore().pending).toBeUndefined();
    expect(typeof startDemo).toBe('function');
  });
});
