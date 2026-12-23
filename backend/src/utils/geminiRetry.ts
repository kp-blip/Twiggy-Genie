const RETRY_DELAYS_MS = [6000, 12000, 20000];

function isRetryableGeminiError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return /\b(429|503)\b/.test(String(error));
  }

  const apiError = error as { status?: unknown; code?: unknown; message?: unknown };
  return [apiError.status, apiError.code, apiError.message].some((value) =>
    /\b(429|503)\b/.test(String(value ?? ''))
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withGeminiRetry<T>(
  request: () => Promise<T>,
  shouldRetryResult?: (result: T) => boolean
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await request();
      if (!shouldRetryResult?.(result) || attempt >= RETRY_DELAYS_MS.length) {
        return result;
      }
    } catch (error) {
      if (!isRetryableGeminiError(error) || attempt >= RETRY_DELAYS_MS.length) {
        throw error;
      }
    }

    await sleep(RETRY_DELAYS_MS[attempt]);
  }
}
