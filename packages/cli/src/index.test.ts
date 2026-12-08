import { describe, expect, it } from 'vitest';
import { runDoctor, runSimulate } from './index.js';

describe('index', () => {
  it('re-exports runDoctor and runSimulate', () => {
    expect(typeof runDoctor).toBe('function');
    expect(typeof runSimulate).toBe('function');
  });
});
