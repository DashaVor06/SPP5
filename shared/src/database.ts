import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

export type SqlParam = SQLInputValue;

/** Открывает SQLite-базу сервиса с настройками для быстрого чтения (WAL, кэш страниц в памяти). */
export function openDatabase(file: string): DatabaseSync {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA temp_store = MEMORY;
    PRAGMA cache_size = -32000;
    PRAGMA busy_timeout = 5000;
  `);
  return db;
}

export function runInTransaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function queryAll<T>(db: DatabaseSync, sql: string, params: SqlParam[] = []): T[] {
  return db.prepare(sql).all(...params) as unknown as T[];
}

export function queryOne<T>(db: DatabaseSync, sql: string, params: SqlParam[] = []): T | undefined {
  return db.prepare(sql).get(...params) as unknown as T | undefined;
}

/** Строит FTS5-запрос из пользовательского ввода: каждое слово ищется по префиксу, слова через AND. */
export function toFtsQuery(search: string | null | undefined): string | null {
  if (!search) return null;
  const tokens = search.normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? [];
  if (tokens.length === 0) return null;
  return tokens
    .slice(0, 8)
    .map((token) => `"${token}"*`)
    .join(' AND ');
}
