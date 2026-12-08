import type { DigiLockerUser, IssuedDocument } from '@lockerstack/core';
import type { Context } from 'hono';
import type { LockerStackServerConfig } from './config.js';
import { type CreateSessionInput, createSession } from './create-session.js';
import { fetchDocuments } from './fetch-documents.js';
import { handleCallback } from './handle-callback.js';

export interface LockerStackServer {
  createSession(input: CreateSessionInput): Promise<{ id: string; authorizeUrl: string }>;
  handleCallback(c: Context): Promise<Response>;
  fetchDocuments(sessionId: string): Promise<{ user: DigiLockerUser; documents: IssuedDocument[] }>;
}

export function createLockerStackServer(config: LockerStackServerConfig): LockerStackServer {
  return {
    createSession(input: CreateSessionInput) {
      return createSession(config, input);
    },
    handleCallback(c: Context) {
      return handleCallback(config, c);
    },
    fetchDocuments(sessionId: string) {
      return fetchDocuments(config, sessionId);
    },
  };
}
