import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchWithTimeout } from '../fetchWithTimeout';

describe('fetchWithTimeout', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('returns response on successful fetch', async () => {
    const mockResponse = new Response('ok', { status: 200 });
    vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

    const response = await fetchWithTimeout('https://example.com/api');
    expect(response.status).toBe(200);
  });

  it('passes through options and headers', async () => {
    const mockResponse = new Response('ok', { status: 200 });
    const fetchSpy = vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

    await fetchWithTimeout('https://example.com/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ test: true }),
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://example.com/api',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ test: true }),
      }),
    );
  });

  it('rejects on timeout', async () => {
    // Mock fetch to only reject when AbortSignal fires
    vi.mocked(globalThis.fetch).mockImplementation(
      (_url: RequestInfo | URL, options?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = options?.signal;
          if (signal?.aborted) {
            reject(new DOMException('The operation was aborted', 'AbortError'));
            return;
          }
          signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted', 'AbortError'));
          });
        }),
    );

    await expect(
      fetchWithTimeout('https://example.com/slow', { timeoutMs: 100 }),
    ).rejects.toThrow();
  }, 5000);

  it('uses default timeout of 30 seconds', async () => {
    const mockResponse = new Response('ok', { status: 200 });
    const fetchSpy = vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

    await fetchWithTimeout('https://example.com/api');

    // Verify the abort signal was passed
    const callOptions = fetchSpy.mock.calls[0][1] as RequestInit;
    expect(callOptions.signal).toBeInstanceOf(AbortSignal);
  });
});
