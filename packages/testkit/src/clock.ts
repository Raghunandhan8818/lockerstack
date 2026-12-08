import type { Clock } from '@lockerstack/core';

export interface FakeClock extends Clock {
  advanceBySeconds(seconds: number): void;
}

export function createFakeClock(initialMs?: number): FakeClock {
  let currentMs = initialMs ?? 0;

  return {
    now(): Date {
      return new Date(currentMs);
    },
    advanceBySeconds(seconds: number): void {
      currentMs += seconds * 1000;
    },
  };
}
