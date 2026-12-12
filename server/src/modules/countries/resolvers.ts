import { GraphQLError } from 'graphql';
import { buildPage, normalizePage } from '@lab5/shared';
import type { Application } from '../../createApplication';
import type { AppContext } from '../../context';
import type { CountryListArgs, CountryRow, CountrySort, GroupRow } from './types';

export function createCountryResolvers(app: Application) {
  const { repository, cache } = app.countries;

  const listCountries = (args: CountryListArgs) => {
    const window = normalizePage(args);
    return cache.getOrCompute('countries', { ...args, window }, () => {
      const { rows, total } = repository.findPage(args.search, args.filter, args.sort, window);
      return buildPage(rows, window, total);
    });
  };
  const regionStats = () => new Map(cache.getOrCompute('regions', null, () => repository.regions()).map((r) => [r.id, r]));
  const incomeStats = () =>
    new Map(cache.getOrCompute('incomeLevels', null, () => repository.incomeLevels()).map((r) => [r.id, r]));

  return {
    Query: {
      countries: (_: unknown, args: CountryListArgs) => listCountries(args),
      country: (_: unknown, { code }: { code: string }, ctx: AppContext) => ctx.countryByCode.load(code.toUpperCase()),
      regions: () => [...regionStats().values()],
      incomeLevels: () => [...incomeStats().values()],
    },

    Mutation: {
      resyncCountries: () => {
        void app.countries.tracker.run();
        return true;
      },
    },

    Country: {
      capital: (row: CountryRow) => row.capital,
      lendingType: (row: CountryRow) => row.lending_type,
      region: (row: CountryRow) => ({ id: row.region_id, name: row.region_name }),
      incomeLevel: (row: CountryRow) => ({ id: row.income_id, name: row.income_name }),
      location: (row: CountryRow) =>
        row.latitude === null || row.longitude === null ? null : { latitude: row.latitude, longitude: row.longitude },
      indicators: (row: CountryRow) => ({
        population: row.population,
        gdpPerCapita: round(row.gdp_per_capita),
        lifeExpectancy: round(row.life_expectancy),
        internetUsersPercent: round(row.internet_users),
        areaKm2: row.area_km2,
        populationDensity: row.population && row.area_km2 ? round(row.population / row.area_km2) : null,
        year: row.indicator_year,
      }),
      similarCountries: (row: CountryRow, { limit }: { limit: number }) => {
        if (limit < 0 || limit > 50) {
          throw new GraphQLError('limit must be between 0 and 50', { extensions: { code: 'BAD_USER_INPUT' } });
        }
        return cache.getOrCompute('similar', { code: row.code, limit }, () => repository.findSimilar(row, limit));
      },
    },

    Region: {
      countryCount: (region: Pick<GroupRow, 'id'>) => regionStats().get(region.id)?.country_count ?? 0,
      totalPopulation: (region: Pick<GroupRow, 'id'>) => regionStats().get(region.id)?.total_population ?? null,
      countries: (region: Pick<GroupRow, 'id'>, args: { sort?: CountrySort; page?: number; pageSize?: number }) =>
        listCountries({ ...args, filter: { regionIds: [region.id] } }),
    },

    IncomeLevel: {
      countryCount: (level: Pick<GroupRow, 'id'>) => incomeStats().get(level.id)?.country_count ?? 0,
    },
  };
}

function round(value: number | null, digits = 2): number | null {
  return value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits;
}
