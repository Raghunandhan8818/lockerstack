import { describe, expect, it } from 'vitest';
import { startSimulator } from './start-simulator.js';

describe('startSimulator', () => {
  it('boots on an ephemeral port and responds to a request', async () => {
    const simulator = await startSimulator();
    expect(simulator.url).toMatch(/^http:\/\/localhost:\d+$/);

    const res = await fetch(`${simulator.url}/__control/reset`, { method: 'POST' });
    expect(res.status).toBe(200);

    await simulator.close();
  });

  it('respects an explicit port', async () => {
    const simulator = await startSimulator({ port: 0 });
    expect(simulator.url).toMatch(/^http:\/\/localhost:\d+$/);
    await simulator.close();
  });
});
