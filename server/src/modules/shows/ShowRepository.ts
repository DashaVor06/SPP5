import type { DatabaseSync } from 'node:sqlite';
import { queryAll, queryOne, runInTransaction, toFtsQuery, WhereBuilder, type PageWindow } from '@lab5/shared';
import type { FacetRow, ReviewRow, ShowFilter, ShowRow, ShowSort, ShowSortField } from './types';

const SORT_COLUMNS: Record<ShowSortField, string> = {
  NAME: 'name COLLATE NOCASE',
  RATING: 'rating',
  PREMIERED: 'premiered',
  RUNTIME: 'runtime',
  POPULARITY: 'weight',
};

const COLUMNS: (keyof ShowRow)[] = [
  'id', 'name', 'type', 'language', 'status', 'runtime', 'premiered', 'ended', 'year', 'rating', 'weight',
  'official_site', 'image_url', 'summary', 'imdb_id', 'schedule_time', 'schedule_days', 'genres', 'network_key',
  'network_name', 'network_kind', 'country_code', 'updated',
];

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

export class ShowRepository {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS shows (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT, language TEXT, status TEXT,
        runtime INTEGER, premiered TEXT, ended TEXT, year INTEGER,
        rating REAL, weight INTEGER,
        official_site TEXT, image_url TEXT, summary TEXT, imdb_id TEXT,
        schedule_time TEXT, schedule_days TEXT NOT NULL DEFAULT '[]',
        genres TEXT NOT NULL DEFAULT '[]',
        network_key TEXT, network_name TEXT, network_kind TEXT, country_code TEXT,
        updated INTEGER
      );
      CREATE TABLE IF NOT EXISTS show_genres (
        show_id INTEGER NOT NULL,
        genre TEXT NOT NULL,
        PRIMARY KEY (show_id, genre)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        show_id INTEGER NOT NULL,
        author TEXT NOT NULL,
        text TEXT NOT NULL,
        score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 10),
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS favorites (
        show_id INTEGER PRIMARY KEY,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_show_genres_genre ON show_genres(genre, show_id);
      CREATE INDEX IF NOT EXISTS idx_shows_rating ON shows(rating);
      CREATE INDEX IF NOT EXISTS idx_shows_weight ON shows(weight);
      CREATE INDEX IF NOT EXISTS idx_shows_year ON shows(year);
      CREATE INDEX IF NOT EXISTS idx_shows_premiered ON shows(premiered);
      CREATE INDEX IF NOT EXISTS idx_shows_status ON shows(status);
      CREATE INDEX IF NOT EXISTS idx_shows_language ON shows(language);
      CREATE INDEX IF NOT EXISTS idx_shows_country ON shows(country_code);
      CREATE INDEX IF NOT EXISTS idx_shows_network ON shows(network_key);
      CREATE INDEX IF NOT EXISTS idx_reviews_show ON reviews(show_id, created_at);
      CREATE VIRTUAL TABLE IF NOT EXISTS shows_fts USING fts5(name, summary, genres, network);
    `);
  }

  /** Вставка/обновление пачки сериалов (страница TVMaze) в одной транзакции. */
  upsertMany(rows: ShowRow[]): void {
    runInTransaction(this.db, () => {
      const upsert = this.db.prepare(
        `INSERT INTO shows (${COLUMNS.join(', ')}) VALUES (${placeholders(COLUMNS.length)})
         ON CONFLICT(id) DO UPDATE SET ${COLUMNS.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ')}`,
      );
      const clearGenres = this.db.prepare('DELETE FROM show_genres WHERE show_id = ?');
      const insertGenre = this.db.prepare('INSERT OR IGNORE INTO show_genres (show_id, genre) VALUES (?, ?)');
      for (const row of rows) {
        upsert.run(...COLUMNS.map((column) => row[column]));
        clearGenres.run(row.id);
        for (const genre of JSON.parse(row.genres) as string[]) insertGenre.run(row.id, genre);
      }
    });
  }

  rebuildSearchIndex(): void {
    runInTransaction(this.db, () => {
      this.db.exec(`
        DELETE FROM shows_fts;
        INSERT INTO shows_fts (rowid, name, summary, genres, network)
          SELECT id, name, COALESCE(summary, ''), genres, COALESCE(network_name, '') FROM shows;
      `);
    });
  }

  count(): number {
    return queryOne<{ total: number }>(this.db, 'SELECT COUNT(*) AS total FROM shows')?.total ?? 0;
  }

  findPage(
    search: string | null | undefined,
    filter: ShowFilter | null | undefined,
    sort: ShowSort | null | undefined,
    window: PageWindow,
  ): { rows: ShowRow[]; total: number } {
    const where = new WhereBuilder();
    const fts = toFtsQuery(search);
    if (fts) where.add('id IN (SELECT rowid FROM shows_fts WHERE shows_fts MATCH ?)', fts);
    if (filter?.genres?.length) {
      where.add(`id IN (SELECT show_id FROM show_genres WHERE genre IN (${placeholders(filter.genres.length)}))`, ...filter.genres);
    }
    where
      .in('status', filter?.statuses)
      .in('type', filter?.types)
      .in('language', filter?.languages)
      .in('country_code', filter?.countryCodes)
      .addIf(filter?.networkKind, 'network_kind = ?', filter?.networkKind ?? null)
      .addIf(filter?.minRating, 'rating >= ?', filter?.minRating ?? null)
      .addIf(filter?.maxRating, 'rating <= ?', filter?.maxRating ?? null)
      .addIf(filter?.yearFrom, 'year >= ?', filter?.yearFrom ?? null)
      .addIf(filter?.yearTo, 'year <= ?', filter?.yearTo ?? null)
      .addIf(filter?.favoritesOnly, 'id IN (SELECT show_id FROM favorites)');

    const column = SORT_COLUMNS[sort?.field ?? 'POPULARITY'];
    const direction = (sort?.direction ?? 'DESC') === 'DESC' ? 'DESC' : 'ASC';
    const plainColumn = column.split(' ')[0];
    const total = queryOne<{ total: number }>(this.db, `SELECT COUNT(*) AS total FROM shows ${where.toSql()}`, where.params);
    const rows = queryAll<ShowRow>(
      this.db,
      `SELECT * FROM shows ${where.toSql()}
       ORDER BY (${plainColumn} IS NULL), ${column} ${direction}, id ASC LIMIT ? OFFSET ?`,
      [...where.params, window.pageSize, window.offset],
    );
    return { rows, total: total?.total ?? 0 };
  }

  findByIds(ids: readonly number[]): ShowRow[] {
    if (ids.length === 0) return [];
    return queryAll<ShowRow>(this.db, `SELECT * FROM shows WHERE id IN (${placeholders(ids.length)})`, [...ids]);
  }

  findSimilar(show: ShowRow, limit: number): ShowRow[] {
    const [genre] = JSON.parse(show.genres) as string[];
    if (!genre) return [];
    return queryAll<ShowRow>(
      this.db,
      `SELECT s.* FROM show_genres g JOIN shows s ON s.id = g.show_id
       WHERE g.genre = ? AND s.id <> ? AND s.rating IS NOT NULL
       ORDER BY s.rating DESC, s.weight DESC LIMIT ?`,
      [genre, show.id, limit],
    );
  }

  facet(column: 'status' | 'type' | 'language', limit = 50): FacetRow[] {
    return queryAll<FacetRow>(
      this.db,
      `SELECT ${column} AS value, COUNT(*) AS count FROM shows WHERE ${column} IS NOT NULL
       GROUP BY ${column} ORDER BY count DESC LIMIT ?`,
      [limit],
    );
  }

  genreFacet(countryCode?: string, limit = 100): FacetRow[] {
    const where = countryCode ? 'WHERE s.country_code = ?' : '';
    return queryAll<FacetRow>(
      this.db,
      `SELECT g.genre AS value, COUNT(*) AS count FROM show_genres g JOIN shows s ON s.id = g.show_id ${where}
       GROUP BY g.genre ORDER BY count DESC LIMIT ?`,
      countryCode ? [countryCode, limit] : [limit],
    );
  }

  countByCountry(codes: readonly string[]): Map<string, number> {
    const rows = queryAll<{ code: string; total: number }>(
      this.db,
      `SELECT country_code AS code, COUNT(*) AS total FROM shows
       WHERE country_code IN (${placeholders(codes.length)}) GROUP BY country_code`,
      [...codes],
    );
    return new Map(rows.map((row) => [row.code, row.total]));
  }

  countByNetwork(keys: readonly string[]): Map<string, number> {
    const rows = queryAll<{ key: string; total: number }>(
      this.db,
      `SELECT network_key AS key, COUNT(*) AS total FROM shows
       WHERE network_key IN (${placeholders(keys.length)}) GROUP BY network_key`,
      [...keys],
    );
    return new Map(rows.map((row) => [row.key, row.total]));
  }

  // ---------- отзывы ----------

  reviewsPage(showId: number, window: PageWindow): { rows: ReviewRow[]; total: number } {
    const total = queryOne<{ total: number }>(this.db, 'SELECT COUNT(*) AS total FROM reviews WHERE show_id = ?', [showId]);
    const rows = queryAll<ReviewRow>(
      this.db,
      'SELECT * FROM reviews WHERE show_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?',
      [showId, window.pageSize, window.offset],
    );
    return { rows, total: total?.total ?? 0 };
  }

  latestReviews(limit: number): ReviewRow[] {
    return queryAll<ReviewRow>(this.db, 'SELECT * FROM reviews ORDER BY id DESC LIMIT ?', [limit]);
  }

  reviewStats(showIds: readonly number[]): Map<number, { count: number; average: number | null }> {
    const rows = queryAll<{ show_id: number; count: number; average: number | null }>(
      this.db,
      `SELECT show_id, COUNT(*) AS count, AVG(score) AS average FROM reviews
       WHERE show_id IN (${placeholders(showIds.length)}) GROUP BY show_id`,
      [...showIds],
    );
    return new Map(rows.map((row) => [row.show_id, { count: row.count, average: row.average }]));
  }

  addReview(showId: number, author: string, text: string, score: number): ReviewRow {
    const createdAt = new Date().toISOString();
    const result = this.db
      .prepare('INSERT INTO reviews (show_id, author, text, score, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(showId, author, text, score, createdAt);
    return { id: Number(result.lastInsertRowid), show_id: showId, author, text, score, created_at: createdAt };
  }

  deleteReview(id: number): boolean {
    return Number(this.db.prepare('DELETE FROM reviews WHERE id = ?').run(id).changes) > 0;
  }

  // ---------- избранное ----------

  favoriteIds(showIds: readonly number[]): Set<number> {
    const rows = queryAll<{ show_id: number }>(
      this.db,
      `SELECT show_id FROM favorites WHERE show_id IN (${placeholders(showIds.length)})`,
      [...showIds],
    );
    return new Set(rows.map((row) => row.show_id));
  }

  toggleFavorite(showId: number): boolean {
    const removed = Number(this.db.prepare('DELETE FROM favorites WHERE show_id = ?').run(showId).changes) > 0;
    if (removed) return false;
    this.db.prepare('INSERT INTO favorites (show_id, created_at) VALUES (?, ?)').run(showId, new Date().toISOString());
    return true;
  }
}
