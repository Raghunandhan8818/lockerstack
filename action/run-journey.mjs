#!/usr/bin/env node
// Zero-secret CI journey script. Boots nothing itself — it talks to a
// simulator the caller (action.yml) already started. See
// docs/superpowers/specs/2026-12-08-testkit-design.md.
import { createSimulatorAdapter } from '@lockerstack/adapter-simulator';
import { createLockerStackServer, createMemoryStore } from '@lockerstack/server';
import { runJourney } from '@lockerstack/testkit';

const simulatorUrl = process.env.SIMULATOR_URL ?? 'http://localhost:4000';

const config = {
  adapter: createSimulatorAdapter({ baseUrl: simulatorUrl }),
  store: createMemoryStore(),
  clientId: 'ci-client',
  redirectUri: 'https://ci.example.com/callback',
  sessionTtlSeconds: 600,
  successRedirect: () => '/done',
  errorRedirect: () => '/error',
};

const server = createLockerStackServer(config);

const result = await runJourney(config, server, {
  purpose: 'CI zero-secret journey',
  serviceName: 'LockerStack CI',
});

console.log('journey result:', result);

if (result.outcome !== 'ready') {
  console.error(`journey did not reach DOCUMENTS_READY (outcome: ${result.outcome})`);
  process.exit(1);
}

console.log('journey reached DOCUMENTS_READY');
