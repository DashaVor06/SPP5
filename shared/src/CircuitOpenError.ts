export class CircuitOpenError extends Error {
  constructor(readonly target: string) {
    super(`Circuit breaker for "${target}" is open: requests are temporarily rejected`);
    this.name = 'CircuitOpenError';
  }
}
