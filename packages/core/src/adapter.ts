import type {
  AuthorizeInput,
  DigiLockerUser,
  DocType,
  ExchangeInput,
  IssuedDocument,
  Issuer,
  PullInput,
  SearchParam,
  TokenSet,
  VerifiedFile,
} from './types.js';

export interface DigiLockerAdapter {
  buildAuthorizationUrl(input: AuthorizeInput): { url: string };
  exchangeCode(input: ExchangeInput): Promise<TokenSet>;
  refresh?(refreshToken: string): Promise<TokenSet>;
  revoke(token: string, hint?: 'access_token' | 'refresh_token'): Promise<void>;
  getUser(accessToken: string): Promise<DigiLockerUser>;
  listIssued(accessToken: string): Promise<IssuedDocument[]>;
  getFile(accessToken: string, uri: string): Promise<VerifiedFile>;
  getCertificateXml(accessToken: string, uri: string): Promise<VerifiedFile>;
  getEAadhaarXml(accessToken: string): Promise<VerifiedFile>;
  pullDocument(accessToken: string, input: PullInput): Promise<{ uri: string }>;
  meta: {
    issuers(): Promise<Issuer[]>;
    docTypes(orgId: string): Promise<DocType[]>;
    params(orgId: string, docType: string): Promise<SearchParam[]>;
  };
}
