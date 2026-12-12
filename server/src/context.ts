import DataLoader from 'dataloader';
import type { Application } from './createApplication';
import type { CountryRow } from './modules/countries/types';
import type { ShowRow } from './modules/shows/types';
import type { UniversityRow } from './modules/universities/types';

/** Контекст запроса: DataLoader'ы (батчинг обращений к БД в пределах одного запроса). */
export interface AppContext {
  requestId?: string;
  countryByCode: DataLoader<string, CountryRow | null>;
  showById: DataLoader<number, ShowRow | null>;
  reviewStats: DataLoader<number, { count: number; average: number | null }>;
  isFavorite: DataLoader<number, boolean>;
  showCountByCountry: DataLoader<string, number>;
  showCountByNetwork: DataLoader<string, number>;
  universityById: DataLoader<string, UniversityRow | null>;
  universityCountByCountry: DataLoader<string, number>;
}

/** DataLoader'ы создаются на каждый запрос: батчинг + кэш в пределах одного запроса. */
export function createContextFactory(app: Application): (requestId?: string) => AppContext {
  return (requestId?: string) => ({
    requestId,
    countryByCode: new DataLoader(async (codes: readonly string[]) => {
      const rows = new Map(app.countries.repository.findByCodes(codes).map((row) => [row.code, row]));
      return codes.map((code) => rows.get(code) ?? null);
    }),
    showById: new DataLoader(async (ids: readonly number[]) => {
      const rows = new Map(app.shows.repository.findByIds(ids).map((row) => [row.id, row]));
      return ids.map((id) => rows.get(id) ?? null);
    }),
    reviewStats: new DataLoader(async (ids: readonly number[]) => {
      const stats = app.shows.repository.reviewStats(ids);
      return ids.map((id) => stats.get(id) ?? { count: 0, average: null });
    }),
    isFavorite: new DataLoader(async (ids: readonly number[]) => {
      const favorites = app.shows.repository.favoriteIds(ids);
      return ids.map((id) => favorites.has(id));
    }),
    showCountByCountry: new DataLoader(async (codes: readonly string[]) => {
      const counts = app.shows.repository.countByCountry(codes);
      return codes.map((code) => counts.get(code) ?? 0);
    }),
    showCountByNetwork: new DataLoader(async (keys: readonly string[]) => {
      const counts = app.shows.repository.countByNetwork(keys);
      return keys.map((key) => counts.get(key) ?? 0);
    }),
    universityById: new DataLoader(async (ids: readonly string[]) => {
      const rows = new Map(app.universities.repository.findByIds(ids).map((row) => [row.id, row]));
      return ids.map((id) => rows.get(id) ?? null);
    }),
    universityCountByCountry: new DataLoader(async (codes: readonly string[]) => {
      const counts = app.universities.repository.countByCountry(codes);
      return codes.map((code) => counts.get(code) ?? 0);
    }),
  });
}
