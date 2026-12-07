import type {
  DigiLockerUser,
  DocType,
  IssuedDocument,
  Issuer,
  SearchParam,
  TokenSet,
  VerifiedFile,
} from '@lockerstack/core';

export type MockScenario =
  | 'success'
  | 'token_invalid'
  | 'insufficient_scope'
  | 'consent_expired'
  | 'hmac_mismatch'
  | 'pull_pending'
  | 'upstream_unavailable';

export interface MockAdapterConfig {
  scenario?: MockScenario;
  user?: DigiLockerUser;
  tokenSet?: TokenSet;
  issuedDocuments?: IssuedDocument[];
  files?: Record<string, VerifiedFile>;
  certificates?: Record<string, VerifiedFile>;
  eAadhaarXml?: VerifiedFile;
  issuers?: Issuer[];
  docTypes?: Record<string, DocType[]>;
  searchParams?: Record<string, SearchParam[]>;
  pullResults?: Record<string, { uri: string }>;
}

export const DEFAULT_SCENARIO: MockScenario = 'success';

export const DEFAULT_USER: DigiLockerUser = {
  digilockerid: 'mock-dl-1',
  name: 'Mock User',
  dob: '01011990',
};

export const DEFAULT_TOKEN_SET: TokenSet = {
  accessToken: 'mock-access-token',
  expiresIn: 3600,
  tokenType: 'Bearer',
};
