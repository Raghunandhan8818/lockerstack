import type { Clock } from './clock.js';
import { systemClock } from './clock.js';
import {
  type CallbackReplayed,
  ConfigurationError,
  type LockerStackError,
  SessionExpired,
  type StateMismatch,
} from './errors.js';

export type SessionState =
  | 'CREATED'
  | 'AUTHORIZING'
  | 'CALLBACK_RECEIVED'
  | 'TOKEN_EXCHANGED'
  | 'DOCUMENTS_READY'
  | 'DENIED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'FAILED';

export const TERMINAL_STATES: readonly SessionState[] = [
  'DOCUMENTS_READY',
  'DENIED',
  'CANCELLED',
  'EXPIRED',
  'FAILED',
];

export type SessionEvent =
  | { type: 'AUTHORIZE' }
  | { type: 'CALLBACK_SUCCESS' }
  | { type: 'CALLBACK_DENIED'; error?: LockerStackError }
  | { type: 'CALLBACK_CANCELLED'; error?: LockerStackError }
  | { type: 'STATE_MISMATCH'; error: StateMismatch }
  | { type: 'CALLBACK_REPLAYED'; error: CallbackReplayed }
  | { type: 'TOKEN_EXCHANGE_SUCCESS' }
  | { type: 'TOKEN_EXCHANGE_FAILURE'; error: LockerStackError }
  | { type: 'DOCUMENTS_FETCHED' }
  | { type: 'DOCUMENTS_FETCH_FAILURE'; error: LockerStackError }
  | { type: 'EXPIRE'; error: SessionExpired };

type TransitionTable = {
  [State in SessionState]?: {
    [Type in SessionEvent['type']]?: SessionState;
  };
};

const TRANSITIONS: TransitionTable = {
  CREATED: {
    AUTHORIZE: 'AUTHORIZING',
    EXPIRE: 'EXPIRED',
  },
  AUTHORIZING: {
    CALLBACK_SUCCESS: 'CALLBACK_RECEIVED',
    CALLBACK_DENIED: 'DENIED',
    CALLBACK_CANCELLED: 'CANCELLED',
    STATE_MISMATCH: 'FAILED',
    CALLBACK_REPLAYED: 'FAILED',
    EXPIRE: 'EXPIRED',
  },
  CALLBACK_RECEIVED: {
    TOKEN_EXCHANGE_SUCCESS: 'TOKEN_EXCHANGED',
    TOKEN_EXCHANGE_FAILURE: 'FAILED',
    EXPIRE: 'EXPIRED',
  },
  TOKEN_EXCHANGED: {
    DOCUMENTS_FETCHED: 'DOCUMENTS_READY',
    DOCUMENTS_FETCH_FAILURE: 'FAILED',
    EXPIRE: 'EXPIRED',
  },
};

export function transition(current: SessionState, event: SessionEvent): SessionState {
  if (TERMINAL_STATES.includes(current)) {
    throw new ConfigurationError(`invalid transition: ${event.type} from ${current}`);
  }

  const next = TRANSITIONS[current]?.[event.type];
  if (!next) {
    throw new ConfigurationError(`invalid transition: ${event.type} from ${current}`);
  }

  return next;
}

export interface SessionMachineOptions {
  ttlSeconds: number;
  clock?: Clock;
  createdAt?: Date;
}

export type TransitionChange = { from: SessionState; to: SessionState; event: SessionEvent };

export class SessionMachine {
  #state: SessionState = 'CREATED';
  #lastError: LockerStackError | undefined;
  #clock: Clock;
  #createdAt: Date;
  #ttlSeconds: number;
  #listeners: Array<(change: TransitionChange) => void> = [];

  constructor(options: SessionMachineOptions) {
    this.#clock = options.clock ?? systemClock;
    this.#createdAt = options.createdAt ?? this.#clock.now();
    this.#ttlSeconds = options.ttlSeconds;
  }

  get state(): SessionState {
    return this.#state;
  }

  get lastError(): LockerStackError | undefined {
    return this.#lastError;
  }

  isExpired(): boolean {
    if (TERMINAL_STATES.includes(this.#state)) {
      return false;
    }
    return this.#clock.now().getTime() - this.#createdAt.getTime() >= this.#ttlSeconds * 1000;
  }

  send(event: SessionEvent): SessionState {
    const effectiveEvent: SessionEvent = this.isExpired()
      ? { type: 'EXPIRE', error: new SessionExpired('session TTL exceeded') }
      : event;

    const to = transition(this.#state, effectiveEvent);
    if ('error' in effectiveEvent && effectiveEvent.error) {
      this.#lastError = effectiveEvent.error;
    }

    const from = this.#state;
    this.#state = to;

    const change: TransitionChange = { from, to, event: effectiveEvent };
    for (const listener of this.#listeners) {
      listener(change);
    }

    return to;
  }

  onTransition(listener: (change: TransitionChange) => void): () => void {
    this.#listeners.push(listener);
    return () => {
      const index = this.#listeners.indexOf(listener);
      if (index !== -1) {
        this.#listeners.splice(index, 1);
      }
    };
  }
}
