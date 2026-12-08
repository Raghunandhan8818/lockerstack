import { describe, expect, it } from 'vitest';
import { createFakeClock } from './index.js';

describe('index', () => {
  it('re-exports createFakeClock', () => {
    expect(typeof createFakeClock).toBe('function');
  });
});
