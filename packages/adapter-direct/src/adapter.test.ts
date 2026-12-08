import { describe, expect, it } from 'vitest';
import { buildAuthorizationUrl } from './adapter.js';

describe('buildAuthorizationUrl', () => {
  it('builds a URL against the real authorize endpoint with every required field', () => {
    const { url } = buildAuthorizationUrl('https://digilocker.meripehchaan.gov.in', {
      clientId: 'client-1',
      redirectUri: 'https://app.example.com/callback',
      state: 'state-1',
      codeChallenge: 'challenge-1',
      purpose: 'Account verification',
      serviceName: 'Acme',
    });
    const parsed = new URL(url);
    expect(parsed.origin).toBe('https://digilocker.meripehchaan.gov.in');
    expect(parsed.pathname).toBe('/public/oauth2/1/authorize');
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('client_id')).toBe('client-1');
    expect(parsed.searchParams.get('redirect_uri')).toBe('https://app.example.com/callback');
    expect(parsed.searchParams.get('state')).toBe('state-1');
    expect(parsed.searchParams.get('code_challenge')).toBe('challenge-1');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('purpose')).toBe('Account verification');
    expect(parsed.searchParams.get('service_name')).toBe('Acme');
  });

  it('echoes optional fields only when present, with the documented param names', () => {
    const { url } = buildAuthorizationUrl('https://digilocker.meripehchaan.gov.in', {
      clientId: 'c',
      redirectUri: 'https://example.com',
      state: 's',
      codeChallenge: 'cc',
      purpose: 'Test',
      serviceName: 'Test',
      scope: 'openid',
      acr: 'pan',
      reqDoctype: ['PANCR', 'DRVLC'],
      consentValidTill: 1700000000,
      prompt: 'login_mobile',
      loginHint: '9999999999',
      dlFlow: 'signup',
    });
    const parsed = new URL(url);
    expect(parsed.searchParams.get('scope')).toBe('openid');
    expect(parsed.searchParams.get('acr')).toBe('pan');
    expect(parsed.searchParams.get('req_doctype')).toBe('PANCR,DRVLC');
    expect(parsed.searchParams.get('consent_valid_till')).toBe('1700000000');
    expect(parsed.searchParams.get('prompt')).toBe('login_mobile');
    expect(parsed.searchParams.get('login_hint')).toBe('9999999999');
    expect(parsed.searchParams.get('dl_flow')).toBe('signup');
  });

  it('omits optional fields entirely when absent', () => {
    const { url } = buildAuthorizationUrl('https://digilocker.meripehchaan.gov.in', {
      clientId: 'c',
      redirectUri: 'https://example.com',
      state: 's',
      codeChallenge: 'cc',
      purpose: 'Test',
      serviceName: 'Test',
    });
    const parsed = new URL(url);
    expect(parsed.searchParams.has('scope')).toBe(false);
    expect(parsed.searchParams.has('req_doctype')).toBe(false);
  });
});
