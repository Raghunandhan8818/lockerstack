import { createSimulatorAdapter } from '@lockerstack/adapter-simulator';
import { generateCodeChallenge, generateCodeVerifier, generateState } from '@lockerstack/core';
import { type SimulatorHandle, startSimulator } from 'simulator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './server.js';
import { createDemoStore } from './session.js';

describe('GET /start', () => {
  let simulator: SimulatorHandle;

  beforeEach(async () => {
    simulator = await startSimulator();
  });

  afterEach(async () => {
    await simulator.close();
  });

  it('redirects to the simulator authorize endpoint and stores a pending session', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const res = await app.request('/start?scenario=success');

    expect(res.status).toBe(302);
    const location = new URL(res.headers.get('location')!);
    expect(location.origin).toBe(simulator.url);
    expect(store.pending?.state).toBeTruthy();
    expect(location.searchParams.get('state')).toBe(store.pending?.state);
  });

  it('defaults to the success scenario when scenario is omitted', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const res = await app.request('/start');

    expect(res.status).toBe(302);
    const authorizeRes = await fetch(res.headers.get('location')!, { redirect: 'manual' });
    expect(new URL(authorizeRes.headers.get('location')!).searchParams.get('code')).toBeTruthy();
  });

  it('sets the simulator scenario via the control API before redirecting', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    await app.request('/start?scenario=denied');

    const probe = await fetch(
      new URL(
        '/public/oauth2/1/authorize?redirect_uri=https://example.com&state=s&client_id=c&code_challenge=cc',
        simulator.url,
      ),
      { redirect: 'manual' },
    );
    expect(new URL(probe.headers.get('location')!).searchParams.get('error')).toBe('access_denied');
  });

  it('renders an error page instead of redirecting when the scenario is invalid', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const res = await app.request('/start?scenario=bogus');

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('invalid_scenario');
    expect(store.pending).toBeUndefined();
  });
});

describe('GET /callback', () => {
  let simulator: SimulatorHandle;

  beforeEach(async () => {
    simulator = await startSimulator();
  });

  afterEach(async () => {
    await simulator.close();
  });

  it('renders the error page when the simulator redirected with an error', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const res = await app.request(
      '/callback?error=access_denied&error_description=User+denied+consent&state=s',
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('access_denied');
  });

  it('renders an error page when there is no pending session', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const res = await app.request('/callback?code=some-code&state=some-state');

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('state_mismatch');
  });

  it('renders an error page when state does not match the pending session', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    store.pending = {
      codeVerifier: 'v',
      state: 'expected-state',
      redirectUri: 'http://localhost:9999/callback',
    };
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const res = await app.request('/callback?code=some-code&state=wrong-state');

    expect(await res.text()).toContain('state_mismatch');
  });

  it('exchanges the code and renders the fetched user and documents on success', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    const state = generateState();
    const redirectUri = 'http://localhost:9999/callback';
    store.pending = { codeVerifier: verifier, state, redirectUri };
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const authorizeUrl = new URL('/public/oauth2/1/authorize', simulator.url);
    authorizeUrl.search = new URLSearchParams({
      response_type: 'code',
      client_id: 'demo-client',
      redirect_uri: redirectUri,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      purpose: 'Test',
      service_name: 'Test',
    }).toString();
    const authorizeRes = await fetch(authorizeUrl, { redirect: 'manual' });
    const code = new URL(authorizeRes.headers.get('location')!).searchParams.get('code')!;

    const res = await app.request(`/callback?code=${code}&state=${state}`);

    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('Simulated User');
    expect(body).toContain('PANCR');
  });

  it('renders an error page (not a 500) when the token_expired scenario makes getUser fail after a successful exchange', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    const state = generateState();
    const redirectUri = 'http://localhost:9999/callback';

    await fetch(new URL('/__control/scenario', simulator.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scenario: 'token_expired' }),
    });

    const authorizeUrl = new URL('/public/oauth2/1/authorize', simulator.url);
    authorizeUrl.search = new URLSearchParams({
      response_type: 'code',
      client_id: 'demo-client',
      redirect_uri: redirectUri,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      purpose: 'Test',
      service_name: 'Test',
    }).toString();
    const authorizeRes = await fetch(authorizeUrl, { redirect: 'manual' });
    const code = new URL(authorizeRes.headers.get('location')!).searchParams.get('code')!;

    store.pending = { codeVerifier: verifier, state, redirectUri };
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const res = await app.request(`/callback?code=${code}&state=${state}`);

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('exchange_failed');
  });
});
