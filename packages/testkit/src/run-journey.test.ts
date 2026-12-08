import { createSimulatorAdapter } from '@lockerstack/adapter-simulator';
import { ConfigurationError } from '@lockerstack/core';
import type { LockerStackServerConfig } from '@lockerstack/server';
import { createLockerStackServer, createMemoryStore } from '@lockerstack/server';
import { describe, expect, it } from 'vitest';
import { createFakeClock } from './clock.js';
import { runJourney } from './run-journey.js';
import { startScenarioSimulator } from './simulator.js';

function makeConfig(
  simulatorUrl: string,
  overrides: Partial<LockerStackServerConfig> = {},
): LockerStackServerConfig {
  return {
    adapter: createSimulatorAdapter({ baseUrl: simulatorUrl }),
    store: createMemoryStore(),
    clientId: 'client-1',
    redirectUri: 'https://app.example.com/callback',
    sessionTtlSeconds: 600,
    successRedirect: (session) => `/done?sid=${session.id}`,
    errorRedirect: (_session, error) => `/error?code=${error.code}`,
    ...overrides,
  };
}

describe('runJourney', () => {
  it('resolves ready with documents on the success scenario', async () => {
    const sim = await startScenarioSimulator('success');
    try {
      const config = makeConfig(sim.url);
      const server = createLockerStackServer(config);
      const result = await runJourney(config, server, { purpose: 'p', serviceName: 's' });
      expect(result.outcome).toBe('ready');
      expect(result.documents?.length).toBeGreaterThan(0);
    } finally {
      await sim.close();
    }
  });

  it('resolves denied on the denied scenario', async () => {
    const sim = await startScenarioSimulator('denied');
    try {
      const config = makeConfig(sim.url);
      const server = createLockerStackServer(config);
      const result = await runJourney(config, server, { purpose: 'p', serviceName: 's' });
      expect(result.outcome).toBe('denied');
    } finally {
      await sim.close();
    }
  });

  it('resolves cancelled on the cancelled scenario', async () => {
    const sim = await startScenarioSimulator('cancelled');
    try {
      const config = makeConfig(sim.url);
      const server = createLockerStackServer(config);
      const result = await runJourney(config, server, { purpose: 'p', serviceName: 's' });
      expect(result.outcome).toBe('cancelled');
    } finally {
      await sim.close();
    }
  });

  it('resolves failed (not expired) on the token_expired scenario', async () => {
    const sim = await startScenarioSimulator('token_expired');
    try {
      const config = makeConfig(sim.url);
      const server = createLockerStackServer(config);
      const result = await runJourney(config, server, { purpose: 'p', serviceName: 's' });
      expect(result.outcome).toBe('failed');
    } finally {
      await sim.close();
    }
  });

  it('resolves expired when beforeCallback advances a FakeClock past the session TTL', async () => {
    const sim = await startScenarioSimulator('success');
    try {
      const clock = createFakeClock();
      const config = makeConfig(sim.url, { clock, sessionTtlSeconds: 1 });
      const server = createLockerStackServer(config);
      const result = await runJourney(config, server, {
        purpose: 'p',
        serviceName: 's',
        beforeCallback: () => clock.advanceBySeconds(2),
      });
      expect(result.outcome).toBe('expired');
    } finally {
      await sim.close();
    }
  });

  it('resolves ready even when redirectUri uses a path other than /callback', async () => {
    const sim = await startScenarioSimulator('success');
    try {
      const config = makeConfig(sim.url, { redirectUri: 'https://app.example.com/auth/return' });
      const server = createLockerStackServer(config);
      const result = await runJourney(config, server, { purpose: 'p', serviceName: 's' });
      expect(result.outcome).toBe('ready');
    } finally {
      await sim.close();
    }
  });

  it('throws a ConfigurationError (not a generic Error) when the authorize response has no Location header', async () => {
    const sim = await startScenarioSimulator('success');
    try {
      const baseAdapter = createSimulatorAdapter({ baseUrl: sim.url });
      const config = makeConfig(sim.url, {
        adapter: {
          ...baseAdapter,
          // Point at a real endpoint on the simulator that never redirects,
          // to force the "no Location header" branch deterministically.
          buildAuthorizationUrl: () => ({ url: `${sim.url}/__control/scenario` }),
        },
      });
      const server = createLockerStackServer(config);
      await expect(
        runJourney(config, server, { purpose: 'p', serviceName: 's' }),
      ).rejects.toBeInstanceOf(ConfigurationError);
    } finally {
      await sim.close();
    }
  });
});
