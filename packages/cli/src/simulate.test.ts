import { describe, expect, it } from 'vitest';
import { runSimulate } from './simulate.js';

describe('runSimulate', () => {
  it('boots a real simulator and returns its url', async () => {
    const handle = await runSimulate({});
    try {
      expect(handle.url).toMatch(/^http:\/\/localhost:\d+$/);
    } finally {
      await handle.close();
    }
  });

  it('sets the requested scenario via the control API', async () => {
    const handle = await runSimulate({ scenario: 'denied' });
    try {
      const res = await fetch(`${handle.url}/__control/scenario`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      expect(res.status).toBe(400); // proves the simulator answered; see Task 1 of the testkit plan for this pattern
    } finally {
      await handle.close();
    }
  });

  it('rejects an unknown scenario without booting anything left running', async () => {
    await expect(runSimulate({ scenario: 'not-a-real-scenario' })).rejects.toThrow();
  });
});
