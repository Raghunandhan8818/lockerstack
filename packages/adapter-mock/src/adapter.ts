import type {
  AuthorizeInput,
  DigiLockerAdapter,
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
      return tokenSet;
    },

    async revoke(): Promise<void> {
      assertNotUnavailable(scenario);
    },

    async getUser() {
      assertNotUnavailable(scenario);
      assertTokenValid(scenario);
      return user;
    },

    async listIssued(): Promise<IssuedDocument[]> {
      assertNotUnavailable(scenario);
      assertTokenValid(scenario);
      return issuedDocuments;
    },

    async getFile(_accessToken: string, uri: string): Promise<VerifiedFile> {
      assertNotUnavailable(scenario);
      assertTokenValid(scenario);
      if (scenario === 'hmac_mismatch') {
        throw new HmacMismatch('mock file HMAC does not match');
      }
      const file = files[uri];
      if (!file) {
        throw new DocumentNotFound(`no mock file fixture for uri: ${uri}`);
      }
      return file;
    },

    async getCertificateXml(_accessToken: string, uri: string): Promise<VerifiedFile> {
      assertNotUnavailable(scenario);
      assertTokenValid(scenario);
      if (scenario === 'hmac_mismatch') {
        throw new HmacMismatch('mock certificate XML HMAC does not match');
      }
      const certificate = certificates[uri];
      if (!certificate) {
        throw new DocumentNotFound(`no mock certificate fixture for uri: ${uri}`);
      }
      return certificate;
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
      return eAadhaarXml;
    },

    async pullDocument(_accessToken: string, input: PullInput): Promise<{ uri: string }> {
      assertNotUnavailable(scenario);
      assertTokenValid(scenario);
      if (scenario === 'pull_pending') {
        throw new PullPending('mock issuer will verify this pull request later');
      }
      const key = `${input.issuerId}:${input.docType}`;
      const result = pullResults[key];
      if (!result) {
        throw new DocumentNotFound(
          `no mock pull result fixture for issuerId=${input.issuerId}, docType=${input.docType}`,
        );
      }
      return result;
    },

    meta: {
      async issuers(): Promise<Issuer[]> {
        assertNotUnavailable(scenario);
        return issuers;
      },
      async docTypes(orgId: string): Promise<DocType[]> {
        assertNotUnavailable(scenario);
        return docTypes[orgId] ?? [];
      },
      async params(orgId: string, docType: string): Promise<SearchParam[]> {
        assertNotUnavailable(scenario);
        return searchParams[`${orgId}:${docType}`] ?? [];
      },
    },
  };
}
