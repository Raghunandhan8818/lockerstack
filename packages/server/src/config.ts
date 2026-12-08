import type { Clock, DigiLockerAdapter, LockerStackError } from '@lockerstack/core';
import type { SessionStore, StoredSession } from './store.js';

export interface LockerStackServerConfig {
  adapter: DigiLockerAdapter;
  store: SessionStore;
  clientId: string;
  redirectUri: string;
  sessionTtlSeconds: number;
  successRedirect: (session: StoredSession) => string;
  errorRedirect: (session: StoredSession | undefined, error: LockerStackError) => string;
  clock?: Clock;
  logger?: (level: 'info' | 'error', message: string, meta?: Record<string, unknown>) => void;
}
