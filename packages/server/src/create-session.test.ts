import { createMockAdapter } from '@lockerstack/adapter-mock';
import { describe, expect, it } from 'vitest';
import type { LockerStackServerConfig } from './config.js';
import { createSession } from './create-session.js';
import { createMemoryStore } from './store.js';

function makeConfig(overrides: Partial<LockerStackServerConfig> = {}): LockerStackServerConfig {
  return {
    adapter: createMockAdapter(),
    store: createMemoryStore(),
    clientId: 'client-1',
    redirectUri: 'https://app.example.com/callback',
    sessionTtlSeconds: 600,
    successRedirect: (session) => `/done?sid=${session.id}`,
    errorRedirect: (_session, error) => `/error?code=${error.code}`,
    ...overrides,
  };
}

describe('createSession', () => {
  it('returns an id and an authorizeUrl built from the adapter', async () => {
    const config = makeConfig();
    const result = await createSession(config, {
      purpose: 'Account verification',
      serviceName: 'Acme',
    });
    expect(typeof result.id).toBe('string');
    expect(result.id.length).toBeGreaterThan(0);
    expect(result.authorizeUrl).toContain('state=');
  });

  it('stores a session in state AUTHORIZING keyed by the returned id', async () => {
    const config = makeConfig();
    const result = await createSession(config, {
      purpose: 'Account verification',
      serviceName: 'Acme',
    });
    const stored = await config.store.get(result.id);
    expect(stored?.state).toBe('AUTHORIZING');
    expect(stored?.purpose).toBe('Account verification');
  });

  it('uses the session id as the OAuth state value', async () => {
    const config = makeConfig();
    const result = await createSession(config, {
      purpose: 'Account verification',
      serviceName: 'Acme',
    });
    expect(new URL(result.authorizeUrl).searchParams.get('state')).toBe(result.id);
  });
});
