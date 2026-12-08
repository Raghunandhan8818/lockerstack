import { createMockAdapter } from '@lockerstack/adapter-mock';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { LockerStackServerConfig } from './config.js';
import { createSession } from './create-session.js';
import { handleCallback } from './handle-callback.js';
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

function appFor(config: LockerStackServerConfig): Hono {
  const app = new Hono();
  app.get('/callback', (c) => handleCallback(config, c));
  return app;
}

describe('handleCallback', () => {
  it('redirects to successRedirect and stores an access token on a valid callback', async () => {
    const config = makeConfig();
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    const res = await appFor(config).request(`/callback?code=mock-code&state=${id}`);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(`/done?sid=${id}`);
    const stored = await config.store.get(id);
    expect(stored?.state).toBe('TOKEN_EXCHANGED');
    expect(typeof stored?.accessToken).toBe('string');
  });

  it('maps ?error=access_denied to AuthorizationDenied via errorRedirect', async () => {
    const config = makeConfig();
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    const res = await appFor(config).request(`/callback?error=access_denied&state=${id}`);
    expect(res.headers.get('location')).toBe('/error?code=authorization_denied');
    expect((await config.store.get(id))?.state).toBe('DENIED');
  });

  it('maps any other non-empty ?error= to AuthorizationCancelled', async () => {
    const config = makeConfig();
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    const res = await appFor(config).request(`/callback?error=something_else&state=${id}`);
    expect(res.headers.get('location')).toBe('/error?code=authorization_cancelled');
    expect((await config.store.get(id))?.state).toBe('CANCELLED');
  });

  it('redirects with StateMismatch for an unknown state', async () => {
    const config = makeConfig();
    const res = await appFor(config).request('/callback?code=c&state=unknown-id');
    expect(res.headers.get('location')).toBe('/error?code=state_mismatch');
  });

  it('redirects with CallbackReplayed on a second callback for an already-exchanged session', async () => {
    const config = makeConfig();
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    await appFor(config).request(`/callback?code=mock-code&state=${id}`);
    const res = await appFor(config).request(`/callback?code=mock-code&state=${id}`);
    expect(res.headers.get('location')).toBe('/error?code=callback_replayed');
  });

  it('redirects with SessionExpired when the session TTL has elapsed', async () => {
    const config = makeConfig({ sessionTtlSeconds: 0 });
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const res = await appFor(config).request(`/callback?code=mock-code&state=${id}`);
    expect(res.headers.get('location')).toBe('/error?code=session_expired');
  });

  it('redirects with the adapter error code when the adapter rejects the exchange', async () => {
    // adapter-mock's exchangeCode only ever checks assertNotUnavailable, not
    // assertTokenValid (token_invalid only affects getUser/listIssued/etc) —
    // 'upstream_unavailable' is the scenario that actually throws from
    // exchangeCode itself, exercising handleCallback's generic catch path.
    const config = makeConfig({ adapter: createMockAdapter({ scenario: 'upstream_unavailable' }) });
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    const res = await appFor(config).request(`/callback?code=mock-code&state=${id}`);
    expect(res.headers.get('location')).toBe('/error?code=upstream_unavailable');
    expect((await config.store.get(id))?.state).toBe('FAILED');
  });
});
