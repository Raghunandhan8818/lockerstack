import { describe, expect, it } from 'vitest';
import {
  AuthorizationCancelled,
  AuthorizationDenied,
  CallbackReplayed,
  CORE_PACKAGE_NAME,
  ConfigurationError,
  ConsentExpired,
  DocumentNotFound,
  generateCodeChallenge,
  generateCodeVerifier,
  generateState,
  HmacMismatch,
  InsufficientScope,
  LockerStackError,
  nowUnixSecondsIST,
  PullPending,
  SessionExpired,
  SessionMachine,
  SpecMismatch,
  StateMismatch,
  systemClock,
  TERMINAL_STATES,
  TokenInvalid,
  transition,
  UpstreamUnavailable,
  verifyCodeChallenge,
} from './index.js';

describe('public surface', () => {
  it('re-exports every module from the barrel', () => {
    expect(CORE_PACKAGE_NAME).toBe('@lockerstack/core');
    expect(typeof systemClock.now).toBe('function');
    expect(typeof nowUnixSecondsIST).toBe('function');
    expect(new ConfigurationError('x')).toBeInstanceOf(LockerStackError);
    expect(typeof generateCodeVerifier).toBe('function');
    expect(typeof generateCodeChallenge).toBe('function');
    expect(typeof generateState).toBe('function');
    expect(typeof verifyCodeChallenge).toBe('function');
    expect(typeof transition).toBe('function');
    expect(TERMINAL_STATES).toContain('FAILED');
    expect(new SessionMachine({ ttlSeconds: 1 }).state).toBe('CREATED');
    expect(
      [
        AuthorizationDenied,
        AuthorizationCancelled,
        SessionExpired,
        StateMismatch,
        CallbackReplayed,
        ConsentExpired,
        TokenInvalid,
        InsufficientScope,
        DocumentNotFound,
        PullPending,
        HmacMismatch,
        UpstreamUnavailable,
        SpecMismatch,
      ].every((ErrorClass) => typeof ErrorClass === 'function'),
    ).toBe(true);
  });
});
