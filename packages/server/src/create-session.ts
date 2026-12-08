import {
  generateCodeChallenge,
  generateCodeVerifier,
  generateState,
  systemClock,
  transition,
} from '@lockerstack/core';
import type { LockerStackServerConfig } from './config.js';
import type { StoredSession } from './store.js';

export interface CreateSessionInput {
  purpose: string;
  serviceName: string;
}

export async function createSession(
  config: LockerStackServerConfig,
  input: CreateSessionInput,
): Promise<{ id: string; authorizeUrl: string }> {
  const id = generateState();
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = generateCodeChallenge(codeVerifier);

  const { url } = config.adapter.buildAuthorizationUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    state: id,
    codeChallenge,
    purpose: input.purpose,
    serviceName: input.serviceName,
  });

  const session: StoredSession = {
    id,
    state: transition('CREATED', { type: 'AUTHORIZE' }),
    purpose: input.purpose,
    serviceName: input.serviceName,
    redirectUri: config.redirectUri,
    codeVerifier,
    createdAt: (config.clock ?? systemClock).now().getTime(),
  };

  await config.store.set(id, session);

  return { id, authorizeUrl: url };
}
