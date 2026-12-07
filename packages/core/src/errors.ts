export interface LockerStackErrorOptions {
  upstreamError?: string;
  upstreamErrorDescription?: string;
  cause?: unknown;
}

export abstract class LockerStackError extends Error {
  abstract readonly code: string;
  readonly upstreamError: string | undefined;
  readonly upstreamErrorDescription: string | undefined;

  constructor(message: string, options?: LockerStackErrorOptions) {
    super(message, { cause: options?.cause });
    this.name = this.constructor.name;
    this.upstreamError = options?.upstreamError;
    this.upstreamErrorDescription = options?.upstreamErrorDescription;
  }
}

export class AuthorizationDenied extends LockerStackError {
  readonly code = 'authorization_denied' as const;
}

export class AuthorizationCancelled extends LockerStackError {
  readonly code = 'authorization_cancelled' as const;
}

export class SessionExpired extends LockerStackError {
  readonly code = 'session_expired' as const;
}

export class StateMismatch extends LockerStackError {
  readonly code = 'state_mismatch' as const;
}

export class CallbackReplayed extends LockerStackError {
  readonly code = 'callback_replayed' as const;
}

export class ConsentExpired extends LockerStackError {
  readonly code = 'consent_expired' as const;
}

export class TokenInvalid extends LockerStackError {
  readonly code = 'token_invalid' as const;
}

export class InsufficientScope extends LockerStackError {
  readonly code = 'insufficient_scope' as const;
}

export class DocumentNotFound extends LockerStackError {
  readonly code = 'document_not_found' as const;
}

export class PullPending extends LockerStackError {
  readonly code = 'pull_pending' as const;
}

export class HmacMismatch extends LockerStackError {
  readonly code = 'hmac_mismatch' as const;
}

export class ConfigurationError extends LockerStackError {
  readonly code = 'configuration_error' as const;
}

export class SpecMismatch extends LockerStackError {
  readonly code = 'spec_mismatch' as const;
}

export class UpstreamUnavailable extends LockerStackError {
  readonly code = 'upstream_unavailable' as const;
  readonly httpStatus: number;

  constructor(message: string, httpStatus: number, options?: LockerStackErrorOptions) {
    super(message, options);
    this.httpStatus = httpStatus;
  }
}
