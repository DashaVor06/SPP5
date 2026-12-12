import type { DatabaseSync } from 'node:sqlite';
import { queryAll, queryOne, runInTransaction, toFtsQuery, WhereBuilder, type PageWindow } from '@lab5/shared';
import type { CountryFilter, CountryRow, CountrySort, CountrySortField, GroupRow } from './types';

const SORT_COLUMNS: Record<CountrySortField, string> = {
  NAME: 'name',
  POPULATION: 'population',
  GDP_PER_CAPITA: 'gdp_per_capita',
  LIFE_EXPECTANCY: 'life_expectancy',
  AREA: 'area_km2',
  INTERNET_USERS: 'internet_users',
};

const COLUMNS: (keyof CountryRow)[] = [
  'code', 'iso3', 'name', 'capital', 'region_id', 'region_name', 'income_id', 'income_name', 'lending_type',
  'latitude', 'longitude', 'population', 'gdp_per_capita', 'life_expectancy', 'internet_users', 'area_km2',
  'indicator_year',
];

export class CountryRepository {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS countries (
        code TEXT PRIMARY KEY,
        iso3 TEXT NOT NULL,
        name TEXT NOT NULL,
        capital TEXT,
        region_id TEXT NOT NULL,
        region_name TEXT NOT NULL,
        income_id TEXT NOT NULL,
        income_name TEXT NOT NULL,
        lending_type TEXT,
        latitude REAL,
        longitude REAL,
        population REAL,
        gdp_per_capita REAL,
        life_expectancy REAL,
        internet_users REAL,
        area_km2 REAL,
        indicator_year INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_countries_region ON countries(region_id);
      CREATE INDEX IF NOT EXISTS idx_countries_income ON countries(income_id);
      CREATE INDEX IF NOT EXISTS idx_countries_population ON countries(population);
      CREATE INDEX IF NOT EXISTS idx_countries_gdp ON countries(gdp_per_capita);
      CREATE VIRTUAL TABLE IF NOT EXISTS countries_fts USING fts5(code UNINDEXED, name, capital, region);
    `);
  }

  replaceAll(rows: CountryRow[]): void {
    runInTransaction(this.db, () => {
      this.db.exec('DELETE FROM countries; DELETE FROM countries_fts;');
      const insert = this.db.prepare(
        `INSERT INTO countries (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`,
      );
      for (const row of rows) insert.run(...COLUMNS.map((column) => row[column]));
      this.db.exec(
        `INSERT INTO countries_fts (code, name, capital, region) SELECT code, name, capital, region_name FROM countries`,
      );
    });
  }

  findPage(
    search: string | null | undefined,
    filter: CountryFilter | null | undefined,
    sort: CountrySort | null | undefined,
    window: PageWindow,
  ): { rows: CountryRow[]; total: number } {
    const where = new WhereBuilder();
    const fts = toFtsQuery(search);
    if (fts) where.add('code IN (SELECT code FROM countries_fts WHERE countries_fts MATCH ?)', fts);
    where
      .in('region_id', filter?.regionIds)
      .in('income_id', filter?.incomeLevelIds)
      .addIf(filter?.minPopulation, 'population >= ?', filter?.minPopulation ?? null)
      .addIf(filter?.maxPopulation, 'population <= ?', filter?.maxPopulation ?? null)
      .addIf(filter?.minGdpPerCapita, 'gdp_per_capita >= ?', filter?.minGdpPerCapita ?? null)
      .addIf(filter?.maxGdpPerCapita, 'gdp_per_capita <= ?', filter?.maxGdpPerCapita ?? null)
      .addIf(filter?.minLifeExpectancy, 'life_expectancy >= ?', filter?.minLifeExpectancy ?? null);

    const column = SORT_COLUMNS[sort?.field ?? 'NAME'];
    const direction = sort?.direction === 'DESC' ? 'DESC' : 'ASC';
    const total = queryOne<{ total: number }>(this.db, `SELECT COUNT(*) AS total FROM countries ${where.toSql()}`, where.params);
    const rows = queryAll<CountryRow>(
      this.db,
      `SELECT * FROM countries ${where.toSql()}
       ORDER BY (${column} IS NULL), ${column} ${direction}, name ASC LIMIT ? OFFSET ?`,
      [...where.params, window.pageSize, window.offset],
    );
    return { rows, total: total?.total ?? 0 };
  }

  findByCodes(codes: readonly string[]): CountryRow[] {
    if (codes.length === 0) return [];
    return queryAll<CountryRow>(
      this.db,
      `SELECT * FROM countries WHERE code IN (${codes.map(() => '?').join(', ')})`,
      [...codes],
    );
  }

  findSimilar(country: CountryRow, limit: number): CountryRow[] {
    return queryAll<CountryRow>(
      this.db,
      `SELECT * FROM countries WHERE region_id = ? AND income_id = ? AND code <> ?
       ORDER BY population DESC LIMIT ?`,
      [country.region_id, country.income_id, country.code, limit],
    );
  }

  regions(): GroupRow[] {
    return queryAll<GroupRow>(
      this.db,
      `SELECT region_id AS id, region_name AS name, COUNT(*) AS country_count, SUM(population) AS total_population
       FROM countries GROUP BY region_id, region_name ORDER BY region_name`,
    );
  }

  incomeLevels(): GroupRow[] {
    return queryAll<GroupRow>(
      this.db,
      `SELECT income_id AS id, income_name AS name, COUNT(*) AS country_count, SUM(population) AS total_population
       FROM countries GROUP BY income_id, income_name ORDER BY MIN(gdp_per_capita)`,
    );
  }
}
