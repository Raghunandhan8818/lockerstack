import { describe, expect, it, vi } from 'vitest';
import { runDoctor } from './doctor.js';

describe('runDoctor', () => {
  it('fails every check when no env vars are set, without throwing', async () => {
    const results = await runDoctor({});
    expect(results.every((r) => !r.pass)).toBe(true);
    expect(results.some((r) => r.name === 'redirect URI')).toBe(true);
  });

  it('passes the redirect URI check for a well-formed absolute http(s) URL', async () => {
    const results = await runDoctor({
      LOCKERSTACK_REDIRECT_URI: 'https://app.example.com/callback',
    });
    expect(results.find((r) => r.name === 'redirect URI')?.pass).toBe(true);
  });

  it('fails the redirect URI check for a malformed value', async () => {
    const results = await runDoctor({ LOCKERSTACK_REDIRECT_URI: 'not-a-url' });
    expect(results.find((r) => r.name === 'redirect URI')?.pass).toBe(false);
  });

  it('passes the base URL reachability check on any HTTP response, even a 404', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    const results = await runDoctor(
      { LOCKERSTACK_BASE_URL: 'http://localhost:1' },
      fetchMock as unknown as typeof fetch,
    );
    expect(results.find((r) => r.name === 'base URL reachable')?.pass).toBe(true);
  });

  it('fails the base URL reachability check when fetch rejects', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('refused'));
    const results = await runDoctor(
      { LOCKERSTACK_BASE_URL: 'http://localhost:1' },
      fetchMock as unknown as typeof fetch,
    );
    expect(results.find((r) => r.name === 'base URL reachable')?.pass).toBe(false);
  });

  it('passes the client credentials check when both are set', async () => {
    const results = await runDoctor({
      LOCKERSTACK_CLIENT_ID: 'c',
      LOCKERSTACK_CLIENT_SECRET: 's',
    });
    expect(results.find((r) => r.name === 'client credentials')?.pass).toBe(true);
  });
});
