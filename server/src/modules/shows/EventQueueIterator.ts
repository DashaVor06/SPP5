import type { EventEmitter } from 'node:events';

const MAX_BUFFERED = 100;

/**
 * Асинхронный итератор над событиями EventEmitter для GraphQL-подписок.
 * Буферизует события, пока клиент их не забрал, и снимает слушателя при отписке.
 */
export class EventQueueIterator<T> implements AsyncIterableIterator<T> {
  private readonly queue: T[] = [];
  private readonly waiting: ((result: IteratorResult<T>) => void)[] = [];
  private closed = false;
  private readonly listener = (payload: T): void => this.push(payload);

  constructor(
    private readonly emitter: EventEmitter,
    private readonly event: string,
    private readonly filter: (payload: T) => boolean = () => true,
  ) {
    emitter.on(event, this.listener);
  }

  [Symbol.asyncIterator](): AsyncIterableIterator<T> {
    return this;
  }

  next(): Promise<IteratorResult<T>> {
    if (this.queue.length > 0) return Promise.resolve({ value: this.queue.shift() as T, done: false });
    if (this.closed) return Promise.resolve({ value: undefined, done: true });
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  return(): Promise<IteratorResult<T>> {
    this.closed = true;
    this.emitter.off(this.event, this.listener);
    for (const resolve of this.waiting.splice(0)) resolve({ value: undefined, done: true });
    this.queue.length = 0;
    return Promise.resolve({ value: undefined, done: true });
  }

  private push(payload: T): void {
    if (this.closed || !this.filter(payload)) return;
    const resolve = this.waiting.shift();
    if (resolve) {
      resolve({ value: payload, done: false });
      return;
    }
    if (this.queue.length >= MAX_BUFFERED) this.queue.shift();
    this.queue.push(payload);
  }
}
