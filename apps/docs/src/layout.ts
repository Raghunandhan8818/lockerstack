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
    max-width: 720px;
    margin: 0 auto;
    padding: 2.5rem 1.5rem 4rem;
  }
  .masthead {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding-bottom: 1rem;
    border-bottom: 1px solid var(--rule);
    margin-bottom: 1rem;
  }
  .wordmark {
    font-family: ui-monospace, "SF Mono", "Cascadia Code", "Roboto Mono", monospace;
    font-size: 0.95rem;
    font-weight: 600;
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
  nav {
    display: flex;
    gap: 1rem;
    font-size: 0.85rem;
    margin-bottom: 1.75rem;
    padding-bottom: 1rem;
    border-bottom: 1px solid var(--rule);
  }
  nav a { color: var(--stamp); text-decoration: none; }
  h1 {
    font-family: Georgia, "Iowan Old Style", "Palatino Linotype", serif;
    font-size: 1.6rem;
    font-weight: 500;
    line-height: 1.3;
  }
  h2 { font-size: 1.15rem; font-weight: 600; margin-top: 2rem; }
  h3 { font-size: 1rem; font-weight: 600; }
  p { max-width: 42rem; }
  table {
    border-collapse: collapse;
    width: 100%;
    font-size: 0.9rem;
    margin: 1.25rem 0;
  }
  th, td {
    border: 1px solid var(--rule);
    padding: 0.5rem 0.65rem;
    text-align: left;
    vertical-align: top;
  }
  th { background: #fbf9f3; }
  code {
    font-family: ui-monospace, "SF Mono", "Cascadia Code", "Roboto Mono", monospace;
    background: #fbf9f3;
    padding: 0.1rem 0.3rem;
    border-radius: 2px;
    font-size: 0.85em;
  }
  pre {
    background: #fbf9f3;
    border-left: 2px solid var(--stamp);
    padding: 0.85rem 1rem;
    overflow-x: auto;
  }
  pre code { background: none; padding: 0; }
  a { color: var(--stamp); }
  footer {
    margin-top: 2.5rem;
    padding-top: 1.25rem;
    border-top: 1px solid var(--rule);
    font-size: 0.78rem;
    color: var(--ink-soft);
  }
`;

export function renderLayout(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <style>${STYLE}</style>
  </head>
  <body>
    <main>
      <div class="masthead">
        <span class="wordmark"><a href="/">LockerStack Docs</a></span>
        <span class="badge">UNOFFICIAL</span>
      </div>
      <nav>
        <a href="/">Overview</a>
        <a href="/docs/design">Design doc</a>
        <a href="/docs/open-questions">Open questions</a>
        <a href="http://localhost:3939">Live demo &rarr;</a>
      </nav>
      ${bodyHtml}
      <footer>
        Independent, open-source project. Not affiliated with, endorsed by,
        or connected to DigiLocker, NeGD, MeitY or the Government of India.
      </footer>
    </main>
  </body>
</html>`;
}
