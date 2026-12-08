import type { IssuedDocument } from '@lockerstack/core';
import type { LockerStackServer, LockerStackServerConfig } from '@lockerstack/server';
import { Hono } from 'hono';

export interface JourneyResult {
  outcome: 'ready' | 'denied' | 'cancelled' | 'expired' | 'failed';
  sessionId: string;
  documents?: IssuedDocument[];
}

export interface RunJourneyInput {
  purpose: string;
  serviceName: string;
  beforeCallback?: () => void | Promise<void>;
}

export async function runJourney(
  config: LockerStackServerConfig,
  server: LockerStackServer,
  input: RunJourneyInput,
): Promise<JourneyResult> {
  const { id, authorizeUrl } = await server.createSession({
    purpose: input.purpose,
    serviceName: input.serviceName,
  });

  if (input.beforeCallback) {
    await input.beforeCallback();
  }

  const authorizeRes = await fetch(authorizeUrl, { redirect: 'manual' });
  const location = authorizeRes.headers.get('location');
  if (!location) {
    throw new Error(`runJourney: authorize response had no Location header (${authorizeUrl})`);
  }

  const app = new Hono();
  app.get('/callback', (c) => server.handleCallback(c));
  await app.request(location);

  const session = await config.store.get(id);
  if (!session) {
    throw new Error(`runJourney: no session found for id ${id} after callback`);
  }

  if (session.state === 'TOKEN_EXCHANGED') {
    try {
      const { documents } = await server.fetchDocuments(id);
      return { outcome: 'ready', sessionId: id, documents };
    } catch {
      return { outcome: 'failed', sessionId: id };
    }
  }

  switch (session.state) {
    case 'DENIED':
      return { outcome: 'denied', sessionId: id };
    case 'CANCELLED':
      return { outcome: 'cancelled', sessionId: id };
    case 'EXPIRED':
      return { outcome: 'expired', sessionId: id };
    case 'FAILED':
      return { outcome: 'failed', sessionId: id };
    default:
      throw new Error(`runJourney: unhandled session state after callback: ${session.state}`);
  }
}
