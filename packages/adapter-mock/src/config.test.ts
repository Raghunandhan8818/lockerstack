import { describe, expect, it } from 'vitest';
import type { MockAdapterConfig, MockScenario } from './config.js';
import { DEFAULT_SCENARIO, DEFAULT_TOKEN_SET, DEFAULT_USER } from './config.js';

describe('config defaults', () => {
  it('defaults to the success scenario', () => {
    expect(DEFAULT_SCENARIO).toBe('success');
  });

  it('provides a default user fixture', () => {
    expect(DEFAULT_USER.digilockerid).toBe('mock-dl-1');
    expect(DEFAULT_USER.name).toBe('Mock User');
  });

  it('provides a default Bearer token fixture', () => {
    expect(DEFAULT_TOKEN_SET.tokenType).toBe('Bearer');
    expect(DEFAULT_TOKEN_SET.accessToken).toBe('mock-access-token');
  });

  it('accepts an empty config object', () => {
    const config: MockAdapterConfig = {};
    expect(config).toBeDefined();
  });

  it('accepts every scenario literal', () => {
    const scenarios: MockScenario[] = [
      'success',
      'token_invalid',
      'insufficient_scope',
      'consent_expired',
      'hmac_mismatch',
      'pull_pending',
      'upstream_unavailable',
    ];
    expect(scenarios).toHaveLength(7);
  });
});
