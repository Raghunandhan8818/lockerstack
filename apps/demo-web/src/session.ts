export interface PendingSession {
  codeVerifier: string;
  state: string;
  redirectUri: string;
}

export interface DemoStore {
  pending?: PendingSession;
}

export function createDemoStore(): DemoStore {
  return {};
}
