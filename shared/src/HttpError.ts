export class HttpError extends Error {
  constructor(
    readonly url: string,
    readonly status: number,
    readonly retryAfterMs?: number,
  ) {
    super(`HTTP ${status} for ${url}`);
    this.name = 'HttpError';
  }

  get retryable(): boolean {
    return this.status === 429 || this.status >= 500;
  }
}
