import { describe, expect, it } from 'vitest';
import { createStore, SIMULATOR_PACKAGE_NAME, startSimulator } from './index.js';

describe('public surface', () => {
  it('re-exports the store and startSimulator from the barrel', async () => {
    expect(SIMULATOR_PACKAGE_NAME).toBe('simulator');
    expect(createStore().scenario).toBe('success');

    const simulator = await startSimulator();
    expect(simulator.url).toMatch(/^http:\/\/localhost:\d+$/);
    await simulator.close();
  });
});
