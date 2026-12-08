import { createMockAdapter } from '@lockerstack/adapter-mock';
import type { Clock } from '@lockerstack/core';
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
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
    const baseAdapter = createMockAdapter({
      issuedDocuments: [
        { name: 'PAN', uri: 'u', doctype: 'PANCR', issuerid: 'IN001', issuer: 'ITD', mime: 'x' },
      ],
    });
    const getUserSpy = vi.fn(baseAdapter.getUser);
    const listIssuedSpy = vi.fn(baseAdapter.listIssued);
    const config = makeConfig({
      adapter: { ...baseAdapter, getUser: getUserSpy, listIssued: listIssuedSpy },
    });
    const id = await exchangedSession(config);
    const first = await fetchDocuments(config, id);
    const second = await fetchDocuments(config, id);
    expect(second).toEqual(first);
    expect(getUserSpy).toHaveBeenCalledTimes(1);
    expect(listIssuedSpy).toHaveBeenCalledTimes(1);
    expect((await config.store.get(id))?.state).toBe('DOCUMENTS_READY');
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

  it('clears the access and refresh tokens from the session once documents are fetched', async () => {
    const config = makeConfig();
    const id = await exchangedSession(config);
    await fetchDocuments(config, id);
    const stored = await config.store.get(id);
    expect(stored?.accessToken).toBeUndefined();
    expect(stored?.refreshToken).toBeUndefined();
  });

  it('fires DOCUMENTS_FETCH_FAILURE and rethrows when the adapter fails', async () => {
    const baseAdapter = createMockAdapter();
    const config = makeConfig({
      adapter: {
        ...baseAdapter,
        getUser: async () => {
          throw new Error('adapter exploded');
        },
      },
    });
    const id = await exchangedSession(config);
    await expect(fetchDocuments(config, id)).rejects.toThrow();
    expect((await config.store.get(id))?.state).toBe('FAILED');
  });

  it('throws SessionExpired when the session TTL has elapsed', async () => {
    let now = 0;
    const clock: Clock = { now: () => new Date(now) };
    const config = makeConfig({ clock, sessionTtlSeconds: 1 });
    const id = await exchangedSession(config);
    now = 2000;
    await expect(fetchDocuments(config, id)).rejects.toMatchObject({
      code: 'session_expired',
    });
  });
});
