export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface Logger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
  child(bindings: Record<string, unknown>): Logger;
}

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const minLevel = (process.env.LOG_LEVEL as LogLevel | undefined) ?? 'info';
const jsonFormat = process.env.LOG_FORMAT === 'json';

function normalize(meta: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    result[key] = value instanceof Error ? value.message : value;
  }
  return result;
}

/** Структурированный логгер: каждая строка содержит сервис и переданные поля. */
export function createLogger(service: string, bindings: Record<string, unknown> = {}): Logger {
  const write = (level: LogLevel, message: string, meta: Record<string, unknown> = {}): void => {
    if (LEVEL_ORDER[level] < LEVEL_ORDER[minLevel]) return;
    const fields = normalize({ ...bindings, ...meta });
    const stream = level === 'error' || level === 'warn' ? process.stderr : process.stdout;
    if (jsonFormat) {
      stream.write(`${JSON.stringify({ time: new Date().toISOString(), level, service, message, ...fields })}\n`);
      return;
    }
    const time = new Date().toISOString().slice(11, 23);
    const extra = Object.keys(fields).length > 0 ? ` ${JSON.stringify(fields)}` : '';
    stream.write(`${time} ${level.toUpperCase().padEnd(5)} [${service}] ${message}${extra}\n`);
  };

  return {
    debug: (message, meta) => write('debug', message, meta),
    info: (message, meta) => write('info', message, meta),
    warn: (message, meta) => write('warn', message, meta),
    error: (message, meta) => write('error', message, meta),
    child: (extra) => createLogger(service, { ...bindings, ...extra }),
  };
}
