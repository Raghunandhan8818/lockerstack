import type { DigiLockerUser, IssuedDocument } from '@lockerstack/core';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STYLE = `
  :root {
    --paper: #f4f0e6;
    --ink: #20242e;
    --ink-soft: #4a4f5c;
    --stamp: #2e4f6b;
    --seal: #9b3a2e;
    --ledger: #3c6e47;
    --rule: #d8cfb8;
  }
  * { box-sizing: border-box; }
  html { color-scheme: light; }
  body {
    margin: 0;
    background: var(--paper);
    color: var(--ink);
    font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    line-height: 1.5;
  }
  main {
    max-width: 640px;
    margin: 0 auto;
    padding: 2.5rem 1.5rem 4rem;
  }
  .masthead {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding-bottom: 1rem;
    border-bottom: 1px solid var(--rule);
    margin-bottom: 1.75rem;
  }
  .wordmark {
    font-family: ui-monospace, "SF Mono", "Cascadia Code", "Roboto Mono", monospace;
    font-size: 0.95rem;
    font-weight: 600;
    letter-spacing: 0.01em;
  }
  .wordmark a { color: var(--ink); text-decoration: none; }
  .badge {
    font-family: ui-monospace, "SF Mono", "Cascadia Code", "Roboto Mono", monospace;
    font-size: 0.7rem;
    color: var(--seal);
    border: 1px solid var(--seal);
    border-radius: 2px;
    padding: 0.15rem 0.45rem;
    white-space: nowrap;
  }
  h1 {
    font-family: Georgia, "Iowan Old Style", "Palatino Linotype", serif;
    font-size: 1.6rem;
    font-weight: 500;
    line-height: 1.3;
    margin: 0 0 0.5rem;
  }
  .lede {
    font-family: Georgia, "Iowan Old Style", "Palatino Linotype", serif;
    font-size: 1.05rem;
    color: var(--ink-soft);
    max-width: 34rem;
    margin: 0 0 1.75rem;
  }
  .panel {
    border: 1px solid var(--rule);
    background: #fbf9f3;
  }
  .panel-tab {
    font-size: 0.8rem;
    font-weight: 600;
    padding: 0.6rem 1rem;
    border-bottom: 1px solid var(--rule);
  }
  .panel-body { padding: 1rem; }
  .scenarios {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 0.9rem;
  }
  .scenario-btn {
    display: inline-block;
    padding: 0.4rem 0.75rem;
    border: 1px solid var(--stamp);
    border-radius: 2px;
    color: var(--stamp);
    text-decoration: none;
    font-size: 0.85rem;
  }
  .scenario-btn:hover { background: var(--stamp); color: var(--paper); }
  .cta {
    display: inline-block;
    padding: 0.6rem 1rem;
    background: var(--stamp);
    color: var(--paper);
    text-decoration: none;
    border-radius: 2px;
    font-size: 0.9rem;
  }
  .cta:hover { opacity: 0.88; }
  section { margin-top: 2.25rem; padding-top: 1.75rem; border-top: 1px solid var(--rule); }
  section h2 {
    font-size: 0.95rem;
    font-weight: 600;
    margin: 0 0 1rem;
  }
  .flow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.85rem;
  }
  .flow-step {
    border: 1px solid var(--rule);
    padding: 0.4rem 0.6rem;
    background: #fbf9f3;
  }
  .flow-arrow { color: var(--ink-soft); }
  .file {
    margin: 1rem 0;
  }
  .file-tab {
    font-family: ui-monospace, "SF Mono", "Cascadia Code", "Roboto Mono", monospace;
    font-size: 0.75rem;
    color: var(--ink-soft);
    margin-bottom: 0.3rem;
  }
  pre {
    margin: 0;
    padding: 0.85rem 1rem;
    background: #fbf9f3;
    border-left: 2px solid var(--stamp);
    overflow-x: auto;
    font-size: 0.8rem;
    line-height: 1.55;
  }
  code {
    font-family: ui-monospace, "SF Mono", "Cascadia Code", "Roboto Mono", monospace;
  }
  .status-line {
    display: inline-block;
    font-size: 0.75rem;
    font-weight: 600;
    padding: 0.2rem 0.5rem;
    border-radius: 2px;
    margin-bottom: 1rem;
  }
  .status-ready { color: var(--ledger); border: 1px solid var(--ledger); }
  .status-error { color: var(--seal); border: 1px solid var(--seal); }
  .doc-list { list-style: none; margin: 0; padding: 0; }
  .doc-list li {
    padding: 0.55rem 0;
    border-bottom: 1px solid var(--rule);
    font-size: 0.9rem;
  }
  .doc-list li:last-child { border-bottom: none; }
  .doc-type {
    font-family: ui-monospace, "SF Mono", "Cascadia Code", "Roboto Mono", monospace;
    color: var(--ink-soft);
    font-size: 0.8rem;
  }
  footer {
    margin-top: 2.5rem;
    padding-top: 1.25rem;
    border-top: 1px solid var(--rule);
    font-size: 0.78rem;
    color: var(--ink-soft);
  }
  a.plain { color: var(--stamp); }
`;

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <style>${STYLE}</style>
  </head>
  <body>
    <main>
      <div class="masthead">
        <span class="wordmark"><a href="/">LockerStack</a></span>
        <span class="badge">SIMULATED</span>
      </div>
      ${body}
      <footer>
        Independent, open-source project. Not affiliated with, endorsed by,
        or connected to DigiLocker, NeGD, MeitY or the Government of India.
        This page talks only to a local simulator.
      </footer>
    </main>
  </body>
</html>`;
}

export function renderHomePage(): string {
  const body = `
      <h1>A requester SDK and simulator for DigiLocker</h1>
      <p class="lede">
        Build and test DigiLocker consent flows against a local simulator —
        no real user data, no live credentials required.
      </p>

      <div class="panel">
        <div class="panel-tab">Try a journey</div>
        <div class="panel-body">
          <div class="scenarios">
            <a class="scenario-btn" href="/start?scenario=success">Success</a>
            <a class="scenario-btn" href="/start?scenario=denied">Denied</a>
            <a class="scenario-btn" href="/start?scenario=cancelled">Cancelled</a>
            <a class="scenario-btn" href="/start?scenario=token_expired">Token Expired</a>
          </div>
          <a class="cta" href="/start?scenario=success">Connect to DigiLocker (Simulated)</a>
        </div>
      </div>

      <section>
        <h2>How it works</h2>
        <div class="flow">
          <span class="flow-step">Your app</span>
          <span class="flow-arrow">&rarr;</span>
          <span class="flow-step">@lockerstack/server</span>
          <span class="flow-arrow">&rarr;</span>
          <span class="flow-step">adapter</span>
          <span class="flow-arrow">&rarr;</span>
          <span class="flow-step">simulator</span>
        </div>
      </section>

      <section>
        <h2>Usage</h2>
        <div class="file">
          <div class="file-tab">server.ts</div>
          <pre><code>const dl = createLockerStackServer({
  adapter: createSimulatorAdapter({ baseUrl: simulatorUrl }),
  store: createMemoryStore(),
  clientId, redirectUri, sessionTtlSeconds: 600,
  successRedirect: (session) =&gt; \`/?sid=\${session.id}\`,
  errorRedirect: (_s, error) =&gt; \`/?error=\${error.code}\`,
});

app.post('/dl/session', (c) =&gt; c.json(await dl.createSession(input)));
app.get('/callback', (c) =&gt; dl.handleCallback(c));</code></pre>
        </div>
        <div class="file">
          <div class="file-tab">App.tsx</div>
          <pre><code>const { start, status, documents } = useDigiLocker({
  sessionEndpoint: '/dl/session',
  purpose: 'Account verification',
  serviceName: 'Acme',
});</code></pre>
        </div>
      </section>`;
  return layout('LockerStack Demo', body);
}

export function renderResultPage(user: DigiLockerUser, documents: IssuedDocument[]): string {
  const documentItems = documents
    .map(
      (doc) =>
        `<li>${escapeHtml(doc.name)} <span class="doc-type">${escapeHtml(doc.doctype)}</span></li>`,
    )
    .join('\n        ');
  const body = `
      <span class="status-line status-ready">READY</span>
      <h1>Connected</h1>
      <p class="lede">Welcome, ${escapeHtml(user.name)}. The session reached DOCUMENTS_READY.</p>
      <div class="panel">
        <div class="panel-tab">Issued documents</div>
        <div class="panel-body">
          <ul class="doc-list">
        ${documentItems}
          </ul>
        </div>
      </div>
      <p style="margin-top: 1.5rem;"><a class="plain" href="/">&larr; Back</a></p>`;
  return layout('LockerStack Demo — Connected', body);
}

export function renderErrorPage(error: string, errorDescription?: string): string {
  const descriptionLine = errorDescription
    ? `<p class="lede">${escapeHtml(errorDescription)}</p>`
    : '';
  const body = `
      <span class="status-line status-error"><code>${escapeHtml(error)}</code></span>
      <h1>The session didn't reach DOCUMENTS_READY</h1>
      ${descriptionLine}
      <p style="margin-top: 1.5rem;"><a class="plain" href="/">&larr; Back</a></p>`;
  return layout('LockerStack Demo — Error', body);
}
