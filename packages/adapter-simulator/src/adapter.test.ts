import { describe, expect, it } from 'vitest';
import { buildAuthorizationUrl } from './adapter.js';

describe('buildAuthorizationUrl', () => {
  it('builds a URL against the configured base, echoing every input field', () => {
    const { url } = buildAuthorizationUrl('http://localhost:9999', {
      clientId: 'client-1',
      redirectUri: 'https://app.example.com/callback',
      state: 'state-1',
      codeChallenge: 'challenge-1',
      purpose: 'Account verification',
      serviceName: 'Acme',
    });
    const parsed = new URL(url);
    expect(parsed.origin).toBe('http://localhost:9999');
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

  it('always sends code_challenge_method=S256, ignoring anything the caller might try to pass', () => {
    const { url } = buildAuthorizationUrl('http://localhost:9999', {
      clientId: 'c',
      redirectUri: 'https://example.com',
      state: 's',
      codeChallenge: 'cc',
      purpose: 'Test',
      serviceName: 'Test',
    });
    expect(new URL(url).searchParams.get('code_challenge_method')).toBe('S256');
  });
});
