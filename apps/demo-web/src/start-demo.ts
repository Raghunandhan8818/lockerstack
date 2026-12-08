import { serve } from '@hono/node-server';
import { createSimulatorAdapter } from '@lockerstack/adapter-simulator';
import { type SimulatorHandle, startSimulator } from 'simulator';
import { createApp } from './server.js';
import { createDemoStore } from './session.js';

export interface StartDemoOptions {
  port?: number;
}

export interface DemoHandle {
  url: string;
  close(): Promise<void>;
}

export async function startDemo(options: StartDemoOptions = {}): Promise<DemoHandle> {
  const port = options.port ?? 3939;
  const selfBaseUrl = `http://localhost:${port}`;

  const simulator: SimulatorHandle = await startSimulator();
  const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
  const store = createDemoStore();
  const app = createApp({ adapter, simulatorBaseUrl: simulator.url, selfBaseUrl, store });

  return new Promise((resolve, reject) => {
    const server = serve({ fetch: app.fetch, port }, () => {
      resolve({
        url: selfBaseUrl,
        close: () =>
          new Promise<void>((res) => {
            server.close(() => {
              simulator.close().then(res);
            });
          }),
      });
    });
    server.on('error', (err) => {
      simulator.close().finally(() => reject(err));
    });
  });
}
