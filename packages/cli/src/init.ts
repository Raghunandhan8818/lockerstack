import { access, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export interface InitOptions {
  dir: string;
  force?: boolean;
}

const PACKAGE_JSON = `{
  "name": "lockerstack-demo",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "start": "node --experimental-strip-types --env-file-if-exists=.env server.ts"
  },
  "dependencies": {
    "@hono/node-server": "^2.1.11",
    "@lockerstack/adapter-simulator": "^0.1.0",
    "@lockerstack/core": "^0.1.0",
    "@lockerstack/server": "^0.1.0",
    "hono": "^4.13.23"
  }
}
`;

const SERVER_TS = `import { createSimulatorAdapter } from '@lockerstack/adapter-simulator';
import { createLockerStackServer, createMemoryStore } from '@lockerstack/server';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { readFile } from 'node:fs/promises';

const simulatorUrl = process.env.SIMULATOR_URL ?? 'http://localhost:4000';

const config = {
  adapter: createSimulatorAdapter({ baseUrl: simulatorUrl }),
  store: createMemoryStore(),
  clientId: 'demo-client',
  redirectUri: 'http://localhost:3000/callback',
  sessionTtlSeconds: 600,
  successRedirect: (session) => \`/?sid=\${session.id}\`,
  errorRedirect: (_session, error) => \`/?error=\${error.code}\`,
};

const server = createLockerStackServer(config);
const app = new Hono();

app.get('/', async (c) => c.html(await readFile(new URL('./index.html', import.meta.url), 'utf8')));

app.post('/dl/session', async (c) => {
  const body = await c.req.json();
  const session = await server.createSession(body);
  return c.json(session);
});

app.get('/callback', (c) => server.handleCallback(c));

app.get('/dl/session/:id/documents', async (c) => {
  const result = await server.fetchDocuments(c.req.param('id'));
  return c.json(result);
});

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: err instanceof Error ? err.message : 'unknown error' }, 500);
});

serve({ fetch: app.fetch, port: 3000 }, (info) => {
  console.log(\`LockerStack demo (SIMULATED) listening at http://localhost:\${info.port}\`);
});
`;

const INDEX_HTML = `<!doctype html>
<html>
  <head><title>LockerStack Demo</title></head>
  <body>
    <h1>LockerStack Demo (SIMULATED)</h1>
    <button id="start">Connect to DigiLocker (Simulated)</button>
    <div id="result"></div>
    <script>
      const result = document.getElementById('result');

      document.getElementById('start').addEventListener('click', async () => {
        try {
          const res = await fetch('/dl/session', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ purpose: 'Account verification', serviceName: 'Demo' }),
          });
          if (!res.ok) {
            result.textContent = 'Failed to start session: HTTP ' + res.status;
            return;
          }
          const { authorizeUrl } = await res.json();
          window.location.href = authorizeUrl;
        } catch (err) {
          result.textContent = 'Failed to start session: ' + err;
        }
      });

      const params = new URLSearchParams(window.location.search);
      const sid = params.get('sid');
      const error = params.get('error');
      if (sid) {
        fetch(\`/dl/session/\${sid}/documents\`)
          .then((r) => {
            if (!r.ok) {
              throw new Error('HTTP ' + r.status);
            }
            return r.json();
          })
          .then((body) => {
            result.textContent = 'Documents: ' + JSON.stringify(body.documents);
          })
          .catch((err) => {
            result.textContent = 'Failed to fetch documents: ' + err;
          });
      } else if (error) {
        result.textContent = 'Error: ' + error;
      }
    </script>
  </body>
</html>
`;

const ENV_EXAMPLE = `SIMULATOR_URL=http://localhost:4000
`;

const DEMO_README = `# LockerStack Demo

1. Start a LockerStack simulator separately (inside the LockerStack
   monorepo: \`node apps/simulator/bin/simulator.js\`, or via
   \`lockerstack simulate\` once that's available outside the monorepo).
2. Copy \`.env.example\` to \`.env\`, pointing \`SIMULATOR_URL\` at it.
3. \`npm install && npm start\`, then open http://localhost:3000.
   Note: the \`@lockerstack/*\` packages are not yet published to npm —
   this step only works from inside the LockerStack monorepo today
   (run it from a workspace that links them locally).
`;

function scaffold(): Record<string, string> {
  return {
    'package.json': PACKAGE_JSON,
    'server.ts': SERVER_TS,
    'index.html': INDEX_HTML,
    '.env.example': ENV_EXAMPLE,
    'README.md': DEMO_README,
  };
}

export async function runInit(options: InitOptions): Promise<{ filesWritten: string[] }> {
  const files = scaffold();
  const entries = Object.entries(files).map(([relativePath, content]) => ({
    absolutePath: join(options.dir, relativePath),
    content,
  }));

  if (!options.force) {
    for (const entry of entries) {
      try {
        await access(entry.absolutePath);
        throw new Error(`refusing to overwrite existing file: ${entry.absolutePath} (use --force)`);
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('refusing to overwrite')) {
          throw err;
        }
        // access() rejecting means the file doesn't exist — fine, continue.
      }
    }
  }

  const filesWritten: string[] = [];
  for (const entry of entries) {
    await mkdir(dirname(entry.absolutePath), { recursive: true });
    await writeFile(entry.absolutePath, entry.content, 'utf8');
    filesWritten.push(entry.absolutePath);
  }

  return { filesWritten };
}
