import {
  AuthorizationCancelled,
  AuthorizationDenied,
  CallbackReplayed,
  LockerStackError,
  SessionExpired,
  SpecMismatch,
  StateMismatch,
  systemClock,
  transition,
  UpstreamUnavailable,
} from '@lockerstack/core';
import type { Context } from 'hono';
import type { LockerStackServerConfig } from './config.js';
import type { StoredSession } from './store.js';

function toLockerStackError(caught: unknown, fallbackMessage: string): LockerStackError {
  if (caught instanceof LockerStackError) {
    return caught;
  }
  return new UpstreamUnavailable(fallbackMessage, 0, { cause: caught });
}

export async function handleCallback(
  config: LockerStackServerConfig,
  c: Context,
): Promise<Response> {
  const error = c.req.query('error');
  const code = c.req.query('code');
  const state = c.req.query('state');
  const session = await config.store.get(state ?? '');

  // Allowlist, not denylist: a denylist of secret fields still leaks PII
  // (user, documents) into every log call. Only these fields are safe.
  const log = (level: 'info' | 'error', message: string, extra: Record<string, unknown> = {}) => {
    if (config.logger) {
      config.logger(level, message, {
        ...(session
          ? { sessionId: session.id, sessionState: session.state, createdAt: session.createdAt }
          : {}),
        ...extra,
      });
    }
  };

  // Unknown/missing state, replay, and TTL are checked before the ?error=
  // branch: an error callback for a session not currently AUTHORIZING must
  // not be handed to transition() in that state, or it throws instead of
  // redirecting (core's table only allows CALLBACK_DENIED/CALLBACK_CANCELLED
  // from AUTHORIZING).
  if (!session) {
    const err = new StateMismatch('unknown or missing state');
    log('error', 'callback state did not match any known session');
    return c.redirect(config.errorRedirect(undefined, err), 302);
  }

  if (session.state !== 'AUTHORIZING') {
    const err = new CallbackReplayed('callback received for a session not awaiting one');
    log('error', 'callback replayed for a session already past AUTHORIZING');
    return c.redirect(config.errorRedirect(session, err), 302);
  }

  const now = (config.clock ?? systemClock).now().getTime();
  if (now - session.createdAt > config.sessionTtlSeconds * 1000) {
    const err = new SessionExpired('session TTL elapsed before callback');
    session.state = transition(session.state, { type: 'EXPIRE', error: err });
    await config.store.set(session.id, session);
    log('error', 'session expired before callback');
    return c.redirect(config.errorRedirect(session, err), 302);
  }

  if (error) {
    const err: LockerStackError =
      error === 'access_denied'
        ? new AuthorizationDenied('user denied consent')
        : new AuthorizationCancelled('authorization was cancelled or an unknown error occurred');

    session.state = transition(session.state, {
      type: error === 'access_denied' ? 'CALLBACK_DENIED' : 'CALLBACK_CANCELLED',
      error: err,
    });
    await config.store.set(session.id, session);
    log('error', 'callback reported an error', { errorCode: err.code });
    return c.redirect(config.errorRedirect(session, err), 302);
  }

  if (!code) {
    const err = new SpecMismatch('callback is missing the required code parameter');
    log('error', 'callback missing code parameter');
    return c.redirect(config.errorRedirect(session, err), 302);
  }

  // core's transition table has no AUTHORIZING -> TOKEN_EXCHANGED edge: a
  // successful callback must pass through CALLBACK_RECEIVED first (fired
  // by CALLBACK_SUCCESS) before TOKEN_EXCHANGE_SUCCESS/FAILURE applies.
  // Persisted immediately — before awaiting the exchange — so a
  // concurrent replay of the same callback sees CALLBACK_RECEIVED (and is
  // rejected as a replay above) instead of both requests racing past the
  // AUTHORIZING check and both exchanging the code.
  const receivedSession: StoredSession = {
    ...session,
    state: transition(session.state, { type: 'CALLBACK_SUCCESS' }),
  };
  await config.store.set(receivedSession.id, receivedSession);

  try {
    const tokenSet = await config.adapter.exchangeCode({
      code,
      state: state ?? '',
      codeVerifier: receivedSession.codeVerifier,
      redirectUri: receivedSession.redirectUri,
    });
    receivedSession.accessToken = tokenSet.accessToken;
    if (tokenSet.refreshToken !== undefined) {
      receivedSession.refreshToken = tokenSet.refreshToken;
    }
    receivedSession.state = transition(receivedSession.state, { type: 'TOKEN_EXCHANGE_SUCCESS' });
    await config.store.set(receivedSession.id, receivedSession);
    log('info', 'token exchange succeeded');
    return c.redirect(config.successRedirect(receivedSession), 302);
  } catch (caught) {
    const err = toLockerStackError(
      caught,
      'adapter threw an unexpected error during token exchange',
    );
    receivedSession.state = transition(receivedSession.state, {
      type: 'TOKEN_EXCHANGE_FAILURE',
      error: err,
    });
    await config.store.set(receivedSession.id, receivedSession);
    log('error', 'token exchange failed', { errorCode: err.code });
    return c.redirect(config.errorRedirect(receivedSession, err), 302);
  }
}
