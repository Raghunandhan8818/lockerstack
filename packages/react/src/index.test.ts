import { describe, expect, it } from 'vitest';
import { useDigiLocker } from './index.js';

describe('index', () => {
  it('re-exports useDigiLocker', () => {
    expect(typeof useDigiLocker).toBe('function');
  });
});
