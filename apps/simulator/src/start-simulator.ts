import { serve } from '@hono/node-server';
import { createApp } from './server.js';
import { createStore } from './store.js';

export interface StartSimulatorOptions {
  port?: number;
}

export interface SimulatorHandle {
  url: string;
  close(): Promise<void>;
}

export function startSimulator(options: StartSimulatorOptions = {}): Promise<SimulatorHandle> {
  const store = createStore();
  const app = createApp(store);

  return new Promise((resolve) => {
    const server = serve({ fetch: app.fetch, port: options.port ?? 0 }, (info) => {
      resolve({
        url: `http://localhost:${info.port}`,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}
