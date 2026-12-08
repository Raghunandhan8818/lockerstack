import {
  ConfigurationError,
  type DigiLockerUser,
  type IssuedDocument,
  SessionExpired,
  transition,
} from '@lockerstack/core';
import type { LockerStackServerConfig } from './config.js';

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

  const accessToken = session.accessToken as string;
  const user = await config.adapter.getUser(accessToken);
  const documents = await config.adapter.listIssued(accessToken);

  session.user = user;
  session.documents = documents;
  session.state = transition(session.state, { type: 'DOCUMENTS_FETCHED' });
  await config.store.set(session.id, session);

  return { user, documents };
}
