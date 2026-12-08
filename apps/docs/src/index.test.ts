import { describe, expect, it } from 'vitest';
import { createApp, startDocs } from './index.js';

describe('index', () => {
  it('re-exports createApp and startDocs', () => {
    expect(typeof createApp).toBe('function');
    expect(typeof startDocs).toBe('function');
  });
});
