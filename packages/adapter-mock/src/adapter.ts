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
import { DocumentNotFound } from '@lockerstack/core';
import {
  DEFAULT_SCENARIO,
  DEFAULT_TOKEN_SET,
  DEFAULT_USER,
  type MockAdapterConfig,
  type MockScenario,
} from './config.js';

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
      return tokenSet;
    },

    async revoke(): Promise<void> {},

    async getUser() {
      return user;
    },

    async listIssued(): Promise<IssuedDocument[]> {
      return issuedDocuments;
    },

    async getFile(_accessToken: string, uri: string): Promise<VerifiedFile> {
      const file = files[uri];
      if (!file) {
        throw new DocumentNotFound(`no mock file fixture for uri: ${uri}`);
      }
      return file;
    },

    async getCertificateXml(_accessToken: string, uri: string): Promise<VerifiedFile> {
      const certificate = certificates[uri];
      if (!certificate) {
        throw new DocumentNotFound(`no mock certificate fixture for uri: ${uri}`);
      }
      return certificate;
    },

    async getEAadhaarXml(): Promise<VerifiedFile> {
      if (!eAadhaarXml) {
        throw new DocumentNotFound('no mock e-Aadhaar XML fixture configured');
      }
      return eAadhaarXml;
    },

    async pullDocument(_accessToken: string, input: PullInput): Promise<{ uri: string }> {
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
        return issuers;
      },
      async docTypes(orgId: string): Promise<DocType[]> {
        return docTypes[orgId] ?? [];
      },
      async params(orgId: string, docType: string): Promise<SearchParam[]> {
        return searchParams[`${orgId}:${docType}`] ?? [];
      },
    },
  };
}
