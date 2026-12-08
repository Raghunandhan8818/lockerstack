import type { AuthorizeInput } from '@lockerstack/core';

export function buildAuthorizationUrl(baseUrl: string, input: AuthorizeInput): { url: string } {
  const url = new URL('/public/oauth2/1/authorize', baseUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', input.clientId);
  url.searchParams.set('redirect_uri', input.redirectUri);
  url.searchParams.set('state', input.state);
  url.searchParams.set('code_challenge', input.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('purpose', input.purpose);
  url.searchParams.set('service_name', input.serviceName);

  if (input.scope !== undefined) {
    url.searchParams.set('scope', input.scope);
  }
  if (input.acr !== undefined) {
    url.searchParams.set('acr', input.acr);
  }
  if (input.reqDoctype !== undefined) {
    url.searchParams.set('req_doctype', input.reqDoctype.join(','));
  }
  if (input.consentValidTill !== undefined) {
    url.searchParams.set('consent_valid_till', String(input.consentValidTill));
  }
  if (input.prompt !== undefined) {
    url.searchParams.set('prompt', input.prompt);
  }
  if (input.loginHint !== undefined) {
    url.searchParams.set('login_hint', input.loginHint);
  }
  if (input.dlFlow !== undefined) {
    url.searchParams.set('dl_flow', input.dlFlow);
  }

  return { url: url.toString() };
}
