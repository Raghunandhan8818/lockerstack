import { randomUUID } from 'node:crypto';
import { verifyCodeChallenge } from '@lockerstack/core';
import { Hono } from 'hono';
import type { SimulatorStore } from './store.js';

export function createApp(store: SimulatorStore): Hono {
  const app = new Hono();

  app.get('/public/oauth2/1/authorize', (c) => {
    const redirectUri = c.req.query('redirect_uri');
    const state = c.req.query('state');

    if (!redirectUri) {
      return c.json(
        { error: 'invalid_request', error_description: 'redirect_uri is required' },
        400,
      );
    }

    const url = new URL(redirectUri);
    if (state !== undefined) {
      url.searchParams.set('state', state);
    }

    if (store.scenario === 'success' || store.scenario === 'token_expired') {
      const code = randomUUID();
      store.codes.set(code, {
        clientId: c.req.query('client_id') ?? '',
        redirectUri,
        codeChallenge: c.req.query('code_challenge') ?? '',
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

    store.codes.delete(code);
    const accessToken = randomUUID();
    store.accessTokens.add(accessToken);

    return c.json({ access_token: accessToken, expires_in: 3600, token_type: 'Bearer' });
  });

  return app;
}
