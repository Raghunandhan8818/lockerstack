import { describe, expect, it } from 'vitest';
import { setScenario, startScenarioSimulator } from './simulator.js';

describe('startScenarioSimulator', () => {
  it('boots a real simulator already set to the requested scenario', async () => {
    const handle = await startScenarioSimulator('denied');
    try {
      expect(handle.scenario).toBe('denied');
      const res = await fetch(`${handle.url}/__control/scenario`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      // posting an empty body is invalid — this just proves the simulator is live and answering
      expect(res.status).toBe(400);
    } finally {
      await handle.close();
    }
  });
});

describe('setScenario', () => {
  it('switches an already-running simulator to a new scenario', async () => {
    const handle = await startScenarioSimulator('denied');
    try {
      await setScenario(handle, 'success');
      expect(handle.scenario).toBe('success');
    } finally {
      await handle.close();
    }
  });

  it('throws and does not update handle.scenario when the control API rejects the scenario', async () => {
    const handle = await startScenarioSimulator('denied');
    try {
      // biome-ignore lint/suspicious/noExplicitAny: deliberately passing an invalid scenario to prove the rejection path
      await expect(setScenario(handle, 'not-a-real-scenario' as any)).rejects.toThrow();
      expect(handle.scenario).toBe('denied');
    } finally {
      await handle.close();
    }
  });
});
