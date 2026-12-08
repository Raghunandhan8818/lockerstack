import type { DigiLockerUser, IssuedDocument } from '@lockerstack/core';

export function renderHomePage(): string {
  return `<!doctype html>
<html>
  <head><title>LockerStack Demo</title></head>
  <body>
    <h1>LockerStack Demo</h1>
    <p>
      <strong>SIMULATED</strong> — this demo talks only to a local
      simulator. It is not affiliated with, endorsed by, or connected to
      the real DigiLocker service in any way.
    </p>
    <ul>
      <li><a href="/start?scenario=success">Connect to DigiLocker (Simulated) — Success</a></li>
      <li><a href="/start?scenario=denied">Connect to DigiLocker (Simulated) — Denied</a></li>
      <li><a href="/start?scenario=cancelled">Connect to DigiLocker (Simulated) — Cancelled</a></li>
      <li><a href="/start?scenario=token_expired">Connect to DigiLocker (Simulated) — Token Expired</a></li>
    </ul>
  </body>
</html>`;
}

export function renderResultPage(user: DigiLockerUser, documents: IssuedDocument[]): string {
  const documentItems = documents
    .map((doc) => `<li>${doc.name} (${doc.doctype})</li>`)
    .join('\n      ');
  return `<!doctype html>
<html>
  <head><title>LockerStack Demo — Connected</title></head>
  <body>
    <h1>Connected (SIMULATED)</h1>
    <p>Welcome, ${user.name}.</p>
    <ul>
      ${documentItems}
    </ul>
    <p><a href="/">Back</a></p>
  </body>
</html>`;
}

export function renderErrorPage(error: string, errorDescription?: string): string {
  const descriptionLine = errorDescription ? `<p>${errorDescription}</p>` : '';
  return `<!doctype html>
<html>
  <head><title>LockerStack Demo — Error</title></head>
  <body>
    <h1>Something went wrong (SIMULATED)</h1>
    <p><code>${error}</code></p>
    ${descriptionLine}
    <p><a href="/">Back</a></p>
  </body>
</html>`;
}
