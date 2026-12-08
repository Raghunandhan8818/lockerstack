import { describe, expect, it } from 'vitest';
import { matchers } from './matchers.js';
import type { JourneyResult } from './run-journey.js';

function result(overrides: Partial<JourneyResult> = {}): JourneyResult {
  return { outcome: 'ready', sessionId: 's1', ...overrides };
}

describe('matchers.toBeConsented', () => {
  it('passes when outcome is ready', () => {
    expect(matchers.toBeConsented(result({ outcome: 'ready' })).pass).toBe(true);
  });
  it('fails when outcome is not ready', () => {
    expect(matchers.toBeConsented(result({ outcome: 'denied' })).pass).toBe(false);
  });
});

describe('matchers.toHaveDocument', () => {
  it('passes when a document with the given doctype is present', () => {
    const r = result({
      outcome: 'ready',
      documents: [
        {
          name: 'PAN',
          uri: 'u',
          doctype: 'PANCR',
          issuerid: 'i',
          issuer: 'x',
          mime: 'application/pdf',
        },
      ],
    });
    expect(matchers.toHaveDocument(r, 'PANCR').pass).toBe(true);
  });
  it('fails cleanly (no throw) when outcome is not ready and documents is undefined', () => {
    const r = result({ outcome: 'denied' });
    expect(() => matchers.toHaveDocument(r, 'PANCR')).not.toThrow();
    expect(matchers.toHaveDocument(r, 'PANCR').pass).toBe(false);
  });
});

describe('matchers.toBeDenied / toBeCancelled / toBeExpired', () => {
  it('each passes only for its own outcome', () => {
    expect(matchers.toBeDenied(result({ outcome: 'denied' })).pass).toBe(true);
    expect(matchers.toBeDenied(result({ outcome: 'ready' })).pass).toBe(false);
    expect(matchers.toBeCancelled(result({ outcome: 'cancelled' })).pass).toBe(true);
    expect(matchers.toBeExpired(result({ outcome: 'expired' })).pass).toBe(true);
  });
});
