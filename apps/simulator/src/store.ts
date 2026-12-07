export type SimulatorScenario = 'success' | 'denied' | 'cancelled' | 'token_expired';

export interface IssuedCode {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
}

export interface SimulatorStore {
  scenario: SimulatorScenario;
  codes: Map<string, IssuedCode>;
  accessTokens: Set<string>;
}

export function createStore(): SimulatorStore {
  return {
    scenario: 'success',
    codes: new Map(),
    accessTokens: new Set(),
  };
}

export function resetStore(store: SimulatorStore): void {
  store.scenario = 'success';
  store.codes.clear();
  store.accessTokens.clear();
}
