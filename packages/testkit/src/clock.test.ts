import { describe, expect, it } from 'vitest';
import { createFakeClock } from './clock.js';

describe('createFakeClock', () => {
  it('returns the initial time from now()', () => {
    const clock = createFakeClock(1_000_000);
    expect(clock.now().getTime()).toBe(1_000_000);
  });

  it('defaults to epoch 0 when no initial time is given', () => {
    const clock = createFakeClock();
    expect(clock.now().getTime()).toBe(0);
  });

  it('advanceBySeconds moves now() forward without any real delay', () => {
    const clock = createFakeClock(1_000_000);
    clock.advanceBySeconds(30);
    expect(clock.now().getTime()).toBe(1_030_000);
  });
});
