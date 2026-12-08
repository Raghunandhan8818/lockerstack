import { describe, expect, it } from 'vitest';
import { createApp } from './server.js';

describe('createApp', () => {
  it('GET / returns the landing page with the package table and a link to the design doc', async () => {
    const res = await createApp().request('/');
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('@lockerstack/core');
    expect(body).toContain('/docs/design');
  });

  it('GET /docs/design renders the real design doc content, not just the layout chrome', async () => {
    const res = await createApp().request('/docs/design');
    expect(res.status).toBe(200);
    const body = await res.text();
    // "Requester" only appears in design.md's own body copy, never in the
    // shared layout shell — proves the real file content loaded, not just
    // the "LockerStack Docs" wordmark every page carries regardless.
    expect(body).toContain('Requester');
    expect(body).not.toContain('Could not load');
  });

  it('GET /docs/open-questions renders the real open-questions content, not just the layout chrome', async () => {
    const res = await createApp().request('/docs/open-questions');
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('Resolve before relying on live mode');
    expect(body).not.toContain('Could not load');
  });

  it('returns 404 for an unknown route', async () => {
    const res = await createApp().request('/nope');
    expect(res.status).toBe(404);
  });

  it('returns 500, not 200, when a markdown file fails to load', async () => {
    const app = createApp({ designDocPath: '../../../does-not-exist.md' });
    const res = await app.request('/docs/design');
    expect(res.status).toBe(500);
    const body = await res.text();
    expect(body).not.toContain(process.cwd());
  });
});
