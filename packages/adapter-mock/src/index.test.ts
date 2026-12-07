import { describe, expect, it } from 'vitest';
import {
  ADAPTER_MOCK_PACKAGE_NAME,
  createMockAdapter,
  DEFAULT_SCENARIO,
  DEFAULT_TOKEN_SET,
  DEFAULT_USER,
} from './index.js';

describe('public surface', () => {
  it('re-exports every module from the barrel', () => {
    expect(ADAPTER_MOCK_PACKAGE_NAME).toBe('@lockerstack/adapter-mock');
    expect(DEFAULT_SCENARIO).toBe('success');
    expect(DEFAULT_USER.digilockerid).toBe('mock-dl-1');
    expect(DEFAULT_TOKEN_SET.tokenType).toBe('Bearer');
    expect(typeof createMockAdapter().getUser).toBe('function');
  });
});
