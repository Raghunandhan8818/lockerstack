import {
  ConfigurationError,
  type DigiLockerUser,
  type IssuedDocument,
  LockerStackError,
  SessionExpired,
  systemClock,
  transition,
  UpstreamUnavailable,
} from '@lockerstack/core';
import type { LockerStackServerConfig } from './config.js';

function toLockerStackError(caught: unknown, fallbackMessage: string): LockerStackError {
  if (caught instanceof LockerStackError) {
    return caught;
  }
  return new UpstreamUnavailable(fallbackMessage, 0, { cause: caught });
}

export async function fetchDocuments(
  config: LockerStackServerConfig,
  sessionId: string,
): Promise<{ user: DigiLockerUser; documents: IssuedDocument[] }> {
  const session = await config.store.get(sessionId);
  if (!session) {
    throw new SessionExpired('no session found for this id');
  }

  if (session.user && session.documents) {
    return { user: session.user, documents: session.documents };
  }

  if (session.state !== 'TOKEN_EXCHANGED') {
    throw new ConfigurationError('fetchDocuments called before token exchange completed');
  }

  const now = (config.clock ?? systemClock).now().getTime();
  if (now - session.createdAt > config.sessionTtlSeconds * 1000) {
    throw new SessionExpired('session TTL elapsed before documents were fetched');
  }

  const accessToken = session.accessToken;
  if (!accessToken) {
    throw new ConfigurationError('session has no access token to fetch documents with');
  }

  try {
    const user = await config.adapter.getUser(accessToken);
    const documents = await config.adapter.listIssued(accessToken);

    session.user = user;
    session.documents = documents;
    session.state = transition(session.state, { type: 'DOCUMENTS_FETCHED' });
    // Tokens are no longer needed once documents are fetched; clearing them
    // shrinks how long a live access token sits in the store.
    delete session.accessToken;
    delete session.refreshToken;
    await config.store.set(session.id, session);

    return { user, documents };
  } catch (caught) {
    const err = toLockerStackError(caught, 'adapter threw an unexpected error fetching documents');
    session.state = transition(session.state, { type: 'DOCUMENTS_FETCH_FAILURE', error: err });
    await config.store.set(session.id, session);
    throw err;
  }
}
