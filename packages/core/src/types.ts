export interface VerifiedFile {
  data: Uint8Array;
  mimeType: string;
  hmac: string;
}

export interface DigiLockerUser {
  digilockerid: string;
  name: string;
  dob: string; // DDMMYYYY, per §7.2
  gender?: string;
  eaadhaar?: string;
  referenceKey?: string;
  mobile?: string;
  picture?: string;
  email?: string;
}

export interface IssuedDocument {
  name: string;
  uri: string;
  doctype: string;
  issuerid: string;
  issuer: string;
  mime: string;
}

export interface Issuer {
  id: string;
  name: string;
}

export interface DocType {
  code: string;
  name: string;
}

export interface SearchParam {
  id: string;
  label: string;
  type: string;
}

export interface TokenSet {
  accessToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
  scope?: string;
  idToken?: string;
  refreshToken?: string;
  consentValidTill?: number;
  mobile?: string;
  purpose?: string;
}

export interface AuthorizeInput {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  purpose: string;
  serviceName: string;
  scope?: string;
  acr?: 'pan' | 'aadhaar' | 'driving_licence';
  reqDoctype?: string[];
  consentValidTill?: number;
  prompt?: 'login' | 'login_mobile';
  loginHint?: string;
  dlFlow?: 'signup';
}

export interface ExchangeInput {
  code: string;
  state: string;
  codeVerifier: string;
  redirectUri: string;
}

export interface PullInput {
  issuerId: string;
  docType: string;
  params: Record<string, string>;
  consent: 'Y';
}

export type NormalizedDocumentKind = 'pan' | 'driving_licence' | 'aadhaar_xml' | 'other';

export interface NormalizedDocument {
  kind: NormalizedDocumentKind;
  uri: string;
  issuer: string;
  docType: string;
  fields: Record<string, string>;
  files: { pdf?: VerifiedFile; xml?: VerifiedFile };
  raw: unknown;
}
