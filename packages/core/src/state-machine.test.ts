import { describe, expect, it, vi } from 'vitest';
import type { Clock } from './clock.js';
import {
  AuthorizationDenied,
  CallbackReplayed,
  ConfigurationError,
  SessionExpired,
  StateMismatch,
} from './errors.js';
import { type SessionEvent, SessionMachine, TERMINAL_STATES, transition } from './state-machine.js';

describe('transition (pure function)', () => {
  it('moves CREATED to AUTHORIZING on AUTHORIZE', () => {
    expect(transition('CREATED', { type: 'AUTHORIZE' })).toBe('AUTHORIZING');
  });

  it('moves AUTHORIZING to FAILED on STATE_MISMATCH, preserving the error on the event', () => {
    const event: SessionEvent = { type: 'STATE_MISMATCH', error: new StateMismatch('mismatch') };
    expect(transition('AUTHORIZING', event)).toBe('FAILED');
  });

  it('moves AUTHORIZING to FAILED on CALLBACK_REPLAYED', () => {
    const event: SessionEvent = {
      type: 'CALLBACK_REPLAYED',
      error: new CallbackReplayed('replayed'),
    };
    expect(transition('AUTHORIZING', event)).toBe('FAILED');
  });

  it('throws ConfigurationError for an event not valid from the current state', () => {
    expect(() => transition('CREATED', { type: 'TOKEN_EXCHANGE_SUCCESS' })).toThrow(
      ConfigurationError,
    );
  });

  it('throws ConfigurationError for any event sent to a terminal state', () => {
    for (const terminal of TERMINAL_STATES) {
      expect(() => transition(terminal, { type: 'AUTHORIZE' })).toThrow(ConfigurationError);
    }
  });
});

describe('SessionMachine', () => {
  function fixedClock(iso: string): Clock {
    return { now: () => new Date(iso) };
  }

  it('starts in CREATED and has no lastError', () => {
    const machine = new SessionMachine({
      ttlSeconds: 600,
      clock: fixedClock('2026-01-01T00:00:00Z'),
    });
    expect(machine.state).toBe('CREATED');
    expect(machine.lastError).toBeUndefined();
  });

  it('applies a normal transition and emits it to listeners', () => {
    const machine = new SessionMachine({
      ttlSeconds: 600,
      clock: fixedClock('2026-01-01T00:00:00Z'),
    });
    const listener = vi.fn();
    machine.onTransition(listener);
    machine.send({ type: 'AUTHORIZE' });
    expect(machine.state).toBe('AUTHORIZING');
    expect(listener).toHaveBeenCalledWith({
      from: 'CREATED',
      to: 'AUTHORIZING',
      event: { type: 'AUTHORIZE' },
    });
  });

  it('records the specific error from a FAIL-producing event', () => {
    const machine = new SessionMachine({
      ttlSeconds: 600,
      clock: fixedClock('2026-01-01T00:00:00Z'),
    });
    machine.send({ type: 'AUTHORIZE' });
    const error = new StateMismatch('state did not match');
    machine.send({ type: 'STATE_MISMATCH', error });
    expect(machine.state).toBe('FAILED');
    expect(machine.lastError).toBe(error);
  });

  it('throws when sending an event from a terminal state', () => {
    const machine = new SessionMachine({
      ttlSeconds: 600,
      clock: fixedClock('2026-01-01T00:00:00Z'),
    });
    machine.send({ type: 'AUTHORIZE' });
    machine.send({
      type: 'CALLBACK_DENIED',
      error: new AuthorizationDenied('user denied consent'),
    });
    expect(() => machine.send({ type: 'AUTHORIZE' })).toThrow(ConfigurationError);
  });

  it('forces EXPIRED when the TTL has elapsed, regardless of the event sent', () => {
    const clockValue = { current: new Date('2026-01-01T00:00:00Z') };
    const clock: Clock = { now: () => clockValue.current };
    const machine = new SessionMachine({ ttlSeconds: 60, clock });
    machine.send({ type: 'AUTHORIZE' });
    clockValue.current = new Date('2026-01-01T00:02:00Z'); // 120s later, TTL was 60s
    machine.send({ type: 'CALLBACK_SUCCESS' });
    expect(machine.state).toBe('EXPIRED');
    expect(machine.lastError).toBeInstanceOf(SessionExpired);
  });

  it('forces EXPIRED when the TTL elapses before the session ever leaves CREATED', () => {
    const clockValue = { current: new Date('2026-01-01T00:00:00Z') };
    const clock: Clock = { now: () => clockValue.current };
    const machine = new SessionMachine({ ttlSeconds: 60, clock });
    clockValue.current = new Date('2026-01-01T00:02:00Z'); // 120s later, TTL was 60s
    machine.send({ type: 'AUTHORIZE' });
    expect(machine.state).toBe('EXPIRED');
    expect(machine.lastError).toBeInstanceOf(SessionExpired);
  });

  it('does not expire a session still within its TTL', () => {
    const clockValue = { current: new Date('2026-01-01T00:00:00Z') };
    const clock: Clock = { now: () => clockValue.current };
    const machine = new SessionMachine({ ttlSeconds: 600, clock });
    machine.send({ type: 'AUTHORIZE' });
    clockValue.current = new Date('2026-01-01T00:01:00Z'); // 60s later, TTL is 600s
    machine.send({ type: 'CALLBACK_SUCCESS' });
    expect(machine.state).toBe('CALLBACK_RECEIVED');
  });

  it('does not force EXPIRED once already in a terminal state', () => {
    const clockValue = { current: new Date('2026-01-01T00:00:00Z') };
    const clock: Clock = { now: () => clockValue.current };
    const machine = new SessionMachine({ ttlSeconds: 60, clock });
    machine.send({ type: 'AUTHORIZE' });
    machine.send({ type: 'CALLBACK_CANCELLED' });
    clockValue.current = new Date('2026-01-01T01:00:00Z');
    expect(machine.isExpired()).toBe(false);
    expect(machine.state).toBe('CANCELLED');
  });

  it('onTransition returns an unsubscribe function', () => {
    const machine = new SessionMachine({
      ttlSeconds: 600,
      clock: fixedClock('2026-01-01T00:00:00Z'),
    });
    const listener = vi.fn();
    const unsubscribe = machine.onTransition(listener);
    unsubscribe();
    machine.send({ type: 'AUTHORIZE' });
    expect(listener).not.toHaveBeenCalled();
  });
});
