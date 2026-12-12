import { setTimeout as sleep } from 'node:timers/promises';
import { CircuitBreaker } from './CircuitBreaker';
import { CircuitOpenError } from './CircuitOpenError';
import { HttpError } from './HttpError';
import type { Logger } from './logger';

export interface FetchJsonOptions {
  retries?: number;
  timeoutMs?: number;
  backoffMs?: number;
  /** 404 — не ошибка, а «данных больше нет» (например, последняя страница). */
  allowNotFound?: boolean;
  breaker?: CircuitBreaker;
  logger?: Logger;
}

function isRetryable(error: unknown): boolean {
  if (error instanceof CircuitOpenError) return false;
  if (error instanceof HttpError) return error.retryable;
  return true; // сетевые ошибки и таймауты
}

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  return Number.isFinite(seconds) ? seconds * 1000 : undefined;
}

/**
 * Загрузка JSON из внешнего источника: таймаут, повторы с экспоненциальной задержкой и джиттером,
 * учёт Retry-After, защита circuit breaker'ом.
 */
export async function fetchJson<T>(url: string, options: FetchJsonOptions = {}): Promise<T | null> {
  const { retries = 4, timeoutMs = 20_000, backoffMs = 500, allowNotFound = false, breaker, logger } = options;

  const attemptOnce = async (): Promise<T | null> => {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: 'application/json', 'user-agent': 'lab5-graphql-collector/1.0' },
      redirect: 'follow',
    });
    if (response.status === 404 && allowNotFound) return null;
    if (!response.ok) {
      throw new HttpError(url, response.status, parseRetryAfter(response.headers.get('retry-after')));
    }
    return (await response.json()) as T;
  };

  for (let attempt = 0; ; attempt += 1) {
    try {
      return breaker ? await breaker.execute(attemptOnce) : await attemptOnce();
    } catch (error) {
      if (attempt >= retries || !isRetryable(error)) throw error;
      const retryAfter = error instanceof HttpError ? error.retryAfterMs : undefined;
      const delay = retryAfter ?? backoffMs * 2 ** attempt + Math.round(Math.random() * backoffMs);
      logger?.warn('external request failed, retrying', { url, attempt: attempt + 1, delayMs: delay, error });
      await sleep(delay);
    }
  }
}
