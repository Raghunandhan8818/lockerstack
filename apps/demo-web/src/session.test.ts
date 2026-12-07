import { describe, expect, it } from 'vitest';
import { createDemoStore } from './session.js';

describe('createDemoStore', () => {
  it('starts with no pending session', () => {
    expect(createDemoStore().pending).toBeUndefined();
  });

  it('can hold a pending session once assigned', () => {
    const store = createDemoStore();
    store.pending = { codeVerifier: 'v', state: 's', redirectUri: 'https://example.com/callback' };
    expect(store.pending.state).toBe('s');
  });
});
