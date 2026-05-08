export interface RetryChunkOptions<T, R> {
  items: T[];
  initialChunkSize: number;
  minChunkSize?: number;
  maxAttempts?: number;
  baseDelayMs?: number;
  runChunk: (chunk: T[]) => Promise<R[]>;
}

export async function runChunkedWithRetry<T, R>({
  items,
  initialChunkSize,
  minChunkSize = 1,
  maxAttempts = 5,
  baseDelayMs = 2000,
  runChunk,
}: RetryChunkOptions<T, R>): Promise<R[]> {
  const results: R[] = [];
  let chunkSize = initialChunkSize;

  for (let index = 0; index < items.length;) {
    const chunk = items.slice(index, index + chunkSize);
    try {
      results.push(...(await retryOpenAICall(() => runChunk(chunk), maxAttempts, baseDelayMs)));
      index += chunk.length;
      continue;
    } catch (error) {
      if (chunkSize > minChunkSize && isRetryableOpenAIError(error)) {
        chunkSize = Math.max(minChunkSize, Math.floor(chunkSize / 2));
        await sleep(baseDelayMs);
        continue;
      }
      throw error;
    }
  }

  return results;
}

async function retryOpenAICall<T>(fn: () => Promise<T>, maxAttempts: number, baseDelayMs: number): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isRetryableOpenAIError(error) || attempt === maxAttempts) break;
      await sleep(delayForAttempt(baseDelayMs, attempt));
    }
  }
  throw lastError;
}

function isRetryableOpenAIError(error: unknown): boolean {
  const maybeError = error as { status?: number; code?: string; error?: { code?: string }; message?: string };
  const code = maybeError.code ?? maybeError.error?.code ?? "";
  if (/insufficient_quota|billing/i.test(code) || /insufficient_quota|billing/i.test(maybeError.message ?? "")) return false;
  return maybeError.status === 408 || maybeError.status === 409 || maybeError.status === 429 || Number(maybeError.status) >= 500;
}

function delayForAttempt(baseDelayMs: number, attempt: number): number {
  const jitter = Math.floor(Math.random() * 500);
  return Math.min(60_000, baseDelayMs * 2 ** (attempt - 1) + jitter);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
