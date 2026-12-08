import {
  type AuthorizeInput,
  ConfigurationError,
  type ExchangeInput,
  InsufficientScope,
  type LockerStackError,
  SpecMismatch,
  TokenInvalid,
  type TokenSet,
  UpstreamUnavailable,
} from '@lockerstack/core';
import { z } from 'zod';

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

/**
 * Calls fetchImpl and wraps a network-level failure (connection refused, DNS
 * failure, abort, etc. — no HTTP response was ever received) in a typed
 * UpstreamUnavailable rather than letting a raw TypeError escape. httpStatus
 * is 0 to signal "no HTTP exchange happened," distinct from any real status.
 */
async function fetchOrUpstreamUnavailable(
  fetchImpl: typeof fetch,
  url: string | URL,
  init: RequestInit,
): Promise<Response> {
  try {
    return await fetchImpl(url, init);
  } catch (cause) {
    throw new UpstreamUnavailable(`could not reach DigiLocker at ${url}`, 0, { cause });
  }
}

async function parseJsonBody(res: Response, label: string): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    throw new SpecMismatch(`DigiLocker returned a non-JSON ${label} response`);
  }
}

async function parseResponseBody<T>(
  res: Response,
  schema: z.ZodType<T>,
  label: string,
): Promise<T> {
  const json = await parseJsonBody(res, label);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new SpecMismatch(`unexpected ${label} response shape from DigiLocker`);
  }
  return parsed.data;
}

const errorResponseSchema = z.object({
  error: z.string(),
  error_description: z.string().optional(),
});

/**
 * Maps a non-2xx DigiLocker response to a typed LockerStackError, per the
 * error table in docs/superpowers/specs/2026-12-08-adapter-direct-design.md.
 * HTTP status decides the family first (4xx vs 5xx); the `error` field
 * decides the specific class within 4xx.
 */
export async function mapErrorResponse(res: Response, context: string): Promise<LockerStackError> {
  if (res.status >= 500) {
    // A malformed 5xx body (e.g. an HTML gateway page) is an outage, not a
    // spec violation — classify as UpstreamUnavailable regardless of
    // whether the body parses.
    let upstreamError: string | undefined;
    try {
      const json = await res.json();
      const parsed = errorResponseSchema.safeParse(json);
      if (parsed.success) {
        upstreamError = parsed.data.error;
      }
    } catch {
      // non-JSON 5xx body; upstreamError stays undefined.
    }
    return new UpstreamUnavailable(context, res.status, {
      ...(upstreamError !== undefined ? { upstreamError } : {}),
    });
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    return new SpecMismatch(`DigiLocker returned a non-JSON error response (${context})`);
  }
  const parsed = errorResponseSchema.safeParse(json);
  if (!parsed.success) {
    return new SpecMismatch(`unexpected error response shape from DigiLocker (${context})`);
  }

  switch (parsed.data.error) {
    case 'invalid_token':
      return new TokenInvalid(context, { upstreamError: parsed.data.error });
    case 'insufficient_scope':
      return new InsufficientScope(context, { upstreamError: parsed.data.error });
    case 'invalid_client':
    case 'invalid_grant_type':
      // These indicate the caller's own clientId/clientSecret/grant
      // configuration is wrong, not a runtime token/auth problem.
      return new ConfigurationError(context, { upstreamError: parsed.data.error });
    default:
      return new TokenInvalid(context, { upstreamError: parsed.data.error });
  }
}

const tokenSuccessSchema = z.object({
  access_token: z.string(),
  expires_in: z.number(),
  token_type: z.string(),
  scope: z.string().optional(),
  id_token: z.string().optional(),
  consent_valid_till: z.number().optional(),
  mobile: z.string().optional(),
  purpose: z.string().optional(),
});

export async function exchangeCode(
  baseUrl: string,
  input: ExchangeInput,
  clientId: string,
  clientSecret: string,
  fetchImpl: typeof fetch,
): Promise<TokenSet> {
  const res = await fetchOrUpstreamUnavailable(
    fetchImpl,
    new URL('/public/oauth2/2/token', baseUrl),
    {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        code: input.code,
        redirect_uri: input.redirectUri,
        code_verifier: input.codeVerifier,
      }).toString(),
    },
  );

  if (!res.ok) {
    throw await mapErrorResponse(res, 'authorization code exchange failed');
  }

  const parsed = await parseResponseBody(res, tokenSuccessSchema, 'token');
  // token_type's casing isn't guaranteed to be exactly "Bearer" — the spec's
  // own samples have documented typos (docs/open-questions.md #9). Anything
  // other than a case-insensitive "bearer" match here would itself be a
  // live-verification finding, not something to guess further about now.
  const tokenType: 'Bearer' =
    parsed.token_type.toLowerCase() === 'bearer' ? 'Bearer' : (parsed.token_type as 'Bearer');

  return {
    accessToken: parsed.access_token,
    expiresIn: parsed.expires_in,
    tokenType,
    ...(parsed.scope !== undefined ? { scope: parsed.scope } : {}),
    ...(parsed.id_token !== undefined ? { idToken: parsed.id_token } : {}),
    ...(parsed.consent_valid_till !== undefined
      ? { consentValidTill: parsed.consent_valid_till }
      : {}),
    ...(parsed.mobile !== undefined ? { mobile: parsed.mobile } : {}),
    ...(parsed.purpose !== undefined ? { purpose: parsed.purpose } : {}),
  };
}
