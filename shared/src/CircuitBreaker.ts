import { CircuitOpenError } from './CircuitOpenError';
import type { Logger } from './logger';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerOptions {
  /** Сколько ошибок подряд переводит предохранитель в OPEN. */
  failureThreshold: number;
  /** Через сколько миллисекунд OPEN → HALF_OPEN (пробный запрос). */
  resetTimeoutMs: number;
}

/**
 * Circuit breaker: при серии отказов зависимости перестаёт её вызывать на время resetTimeoutMs,
 * чтобы не тратить ресурсы и быстро возвращать ошибку (fail fast).
 */
export class CircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private consecutiveFailures = 0;
  private openedAt = 0;

  constructor(
    private readonly target: string,
    private readonly options: CircuitBreakerOptions,
    private readonly logger?: Logger,
  ) {}

  get currentState(): CircuitState {
    return this.state;
  }

  async execute<T>(action: () => Promise<T>): Promise<T> {
    if (this.state === 'OPEN') {
      if (Date.now() - this.openedAt < this.options.resetTimeoutMs) {
        throw new CircuitOpenError(this.target);
      }
      this.transition('HALF_OPEN');
    }

    try {
      const result = await action();
      this.consecutiveFailures = 0;
      if (this.state !== 'CLOSED') this.transition('CLOSED');
      return result;
    } catch (error) {
      this.consecutiveFailures += 1;
      if (this.state === 'HALF_OPEN' || this.consecutiveFailures >= this.options.failureThreshold) {
        this.openedAt = Date.now();
        this.transition('OPEN');
      }
      throw error;
    }
  }

  private transition(next: CircuitState): void {
    if (this.state === next) return;
    this.logger?.warn(`circuit breaker ${this.target}: ${this.state} -> ${next}`);
    this.state = next;
  }
}
