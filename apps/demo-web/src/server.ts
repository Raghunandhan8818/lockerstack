import {
  type DigiLockerAdapter,
  generateCodeChallenge,
  generateCodeVerifier,
  generateState,
} from '@lockerstack/core';
import { Hono } from 'hono';
import { renderErrorPage, renderHomePage, renderResultPage } from './pages.js';
import type { DemoStore } from './session.js';

export interface CreateDemoAppOptions {
  adapter: DigiLockerAdapter;
  simulatorBaseUrl: string;
  selfBaseUrl: string;
  store: DemoStore;
}

export function createApp(options: CreateDemoAppOptions): Hono {
  const app = new Hono();

  app.get('/', (c) => c.html(renderHomePage()));

  app.get('/start', async (c) => {
    const scenario = c.req.query('scenario') ?? 'success';

    const controlRes = await fetch(new URL('/__control/scenario', options.simulatorBaseUrl), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scenario }),
    });
    if (!controlRes.ok) {
      return c.html(
        renderErrorPage(
          'invalid_scenario',
          `The simulator did not recognize scenario "${scenario}".`,
        ),
      );
    }

    const codeVerifier = generateCodeVerifier();
    const codeChallenge = generateCodeChallenge(codeVerifier);
    const state = generateState();
    const redirectUri = new URL('/callback', options.selfBaseUrl).toString();

    options.store.pending = { codeVerifier, state, redirectUri };

    const { url } = options.adapter.buildAuthorizationUrl({
      clientId: 'demo-client',
      redirectUri,
      state,
      codeChallenge,
      purpose: 'Account verification demo',
      serviceName: 'LockerStack Demo',
    });

    return c.redirect(url, 302);
  });

  app.get('/callback', async (c) => {
    const error = c.req.query('error');
    if (error) {
      return c.html(renderErrorPage(error, c.req.query('error_description')));
    }

    const code = c.req.query('code');
    const state = c.req.query('state');
    const pending = options.store.pending;

    if (!pending || !code || !state || pending.state !== state) {
      return c.html(
        renderErrorPage('state_mismatch', 'The callback state did not match the pending session.'),
      );
    }

    delete options.store.pending;

    try {
      const tokenSet = await options.adapter.exchangeCode({
        code,
        state,
        codeVerifier: pending.codeVerifier,
        redirectUri: pending.redirectUri,
      });
      const user = await options.adapter.getUser(tokenSet.accessToken);
      const documents = await options.adapter.listIssued(tokenSet.accessToken);
      return c.html(renderResultPage(user, documents));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'unknown error';
      return c.html(renderErrorPage('exchange_failed', message));
    }
  });

  return app;
}
