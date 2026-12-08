import { readFile } from 'node:fs/promises';
import { Hono } from 'hono';
import { marked } from 'marked';
import { renderLayout } from './layout.js';

const PACKAGE_ROWS: Array<[string, string, string]> = [
  ['@lockerstack/core', '✅ built', 'Types, state machine, error taxonomy, PKCE/state utilities'],
  ['@lockerstack/adapter-mock', '✅ built', 'In-process DigiLockerAdapter for fast unit tests'],
  ['simulator', '✅ built', 'Local DigiLocker-compatible HTTP server (SIMULATED)'],
  [
    '@lockerstack/adapter-simulator',
    '✅ built',
    'HTTP-client adapter talking to a running simulator',
  ],
  ['demo-web', '✅ built', 'Clickable smoke-test demo running fully against the simulator'],
  ['@lockerstack/server', '✅ built', 'Session + callback + document-fetch SDK (Hono-coupled)'],
  [
    '@lockerstack/adapter-direct',
    '✅ built (unverified)',
    'Talks to the real, live DigiLocker service',
  ],
  ['@lockerstack/testkit', '✅ built', 'Scenario helpers, runJourney, Vitest matchers, CI Action'],
  ['@lockerstack/react', '✅ built', 'useDigiLocker() hook for web (redirect mode only)'],
  ['lockerstack (CLI)', '✅ built', 'doctor, simulate, init'],
  ['@lockerstack/store-*', 'planned', 'Pluggable session/token store beyond memory: Redis, SQL'],
  ['@lockerstack/react-native', 'planned', 'Same hook API for React Native'],
];

function renderLandingPage(): string {
  const rows = PACKAGE_ROWS.map(
    ([name, status, responsibility]) =>
      `<tr><td><code>${name}</code></td><td>${status}</td><td>${responsibility}</td></tr>`,
  ).join('\n        ');
  const body = `
      <h1>An open-source requester SDK and simulator for DigiLocker</h1>
      <p>
        This site collects the project's own design decisions and spec
        notes. For a live, clickable walkthrough of the consent flow, see
        the <a href="http://localhost:3939">demo</a>.
      </p>
      <h2>Packages</h2>
      <table>
        <thead><tr><th>Package</th><th>Status</th><th>Responsibility</th></tr></thead>
        <tbody>
        ${rows}
        </tbody>
      </table>`;
  return renderLayout('LockerStack Docs', body);
}

async function renderMarkdownPage(title: string, relativePath: string): Promise<string> {
  try {
    const raw = await readFile(new URL(relativePath, import.meta.url), 'utf8');
    const html = await marked.parse(raw);
    return renderLayout(title, html);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return renderLayout(
      `${title} — error`,
      `<h1>Could not load this document</h1><p><code>${message}</code></p>`,
    );
  }
}

export function createApp(): Hono {
  const app = new Hono();

  app.get('/', (c) => c.html(renderLandingPage()));

  app.get('/docs/design', async (c) =>
    c.html(await renderMarkdownPage('Design doc', '../../../docs/design.md')),
  );

  app.get('/docs/open-questions', async (c) =>
    c.html(await renderMarkdownPage('Open questions', '../../../docs/open-questions.md')),
  );

  return app;
}
