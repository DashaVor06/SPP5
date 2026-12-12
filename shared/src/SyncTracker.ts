import type { DatabaseSync } from 'node:sqlite';
import { queryOne } from './database';
import type { Logger } from './logger';

export type SyncStatus = 'IDLE' | 'RUNNING' | 'OK' | 'FAILED';

export interface DataSourceInfo {
  id: string;
  name: string;
  url: string;
  status: SyncStatus;
  recordCount: number;
  lastSyncAt: string | null;
  lastError: string | null;
  durationMs: number | null;
  progressDone: number;
  progressTotal: number;
}

export interface SyncResult {
  recordCount: number;
  /** Частичный успех: часть данных не удалось получить. */
  warning?: string;
}

export type SyncTask = (reportProgress: (done: number, total: number) => void) => Promise<SyncResult>;

interface SyncStateRow {
  status: SyncStatus;
  record_count: number;
  last_sync_at: string | null;
  last_error: string | null;
  duration_ms: number | null;
}

/**
 * Автоматизированный сбор данных: запуск при старте (если данных нет или они устарели),
 * периодическое обновление, ручной запуск через мутацию. Состояние хранится в БД, поэтому
 * после перезапуска сервис продолжает отдавать ранее собранные данные даже при недоступном источнике.
 */
export class SyncTracker {
  private info: DataSourceInfo;
  private running: Promise<DataSourceInfo> | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: DatabaseSync,
    descriptor: { id: string; name: string; url: string },
    private readonly task: SyncTask,
    private readonly logger: Logger,
    private readonly onCompleted: () => void = () => undefined,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS sync_state (
      source TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      record_count INTEGER NOT NULL DEFAULT 0,
      last_sync_at TEXT,
      last_error TEXT,
      duration_ms INTEGER
    )`);
    const row = queryOne<SyncStateRow>(db, 'SELECT * FROM sync_state WHERE source = ?', [descriptor.id]);
    this.info = {
      ...descriptor,
      status: row ? (row.status === 'RUNNING' ? 'FAILED' : row.status) : 'IDLE',
      recordCount: row?.record_count ?? 0,
      lastSyncAt: row?.last_sync_at ?? null,
      lastError: row?.status === 'RUNNING' ? 'Previous sync was interrupted' : (row?.last_error ?? null),
      durationMs: row?.duration_ms ?? null,
      progressDone: 0,
      progressTotal: 0,
    };
  }

  get snapshot(): DataSourceInfo {
    return { ...this.info };
  }

  /** Запускает сбор; если он уже идёт — возвращает текущий (защита от параллельных запусков). */
  run(): Promise<DataSourceInfo> {
    if (!this.running) {
      this.running = this.execute().finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  startSchedule(intervalMinutes: number): void {
    const intervalMs = intervalMinutes * 60_000;
    const lastSync = this.info.lastSyncAt ? Date.parse(this.info.lastSyncAt) : 0;
    const stale = Date.now() - lastSync > intervalMs;
    if (this.info.recordCount === 0 || stale || this.info.status === 'FAILED') {
      void this.run();
    }
    this.timer = setInterval(() => void this.run(), intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async execute(): Promise<DataSourceInfo> {
    const started = Date.now();
    this.update({ status: 'RUNNING', progressDone: 0, progressTotal: 0, lastError: null });
    this.logger.info('data sync started', { source: this.info.id });

    try {
      const result = await this.task((done, total) => this.update({ progressDone: done, progressTotal: total }));
      const durationMs = Date.now() - started;
      this.update({
        status: 'OK',
        recordCount: result.recordCount,
        lastSyncAt: new Date().toISOString(),
        lastError: result.warning ?? null,
        durationMs,
      });
      this.logger.info('data sync finished', { source: this.info.id, records: result.recordCount, durationMs });
      this.onCompleted();
    } catch (error) {
      const durationMs = Date.now() - started;
      // Старые данные остаются в БД — сервис продолжает работать (graceful degradation).
      this.update({ status: 'FAILED', lastError: (error as Error).message, durationMs });
      this.logger.error('data sync failed, serving previously collected data', { source: this.info.id, error });
    }
    return this.snapshot;
  }

  private update(patch: Partial<DataSourceInfo>): void {
    this.info = { ...this.info, ...patch };
    if (patch.status !== undefined || patch.recordCount !== undefined) this.persist();
  }

  private persist(): void {
    this.db
      .prepare(
        `INSERT INTO sync_state (source, status, record_count, last_sync_at, last_error, duration_ms)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(source) DO UPDATE SET status = excluded.status, record_count = excluded.record_count,
           last_sync_at = excluded.last_sync_at, last_error = excluded.last_error, duration_ms = excluded.duration_ms`,
      )
      .run(
        this.info.id,
        this.info.status,
        this.info.recordCount,
        this.info.lastSyncAt,
        this.info.lastError,
        this.info.durationMs,
      );
  }
}
