import { describe, expect, it } from 'vitest';
import { createMemoryStore } from './index.js';

describe('index', () => {
  it('re-exports createMemoryStore', () => {
    expect(typeof createMemoryStore).toBe('function');
  });
});
