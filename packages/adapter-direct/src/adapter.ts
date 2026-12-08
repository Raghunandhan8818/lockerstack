import {
  type AuthorizeInput,
  ConfigurationError,
  type DigiLockerAdapter,
  type DigiLockerUser,
  type ExchangeInput,
  InsufficientScope,
  type IssuedDocument,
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

  // 429 (rate limiting) is not a token/auth problem — it's an upstream
  // throttling response, and mapping it to TokenInvalid would wrongly push
  // a caller toward a re-auth loop instead of a backoff-and-retry.
  if (res.status === 429) {
    return new UpstreamUnavailable(context, 429);
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    // Resource servers commonly send 401/403 with an empty body and the
    // error only in the WWW-Authenticate header (RFC 6750 §3) — fall back
    // on the HTTP status for the two codes this adapter's own calls can
    // trigger, rather than treating every unparseable 4xx body as a spec
    // violation.
    if (res.status === 401) {
      return new TokenInvalid(context);
    }
    if (res.status === 403) {
      return new InsufficientScope(context);
    }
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
      // Any other 4xx error code (including invalid_grant) falls back to
      // TokenInvalid; the full spread of real DigiLocker 4xx error codes
      // can't be enumerated without live access, so this stays a
      // deliberately coarse default rather than a guess at every case.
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
        // RFC 6749 §2.3.1: client_id and client_secret must each be
        // form-urlencoded before being joined and base64-encoded, so a
        // secret containing ':', '%', or non-ASCII characters survives.
        authorization: `Basic ${Buffer.from(
          `${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`,
        ).toString('base64')}`,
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
  // own samples have documented typos (docs/open-questions.md #9) — so a
  // case-insensitive "bearer" match is normalized to the literal. Anything
  // else (e.g. "mac") is a genuine spec mismatch, not something to cast
  // through silently.
  if (parsed.token_type.toLowerCase() !== 'bearer') {
    throw new SpecMismatch(`DigiLocker returned an unsupported token_type: ${parsed.token_type}`);
  }
  const tokenType: 'Bearer' = 'Bearer';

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

const userResponseSchema = z.object({
  digilockerid: z.string(),
  name: z.string(),
  dob: z.string(),
  gender: z.string().nullable().optional(),
  eaadhaar: z.string().nullable().optional(),
  reference_key: z.string().nullable().optional(),
  mobile: z.string().nullable().optional(),
  picture: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
});

export async function getUser(
  baseUrl: string,
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<DigiLockerUser> {
  const res = await fetchOrUpstreamUnavailable(
    fetchImpl,
    new URL('/public/oauth2/1/user', baseUrl),
    {
      headers: { authorization: `Bearer ${accessToken}` },
    },
  );
  if (!res.ok) {
    throw await mapErrorResponse(res, 'access token was rejected (getUser)');
  }
  const parsed = await parseResponseBody(res, userResponseSchema, 'user');
  return {
    digilockerid: parsed.digilockerid,
    name: parsed.name,
    dob: parsed.dob,
    ...(parsed.gender !== null && parsed.gender !== undefined ? { gender: parsed.gender } : {}),
    ...(parsed.eaadhaar !== null && parsed.eaadhaar !== undefined
      ? { eaadhaar: parsed.eaadhaar }
      : {}),
    ...(parsed.reference_key !== null && parsed.reference_key !== undefined
      ? { referenceKey: parsed.reference_key }
      : {}),
    ...(parsed.mobile !== null && parsed.mobile !== undefined ? { mobile: parsed.mobile } : {}),
    ...(parsed.picture !== null && parsed.picture !== undefined ? { picture: parsed.picture } : {}),
    ...(parsed.email !== null && parsed.email !== undefined ? { email: parsed.email } : {}),
  };
}

const issuedDocumentSchema = z.object({
  name: z.string(),
  uri: z.string(),
  doctype: z.string(),
  issuerid: z.string(),
  issuer: z.string(),
  mime: z.string(),
});

// The real service is widely reported to wrap this response in an
// { items: [...] } envelope, but the spec's §7.4 only documents the
// per-document fields, not the envelope itself. Accepting both shapes
// avoids guessing wrong and failing every real response on one of them.
const issuedDocumentsResponseSchema = z.union([
  z.array(issuedDocumentSchema),
  z.object({ items: z.array(issuedDocumentSchema) }),
]);

export async function listIssued(
  baseUrl: string,
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<IssuedDocument[]> {
  const res = await fetchOrUpstreamUnavailable(
    fetchImpl,
    new URL('/public/oauth2/2/files/issued', baseUrl),
    { headers: { authorization: `Bearer ${accessToken}` } },
  );
  if (!res.ok) {
    throw await mapErrorResponse(res, 'access token was rejected (listIssued)');
  }
  const parsed = await parseResponseBody(res, issuedDocumentsResponseSchema, 'issued-documents');
  return Array.isArray(parsed) ? parsed : parsed.items;
}

export interface DirectAdapterConfig {
  clientId: string;
  clientSecret: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  logger?: (level: 'info' | 'error', message: string) => void;
}

const PRODUCTION_BASE_URL = 'https://digilocker.meripehchaan.gov.in';

function notSupported(method: string): Promise<never> {
  return Promise.reject(new ConfigurationError(`${method} is not supported by adapter-direct yet`));
}

export function createDirectAdapter(config: DirectAdapterConfig): DigiLockerAdapter {
  const baseUrl = config.baseUrl ?? PRODUCTION_BASE_URL;
  const fetchImpl = config.fetchImpl ?? fetch;

  config.logger?.(
    'info',
    'adapter-direct is unverified against the live DigiLocker service — see docs/design.md §15/§17',
  );

  return {
    buildAuthorizationUrl: (input) => buildAuthorizationUrl(baseUrl, input),
    exchangeCode: (input) =>
      exchangeCode(baseUrl, input, config.clientId, config.clientSecret, fetchImpl),
    async revoke() {
      // No caller exercises adapter.revoke() yet (see the design doc's
      // non-goals); treat as already revoked rather than guessing at the
      // real /revoke request shape.
    },
    getUser: (accessToken) => getUser(baseUrl, accessToken, fetchImpl),
    listIssued: (accessToken) => listIssued(baseUrl, accessToken, fetchImpl),
    getFile: () => notSupported('getFile'),
    getCertificateXml: () => notSupported('getCertificateXml'),
    getEAadhaarXml: () => notSupported('getEAadhaarXml'),
    pullDocument: () => notSupported('pullDocument'),
    meta: {
      issuers: () => notSupported('meta.issuers'),
      docTypes: () => notSupported('meta.docTypes'),
      params: () => notSupported('meta.params'),
    },
  };
}
