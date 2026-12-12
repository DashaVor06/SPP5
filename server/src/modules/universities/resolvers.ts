import { GraphQLError } from 'graphql';
import { buildPage, normalizePage } from '@lab5/shared';
import type { Application } from '../../createApplication';
import type { AppContext } from '../../context';
import type { CountryRow } from '../countries/types';
import type { UniversityListArgs, UniversityRow } from './types';

export function createUniversityResolvers(app: Application) {
  const { repository, cache, tracker } = app.universities;

  const listUniversities = (args: UniversityListArgs) => {
    const window = normalizePage(args);
    return cache.getOrCompute('universities', { ...args, window }, () => {
      const { rows, total } = repository.findPage(args.search, args.filter, args.sort, window);
      return buildPage(rows, window, total);
    });
  };

  return {
    Query: {
      universities: (_: unknown, args: UniversityListArgs) => listUniversities(args),
      university: (_: unknown, { id }: { id: string }, ctx: AppContext) => ctx.universityById.load(id),
      universityFacets: () =>
        cache.getOrCompute('facets', null, () => ({
          total: repository.count(),
          countries: repository.countryFacet(),
          domainZones: repository.zoneFacet(),
        })),
    },
    Mutation: {
      resyncUniversities: () => {
        void tracker.run();
        return true;
      },
    },
    University: {
      countryCode: (row: UniversityRow) => row.country_code,
      countryName: (row: UniversityRow) => row.country_name,
      stateProvince: (row: UniversityRow) => row.state_province,
      domains: (row: UniversityRow) => JSON.parse(row.domains) as string[],
      webPages: (row: UniversityRow) => JSON.parse(row.web_pages) as string[],
      primaryDomain: (row: UniversityRow) => row.primary_domain,
      domainZone: (row: UniversityRow) => row.domain_zone,
      // Связь между областями: код страны университета → запись страны из World Bank.
      country: (row: UniversityRow, _: unknown, ctx: AppContext) =>
        row.country_code ? ctx.countryByCode.load(row.country_code) : null,
      sameCountry: (row: UniversityRow, { limit }: { limit: number }) => {
        if (!Number.isInteger(limit) || limit < 0 || limit > 50) {
          throw new GraphQLError('limit must be between 0 and 50', { extensions: { code: 'BAD_USER_INPUT' } });
        }
        return repository.findSameCountry(row, limit);
      },
    },
    // Поля страны, которые заполняет каталог университетов.
    Country: {
      universities: (country: CountryRow, args: UniversityListArgs) =>
        listUniversities({ ...args, filter: { ...(args.filter ?? {}), countryCodes: [country.code] } }),
      universityCount: (country: CountryRow, _: unknown, ctx: AppContext) =>
        ctx.universityCountByCountry.load(country.code),
    },
  };
}
