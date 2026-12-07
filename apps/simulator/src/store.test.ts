import { describe, expect, it } from 'vitest';
import { createStore, resetStore } from './store.js';

describe('createStore', () => {
  it('starts with the success scenario and empty code/token state', () => {
    const store = createStore();
    expect(store.scenario).toBe('success');
    expect(store.codes.size).toBe(0);
    expect(store.accessTokens.size).toBe(0);
  });
});

describe('resetStore', () => {
  it('clears codes and tokens and resets the scenario to success', () => {
    const store = createStore();
    store.scenario = 'denied';
    store.codes.set('code-1', {
      clientId: 'c',
      redirectUri: 'https://example.com',
      codeChallenge: 'cc',
    });
    store.accessTokens.add('tok-1');

    resetStore(store);

    expect(store.scenario).toBe('success');
    expect(store.codes.size).toBe(0);
    expect(store.accessTokens.size).toBe(0);
  });
});
