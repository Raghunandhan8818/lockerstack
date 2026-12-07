import { describe, expect, it } from 'vitest';
import {
  generateCodeChallenge,
  generateCodeVerifier,
  generateState,
  verifyCodeChallenge,
} from './pkce.js';

const VERIFIER_CHARSET = /^[A-Za-z0-9\-._~]+$/;

describe('generateCodeVerifier', () => {
  it('defaults to a 64-character verifier using the unreserved charset', () => {
    const verifier = generateCodeVerifier();
    expect(verifier).toHaveLength(64);
    expect(verifier).toMatch(VERIFIER_CHARSET);
  });

  it('accepts lengths within the spec range of 43-128', () => {
    expect(generateCodeVerifier(43)).toHaveLength(43);
    expect(generateCodeVerifier(128)).toHaveLength(128);
  });

  it('rejects lengths outside 43-128', () => {
    expect(() => generateCodeVerifier(42)).toThrow('43');
    expect(() => generateCodeVerifier(129)).toThrow('128');
  });

  it('produces different verifiers on each call', () => {
    expect(generateCodeVerifier()).not.toBe(generateCodeVerifier());
  });
});

describe('generateCodeChallenge', () => {
  it('matches the RFC 7636 Appendix B.1 test vector', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(generateCodeChallenge(verifier)).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });
});

describe('generateState', () => {
  it('produces a non-empty, URL-safe, unique value per call', () => {
    const a = generateState();
    const b = generateState();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThan(0);
    expect(a).toMatch(/^[A-Za-z0-9\-_]+$/);
  });
});

describe('verifyCodeChallenge', () => {
  it('returns true for a matching verifier/challenge pair', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(verifyCodeChallenge(verifier, 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')).toBe(true);
  });

  it('returns false for a non-matching pair without throwing', () => {
    expect(
      verifyCodeChallenge(
        'wrong-verifier-wrong-verifier-wrong-verifier',
        'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      ),
    ).toBe(false);
  });

  it('returns false for a challenge of different length rather than throwing', () => {
    expect(verifyCodeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk', 'short')).toBe(false);
  });
});
