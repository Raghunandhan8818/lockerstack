import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDigiLocker } from './use-digi-locker.js';

function setLocation(search: string) {
  window.history.replaceState(null, '', `/app${search}`);
}

const originalLocation = window.location;

describe('useDigiLocker', () => {
  beforeEach(() => {
    setLocation('');
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    // The "start()" test below replaces window.location wholesale (losing
    // .search/.pathname) to spy on href assignment. happy-dom shares one
    // window across every test in this file, so that replacement leaks
    // into later tests unless restored here.
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
      configurable: true,
    });
  });

  it('starts idle when the URL has neither sid nor error', () => {
    const { result } = renderHook(() =>
      useDigiLocker({ sessionEndpoint: '/dl/session', purpose: 'p', serviceName: 's' }),
    );
    expect(result.current.status).toBe('idle');
  });

  it('start() POSTs to sessionEndpoint and navigates to the returned authorizeUrl', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'sess-1', authorizeUrl: 'https://simulator.test/authorize' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    delete (window as unknown as { location?: unknown }).location;
    (window as unknown as { location: { href: string } }).location = { href: '' };

    const { result } = renderHook(() =>
      useDigiLocker({ sessionEndpoint: '/dl/session', purpose: 'p', serviceName: 's' }),
    );
    result.current.start();

    await waitFor(() => expect(window.location.href).toBe('https://simulator.test/authorize'));
    expect(fetchMock).toHaveBeenCalledWith(
      '/dl/session',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ purpose: 'p', serviceName: 's' }),
      }),
    );
  });

  it('fetches documents and resolves ready when the URL has ?sid=', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        user: { digilockerid: 'dl-1', name: 'Test', dob: '01011990' },
        documents: [
          {
            name: 'PAN',
            uri: 'u',
            doctype: 'PANCR',
            issuerid: 'i',
            issuer: 'x',
            mime: 'application/pdf',
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    setLocation('?sid=sess-1');

    const { result } = renderHook(() =>
      useDigiLocker({ sessionEndpoint: '/dl/session', purpose: 'p', serviceName: 's' }),
    );

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.documents).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith('/dl/session/sess-1/documents');
    expect(window.location.search).toBe('');
  });

  it('resolves failed when the documents fetch is not ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    setLocation('?sid=sess-1');

    const { result } = renderHook(() =>
      useDigiLocker({ sessionEndpoint: '/dl/session', purpose: 'p', serviceName: 's' }),
    );

    await waitFor(() => expect(result.current.status).toBe('failed'));
  });

  it('maps a known error code from the URL to its status', async () => {
    setLocation('?error=authorization_denied');
    const { result } = renderHook(() =>
      useDigiLocker({ sessionEndpoint: '/dl/session', purpose: 'p', serviceName: 's' }),
    );
    await waitFor(() => expect(result.current.status).toBe('denied'));
    expect(result.current.error?.code).toBe('authorization_denied');
    expect(window.location.search).toBe('');
  });

  it('maps an unrecognized error code to failed', async () => {
    setLocation('?error=some_unknown_code');
    const { result } = renderHook(() =>
      useDigiLocker({ sessionEndpoint: '/dl/session', purpose: 'p', serviceName: 's' }),
    );
    await waitFor(() => expect(result.current.status).toBe('failed'));
  });

  it('resolves failed, without navigating, when start() gets a non-ok response', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: 'bad_request' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const hrefSpy = vi.fn();
    Object.defineProperty(window, 'location', {
      value: {
        ...originalLocation,
        set href(v: string) {
          hrefSpy(v);
        },
      },
      writable: true,
      configurable: true,
    });

    const { result } = renderHook(() =>
      useDigiLocker({ sessionEndpoint: '/dl/session', purpose: 'p', serviceName: 's' }),
    );
    result.current.start();

    await waitFor(() => expect(result.current.status).toBe('failed'));
    expect(result.current.error?.code).toBe('session_create_failed');
    expect(hrefSpy).not.toHaveBeenCalled();
  });

  it('resolves failed when the documents response is ok but missing a documents array', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue({ ok: true, json: async () => ({ user: { digilockerid: 'dl-1' } }) }),
    );
    setLocation('?sid=sess-1');

    const { result } = renderHook(() =>
      useDigiLocker({ sessionEndpoint: '/dl/session', purpose: 'p', serviceName: 's' }),
    );

    await waitFor(() => expect(result.current.status).toBe('failed'));
    expect(result.current.documents).toBeUndefined();
  });
});
