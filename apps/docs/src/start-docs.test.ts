import { describe, expect, it } from 'vitest';
import { startDocs } from './start-docs.js';

describe('startDocs', () => {
  it('boots on a random port and serves the landing page', async () => {
    const docs = await startDocs();
    try {
      const res = await fetch(`${docs.url}/`);
      expect(res.status).toBe(200);
    } finally {
      await docs.close();
    }
  });

  it('boots on a specific port when given one', async () => {
    const port = 20000 + Math.floor(Math.random() * 10000);
    const docs = await startDocs({ port });
    try {
      expect(docs.url).toBe(`http://localhost:${port}`);
    } finally {
      await docs.close();
    }
  });
});
