import { generateCodeChallenge, generateCodeVerifier } from '@lockerstack/core';
import { describe, expect, it } from 'vitest';
import { createApp } from './server.js';
import { createStore } from './store.js';

function tokenBody(fields: Record<string, string>): string {
  return new URLSearchParams(fields).toString();
}

function authorizeUrl(params: Record<string, string>): string {
  return `/public/oauth2/1/authorize?${new URLSearchParams(params).toString()}`;
}

const BASE_PARAMS = {
  response_type: 'code',
  client_id: 'client-1',
  redirect_uri: 'https://example.com/callback',
  state: 'state-1',
  code_challenge: 'challenge-1',
  code_challenge_method: 'S256',
  purpose: 'Test',
  service_name: 'Test Service',
};

describe('GET /public/oauth2/1/authorize', () => {
  it('redirects with a code and the echoed state on the success scenario', async () => {
    const store = createStore();
    const app = createApp(store);
    const res = await app.request(authorizeUrl(BASE_PARAMS));
    expect(res.status).toBe(302);
    const location = new URL(res.headers.get('location')!);
    expect(location.origin + location.pathname).toBe('https://example.com/callback');
    expect(location.searchParams.get('state')).toBe('state-1');
    expect(location.searchParams.get('code')).toBeTruthy();
  });

  it('stores the issued code with its client_id, redirect_uri and code_challenge', async () => {
    const store = createStore();
    const app = createApp(store);
    const res = await app.request(authorizeUrl(BASE_PARAMS));
    const code = new URL(res.headers.get('location')!).searchParams.get('code')!;
    expect(store.codes.get(code)).toEqual({
      clientId: 'client-1',
      redirectUri: 'https://example.com/callback',
      codeChallenge: 'challenge-1',
    });
  });

  it('redirects with error=access_denied on the denied scenario', async () => {
    const store = createStore();
    store.scenario = 'denied';
    const app = createApp(store);
    const res = await app.request(authorizeUrl(BASE_PARAMS));
    const location = new URL(res.headers.get('location')!);
    expect(location.searchParams.get('error')).toBe('access_denied');
    expect(location.searchParams.get('state')).toBe('state-1');
  });

  it('redirects with error=user_cancelled on the cancelled scenario', async () => {
    const store = createStore();
    store.scenario = 'cancelled';
    const app = createApp(store);
    const res = await app.request(authorizeUrl(BASE_PARAMS));
    const location = new URL(res.headers.get('location')!);
    expect(location.searchParams.get('error')).toBe('user_cancelled');
  });

  it('issues a real code on the token_expired scenario (expiry only affects later calls)', async () => {
    const store = createStore();
    store.scenario = 'token_expired';
    const app = createApp(store);
    const res = await app.request(authorizeUrl(BASE_PARAMS));
    expect(res.status).toBe(302);
    expect(new URL(res.headers.get('location')!).searchParams.get('code')).toBeTruthy();
  });

  it('returns 400 instead of crashing when redirect_uri is missing', async () => {
    const store = createStore();
    const app = createApp(store);
    const res = await app.request(
      '/public/oauth2/1/authorize?client_id=c&state=s&code_challenge=cc',
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('invalid_request');
  });
});

describe('POST /public/oauth2/2/token', () => {
  it('exchanges a valid code and matching verifier for an access token', async () => {
    const store = createStore();
    const app = createApp(store);
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    store.codes.set('code-1', {
      clientId: 'client-1',
      redirectUri: 'https://example.com',
      codeChallenge: challenge,
    });

    const res = await app.request('/public/oauth2/2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: tokenBody({
        grant_type: 'authorization_code',
        code: 'code-1',
        redirect_uri: 'https://example.com',
        code_verifier: verifier,
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      token_type: string;
      access_token: string;
      expires_in: number;
    };
    expect(body.token_type).toBe('Bearer');
    expect(typeof body.access_token).toBe('string');
    expect(body.expires_in).toBe(3600);
  });

  it('rejects an unknown code with invalid_grant', async () => {
    const store = createStore();
    const app = createApp(store);
    const res = await app.request('/public/oauth2/2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: tokenBody({
        grant_type: 'authorization_code',
        code: 'missing',
        redirect_uri: 'https://example.com',
        code_verifier: 'anything',
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('invalid_grant');
  });

  it('rejects a mismatched code_verifier with invalid_grant', async () => {
    const store = createStore();
    const app = createApp(store);
    const challenge = generateCodeChallenge(generateCodeVerifier());
    store.codes.set('code-2', {
      clientId: 'client-1',
      redirectUri: 'https://example.com',
      codeChallenge: challenge,
    });
    const res = await app.request('/public/oauth2/2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: tokenBody({
        grant_type: 'authorization_code',
        code: 'code-2',
        redirect_uri: 'https://example.com',
        code_verifier: 'wrong-verifier-wrong-verifier-wrong-verifier',
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('invalid_grant');
  });

  it('rejects a redirect_uri that does not match the one used at authorize time', async () => {
    const store = createStore();
    const app = createApp(store);
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    store.codes.set('code-3', {
      clientId: 'client-1',
      redirectUri: 'https://example.com/callback',
      codeChallenge: challenge,
    });
    const res = await app.request('/public/oauth2/2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: tokenBody({
        grant_type: 'authorization_code',
        code: 'code-3',
        redirect_uri: 'https://attacker.example.com',
        code_verifier: verifier,
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('invalid_grant');
  });

  it('a code can only be exchanged once', async () => {
    const store = createStore();
    const app = createApp(store);
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    store.codes.set('code-4', {
      clientId: 'client-1',
      redirectUri: 'https://example.com',
      codeChallenge: challenge,
    });
    const body = tokenBody({
      grant_type: 'authorization_code',
      code: 'code-4',
      redirect_uri: 'https://example.com',
      code_verifier: verifier,
    });

    const first = await app.request('/public/oauth2/2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    expect(first.status).toBe(200);

    const second = await app.request('/public/oauth2/2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    expect(second.status).toBe(400);
    const secondBody = (await second.json()) as { error: string };
    expect(secondBody.error).toBe('invalid_grant');
  });
});
