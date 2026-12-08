import { describe, expect, it } from 'vitest';
import { buildAuthorizationUrl } from './index.js';

describe('index', () => {
  it('re-exports buildAuthorizationUrl', () => {
    expect(typeof buildAuthorizationUrl).toBe('function');
  });
});
