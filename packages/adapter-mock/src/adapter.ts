import type {
  AuthorizeInput,
  DigiLockerAdapter,
  DigiLockerUser,
  DocType,
  ExchangeInput,
  IssuedDocument,
  Issuer,
  PullInput,
  SearchParam,
  TokenSet,
  VerifiedFile,
} from '@lockerstack/core';
import {
  ConsentExpired,
  DocumentNotFound,
  HmacMismatch,
  InsufficientScope,
  PullPending,
  TokenInvalid,
  UpstreamUnavailable,
} from '@lockerstack/core';
import {
  DEFAULT_SCENARIO,
  DEFAULT_TOKEN_SET,
  DEFAULT_USER,
  type MockAdapterConfig,
  type MockScenario,
} from './config.js';

function cloneVerifiedFile(file: VerifiedFile): VerifiedFile {
  // Shallow-spreading a VerifiedFile still shares its `data` Uint8Array
  // buffer with the fixture, so a caller mutating the bytes would corrupt
  // the fixture for later calls. Clone the buffer too.
  return { ...file, data: file.data.slice() };
}

function assertNotUnavailable(scenario: MockScenario): void {
  if (scenario === 'upstream_unavailable') {
    throw new UpstreamUnavailable('mock upstream unavailable', 530, {
      upstreamError: 'partner_service_unresponsive',
    });
  }
}

function assertTokenValid(scenario: MockScenario): void {
  if (scenario === 'token_invalid') {
    throw new TokenInvalid('mock access token is invalid', { upstreamError: 'invalid_token' });
  }
  if (scenario === 'insufficient_scope') {
    throw new InsufficientScope('mock token lacks required scope', {
      upstreamError: 'insufficient_scope',
    });
  }
  if (scenario === 'consent_expired') {
    throw new ConsentExpired('mock consent has expired');
  }
}

export function createMockAdapter(config: MockAdapterConfig = {}): DigiLockerAdapter {
  const scenario: MockScenario = config.scenario ?? DEFAULT_SCENARIO;
  const user = config.user ?? DEFAULT_USER;
  const tokenSet = config.tokenSet ?? DEFAULT_TOKEN_SET;
  const issuedDocuments = config.issuedDocuments ?? [];
  const files = config.files ?? {};
  const certificates = config.certificates ?? {};
  const eAadhaarXml = config.eAadhaarXml;
  const issuers = config.issuers ?? [];
  const docTypes = config.docTypes ?? {};
  const searchParams = config.searchParams ?? {};
  const pullResults = config.pullResults ?? {};

  return {
    buildAuthorizationUrl(input: AuthorizeInput): { url: string } {
      const params = new URLSearchParams({
        client_id: input.clientId,
        redirect_uri: input.redirectUri,
        state: input.state,
        code_challenge: input.codeChallenge,
        purpose: input.purpose,
        service_name: input.serviceName,
      });
      return { url: `https://mock.lockerstack.test/authorize?${params.toString()}` };
    },

    async exchangeCode(_input: ExchangeInput): Promise<TokenSet> {
      assertNotUnavailable(scenario);
      return { ...tokenSet };
    },

    async revoke(_token: string, _hint?: 'access_token' | 'refresh_token'): Promise<void> {
      assertNotUnavailable(scenario);
    },

    async getUser(_accessToken: string): Promise<DigiLockerUser> {
      assertNotUnavailable(scenario);
      assertTokenValid(scenario);
      return { ...user };
    },

    async listIssued(): Promise<IssuedDocument[]> {
      assertNotUnavailable(scenario);
      assertTokenValid(scenario);
      return issuedDocuments.map((doc) => ({ ...doc }));
    },

    async getFile(_accessToken: string, uri: string): Promise<VerifiedFile> {
      assertNotUnavailable(scenario);
      assertTokenValid(scenario);
      if (scenario === 'hmac_mismatch') {
        throw new HmacMismatch('mock file HMAC does not match');
      }
      if (!Object.hasOwn(files, uri)) {
        throw new DocumentNotFound(`no mock file fixture for uri: ${uri}`);
      }
      return cloneVerifiedFile(files[uri] as VerifiedFile);
    },

    async getCertificateXml(_accessToken: string, uri: string): Promise<VerifiedFile> {
      assertNotUnavailable(scenario);
      assertTokenValid(scenario);
      if (scenario === 'hmac_mismatch') {
        throw new HmacMismatch('mock certificate XML HMAC does not match');
      }
      if (!Object.hasOwn(certificates, uri)) {
        throw new DocumentNotFound(`no mock certificate fixture for uri: ${uri}`);
      }
      return cloneVerifiedFile(certificates[uri] as VerifiedFile);
    },

    async getEAadhaarXml(): Promise<VerifiedFile> {
      assertNotUnavailable(scenario);
      assertTokenValid(scenario);
      if (scenario === 'hmac_mismatch') {
        throw new HmacMismatch('mock e-Aadhaar XML HMAC does not match');
      }
      if (!eAadhaarXml) {
        throw new DocumentNotFound('no mock e-Aadhaar XML fixture configured');
      }
      return cloneVerifiedFile(eAadhaarXml);
    },

    async pullDocument(_accessToken: string, input: PullInput): Promise<{ uri: string }> {
      assertNotUnavailable(scenario);
      assertTokenValid(scenario);
      if (scenario === 'pull_pending') {
        throw new PullPending('mock issuer will verify this pull request later');
      }
      const key = `${input.issuerId}:${input.docType}`;
      if (!Object.hasOwn(pullResults, key)) {
        throw new DocumentNotFound(
          `no mock pull result fixture for issuerId=${input.issuerId}, docType=${input.docType}`,
        );
      }
      return { ...(pullResults[key] as { uri: string }) };
    },

    meta: {
      async issuers(): Promise<Issuer[]> {
        assertNotUnavailable(scenario);
        return issuers.map((issuer) => ({ ...issuer }));
      },
      async docTypes(orgId: string): Promise<DocType[]> {
        assertNotUnavailable(scenario);
        return Object.hasOwn(docTypes, orgId)
          ? (docTypes[orgId] as DocType[]).map((docType) => ({ ...docType }))
          : [];
      },
      async params(orgId: string, docType: string): Promise<SearchParam[]> {
        assertNotUnavailable(scenario);
        const key = `${orgId}:${docType}`;
        return Object.hasOwn(searchParams, key)
          ? (searchParams[key] as SearchParam[]).map((param) => ({ ...param }))
          : [];
      },
    },
  };
}
