import { describe, expect, it } from 'vitest';
import {
  ADAPTER_SIMULATOR_PACKAGE_NAME,
  buildAuthorizationUrl,
  createSimulatorAdapter,
} from './index.js';

describe('public surface', () => {
  it('re-exports the adapter functions and factory from the barrel', () => {
    expect(ADAPTER_SIMULATOR_PACKAGE_NAME).toBe('@lockerstack/adapter-simulator');
    expect(typeof buildAuthorizationUrl).toBe('function');
    expect(typeof createSimulatorAdapter).toBe('function');
    expect(typeof createSimulatorAdapter({ baseUrl: 'http://localhost:1' }).getUser).toBe(
      'function',
    );
  });
});
