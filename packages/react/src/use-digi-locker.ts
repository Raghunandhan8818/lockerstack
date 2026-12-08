import type { IssuedDocument } from '@lockerstack/core';
import { useCallback, useEffect, useState } from 'react';

export type DigiLockerStatus =
  | 'idle'
  | 'authorizing'
  | 'processing'
  | 'ready'
  | 'denied'
  | 'cancelled'
  | 'expired'
  | 'failed';

export interface DigiLockerError {
  code: string;
  description?: string;
}

export interface UseDigiLockerOptions {
  sessionEndpoint: string;
  purpose: string;
  serviceName: string;
}

export interface UseDigiLockerResult {
  start(): void;
  status: DigiLockerStatus;
  documents?: IssuedDocument[];
  error?: DigiLockerError;
}

function mapErrorCodeToStatus(code: string): DigiLockerStatus {
  switch (code) {
    case 'authorization_denied':
      return 'denied';
    case 'authorization_cancelled':
      return 'cancelled';
    case 'session_expired':
      return 'expired';
    default:
      return 'failed';
  }
}

export function useDigiLocker(options: UseDigiLockerOptions): UseDigiLockerResult {
  const [status, setStatus] = useState<DigiLockerStatus>('idle');
  const [documents, setDocuments] = useState<IssuedDocument[] | undefined>(undefined);
  const [error, setError] = useState<DigiLockerError | undefined>(undefined);

  // Deliberately runs once on mount to detect a return from a redirect —
  // must not re-run if options change mid-lifecycle.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see comment above
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sid = params.get('sid');
    const errorCode = params.get('error');

    if (sid) {
      setStatus('processing');
      fetch(`${options.sessionEndpoint}/${sid}/documents`)
        .then(async (res) => {
          if (!res.ok) {
            setStatus('failed');
            setError({ code: 'documents_fetch_failed' });
            return;
          }
          const body = (await res.json()) as { documents?: IssuedDocument[] };
          if (!Array.isArray(body.documents)) {
            setStatus('failed');
            setError({ code: 'documents_fetch_failed' });
            return;
          }
          setDocuments(body.documents);
          setStatus('ready');
        })
        .catch(() => {
          setStatus('failed');
          setError({ code: 'documents_fetch_failed' });
        })
        .finally(() => {
          window.history.replaceState(null, '', window.location.pathname);
        });
      return;
    }

    if (errorCode) {
      const description = params.get('error_description');
      setStatus(mapErrorCodeToStatus(errorCode));
      setError({
        code: errorCode,
        ...(description !== null ? { description } : {}),
      });
      window.history.replaceState(null, '', window.location.pathname);
    }
    // Empty dependency array: this effect reads window.location once, on
    // mount, to detect a return from a redirect — it must not re-run when
    // options change.
  }, []);

  const start = useCallback(() => {
    setStatus('authorizing');
    fetch(options.sessionEndpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ purpose: options.purpose, serviceName: options.serviceName }),
    })
      .then(async (res) => {
        if (!res.ok) {
          setStatus('failed');
          setError({ code: 'session_create_failed' });
          return;
        }
        const body = (await res.json()) as { authorizeUrl?: string };
        if (!body.authorizeUrl) {
          setStatus('failed');
          setError({ code: 'session_create_failed' });
          return;
        }
        window.location.href = body.authorizeUrl;
      })
      .catch(() => {
        setStatus('failed');
        setError({ code: 'session_create_failed' });
      });
  }, [options.sessionEndpoint, options.purpose, options.serviceName]);

  return {
    start,
    status,
    ...(documents !== undefined ? { documents } : {}),
    ...(error !== undefined ? { error } : {}),
  };
}
