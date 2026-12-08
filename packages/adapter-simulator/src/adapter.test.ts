import {
  ConfigurationError,
  generateCodeChallenge,
  generateCodeVerifier,
  UpstreamUnavailable,
} from '@lockerstack/core';
import { type SimulatorHandle, startSimulator } from 'simulator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildAuthorizationUrl,
  createSimulatorAdapter,
  exchangeCode,
  getUser,
  listIssued,
} from './adapter.js';

describe('buildAuthorizationUrl', () => {
  it('builds a URL against the configured base, echoing every input field', () => {
    const { url } = buildAuthorizationUrl('http://localhost:9999', {
      clientId: 'client-1',
      redirectUri: 'https://app.example.com/callback',
      state: 'state-1',
      codeChallenge: 'challenge-1',
      purpose: 'Account verification',
      serviceName: 'Acme',
    });
    const parsed = new URL(url);
    expect(parsed.origin).toBe('http://localhost:9999');
    expect(parsed.pathname).toBe('/public/oauth2/1/authorize');
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('client_id')).toBe('client-1');
    expect(parsed.searchParams.get('redirect_uri')).toBe('https://app.example.com/callback');
    expect(parsed.searchParams.get('state')).toBe('state-1');
    expect(parsed.searchParams.get('code_challenge')).toBe('challenge-1');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('purpose')).toBe('Account verification');
    expect(parsed.searchParams.get('service_name')).toBe('Acme');
  });

  it('always sends code_challenge_method=S256, ignoring anything the caller might try to pass', () => {
    const { url } = buildAuthorizationUrl('http://localhost:9999', {
      clientId: 'c',
      redirectUri: 'https://example.com',
      state: 's',
      codeChallenge: 'cc',
      purpose: 'Test',
      serviceName: 'Test',
    });
    expect(new URL(url).searchParams.get('code_challenge_method')).toBe('S256');
  });
});

describe('exchangeCode', () => {
  let simulator: SimulatorHandle;

  beforeEach(async () => {
    simulator = await startSimulator();
  });

  afterEach(async () => {
    await simulator.close();
  });

  it('exchanges a real code issued by the simulator for a TokenSet', async () => {
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    const authorizeUrl = new URL(`${simulator.url}/public/oauth2/1/authorize`);
    authorizeUrl.search = new URLSearchParams({
      response_type: 'code',
      client_id: 'client-1',
      redirect_uri: 'https://app.example.com/callback',
      state: 's',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      purpose: 'Test',
      service_name: 'Test',
    }).toString();
    const authorizeRes = await fetch(authorizeUrl, { redirect: 'manual' });
    const code = new URL(authorizeRes.headers.get('location')!).searchParams.get('code')!;

    const tokenSet = await exchangeCode(
      simulator.url,
      { code, state: 's', codeVerifier: verifier, redirectUri: 'https://app.example.com/callback' },
      fetch,
    );

    expect(tokenSet.tokenType).toBe('Bearer');
    expect(typeof tokenSet.accessToken).toBe('string');
    expect(tokenSet.expiresIn).toBe(3600);
  });

  it('throws TokenInvalid carrying the upstream error when the code is unknown', async () => {
    await expect(
      exchangeCode(
        simulator.url,
        {
          code: 'unknown-code',
          state: 's',
          codeVerifier: 'v',
          redirectUri: 'https://app.example.com/callback',
        },
        fetch,
      ),
    ).rejects.toMatchObject({ code: 'token_invalid', upstreamError: 'invalid_grant' });
  });

  it('throws TokenInvalid without an upstreamErrorDescription when the simulator omits one', async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ error: 'invalid_grant' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
    await expect(
      exchangeCode(
        simulator.url,
        { code: 'any', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        fakeFetch,
      ),
    ).rejects.toMatchObject({ code: 'token_invalid', upstreamErrorDescription: undefined });
  });

  it('throws SpecMismatch when a 200 response does not match the expected token shape', async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ unexpected: 'shape' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
    await expect(
      exchangeCode(
        simulator.url,
        { code: 'any', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        fakeFetch,
      ),
    ).rejects.toMatchObject({ code: 'spec_mismatch' });
  });

  it('throws SpecMismatch when a non-2xx response does not match the expected error shape', async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ unexpected: 'shape' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
    await expect(
      exchangeCode(
        simulator.url,
        { code: 'any', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        fakeFetch,
      ),
    ).rejects.toMatchObject({ code: 'spec_mismatch' });
  });

  it('throws SpecMismatch when a 200 response body is not valid JSON at all', async () => {
    const fakeFetch = (async () => new Response('not json', { status: 200 })) as typeof fetch;
    await expect(
      exchangeCode(
        simulator.url,
        { code: 'any', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        fakeFetch,
      ),
    ).rejects.toMatchObject({ code: 'spec_mismatch' });
  });

  it('throws SpecMismatch when a non-2xx response body is not valid JSON at all', async () => {
    const fakeFetch = (async () => new Response('not json', { status: 400 })) as typeof fetch;
    await expect(
      exchangeCode(
        simulator.url,
        { code: 'any', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        fakeFetch,
      ),
    ).rejects.toMatchObject({ code: 'spec_mismatch' });
  });
});

describe('getUser and listIssued', () => {
  let simulator: SimulatorHandle;
  let accessToken: string;

  beforeEach(async () => {
    simulator = await startSimulator();
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    const authorizeUrl = new URL(`${simulator.url}/public/oauth2/1/authorize`);
    authorizeUrl.search = new URLSearchParams({
      response_type: 'code',
      client_id: 'client-1',
      redirect_uri: 'https://app.example.com/callback',
      state: 's',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      purpose: 'Test',
      service_name: 'Test',
    }).toString();
    const authorizeRes = await fetch(authorizeUrl, { redirect: 'manual' });
    const code = new URL(authorizeRes.headers.get('location')!).searchParams.get('code')!;
    const tokenSet = await exchangeCode(
      simulator.url,
      { code, state: 's', codeVerifier: verifier, redirectUri: 'https://app.example.com/callback' },
      fetch,
    );
    accessToken = tokenSet.accessToken;
  });

  afterEach(async () => {
    await simulator.close();
  });

  it('getUser returns the simulator fixture user', async () => {
    const user = await getUser(simulator.url, accessToken, fetch);
    expect(user.digilockerid).toBe('sim-dl-1');
    expect(user.name).toBe('Simulated User');
    expect(user.dob).toBe('01011990');
  });

  it('getUser throws TokenInvalid for an unknown access token', async () => {
    await expect(getUser(simulator.url, 'bogus-token', fetch)).rejects.toMatchObject({
      code: 'token_invalid',
      upstreamError: 'invalid_token',
    });
  });

  it('listIssued returns the simulator fixture documents', async () => {
    const docs = await listIssued(simulator.url, accessToken, fetch);
    expect(docs).toHaveLength(1);
    expect(docs[0]?.doctype).toBe('PANCR');
  });

  it('listIssued throws TokenInvalid for an unknown access token', async () => {
    await expect(listIssued(simulator.url, 'bogus-token', fetch)).rejects.toMatchObject({
      code: 'token_invalid',
      upstreamError: 'invalid_token',
    });
  });

  it('getUser throws SpecMismatch when a 200 response does not match the expected user shape', async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ unexpected: 'shape' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
    await expect(getUser(simulator.url, accessToken, fakeFetch)).rejects.toMatchObject({
      code: 'spec_mismatch',
    });
  });

  it('listIssued throws SpecMismatch when a 200 response does not match the expected documents shape', async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ unexpected: 'shape' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
    await expect(listIssued(simulator.url, accessToken, fakeFetch)).rejects.toMatchObject({
      code: 'spec_mismatch',
    });
  });
});

describe('createSimulatorAdapter', () => {
  it('revoke resolves without making a network call', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: 'http://localhost:1' });
    await expect(adapter.revoke('some-token')).resolves.toBeUndefined();
  });

  it('getFile, getCertificateXml, getEAadhaarXml, pullDocument and meta.* all reject with ConfigurationError', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: 'http://localhost:1' });
    await expect(adapter.getFile('at', 'uri')).rejects.toBeInstanceOf(ConfigurationError);
    await expect(adapter.getCertificateXml('at', 'uri')).rejects.toBeInstanceOf(ConfigurationError);
    await expect(adapter.getEAadhaarXml('at')).rejects.toBeInstanceOf(ConfigurationError);
    await expect(
      adapter.pullDocument('at', { issuerId: 'i', docType: 'd', params: {}, consent: 'Y' }),
    ).rejects.toBeInstanceOf(ConfigurationError);
    await expect(adapter.meta.issuers()).rejects.toBeInstanceOf(ConfigurationError);
    await expect(adapter.meta.docTypes('org')).rejects.toBeInstanceOf(ConfigurationError);
    await expect(adapter.meta.params('org', 'doc')).rejects.toBeInstanceOf(ConfigurationError);
  });

  it('refresh is not implemented (optional on the interface)', () => {
    const adapter = createSimulatorAdapter({ baseUrl: 'http://localhost:1' });
    expect(adapter.refresh).toBeUndefined();
  });
});

describe('createSimulatorAdapter against a live simulator', () => {
  it('wires buildAuthorizationUrl, exchangeCode, getUser and listIssued through to the real endpoints', async () => {
    const simulator: SimulatorHandle = await startSimulator();
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);

    const { url } = adapter.buildAuthorizationUrl({
      clientId: 'client-1',
      redirectUri: 'https://app.example.com/callback',
      state: 's',
      codeChallenge: challenge,
      purpose: 'Test',
      serviceName: 'Test',
    });
    const authorizeRes = await fetch(url, { redirect: 'manual' });
    const code = new URL(authorizeRes.headers.get('location')!).searchParams.get('code')!;

    const tokenSet = await adapter.exchangeCode({
      code,
      state: 's',
      codeVerifier: verifier,
      redirectUri: 'https://app.example.com/callback',
    });
    const user = await adapter.getUser(tokenSet.accessToken);
    expect(user.digilockerid).toBe('sim-dl-1');
    const docs = await adapter.listIssued(tokenSet.accessToken);
    expect(docs.length).toBeGreaterThan(0);

    await simulator.close();
  });
});

describe('network failures (fetchImpl rejects, e.g. simulator not reachable)', () => {
  const unreachableFetch = (async () => {
    throw new TypeError('fetch failed');
  }) as typeof fetch;

  it('exchangeCode wraps a rejected fetchImpl in UpstreamUnavailable', async () => {
    await expect(
      exchangeCode(
        'http://localhost:1',
        { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        unreachableFetch,
      ),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
  });

  it('getUser wraps a rejected fetchImpl in UpstreamUnavailable', async () => {
    await expect(getUser('http://localhost:1', 'at', unreachableFetch)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
  });

  it('listIssued wraps a rejected fetchImpl in UpstreamUnavailable', async () => {
    await expect(listIssued('http://localhost:1', 'at', unreachableFetch)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
  });
});
