import { describe, expect, it } from 'vitest';
import { type Clock, nowUnixSecondsIST, systemClock } from './clock.js';

describe('systemClock', () => {
  it('returns the current time', () => {
    const before = Date.now();
    const result = systemClock.now().getTime();
    const after = Date.now();
    expect(result).toBeGreaterThanOrEqual(before);
    expect(result).toBeLessThanOrEqual(after);
  });
});

describe('nowUnixSecondsIST', () => {
  it('converts a UTC clock reading to unix seconds (IST offset is +5:30, same instant in time)', () => {
    const fixedClock: Clock = { now: () => new Date('2026-01-01T00:00:00.000Z') };
    expect(nowUnixSecondsIST(fixedClock)).toBe(1767225600);
  });
});
