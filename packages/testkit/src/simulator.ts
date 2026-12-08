import type { SimulatorScenario } from 'simulator';
import { startSimulator } from 'simulator';

export interface ScenarioSimulatorHandle {
  url: string;
  scenario: SimulatorScenario;
  close(): Promise<void>;
}

async function postScenario(baseUrl: string, scenario: SimulatorScenario): Promise<void> {
  const res = await fetch(`${baseUrl}/__control/scenario`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ scenario }),
  });
  if (!res.ok) {
    throw new Error(`failed to set simulator scenario to '${scenario}': HTTP ${res.status}`);
  }
}

export async function startScenarioSimulator(
  scenario: SimulatorScenario,
  options: { port?: number } = {},
): Promise<ScenarioSimulatorHandle> {
  const simulator = await startSimulator(options.port !== undefined ? { port: options.port } : {});
  const resetRes = await fetch(`${simulator.url}/__control/reset`, { method: 'POST' });
  if (!resetRes.ok) {
    throw new Error(`failed to reset simulator: HTTP ${resetRes.status}`);
  }
  await postScenario(simulator.url, scenario);

  return {
    url: simulator.url,
    scenario,
    close: simulator.close,
  };
}

export async function setScenario(
  handle: ScenarioSimulatorHandle,
  scenario: SimulatorScenario,
): Promise<void> {
  await postScenario(handle.url, scenario);
  handle.scenario = scenario;
}
