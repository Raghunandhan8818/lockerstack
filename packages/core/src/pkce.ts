import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { ConfigurationError } from './errors.js';

const VERIFIER_CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';

export function generateCodeVerifier(length = 64): string {
  if (length < 43) {
    throw new ConfigurationError(
      `code verifier length must be at least 43 characters, got ${length}`,
    );
  }
  if (length > 128) {
    throw new ConfigurationError(
      `code verifier length must be at most 128 characters, got ${length}`,
    );
  }

  let verifier = '';
  for (let i = 0; i < length; i++) {
    verifier += VERIFIER_CHARSET[randomInt(VERIFIER_CHARSET.length)];
  }
  return verifier;
}

export function generateCodeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function generateState(byteLength = 24): string {
  return randomBytes(byteLength).toString('base64url');
}

export function verifyCodeChallenge(verifier: string, challenge: string): boolean {
  const expected = Buffer.from(generateCodeChallenge(verifier), 'utf8');
  const actual = Buffer.from(challenge, 'utf8');
  if (expected.length !== actual.length) {
    return false;
  }
  return timingSafeEqual(expected, actual);
}
