import { randomUUID } from 'node:crypto';
import { verifyCodeChallenge } from '@lockerstack/core';
import { type Context, Hono } from 'hono';
import { FIXTURE_ISSUED_DOCUMENTS, FIXTURE_USER } from './fixtures.js';
import { resetStore, type SimulatorScenario, type SimulatorStore } from './store.js';

const VALID_SCENARIOS: readonly SimulatorScenario[] = [
  'success',
  'denied',
  'cancelled',
  'token_expired',
];

function getBearerToken(c: Context): string | undefined {
  const header = c.req.header('authorization');
  if (!header?.startsWith('Bearer ')) {
    return undefined;
  }
  return header.slice('Bearer '.length);
}

/**
 * Returns the invalid_token JSON response if the request's bearer token is
 * missing/unknown or the token_expired scenario is active; otherwise
 * undefined, meaning the caller may proceed.
 */
function requireToken(c: Context, store: SimulatorStore): Response | undefined {
  const token = getBearerToken(c);
  if (!token || !store.accessTokens.has(token)) {
    return c.json(
      { error: 'invalid_token', error_description: 'access token is missing or unknown' },
      401,
    );
  }
  if (store.scenario === 'token_expired') {
    return c.json({ error: 'invalid_token', error_description: 'access token has expired' }, 401);
  }
  return undefined;
}

export function createApp(store: SimulatorStore): Hono {
  const app = new Hono();

  app.get('/public/oauth2/1/authorize', (c) => {
    const redirectUri = c.req.query('redirect_uri');
    const state = c.req.query('state');
    const codeChallenge = c.req.query('code_challenge');

    if (!redirectUri) {
      return c.json(
        { error: 'invalid_request', error_description: 'redirect_uri is required' },
        400,
      );
    }

    if (!codeChallenge) {
      return c.json(
        { error: 'invalid_request', error_description: 'code_challenge is required' },
        400,
      );
    }

    let url: URL;
    try {
      url = new URL(redirectUri);
    } catch {
      return c.json(
        { error: 'invalid_request', error_description: 'redirect_uri is not a valid URL' },
        400,
      );
    }
    if (state !== undefined) {
      url.searchParams.set('state', state);
    }

    if (store.scenario === 'success' || store.scenario === 'token_expired') {
      const code = randomUUID();
      store.codes.set(code, {
        clientId: c.req.query('client_id') ?? '',
        redirectUri,
        codeChallenge,
      });
      url.searchParams.set('code', code);
    } else if (store.scenario === 'denied') {
      url.searchParams.set('error', 'access_denied');
      url.searchParams.set('error_description', 'User denied consent');
    } else if (store.scenario === 'cancelled') {
      url.searchParams.set('error', 'user_cancelled');
      url.searchParams.set('error_description', 'User abandoned consent');
    }

    return c.redirect(url.toString(), 302);
  });

  app.post('/public/oauth2/2/token', async (c) => {
    const body = await c.req.parseBody();
    const code = String(body.code ?? '');
    const redirectUri = String(body.redirect_uri ?? '');
    const codeVerifier = String(body.code_verifier ?? '');

    const issuedCode = store.codes.get(code);
    if (!issuedCode) {
      return c.json(
        { error: 'invalid_grant', error_description: 'unknown or already-used code' },
        400,
      );
    }

    // A code is single-use: delete it on this attempt regardless of outcome,
    // so a failed verification can't be retried with a corrected verifier.
    store.codes.delete(code);

    if (issuedCode.redirectUri !== redirectUri) {
      return c.json(
        { error: 'invalid_grant', error_description: 'redirect_uri does not match' },
        400,
      );
    }

    if (!verifyCodeChallenge(codeVerifier, issuedCode.codeChallenge)) {
      return c.json(
        {
          error: 'invalid_grant',
          error_description: 'code_verifier does not match code_challenge',
        },
        400,
      );
    }

    const accessToken = randomUUID();
    store.accessTokens.add(accessToken);

    return c.json({ access_token: accessToken, expires_in: 3600, token_type: 'Bearer' });
  });

  app.get('/public/oauth2/1/user', (c) => {
    const rejection = requireToken(c, store);
    if (rejection) {
      return rejection;
    }
    return c.json(FIXTURE_USER);
  });

  app.get('/public/oauth2/2/files/issued', (c) => {
    const rejection = requireToken(c, store);
    if (rejection) {
      return rejection;
    }
    return c.json(FIXTURE_ISSUED_DOCUMENTS);
  });

  app.post('/__control/scenario', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid_scenario' }, 400);
    }
    const scenario =
      body !== null && typeof body === 'object' && 'scenario' in body
        ? (body as { scenario: unknown }).scenario
        : undefined;
    if (typeof scenario !== 'string' || !VALID_SCENARIOS.includes(scenario as SimulatorScenario)) {
      return c.json({ error: 'invalid_scenario' }, 400);
    }
    store.scenario = scenario as SimulatorScenario;
    return c.json({ scenario: store.scenario });
  });

  app.post('/__control/reset', (c) => {
    resetStore(store);
    return c.json({ scenario: store.scenario });
  });

  return app;
}
