import type { DatabaseSync } from 'node:sqlite';
import { queryAll, queryOne, runInTransaction, toFtsQuery, WhereBuilder, type PageWindow } from '@lab5/shared';
import type { FacetRow, UniversityFilter, UniversityRow, UniversitySort, UniversitySortField } from './types';

const SORT_COLUMNS: Record<UniversitySortField, string> = {
  NAME: 'name',
  COUNTRY: 'country_name',
  DOMAIN: 'primary_domain',
};

const COLUMNS: (keyof UniversityRow)[] = [
  'id', 'name', 'country_code', 'country_name', 'state_province', 'domains', 'web_pages', 'primary_domain', 'domain_zone',
];

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

export class UniversityRepository {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS universities (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        country_code TEXT NOT NULL,
        country_name TEXT NOT NULL,
        state_province TEXT,
        domains TEXT NOT NULL,
        web_pages TEXT NOT NULL,
        primary_domain TEXT,
        domain_zone TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_universities_country ON universities(country_code, name);
      CREATE INDEX IF NOT EXISTS idx_universities_name ON universities(name COLLATE NOCASE);
      CREATE INDEX IF NOT EXISTS idx_universities_zone ON universities(domain_zone);
      CREATE VIRTUAL TABLE IF NOT EXISTS universities_fts USING fts5(id UNINDEXED, name, country, state, domains);
    `);
  }

  replaceAll(rows: UniversityRow[]): void {
    runInTransaction(this.db, () => {
      this.db.exec('DELETE FROM universities; DELETE FROM universities_fts;');
      const insert = this.db.prepare(
        `INSERT OR IGNORE INTO universities (${COLUMNS.join(', ')}) VALUES (${placeholders(COLUMNS.length)})`,
      );
      for (const row of rows) insert.run(...COLUMNS.map((column) => row[column]));
      this.db.exec(`
        INSERT INTO universities_fts (id, name, country, state, domains)
          SELECT id, name, country_name, COALESCE(state_province, ''), domains FROM universities
      `);
    });
  }

  count(): number {
    return queryOne<{ total: number }>(this.db, 'SELECT COUNT(*) AS total FROM universities')?.total ?? 0;
  }

  findPage(
    search: string | null | undefined,
    filter: UniversityFilter | null | undefined,
    sort: UniversitySort | null | undefined,
    window: PageWindow,
  ): { rows: UniversityRow[]; total: number } {
    const where = new WhereBuilder();
    const fts = toFtsQuery(search);
    if (fts) where.add('id IN (SELECT id FROM universities_fts WHERE universities_fts MATCH ?)', fts);
    where
      .in('country_code', filter?.countryCodes)
      .in('domain_zone', filter?.domainZones)
      .addIf(filter?.stateProvince, 'state_province = ?', filter?.stateProvince ?? null);
    if (filter?.hasStateProvince === true) where.add('state_province IS NOT NULL');
    if (filter?.hasStateProvince === false) where.add('state_province IS NULL');

    const column = SORT_COLUMNS[sort?.field ?? 'NAME'];
    const direction = sort?.direction === 'DESC' ? 'DESC' : 'ASC';
    const total = queryOne<{ total: number }>(this.db, `SELECT COUNT(*) AS total FROM universities ${where.toSql()}`, where.params);
    const rows = queryAll<UniversityRow>(
      this.db,
      `SELECT * FROM universities ${where.toSql()}
       ORDER BY (${column} IS NULL), ${column} COLLATE NOCASE ${direction}, name COLLATE NOCASE ASC LIMIT ? OFFSET ?`,
      [...where.params, window.pageSize, window.offset],
    );
    return { rows, total: total?.total ?? 0 };
  }

  findByIds(ids: readonly string[]): UniversityRow[] {
    if (ids.length === 0) return [];
    return queryAll<UniversityRow>(this.db, `SELECT * FROM universities WHERE id IN (${placeholders(ids.length)})`, [...ids]);
  }

  findSameCountry(university: UniversityRow, limit: number): UniversityRow[] {
    return queryAll<UniversityRow>(
      this.db,
      `SELECT * FROM universities WHERE country_code = ? AND id <> ?
       ORDER BY (state_province IS NOT ?) , name LIMIT ?`,
      [university.country_code, university.id, university.state_province, limit],
    );
  }

  countByCountry(codes: readonly string[]): Map<string, number> {
    const rows = queryAll<{ code: string; total: number }>(
      this.db,
      `SELECT country_code AS code, COUNT(*) AS total FROM universities
       WHERE country_code IN (${placeholders(codes.length)}) GROUP BY country_code`,
      [...codes],
    );
    return new Map(rows.map((row) => [row.code, row.total]));
  }

  countryFacet(): FacetRow[] {
    return queryAll<FacetRow>(
      this.db,
      `SELECT country_code AS value, COUNT(*) AS count FROM universities GROUP BY country_code ORDER BY count DESC`,
    );
  }

  zoneFacet(limit = 60): FacetRow[] {
    return queryAll<FacetRow>(
      this.db,
      `SELECT domain_zone AS value, COUNT(*) AS count FROM universities WHERE domain_zone IS NOT NULL
       GROUP BY domain_zone ORDER BY count DESC LIMIT ?`,
      [limit],
    );
  }
}
