import { generateCodeChallenge, generateCodeVerifier, generateState } from '@lockerstack/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type SimulatorHandle, startSimulator } from './start-simulator.js';

async function setScenario(simulator: SimulatorHandle, scenario: string): Promise<void> {
  await fetch(`${simulator.url}/__control/scenario`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ scenario }),
  });
}

function authorizeRequestUrl(simulator: SimulatorHandle, state: string, challenge: string): URL {
  const url = new URL(`${simulator.url}/public/oauth2/1/authorize`);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: 'client-1',
    redirect_uri: 'https://app.example.com/callback',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    purpose: 'Account verification',
    service_name: 'Acme',
  }).toString();
  return url;
}

describe('full journey over real HTTP', () => {
  let simulator: SimulatorHandle;

  beforeEach(async () => {
    simulator = await startSimulator();
  });

  afterEach(async () => {
    await simulator.close();
  });

  it('reaches a usable token and issued documents on the success scenario', async () => {
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    const state = generateState();

    const authorizeRes = await fetch(authorizeRequestUrl(simulator, state, challenge), {
      redirect: 'manual',
    });
    expect(authorizeRes.status).toBe(302);
    const callback = new URL(authorizeRes.headers.get('location')!);
    expect(callback.searchParams.get('state')).toBe(state);
    const code = callback.searchParams.get('code')!;
    expect(code).toBeTruthy();

    const tokenRes = await fetch(`${simulator.url}/public/oauth2/2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: 'https://app.example.com/callback',
        code_verifier: verifier,
      }).toString(),
    });
    expect(tokenRes.status).toBe(200);
    const { access_token } = (await tokenRes.json()) as { access_token: string };

    const userRes = await fetch(`${simulator.url}/public/oauth2/1/user`, {
      headers: { authorization: `Bearer ${access_token}` },
    });
    expect(userRes.status).toBe(200);

    const issuedRes = await fetch(`${simulator.url}/public/oauth2/2/files/issued`, {
      headers: { authorization: `Bearer ${access_token}` },
    });
    expect(issuedRes.status).toBe(200);
    const issuedDocs = (await issuedRes.json()) as unknown[];
    expect(issuedDocs.length).toBeGreaterThan(0);
  });

  it('terminates with error=access_denied on the denied scenario', async () => {
    await setScenario(simulator, 'denied');
    const state = generateState();
    const res = await fetch(authorizeRequestUrl(simulator, state, 'unused-challenge'), {
      redirect: 'manual',
    });
    const callback = new URL(res.headers.get('location')!);
    expect(callback.searchParams.get('error')).toBe('access_denied');
  });

  it('terminates with error=user_cancelled on the cancelled scenario', async () => {
    await setScenario(simulator, 'cancelled');
    const state = generateState();
    const res = await fetch(authorizeRequestUrl(simulator, state, 'unused-challenge'), {
      redirect: 'manual',
    });
    const callback = new URL(res.headers.get('location')!);
    expect(callback.searchParams.get('error')).toBe('user_cancelled');
  });

  it('exchanges a token successfully but fails document access on the token_expired scenario', async () => {
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    const state = generateState();
    await setScenario(simulator, 'token_expired');

    const authorizeRes = await fetch(authorizeRequestUrl(simulator, state, challenge), {
      redirect: 'manual',
    });
    const code = new URL(authorizeRes.headers.get('location')!).searchParams.get('code')!;

    const tokenRes = await fetch(`${simulator.url}/public/oauth2/2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: 'https://app.example.com/callback',
        code_verifier: verifier,
      }).toString(),
    });
    expect(tokenRes.status).toBe(200);
    const { access_token } = (await tokenRes.json()) as { access_token: string };

    const userRes = await fetch(`${simulator.url}/public/oauth2/1/user`, {
      headers: { authorization: `Bearer ${access_token}` },
    });
    expect(userRes.status).toBe(401);
  });
});
