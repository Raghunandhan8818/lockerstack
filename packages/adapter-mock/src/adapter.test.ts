import type { DigiLockerUser, IssuedDocument, TokenSet, VerifiedFile } from '@lockerstack/core';
import {
  ConsentExpired,
  DocumentNotFound,
  HmacMismatch,
  InsufficientScope,
  PullPending,
  TokenInvalid,
  UpstreamUnavailable,
} from '@lockerstack/core';
import { describe, expect, it } from 'vitest';
import { createMockAdapter } from './adapter.js';

describe('createMockAdapter — happy path', () => {
  it('builds an authorization URL that echoes the input', () => {
    const adapter = createMockAdapter();
    const { url } = adapter.buildAuthorizationUrl({
      clientId: 'client-1',
      redirectUri: 'https://example.com/callback',
      state: 'state-1',
      codeChallenge: 'challenge-1',
      purpose: 'Account verification',
      serviceName: 'Acme Onboarding',
    });
    expect(url).toContain('state=state-1');
    expect(url).toContain('client_id=client-1');
  });

  it('exchangeCode returns the configured token set', async () => {
    const tokenSet: TokenSet = { accessToken: 'custom-at', expiresIn: 1200, tokenType: 'Bearer' };
    const adapter = createMockAdapter({ tokenSet });
    await expect(
      adapter.exchangeCode({
        code: 'c',
        state: 's',
        codeVerifier: 'v',
        redirectUri: 'https://example.com',
      }),
    ).resolves.toEqual(tokenSet);
  });

  it('exchangeCode returns a default token set when none is configured', async () => {
    const adapter = createMockAdapter();
    const tokenSet = await adapter.exchangeCode({
      code: 'c',
      state: 's',
      codeVerifier: 'v',
      redirectUri: 'https://example.com',
    });
    expect(tokenSet.tokenType).toBe('Bearer');
    expect(tokenSet.accessToken).toBeTruthy();
  });

  it('revoke resolves without throwing', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.revoke('some-token')).resolves.toBeUndefined();
  });

  it('getUser returns the configured user', async () => {
    const user: DigiLockerUser = { digilockerid: 'dl-x', name: 'Test User', dob: '15081990' };
    const adapter = createMockAdapter({ user });
    await expect(adapter.getUser('at')).resolves.toEqual(user);
  });

  it('listIssued returns the configured documents', async () => {
    const issuedDocuments: IssuedDocument[] = [
      {
        name: 'PAN',
        uri: 'in.gov.pan-PANCR-X',
        doctype: 'PANCR',
        issuerid: 'IN001',
        issuer: 'ITD',
        mime: 'application/pdf',
      },
    ];
    const adapter = createMockAdapter({ issuedDocuments });
    await expect(adapter.listIssued('at')).resolves.toEqual(issuedDocuments);
  });

  it('listIssued defaults to an empty list', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.listIssued('at')).resolves.toEqual([]);
  });

  it('getFile returns the fixture registered for the requested uri', async () => {
    const file: VerifiedFile = {
      data: new Uint8Array([1]),
      mimeType: 'application/pdf',
      hmac: 'h',
    };
    const adapter = createMockAdapter({ files: { 'uri-1': file } });
    await expect(adapter.getFile('at', 'uri-1')).resolves.toEqual(file);
  });

  it('getFile throws DocumentNotFound for an unregistered uri', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.getFile('at', 'missing-uri')).rejects.toBeInstanceOf(DocumentNotFound);
  });

  it('getCertificateXml returns the fixture registered for the requested uri', async () => {
    const certificate: VerifiedFile = {
      data: new Uint8Array([2]),
      mimeType: 'application/xml',
      hmac: 'h',
    };
    const adapter = createMockAdapter({ certificates: { 'uri-2': certificate } });
    await expect(adapter.getCertificateXml('at', 'uri-2')).resolves.toEqual(certificate);
  });

  it('getCertificateXml throws DocumentNotFound for an unregistered uri', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.getCertificateXml('at', 'missing-uri')).rejects.toBeInstanceOf(
      DocumentNotFound,
    );
  });

  it('getEAadhaarXml returns the configured fixture', async () => {
    const xml: VerifiedFile = { data: new Uint8Array([3]), mimeType: 'application/xml', hmac: 'h' };
    const adapter = createMockAdapter({ eAadhaarXml: xml });
    await expect(adapter.getEAadhaarXml('at')).resolves.toEqual(xml);
  });

  it('getEAadhaarXml throws DocumentNotFound when none is configured', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.getEAadhaarXml('at')).rejects.toBeInstanceOf(DocumentNotFound);
  });

  it('pullDocument returns the fixture registered for issuerId+docType', async () => {
    const adapter = createMockAdapter({
      pullResults: { 'IN001:PANCR': { uri: 'in.gov.pan-PANCR-X' } },
    });
    await expect(
      adapter.pullDocument('at', { issuerId: 'IN001', docType: 'PANCR', params: {}, consent: 'Y' }),
    ).resolves.toEqual({ uri: 'in.gov.pan-PANCR-X' });
  });

  it('pullDocument throws DocumentNotFound for an unregistered issuerId+docType pair', async () => {
    const adapter = createMockAdapter();
    await expect(
      adapter.pullDocument('at', { issuerId: 'IN999', docType: 'XXXXX', params: {}, consent: 'Y' }),
    ).rejects.toBeInstanceOf(DocumentNotFound);
  });

  it('meta.issuers returns the configured issuers', async () => {
    const adapter = createMockAdapter({ issuers: [{ id: 'IN001', name: 'ITD' }] });
    await expect(adapter.meta.issuers()).resolves.toEqual([{ id: 'IN001', name: 'ITD' }]);
  });

  it('meta.docTypes returns [] for an org with no configured doc types', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.meta.docTypes('IN001')).resolves.toEqual([]);
  });

  it('meta.params returns [] for an org/docType with no configured params', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.meta.params('IN001', 'PANCR')).resolves.toEqual([]);
  });
});

describe('createMockAdapter — scenario injection', () => {
  it('upstream_unavailable makes every network-backed method throw UpstreamUnavailable(530)', async () => {
    const adapter = createMockAdapter({ scenario: 'upstream_unavailable' });
    await expect(
      adapter.exchangeCode({
        code: 'c',
        state: 's',
        codeVerifier: 'v',
        redirectUri: 'https://example.com',
      }),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
    await expect(adapter.revoke('at')).rejects.toBeInstanceOf(UpstreamUnavailable);
    await expect(adapter.getUser('at')).rejects.toBeInstanceOf(UpstreamUnavailable);
    await expect(adapter.listIssued('at')).rejects.toBeInstanceOf(UpstreamUnavailable);
    await expect(adapter.meta.issuers()).rejects.toBeInstanceOf(UpstreamUnavailable);
  });

  it('upstream_unavailable does not affect buildAuthorizationUrl (no network call)', () => {
    const adapter = createMockAdapter({ scenario: 'upstream_unavailable' });
    expect(() =>
      adapter.buildAuthorizationUrl({
        clientId: 'c',
        redirectUri: 'https://example.com',
        state: 's',
        codeChallenge: 'cc',
        purpose: 'Test',
        serviceName: 'Test',
      }),
    ).not.toThrow();
  });

  it('token_invalid makes bearer-token-gated methods throw TokenInvalid', async () => {
    const adapter = createMockAdapter({ scenario: 'token_invalid' });
    await expect(adapter.getUser('at')).rejects.toBeInstanceOf(TokenInvalid);
    await expect(adapter.listIssued('at')).rejects.toBeInstanceOf(TokenInvalid);
  });

  it('token_invalid does not affect meta calls (meta is not bearer-token-gated)', async () => {
    const adapter = createMockAdapter({ scenario: 'token_invalid' });
    await expect(adapter.meta.issuers()).resolves.toEqual([]);
  });

  it('insufficient_scope makes bearer-token-gated methods throw InsufficientScope', async () => {
    const adapter = createMockAdapter({ scenario: 'insufficient_scope' });
    await expect(adapter.getUser('at')).rejects.toBeInstanceOf(InsufficientScope);
  });

  it('consent_expired makes bearer-token-gated methods throw ConsentExpired', async () => {
    const adapter = createMockAdapter({ scenario: 'consent_expired' });
    await expect(adapter.getUser('at')).rejects.toBeInstanceOf(ConsentExpired);
  });

  it('hmac_mismatch makes file-returning methods throw HmacMismatch instead of returning fixtures', async () => {
    const adapter = createMockAdapter({
      scenario: 'hmac_mismatch',
      files: { 'uri-1': { data: new Uint8Array(), mimeType: 'application/pdf', hmac: 'h' } },
      certificates: { 'uri-1': { data: new Uint8Array(), mimeType: 'application/xml', hmac: 'h' } },
      eAadhaarXml: { data: new Uint8Array(), mimeType: 'application/xml', hmac: 'h' },
    });
    await expect(adapter.getFile('at', 'uri-1')).rejects.toBeInstanceOf(HmacMismatch);
    await expect(adapter.getCertificateXml('at', 'uri-1')).rejects.toBeInstanceOf(HmacMismatch);
    await expect(adapter.getEAadhaarXml('at')).rejects.toBeInstanceOf(HmacMismatch);
  });

  it('pull_pending makes pullDocument throw PullPending instead of returning a fixture', async () => {
    const adapter = createMockAdapter({
      scenario: 'pull_pending',
      pullResults: { 'IN001:PANCR': { uri: 'x' } },
    });
    await expect(
      adapter.pullDocument('at', { issuerId: 'IN001', docType: 'PANCR', params: {}, consent: 'Y' }),
    ).rejects.toBeInstanceOf(PullPending);
  });
});

describe('createMockAdapter — fixture lookups do not leak the Object prototype', () => {
  it('getFile throws DocumentNotFound for a uri matching a prototype property name', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.getFile('at', 'constructor')).rejects.toBeInstanceOf(DocumentNotFound);
    await expect(adapter.getFile('at', 'toString')).rejects.toBeInstanceOf(DocumentNotFound);
  });

  it('getCertificateXml throws DocumentNotFound for a uri matching a prototype property name', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.getCertificateXml('at', 'constructor')).rejects.toBeInstanceOf(
      DocumentNotFound,
    );
  });

  it('pullDocument throws DocumentNotFound for an issuerId/docType pair matching a prototype property name', async () => {
    const adapter = createMockAdapter();
    await expect(
      adapter.pullDocument('at', {
        issuerId: 'constructor',
        docType: 'x',
        params: {},
        consent: 'Y',
      }),
    ).rejects.toBeInstanceOf(DocumentNotFound);
  });

  it('meta.docTypes returns [] for an orgId matching a prototype property name', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.meta.docTypes('constructor')).resolves.toEqual([]);
  });

  it('meta.params returns [] for a key matching a prototype property name', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.meta.params('constructor', 'toString')).resolves.toEqual([]);
  });
});

describe('createMockAdapter — fixtures are isolated from caller mutation', () => {
  it('mutating a returned listIssued array does not affect the next call', async () => {
    const adapter = createMockAdapter({
      issuedDocuments: [
        {
          name: 'PAN',
          uri: 'u',
          doctype: 'PANCR',
          issuerid: 'IN001',
          issuer: 'ITD',
          mime: 'application/pdf',
        },
      ],
    });
    const first = await adapter.listIssued('at');
    first.push({
      name: 'Injected',
      uri: 'x',
      doctype: 'XXXXX',
      issuerid: 'X',
      issuer: 'X',
      mime: 'x',
    });

    const second = await adapter.listIssued('at');
    expect(second).toHaveLength(1);
  });

  it('mutating the returned user object does not affect the next call', async () => {
    const adapter = createMockAdapter({
      user: { digilockerid: 'dl-1', name: 'Original', dob: '01011990' },
    });
    const first = await adapter.getUser('at');
    first.name = 'Mutated';

    const second = await adapter.getUser('at');
    expect(second.name).toBe('Original');
  });

  it('mutating the data bytes of a returned file does not affect the next call', async () => {
    const adapter = createMockAdapter({
      files: {
        'uri-1': { data: new Uint8Array([1, 2, 3]), mimeType: 'application/pdf', hmac: 'h' },
      },
    });
    const first = await adapter.getFile('at', 'uri-1');
    first.data[0] = 99;

    const second = await adapter.getFile('at', 'uri-1');
    expect(second.data[0]).toBe(1);
  });

  it('mutating the data bytes of a returned certificate does not affect the next call', async () => {
    const adapter = createMockAdapter({
      certificates: {
        'uri-1': { data: new Uint8Array([1, 2, 3]), mimeType: 'application/xml', hmac: 'h' },
      },
    });
    const first = await adapter.getCertificateXml('at', 'uri-1');
    first.data[0] = 99;

    const second = await adapter.getCertificateXml('at', 'uri-1');
    expect(second.data[0]).toBe(1);
  });

  it('mutating the data bytes of the returned e-Aadhaar XML does not affect the next call', async () => {
    const adapter = createMockAdapter({
      eAadhaarXml: { data: new Uint8Array([1, 2, 3]), mimeType: 'application/xml', hmac: 'h' },
    });
    const first = await adapter.getEAadhaarXml('at');
    first.data[0] = 99;

    const second = await adapter.getEAadhaarXml('at');
    expect(second.data[0]).toBe(1);
  });
});
