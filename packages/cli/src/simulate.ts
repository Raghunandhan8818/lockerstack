import { startSimulator } from 'simulator';

// simulator's SimulatorScenario union isn't enumerable at runtime; this
// literal list must match apps/simulator/src/store.ts's SimulatorScenario.
const VALID_SCENARIOS = ['success', 'denied', 'cancelled', 'token_expired'];

export interface RunSimulateOptions {
  scenario?: string;
  port?: number;
}

export interface SimulateHandle {
  url: string;
  close(): Promise<void>;
}

export async function runSimulate(options: RunSimulateOptions): Promise<SimulateHandle> {
  if (options.scenario !== undefined && !VALID_SCENARIOS.includes(options.scenario)) {
    throw new Error(
      `unknown scenario "${options.scenario}" — expected one of: ${VALID_SCENARIOS.join(', ')}`,
    );
  }

  const handle = await startSimulator(options.port !== undefined ? { port: options.port } : {});

  if (options.scenario !== undefined) {
    await fetch(`${handle.url}/__control/scenario`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scenario: options.scenario }),
    });
  }

  return { url: handle.url, close: handle.close };
}
