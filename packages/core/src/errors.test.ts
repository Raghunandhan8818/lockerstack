import { describe, expect, it } from 'vitest';
import {
  AuthorizationCancelled,
  AuthorizationDenied,
  CallbackReplayed,
  ConfigurationError,
  ConsentExpired,
  DocumentNotFound,
  HmacMismatch,
  InsufficientScope,
  LockerStackError,
  PullPending,
  SessionExpired,
  SpecMismatch,
  StateMismatch,
  TokenInvalid,
  UpstreamUnavailable,
} from './errors.js';

describe('LockerStackError subclasses', () => {
  it('each carries its fixed error code', () => {
    expect(new AuthorizationDenied('denied').code).toBe('authorization_denied');
    expect(new AuthorizationCancelled('cancelled').code).toBe('authorization_cancelled');
    expect(new SessionExpired('expired').code).toBe('session_expired');
    expect(new StateMismatch('mismatch').code).toBe('state_mismatch');
    expect(new CallbackReplayed('replayed').code).toBe('callback_replayed');
    expect(new ConsentExpired('consent expired').code).toBe('consent_expired');
    expect(new TokenInvalid('invalid').code).toBe('token_invalid');
    expect(new InsufficientScope('scope').code).toBe('insufficient_scope');
    expect(new DocumentNotFound('not found').code).toBe('document_not_found');
    expect(new PullPending('pending').code).toBe('pull_pending');
    expect(new HmacMismatch('hmac').code).toBe('hmac_mismatch');
    expect(new UpstreamUnavailable('down', 530).code).toBe('upstream_unavailable');
    expect(new ConfigurationError('bad config').code).toBe('configuration_error');
    expect(new SpecMismatch('spec drift').code).toBe('spec_mismatch');
  });

  it('is an instance of both LockerStackError and Error', () => {
    const err = new TokenInvalid('invalid');
    expect(err).toBeInstanceOf(LockerStackError);
    expect(err).toBeInstanceOf(Error);
  });

  it('preserves the upstream error and description losslessly', () => {
    const err = new TokenInvalid('Access token invalid', {
      upstreamError: 'invalid_token',
      upstreamErrorDescription: 'The access token expired',
    });
    expect(err.upstreamError).toBe('invalid_token');
    expect(err.upstreamErrorDescription).toBe('The access token expired');
  });

  it('defaults upstream fields to undefined when not supplied', () => {
    const err = new ConfigurationError('bad config');
    expect(err.upstreamError).toBeUndefined();
    expect(err.upstreamErrorDescription).toBeUndefined();
  });

  it('carries the required httpStatus on UpstreamUnavailable', () => {
    const err = new UpstreamUnavailable('partner_service_unresponsive', 530);
    expect(err.httpStatus).toBe(530);
  });
});
