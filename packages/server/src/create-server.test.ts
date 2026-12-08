import { createMockAdapter } from '@lockerstack/adapter-mock';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { LockerStackServerConfig } from './config.js';
import { createLockerStackServer } from './create-server.js';
import { createMemoryStore } from './store.js';

function makeConfig(overrides: Partial<LockerStackServerConfig> = {}): LockerStackServerConfig {
  return {
    adapter: createMockAdapter({
      issuedDocuments: [
        {
          name: 'PAN',
          uri: 'u',
          doctype: 'PANCR',
          issuerid: 'IN001',
          issuer: 'ITD',
          mime: 'application/pdf',
        },
      ],
    }),
    store: createMemoryStore(),
    clientId: 'client-1',
    redirectUri: 'https://app.example.com/callback',
    sessionTtlSeconds: 600,
    successRedirect: (session) => `/done?sid=${session.id}`,
    errorRedirect: (_session, error) => `/error?code=${error.code}`,
    ...overrides,
  };
}

describe('createLockerStackServer', () => {
  it('createSession delegates to the standalone createSession and stores a session', async () => {
    const config = makeConfig();
    const server = createLockerStackServer(config);
    const result = await server.createSession({ purpose: 'p', serviceName: 's' });
    const stored = await config.store.get(result.id);
    expect(stored?.state).toBe('AUTHORIZING');
  });

  it('handleCallback delegates to the standalone handleCallback and redirects', async () => {
    const config = makeConfig();
    const server = createLockerStackServer(config);
    const { id } = await server.createSession({ purpose: 'p', serviceName: 's' });
    const app = new Hono();
    app.get('/callback', (c) => server.handleCallback(c));
    const res = await app.request(`/callback?code=mock-code&state=${id}`);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(`/done?sid=${id}`);
  });

  it('fetchDocuments delegates to the standalone fetchDocuments', async () => {
    const config = makeConfig();
    const server = createLockerStackServer(config);
    const { id } = await server.createSession({ purpose: 'p', serviceName: 's' });
    const app = new Hono();
    app.get('/callback', (c) => server.handleCallback(c));
    await app.request(`/callback?code=mock-code&state=${id}`);

    const result = await server.fetchDocuments(id);
    expect(result.documents.length).toBeGreaterThan(0);
  });
});
