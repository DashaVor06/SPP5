import type { Application } from './createApplication';
import { createCountryResolvers } from './modules/countries/resolvers';
import { createShowResolvers } from './modules/shows/resolvers';
import { createUniversityResolvers } from './modules/universities/resolvers';

/** Все резолверы приложения: общие корневые операции + поля каждого модуля. */
export function createResolvers(app: Application) {
  const countries = createCountryResolvers(app);
  const shows = createShowResolvers(app);
  const universities = createUniversityResolvers(app);

  return {
    Query: {
      ...countries.Query,
      ...shows.Query,
      ...universities.Query,
    },
    Mutation: {
      ...countries.Mutation,
      ...shows.Mutation,
      ...universities.Mutation,
    },
    Subscription: shows.Subscription,
    // Тип Country собирается из трёх каталогов: базовые поля — countries, сериалы — shows,
    // университеты — universities.
    Country: {
      ...countries.Country,
      ...shows.Country,
      ...universities.Country,
    },
    Region: countries.Region,
    IncomeLevel: countries.IncomeLevel,
    Show: shows.Show,
    Network: shows.Network,
    Review: shows.Review,
    University: universities.University,
  };
}
