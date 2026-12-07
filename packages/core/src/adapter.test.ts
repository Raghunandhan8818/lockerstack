import { describe, expect, it } from 'vitest';
import type { DigiLockerAdapter } from './adapter.js';

function makeFakeAdapter(): DigiLockerAdapter {
  return {
    buildAuthorizationUrl: (input) => ({
      url: `https://example.test/authorize?state=${input.state}`,
    }),
    exchangeCode: async () => ({ accessToken: 'at', expiresIn: 3600, tokenType: 'Bearer' }),
    revoke: async () => {},
    getUser: async () => ({ digilockerid: 'dl-1', name: 'Jane Doe', dob: '01011990' }),
    listIssued: async () => [],
    getFile: async () => ({ data: new Uint8Array(), mimeType: 'application/pdf', hmac: 'h' }),
    getCertificateXml: async () => ({
      data: new Uint8Array(),
      mimeType: 'application/xml',
      hmac: 'h',
    }),
    getEAadhaarXml: async () => ({
      data: new Uint8Array(),
      mimeType: 'application/xml',
      hmac: 'h',
    }),
    pullDocument: async () => ({ uri: 'in.gov.pan-PANCR-ABCDE1234F' }),
    meta: {
      issuers: async () => [],
      docTypes: async () => [],
      params: async () => [],
    },
  };
}

describe('DigiLockerAdapter', () => {
  it('is satisfied by a minimal fake implementation', async () => {
    const adapter = makeFakeAdapter();
    expect(
      adapter.buildAuthorizationUrl({
        clientId: 'c',
        redirectUri: 'https://example.com',
        state: 's',
        codeChallenge: 'cc',
        purpose: 'Test',
        serviceName: 'Test Service',
      }).url,
    ).toContain('state=s');
    await expect(
      adapter.exchangeCode({
        code: 'code',
        state: 's',
        codeVerifier: 'v',
        redirectUri: 'https://example.com',
      }),
    ).resolves.toMatchObject({ accessToken: 'at' });
    expect(adapter.refresh).toBeUndefined();
  });
});
