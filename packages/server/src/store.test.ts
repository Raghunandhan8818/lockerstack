import { describe, expect, it } from 'vitest';
import type { StoredSession } from './store.js';
import { createMemoryStore } from './store.js';

function makeSession(overrides: Partial<StoredSession> = {}): StoredSession {
  return {
    id: 's1',
    state: 'CREATED',
    purpose: 'Account verification',
    serviceName: 'Acme',
    redirectUri: 'https://app.example.com/callback',
    codeVerifier: 'verifier',
    createdAt: 1000,
    ...overrides,
  };
}

describe('createMemoryStore', () => {
  it('returns undefined for an id that was never set', async () => {
    const store = createMemoryStore();
    await expect(store.get('missing')).resolves.toBeUndefined();
  });

  it('round-trips a session through set/get', async () => {
    const store = createMemoryStore();
    const session = makeSession();
    await store.set(session.id, session);
    await expect(store.get('s1')).resolves.toEqual(session);
  });

  it('removes a session on delete', async () => {
    const store = createMemoryStore();
    await store.set('s1', makeSession());
    await store.delete('s1');
    await expect(store.get('s1')).resolves.toBeUndefined();
  });

  it('mutating a session returned from get does not affect the stored value', async () => {
    const store = createMemoryStore();
    await store.set('s1', makeSession());
    const first = await store.get('s1');
    if (first) {
      first.state = 'FAILED';
      first.purpose = 'mutated';
    }
    const second = await store.get('s1');
    expect(second?.state).toBe('CREATED');
    expect(second?.purpose).toBe('Account verification');
  });

  it('mutating a session object after passing it to set does not affect the stored value', async () => {
    const store = createMemoryStore();
    const session = makeSession();
    await store.set('s1', session);
    session.state = 'FAILED';
    const stored = await store.get('s1');
    expect(stored?.state).toBe('CREATED');
  });
});
