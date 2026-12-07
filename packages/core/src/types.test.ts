import { describe, expect, it } from 'vitest';
import type {
  AuthorizeInput,
  DigiLockerUser,
  DocType,
  ExchangeInput,
  IssuedDocument,
  Issuer,
  NormalizedDocument,
  PullInput,
  SearchParam,
  TokenSet,
  VerifiedFile,
} from './types.js';

describe('types', () => {
  it('accepts a representative value for every exported type', () => {
    const verifiedFile = {
      data: new Uint8Array([1, 2, 3]),
      mimeType: 'application/pdf',
      hmac: 'base64-hmac==',
    } satisfies VerifiedFile;

    const user = {
      digilockerid: 'dl-123',
      name: 'Jane Doe',
      dob: '01011990',
      gender: 'F',
      eaadhaar: 'Y',
      referenceKey: 'ref-123',
      mobile: '9999999999',
    } satisfies DigiLockerUser;

    const issuedDocument = {
      name: 'PAN Card',
      uri: 'in.gov.pan-PANCR-ABCDE1234F',
      doctype: 'PANCR',
      issuerid: 'IN001',
      issuer: 'Income Tax Department',
      mime: 'application/pdf',
    } satisfies IssuedDocument;

    const issuer = { id: 'IN001', name: 'Income Tax Department' } satisfies Issuer;
    const docType = { code: 'PANCR', name: 'PAN Card' } satisfies DocType;
    const searchParam = {
      id: 'pan_number',
      label: 'PAN Number',
      type: 'string',
    } satisfies SearchParam;

    const tokenSet = {
      accessToken: 'at',
      expiresIn: 3600,
      tokenType: 'Bearer',
      scope: 'openid',
    } satisfies TokenSet;

    const authorizeInput = {
      clientId: 'client-1',
      redirectUri: 'https://example.com/callback',
      state: 'state-1',
      codeChallenge: 'challenge-1',
      purpose: 'Account verification',
      serviceName: 'Acme Onboarding',
    } satisfies AuthorizeInput;

    const exchangeInput = {
      code: 'auth-code',
      state: 'state-1',
      codeVerifier: 'verifier-1',
      redirectUri: 'https://example.com/callback',
    } satisfies ExchangeInput;

    const pullInput = {
      issuerId: 'IN001',
      docType: 'PANCR',
      params: { pan_number: 'ABCDE1234F' },
      consent: 'Y',
    } satisfies PullInput;

    const normalizedDocument = {
      kind: 'pan',
      uri: issuedDocument.uri,
      issuer: issuedDocument.issuer,
      docType: issuedDocument.doctype,
      fields: { name: 'Jane Doe' },
      files: { pdf: verifiedFile },
      raw: issuedDocument,
    } satisfies NormalizedDocument;

    expect(
      [
        verifiedFile,
        user,
        issuedDocument,
        issuer,
        docType,
        searchParam,
        tokenSet,
        authorizeInput,
        exchangeInput,
        pullInput,
        normalizedDocument,
      ].every(Boolean),
    ).toBe(true);
  });
});
