import { serve } from '@hono/node-server';
import { createApp } from './server.js';

export interface StartDocsOptions {
  port?: number;
}

export interface DocsHandle {
  url: string;
  close(): Promise<void>;
}

export function startDocs(options: StartDocsOptions = {}): Promise<DocsHandle> {
  const app = createApp();

  return new Promise((resolve) => {
    const server = serve({ fetch: app.fetch, port: options.port ?? 0 }, (info) => {
      resolve({
        url: `http://localhost:${info.port}`,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}
