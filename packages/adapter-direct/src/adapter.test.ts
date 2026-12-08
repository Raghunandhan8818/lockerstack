import { describe, expect, it } from 'vitest';
import { buildAuthorizationUrl, exchangeCode } from './adapter.js';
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
});
