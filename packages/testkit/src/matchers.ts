import type { JourneyResult } from './run-journey.js';

export interface MatcherResult {
  pass: boolean;
  message: () => string;
}

function outcomeIs(result: JourneyResult, outcome: JourneyResult['outcome']): MatcherResult {
  return {
    pass: result.outcome === outcome,
    message: () => `expected outcome '${outcome}', got '${result.outcome}'`,
  };
}

export const matchers = {
  toBeConsented(result: JourneyResult): MatcherResult {
    return outcomeIs(result, 'ready');
  },
  toHaveDocument(result: JourneyResult, doctype: string): MatcherResult {
    const pass =
      result.outcome === 'ready' && (result.documents ?? []).some((d) => d.doctype === doctype);
    return {
      pass,
      message: () =>
        `expected outcome 'ready' with a document of doctype '${doctype}', got outcome '${result.outcome}'`,
    };
  },
  toBeDenied(result: JourneyResult): MatcherResult {
    return outcomeIs(result, 'denied');
  },
  toBeCancelled(result: JourneyResult): MatcherResult {
    return outcomeIs(result, 'cancelled');
  },
  toBeExpired(result: JourneyResult): MatcherResult {
    return outcomeIs(result, 'expired');
  },
};
