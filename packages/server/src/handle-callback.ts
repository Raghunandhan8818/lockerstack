import {
  AuthorizationCancelled,
  AuthorizationDenied,
  CallbackReplayed,
  type LockerStackError,
  SessionExpired,
  StateMismatch,
  systemClock,
  transition,
} from '@lockerstack/core';
import type { Context } from 'hono';
import type { LockerStackServerConfig } from './config.js';
import { redactForLog } from './config.js';

export async function handleCallback(
  config: LockerStackServerConfig,
  c: Context,
): Promise<Response> {
  const error = c.req.query('error');
  const code = c.req.query('code');
  const state = c.req.query('state');
  const session = await config.store.get(state ?? '');

  const log = (level: 'info' | 'error', message: string, extra: Record<string, unknown> = {}) => {
    if (config.logger) {
      config.logger(level, message, {
        ...(session ? redactForLog(session) : {}),
        ...extra,
      });
    }
  };

  if (error) {
    const err: LockerStackError =
      error === 'access_denied'
        ? new AuthorizationDenied('user denied consent')
        : new AuthorizationCancelled('authorization was cancelled or an unknown error occurred');

    if (session) {
      session.state = transition(session.state, {
        type: error === 'access_denied' ? 'CALLBACK_DENIED' : 'CALLBACK_CANCELLED',
        error: err,
      });
      await config.store.set(session.id, session);
    }
    log('error', 'callback reported an error', { errorCode: err.code });
    return c.redirect(config.errorRedirect(session, err), 302);
  }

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

  // core's transition table has no AUTHORIZING -> TOKEN_EXCHANGED edge: a
  // successful callback must pass through CALLBACK_RECEIVED first (fired
  // by CALLBACK_SUCCESS) before TOKEN_EXCHANGE_SUCCESS/FAILURE applies.
  session.state = transition(session.state, { type: 'CALLBACK_SUCCESS' });

  try {
    const tokenSet = await config.adapter.exchangeCode({
      code: code ?? '',
      state: state ?? '',
      codeVerifier: session.codeVerifier,
      redirectUri: session.redirectUri,
    });
    session.accessToken = tokenSet.accessToken;
    if (tokenSet.refreshToken !== undefined) {
      session.refreshToken = tokenSet.refreshToken;
    }
    session.state = transition(session.state, { type: 'TOKEN_EXCHANGE_SUCCESS' });
    await config.store.set(session.id, session);
    log('info', 'token exchange succeeded');
    return c.redirect(config.successRedirect(session), 302);
  } catch (caught) {
    const err = caught as LockerStackError;
    session.state = transition(session.state, { type: 'TOKEN_EXCHANGE_FAILURE', error: err });
    await config.store.set(session.id, session);
    log('error', 'token exchange failed', { errorCode: err.code });
    return c.redirect(config.errorRedirect(session, err), 302);
  }
}
