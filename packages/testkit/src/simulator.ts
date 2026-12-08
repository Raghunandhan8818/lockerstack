import type { SimulatorScenario } from 'simulator';
import { startSimulator } from 'simulator';

export interface ScenarioSimulatorHandle {
  url: string;
  scenario: SimulatorScenario;
  close(): Promise<void>;
}

async function postScenario(baseUrl: string, scenario: SimulatorScenario): Promise<void> {
  await fetch(`${baseUrl}/__control/scenario`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ scenario }),
  });
}

export async function startScenarioSimulator(
  scenario: SimulatorScenario,
  options: { port?: number } = {},
): Promise<ScenarioSimulatorHandle> {
  const simulator = await startSimulator(options.port !== undefined ? { port: options.port } : {});
  await fetch(`${simulator.url}/__control/reset`, { method: 'POST' });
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
