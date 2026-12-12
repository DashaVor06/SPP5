import { EventEmitter } from 'node:events';
import { join } from 'node:path';
import { createLogger, openDatabase, QueryCache, SyncTracker } from '@lab5/shared';
import { collectCountries, WORLD_BANK_URL } from './modules/countries/collectCountries';
import { CountryRepository } from './modules/countries/CountryRepository';
import { collectShows, TVMAZE_URL } from './modules/shows/collectShows';
import { ShowRepository } from './modules/shows/ShowRepository';
import { collectUniversities, UNIVERSITIES_URL } from './modules/universities/collectUniversities';
import { UniversityRepository } from './modules/universities/UniversityRepository';

export const APP_NAME = 'lab5';

/** Состояние одной предметной области: своя таблица данных, кэш запросов и сбор из источника. */
export interface Domain<TRepository> {
  repository: TRepository;
  cache: QueryCache;
  tracker: SyncTracker;
}

/**
 * Приложение целиком: один процесс, одна схема и одна база данных (data/lab5.db).
 * Внутри — три предметные области со своими таблицами и своими внешними источниками.
 */
export function createApplication() {
  const logger = createLogger(APP_NAME);
  const db = openDatabase(process.env.DB_PATH ?? join(__dirname, '..', 'data', 'lab5.db'));

  /** Шина событий для подписки reviewAdded. */
  const reviewEvents = new EventEmitter();
  reviewEvents.setMaxListeners(1000);

  const countryRepository = new CountryRepository(db);
  const countriesCache = new QueryCache({ ttlMs: 5 * 60_000 });
  const countriesTracker = new SyncTracker(
    db,
    { id: 'worldbank', name: 'World Bank API (страны и индикаторы)', url: WORLD_BANK_URL },
    (report) => collectCountries(countryRepository, logger, report),
    logger,
    () => countriesCache.clear(),
  );

  const showRepository = new ShowRepository(db);
  const showsCache = new QueryCache({ ttlMs: 60_000 });
  const showsTracker = new SyncTracker(
    db,
    { id: 'tvmaze', name: 'TVMaze API (сериалы)', url: TVMAZE_URL },
    (report) => collectShows(showRepository, logger, report),
    logger,
    () => showsCache.clear(),
  );

  const universityRepository = new UniversityRepository(db);
  const universitiesCache = new QueryCache({ ttlMs: 5 * 60_000 });
  const universitiesTracker = new SyncTracker(
    db,
    { id: 'hipolabs', name: 'Hipolabs Universities API', url: UNIVERSITIES_URL },
    (report) => collectUniversities(universityRepository, logger, report),
    logger,
    () => universitiesCache.clear(),
  );

  const trackers = [countriesTracker, showsTracker, universitiesTracker];

  return {
    logger,
    db,
    reviewEvents,
    countries: { repository: countryRepository, cache: countriesCache, tracker: countriesTracker },
    shows: { repository: showRepository, cache: showsCache, tracker: showsTracker },
    universities: { repository: universityRepository, cache: universitiesCache, tracker: universitiesTracker },
    trackers,
  };
}

export type Application = ReturnType<typeof createApplication>;
