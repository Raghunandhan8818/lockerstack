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

  it('GET /docs/design renders the real design doc content', async () => {
    const res = await createApp().request('/docs/design');
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('LockerStack');
  });

  it('GET /docs/open-questions renders the real open-questions content', async () => {
    const res = await createApp().request('/docs/open-questions');
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('Open Questions');
  });

  it('returns 404 for an unknown route', async () => {
    const res = await createApp().request('/nope');
    expect(res.status).toBe(404);
  });
});
