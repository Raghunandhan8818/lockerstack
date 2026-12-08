import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

export type FakeRouteHandler = (req: IncomingMessage, res: ServerResponse) => void;
export type FakeRoutes = Record<string, FakeRouteHandler>;

export interface FakeDigiLockerServer {
  url: string;
  close(): Promise<void>;
}

/**
 * A minimal fake HTTP server standing in for the real, live DigiLocker
 * service in tests. There is no sandbox URL and no live credentials
 * available to this project (docs/design.md §15/§17), so this is the only
 * way to exercise adapter-direct's request/response handling against
 * shapes that match the documented spec exactly.
 */
export function startFakeDigiLocker(routes: FakeRoutes): Promise<FakeDigiLockerServer> {
  const server = createServer((req, res) => {
    const key = `${req.method} ${req.url}`;
    const handler = routes[key];
    if (!handler) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({ error: 'not_found', error_description: `no fake route for ${key}` }),
      );
      return;
    }
    handler(req, res);
  });

  return new Promise((resolve) => {
    server.listen(0, () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({
        url: `http://localhost:${port}`,
        close: () => new Promise((resolveClose) => server.close(() => resolveClose())),
      });
    });
  });
}
