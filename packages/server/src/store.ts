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

function cloneSession(session: StoredSession): StoredSession {
  return {
    ...session,
    ...(session.user ? { user: { ...session.user } } : {}),
    ...(session.documents ? { documents: session.documents.map((doc) => ({ ...doc })) } : {}),
  };
}

export function createMemoryStore(): SessionStore {
  const sessions = new Map<string, StoredSession>();

  return {
    get(id: string): Promise<StoredSession | undefined> {
      const session = sessions.get(id);
      return Promise.resolve(session ? cloneSession(session) : undefined);
    },
    set(id: string, session: StoredSession): Promise<void> {
      sessions.set(id, cloneSession(session));
      return Promise.resolve();
    },
    delete(id: string): Promise<void> {
      sessions.delete(id);
      return Promise.resolve();
    },
  };
}
