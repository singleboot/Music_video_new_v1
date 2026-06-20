/**
 * Fetch with an automatic timeout via AbortController.
 *
 * If the request takes longer than `timeoutMs` the promise rejects with a
 * `DOMException('The operation was aborted')` which callers can check via
 * `err.name === 'AbortError'`.
 *
 * Default timeout: 30 seconds.
 */
export async function fetchWithTimeout(
  url: string,
  options: RequestInit & { timeoutMs?: number } = {},
): Promise<Response> {
  const { timeoutMs = 30_000, ...init } = options;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    return response;
  } finally {
    clearTimeout(timer);
  }
}
