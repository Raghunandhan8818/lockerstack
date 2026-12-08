import type { DigiLockerUser, IssuedDocument, SessionState } from '@lockerstack/core';

export interface StoredSession {
  id: string;
  state: SessionState;
  purpose: string;
  serviceName: string;
  redirectUri: string;
  codeVerifier: string;
  createdAt: number;
  accessToken?: string;
  refreshToken?: string;
  user?: DigiLockerUser;
  documents?: IssuedDocument[];
}

export interface SessionStore {
  get(id: string): Promise<StoredSession | undefined>;
  set(id: string, session: StoredSession): Promise<void>;
  delete(id: string): Promise<void>;
}

export function createMemoryStore(): SessionStore {
  const sessions = new Map<string, StoredSession>();

  return {
    get(id: string): Promise<StoredSession | undefined> {
      return Promise.resolve(sessions.get(id));
    },
    set(id: string, session: StoredSession): Promise<void> {
      sessions.set(id, session);
      return Promise.resolve();
    },
    delete(id: string): Promise<void> {
      sessions.delete(id);
      return Promise.resolve();
    },
  };
}
