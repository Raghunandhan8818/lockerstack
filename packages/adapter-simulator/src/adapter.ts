import {
  type AuthorizeInput,
  ConfigurationError,
  type DigiLockerAdapter,
  type DigiLockerUser,
  type ExchangeInput,
  type IssuedDocument,
  SpecMismatch,
  TokenInvalid,
  type TokenSet,
  UpstreamUnavailable,
} from '@lockerstack/core';
import { z } from 'zod';

export interface SimulatorAdapterConfig {
  baseUrl: string;
  fetchImpl?: typeof fetch;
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
    throw new UpstreamUnavailable(`could not reach the simulator at ${url}`, 0, { cause });
  }
}

const tokenSuccessSchema = z.object({
  access_token: z.string(),
  expires_in: z.number(),
  token_type: z.literal('Bearer'),
});

const errorResponseSchema = z.object({
  error: z.string(),
  error_description: z.string().optional(),
});

const userResponseSchema = z.object({
  digilockerid: z.string(),
  name: z.string(),
  dob: z.string(),
});

const issuedDocumentSchema = z.object({
  name: z.string(),
  uri: z.string(),
  doctype: z.string(),
  issuerid: z.string(),
  issuer: z.string(),
  mime: z.string(),
});

const issuedDocumentsResponseSchema = z.array(issuedDocumentSchema);

async function parseJsonBody(res: Response, label: string): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    throw new SpecMismatch(`simulator returned a non-JSON ${label} response`);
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
    throw new SpecMismatch(`unexpected ${label} response shape from simulator`);
  }
  return parsed.data;
}

async function parseErrorAsTokenInvalid(res: Response, fallbackMessage: string): Promise<never> {
  const parsed = await parseResponseBody(res, errorResponseSchema, `error (${fallbackMessage})`);
  throw new TokenInvalid(fallbackMessage, {
    upstreamError: parsed.error,
    ...(parsed.error_description !== undefined
      ? { upstreamErrorDescription: parsed.error_description }
      : {}),
  });
}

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
  return { url: url.toString() };
}

export async function exchangeCode(
  baseUrl: string,
  input: ExchangeInput,
  fetchImpl: typeof fetch,
): Promise<TokenSet> {
  const res = await fetchOrUpstreamUnavailable(
    fetchImpl,
    new URL('/public/oauth2/2/token', baseUrl),
    {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: input.code,
        redirect_uri: input.redirectUri,
        code_verifier: input.codeVerifier,
      }).toString(),
    },
  );

  if (!res.ok) {
    return parseErrorAsTokenInvalid(res, 'authorization code exchange failed');
  }

  const parsed = await parseResponseBody(res, tokenSuccessSchema, 'token');
  return {
    accessToken: parsed.access_token,
    expiresIn: parsed.expires_in,
    tokenType: parsed.token_type,
  };
}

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
    return parseErrorAsTokenInvalid(res, 'access token was rejected by the simulator (getUser)');
  }
  const parsed = await parseResponseBody(res, userResponseSchema, 'user');
  return { digilockerid: parsed.digilockerid, name: parsed.name, dob: parsed.dob };
}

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
    return parseErrorAsTokenInvalid(res, 'access token was rejected by the simulator (listIssued)');
  }
  return parseResponseBody(res, issuedDocumentsResponseSchema, 'issued-documents');
}

function notSupported(method: string): Promise<never> {
  return Promise.reject(
    new ConfigurationError(`${method} is not supported by the Phase 1 simulator yet`),
  );
}

export function createSimulatorAdapter(config: SimulatorAdapterConfig): DigiLockerAdapter {
  const baseUrl = config.baseUrl;
  const fetchImpl = config.fetchImpl ?? fetch;

  return {
    buildAuthorizationUrl: (input) => buildAuthorizationUrl(baseUrl, input),
    exchangeCode: (input) => exchangeCode(baseUrl, input, fetchImpl),
    async revoke() {
      // the Phase 1 simulator has no /revoke endpoint yet; treat as already revoked.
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
