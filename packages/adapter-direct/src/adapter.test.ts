import { ConfigurationError } from '@lockerstack/core';
import { describe, expect, it } from 'vitest';
import {
  buildAuthorizationUrl,
  createDirectAdapter,
  exchangeCode,
  getUser,
  listIssued,
} from './adapter.js';
import type { FakeRouteHandler } from './test-server.js';
import { startFakeDigiLocker } from './test-server.js';

describe('buildAuthorizationUrl', () => {
  it('builds a URL against the real authorize endpoint with every required field', () => {
    const { url } = buildAuthorizationUrl('https://digilocker.meripehchaan.gov.in', {
      clientId: 'client-1',
      redirectUri: 'https://app.example.com/callback',
      state: 'state-1',
      codeChallenge: 'challenge-1',
      purpose: 'Account verification',
      serviceName: 'Acme',
    });
    const parsed = new URL(url);
    expect(parsed.origin).toBe('https://digilocker.meripehchaan.gov.in');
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

  it('echoes optional fields only when present, with the documented param names', () => {
    const { url } = buildAuthorizationUrl('https://digilocker.meripehchaan.gov.in', {
      clientId: 'c',
      redirectUri: 'https://example.com',
      state: 's',
      codeChallenge: 'cc',
      purpose: 'Test',
      serviceName: 'Test',
      scope: 'openid',
      acr: 'pan',
      reqDoctype: ['PANCR', 'DRVLC'],
      consentValidTill: 1700000000,
      prompt: 'login_mobile',
      loginHint: '9999999999',
      dlFlow: 'signup',
    });
    const parsed = new URL(url);
    expect(parsed.searchParams.get('scope')).toBe('openid');
    expect(parsed.searchParams.get('acr')).toBe('pan');
    expect(parsed.searchParams.get('req_doctype')).toBe('PANCR,DRVLC');
    expect(parsed.searchParams.get('consent_valid_till')).toBe('1700000000');
    expect(parsed.searchParams.get('prompt')).toBe('login_mobile');
    expect(parsed.searchParams.get('login_hint')).toBe('9999999999');
    expect(parsed.searchParams.get('dl_flow')).toBe('signup');
  });

  it('omits optional fields entirely when absent', () => {
    const { url } = buildAuthorizationUrl('https://digilocker.meripehchaan.gov.in', {
      clientId: 'c',
      redirectUri: 'https://example.com',
      state: 's',
      codeChallenge: 'cc',
      purpose: 'Test',
      serviceName: 'Test',
    });
    const parsed = new URL(url);
    expect(parsed.searchParams.has('scope')).toBe(false);
    expect(parsed.searchParams.has('req_doctype')).toBe(false);
  });
});

function jsonRoute(status: number, body: unknown): FakeRouteHandler {
  return (_req, res) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
}

function rawRoute(status: number, body: string): FakeRouteHandler {
  return (_req, res) => {
    res.writeHead(status);
    res.end(body);
  };
}

describe('exchangeCode', () => {
  it('exchanges a code via POST /public/oauth2/2/token with Basic auth and maps every TokenSet field', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': jsonRoute(200, {
        access_token: 'at-1',
        expires_in: 3600,
        token_type: 'Bearer',
        scope: 'openid',
        id_token: 'jwt-1',
        consent_valid_till: 1700000000,
        mobile: '9999999999',
        purpose: 'Account verification',
      }),
    });
    try {
      const tokenSet = await exchangeCode(
        server.url,
        { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        'client-1',
        'secret-1',
        fetch,
      );
      expect(tokenSet).toEqual({
        accessToken: 'at-1',
        expiresIn: 3600,
        tokenType: 'Bearer',
        scope: 'openid',
        idToken: 'jwt-1',
        consentValidTill: 1700000000,
        mobile: '9999999999',
        purpose: 'Account verification',
      });
    } finally {
      await server.close();
    }
  });

  it('normalizes a lowercase token_type to the literal Bearer', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': jsonRoute(200, {
        access_token: 'at-1',
        expires_in: 3600,
        token_type: 'bearer',
      }),
    });
    try {
      const tokenSet = await exchangeCode(
        server.url,
        { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        'client-1',
        'secret-1',
        fetch,
      );
      expect(tokenSet.tokenType).toBe('Bearer');
    } finally {
      await server.close();
    }
  });

  it('sends client_id in the body and a Basic auth header built from clientId/clientSecret', async () => {
    let capturedAuth: string | undefined;
    let capturedBody = '';
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': (req, res) => {
        capturedAuth = req.headers.authorization;
        req.on('data', (chunk) => {
          capturedBody += chunk;
        });
        req.on('end', () => {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ access_token: 'at-1', expires_in: 3600, token_type: 'Bearer' }));
        });
      },
    });
    try {
      await exchangeCode(
        server.url,
        { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        'client-1',
        'secret-1',
        fetch,
      );
      expect(capturedAuth).toBe(`Basic ${Buffer.from('client-1:secret-1').toString('base64')}`);
      expect(capturedBody).toContain('client_id=client-1');
    } finally {
      await server.close();
    }
  });

  it('throws TokenInvalid for 401 invalid_token', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': jsonRoute(401, { error: 'invalid_token' }),
    });
    try {
      await expect(
        exchangeCode(
          server.url,
          { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
          'client-1',
          'secret-1',
          fetch,
        ),
      ).rejects.toMatchObject({ code: 'token_invalid' });
    } finally {
      await server.close();
    }
  });

  it('throws TokenInvalid for 400 invalid_grant', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': jsonRoute(400, { error: 'invalid_grant' }),
    });
    try {
      await expect(
        exchangeCode(
          server.url,
          { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
          'client-1',
          'secret-1',
          fetch,
        ),
      ).rejects.toMatchObject({ code: 'token_invalid' });
    } finally {
      await server.close();
    }
  });

  it('throws ConfigurationError for 400 invalid_client', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': jsonRoute(400, { error: 'invalid_client' }),
    });
    try {
      await expect(
        exchangeCode(
          server.url,
          { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
          'client-1',
          'secret-1',
          fetch,
        ),
      ).rejects.toMatchObject({ code: 'configuration_error' });
    } finally {
      await server.close();
    }
  });

  it('throws ConfigurationError for 400 invalid_grant_type', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': jsonRoute(400, { error: 'invalid_grant_type' }),
    });
    try {
      await expect(
        exchangeCode(
          server.url,
          { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
          'client-1',
          'secret-1',
          fetch,
        ),
      ).rejects.toMatchObject({ code: 'configuration_error' });
    } finally {
      await server.close();
    }
  });

  it('throws UpstreamUnavailable for a 530 response', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': jsonRoute(530, { error: 'partner_service_unresponsive' }),
    });
    try {
      await expect(
        exchangeCode(
          server.url,
          { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
          'client-1',
          'secret-1',
          fetch,
        ),
      ).rejects.toMatchObject({ code: 'upstream_unavailable', httpStatus: 530 });
    } finally {
      await server.close();
    }
  });

  it('throws UpstreamUnavailable for a 500 with a non-JSON body', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': rawRoute(500, 'Internal Server Error'),
    });
    try {
      await expect(
        exchangeCode(
          server.url,
          { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
          'client-1',
          'secret-1',
          fetch,
        ),
      ).rejects.toMatchObject({ code: 'upstream_unavailable' });
    } finally {
      await server.close();
    }
  });

  it('throws SpecMismatch for a 400 with a non-JSON body', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': rawRoute(400, 'nope'),
    });
    try {
      await expect(
        exchangeCode(
          server.url,
          { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
          'client-1',
          'secret-1',
          fetch,
        ),
      ).rejects.toMatchObject({ code: 'spec_mismatch' });
    } finally {
      await server.close();
    }
  });

  it('throws SpecMismatch for a 200 response that fails the token schema', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': jsonRoute(200, { unexpected: 'shape' }),
    });
    try {
      await expect(
        exchangeCode(
          server.url,
          { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
          'client-1',
          'secret-1',
          fetch,
        ),
      ).rejects.toMatchObject({ code: 'spec_mismatch' });
    } finally {
      await server.close();
    }
  });

  it('wraps a rejected fetchImpl in UpstreamUnavailable', async () => {
    const throwingFetch = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    await expect(
      exchangeCode(
        'http://localhost:1',
        { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        'client-1',
        'secret-1',
        throwingFetch,
      ),
    ).rejects.toMatchObject({ code: 'upstream_unavailable' });
  });

  it('throws SpecMismatch for a 200 response with a non-bearer token_type, instead of silently casting it', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': jsonRoute(200, {
        access_token: 'at-1',
        expires_in: 3600,
        token_type: 'mac',
      }),
    });
    try {
      await expect(
        exchangeCode(
          server.url,
          { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
          'client-1',
          'secret-1',
          fetch,
        ),
      ).rejects.toMatchObject({ code: 'spec_mismatch' });
    } finally {
      await server.close();
    }
  });

  it('throws TokenInvalid (by status, not body) for a 401 with an empty body', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': rawRoute(401, ''),
    });
    try {
      await expect(
        exchangeCode(
          server.url,
          { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
          'client-1',
          'secret-1',
          fetch,
        ),
      ).rejects.toMatchObject({ code: 'token_invalid' });
    } finally {
      await server.close();
    }
  });

  it('throws InsufficientScope (by status, not body) for a 403 with an empty body', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': rawRoute(403, ''),
    });
    try {
      await expect(
        exchangeCode(
          server.url,
          { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
          'client-1',
          'secret-1',
          fetch,
        ),
      ).rejects.toMatchObject({ code: 'insufficient_scope' });
    } finally {
      await server.close();
    }
  });

  it('throws UpstreamUnavailable (not TokenInvalid) for a 429 rate-limit response', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': jsonRoute(429, { error: 'rate_limited' }),
    });
    try {
      await expect(
        exchangeCode(
          server.url,
          { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
          'client-1',
          'secret-1',
          fetch,
        ),
      ).rejects.toMatchObject({ code: 'upstream_unavailable', httpStatus: 429 });
    } finally {
      await server.close();
    }
  });

  it('form-urlencodes clientId/clientSecret before Basic-auth base64, so special characters survive', async () => {
    let capturedAuth: string | undefined;
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': (req, res) => {
        capturedAuth = req.headers.authorization;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ access_token: 'at-1', expires_in: 3600, token_type: 'Bearer' }));
      },
    });
    try {
      await exchangeCode(
        server.url,
        { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        'client:1',
        'secret:with:colons',
        fetch,
      );
      const expected = `Basic ${Buffer.from(
        `${encodeURIComponent('client:1')}:${encodeURIComponent('secret:with:colons')}`,
      ).toString('base64')}`;
      expect(capturedAuth).toBe(expected);
    } finally {
      await server.close();
    }
  });
});

describe('getUser', () => {
  it('fetches from GET /public/oauth2/1/user with a Bearer header and maps every documented field', async () => {
    const server = await startFakeDigiLocker({
      'GET /public/oauth2/1/user': jsonRoute(200, {
        digilockerid: 'dl-1',
        name: 'Real User',
        dob: '01011990',
        gender: 'M',
        eaadhaar: 'Y',
        reference_key: 'rk-1',
        mobile: '9999999999',
        picture: 'https://x',
        email: 'u@example.com',
      }),
    });
    try {
      const user = await getUser(server.url, 'at-1', fetch);
      expect(user).toEqual({
        digilockerid: 'dl-1',
        name: 'Real User',
        dob: '01011990',
        gender: 'M',
        eaadhaar: 'Y',
        referenceKey: 'rk-1',
        mobile: '9999999999',
        picture: 'https://x',
        email: 'u@example.com',
      });
    } finally {
      await server.close();
    }
  });

  it('normalizes null optional fields to undefined instead of throwing', async () => {
    const server = await startFakeDigiLocker({
      'GET /public/oauth2/1/user': jsonRoute(200, {
        digilockerid: 'dl-1',
        name: 'Real User',
        dob: '01011990',
        email: null,
      }),
    });
    try {
      const user = await getUser(server.url, 'at-1', fetch);
      expect(user.email).toBeUndefined();
    } finally {
      await server.close();
    }
  });

  it('throws TokenInvalid for a 401 invalid_token response', async () => {
    const server = await startFakeDigiLocker({
      'GET /public/oauth2/1/user': jsonRoute(401, { error: 'invalid_token' }),
    });
    try {
      await expect(getUser(server.url, 'at-1', fetch)).rejects.toMatchObject({
        code: 'token_invalid',
      });
    } finally {
      await server.close();
    }
  });
});

describe('listIssued', () => {
  it('returns a flat array when the response is a bare array', async () => {
    const server = await startFakeDigiLocker({
      'GET /public/oauth2/2/files/issued': jsonRoute(200, [
        {
          name: 'PAN',
          uri: 'u',
          doctype: 'PANCR',
          issuerid: 'IN001',
          issuer: 'ITD',
          mime: 'application/pdf',
        },
      ]),
    });
    try {
      const docs = await listIssued(server.url, 'at-1', fetch);
      expect(docs).toHaveLength(1);
      expect(docs[0]?.doctype).toBe('PANCR');
    } finally {
      await server.close();
    }
  });

  it('returns a flat array when the response is an { items } envelope', async () => {
    const server = await startFakeDigiLocker({
      'GET /public/oauth2/2/files/issued': jsonRoute(200, {
        items: [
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
    });
    try {
      const docs = await listIssued(server.url, 'at-1', fetch);
      expect(docs).toHaveLength(1);
      expect(docs[0]?.doctype).toBe('PANCR');
    } finally {
      await server.close();
    }
  });
});

describe('createDirectAdapter', () => {
  it('defaults baseUrl to the production host', () => {
    const adapter = createDirectAdapter({ clientId: 'c', clientSecret: 's' });
    const { url } = adapter.buildAuthorizationUrl({
      clientId: 'c',
      redirectUri: 'https://example.com',
      state: 's',
      codeChallenge: 'cc',
      purpose: 'Test',
      serviceName: 'Test',
    });
    expect(url.startsWith('https://digilocker.meripehchaan.gov.in')).toBe(true);
  });

  it('calls an injected logger once at creation time with the unverified-status notice', () => {
    const calls: Array<[string, string]> = [];
    createDirectAdapter({
      clientId: 'c',
      clientSecret: 's',
      logger: (level, message) => calls.push([level, message]),
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[1]).toContain('unverified');
  });

  it('getFile, getCertificateXml, getEAadhaarXml, pullDocument and meta.* all reject with ConfigurationError', async () => {
    const adapter = createDirectAdapter({ clientId: 'c', clientSecret: 's' });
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

  it('refresh and revoke are not implemented (optional/no-op on the interface)', async () => {
    const adapter = createDirectAdapter({ clientId: 'c', clientSecret: 's' });
    expect(adapter.refresh).toBeUndefined();
    await expect(adapter.revoke('some-token')).resolves.toBeUndefined();
  });
});
