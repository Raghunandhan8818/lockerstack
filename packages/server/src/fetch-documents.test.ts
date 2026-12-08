import { createMockAdapter } from '@lockerstack/adapter-mock';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { LockerStackServerConfig } from './config.js';
import { createSession } from './create-session.js';
import { fetchDocuments } from './fetch-documents.js';
import { handleCallback } from './handle-callback.js';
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
    successRedirect: () => '/done',
    errorRedirect: () => '/error',
    ...overrides,
  };
}

async function exchangedSession(config: LockerStackServerConfig): Promise<string> {
  const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
  const app = new Hono();
  app.get('/callback', (c) => handleCallback(config, c));
  await app.request(`/callback?code=mock-code&state=${id}`);
  return id;
}

describe('fetchDocuments', () => {
  it('fetches the user and documents from the adapter and stores them', async () => {
    const config = makeConfig();
    const id = await exchangedSession(config);
    const result = await fetchDocuments(config, id);
    expect(result.user.digilockerid).toBeTruthy();
    expect(result.documents.length).toBeGreaterThan(0);
    expect((await config.store.get(id))?.state).toBe('DOCUMENTS_READY');
  });

  it('returns the cached result on a second call instead of re-fetching', async () => {
    const config = makeConfig();
    const id = await exchangedSession(config);
    const first = await fetchDocuments(config, id);
    const second = await fetchDocuments(config, id);
    expect(second).toEqual(first);
  });

  it('throws SessionExpired for an unknown session id', async () => {
    const config = makeConfig();
    await expect(fetchDocuments(config, 'no-such-id')).rejects.toMatchObject({
      code: 'session_expired',
    });
  });

  it('throws ConfigurationError when called before the token exchange', async () => {
    const config = makeConfig();
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    await expect(fetchDocuments(config, id)).rejects.toMatchObject({
      code: 'configuration_error',
    });
  });
});
