import { describe, expect, it } from 'vitest';
import { startDemo } from './start-demo.js';

function randomPort(): number {
  return 20000 + Math.floor(Math.random() * 10000);
}

describe('startDemo', () => {
  it('boots on the configured port and serves the home page', async () => {
    const port = randomPort();
    const demo = await startDemo({ port });

    expect(demo.url).toBe(`http://localhost:${port}`);
    const res = await fetch(`${demo.url}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('SIMULATED');

    await demo.close();
  });

  it('completes a full click-through journey over real sockets', async () => {
    const port = randomPort();
    const demo = await startDemo({ port });

    const startRes = await fetch(`${demo.url}/start?scenario=success`, { redirect: 'manual' });
    expect(startRes.status).toBe(302);
    const authorizeLocation = startRes.headers.get('location')!;

    const authorizeRes = await fetch(authorizeLocation, { redirect: 'manual' });
    expect(authorizeRes.status).toBe(302);
    const callbackLocation = authorizeRes.headers.get('location')!;
    expect(callbackLocation.startsWith(demo.url)).toBe(true);

    const callbackRes = await fetch(callbackLocation);
    expect(callbackRes.status).toBe(200);
    const body = await callbackRes.text();
    expect(body).toContain('Simulated User');
    expect(body).toContain('PANCR');

    await demo.close();
  });

  it('rejects instead of hanging when the port is already in use', async () => {
    const port = randomPort();
    const first = await startDemo({ port });

    await expect(startDemo({ port })).rejects.toThrow();

    await first.close();
  });
});
