import { GraphQLError } from 'graphql';
import { buildPage, normalizePage } from '@lab5/shared';
import type { Application } from '../../createApplication';
import type { AppContext } from '../../context';
import { EventQueueIterator } from './EventQueueIterator';
import type { CountryRow } from '../countries/types';
import type { NetworkRef, ReviewRow, ShowFilter, ShowListArgs, ShowRow } from './types';

export function createShowResolvers(app: Application) {
  const { repository, cache, tracker } = app.shows;

  const listShows = (args: ShowListArgs) => {
    const window = normalizePage(args);
    const compute = () => {
      const { rows, total } = repository.findPage(args.search, args.filter, args.sort, window);
      return buildPage(rows, window, total);
    };
    // Избранное меняется мутациями — такие выборки не кэшируем.
    return args.filter?.favoritesOnly ? compute() : cache.getOrCompute('shows', { ...args, window }, compute);
  };

  return {
    Query: {
      shows: (_: unknown, args: ShowListArgs) => listShows(args),
      show: (_: unknown, { id }: { id: string }, ctx: AppContext) => ctx.showById.load(parseId(id)),
      showFacets: () =>
        cache.getOrCompute('facets', null, () => ({
          total: repository.count(),
          genres: repository.genreFacet(),
          statuses: repository.facet('status'),
          types: repository.facet('type'),
          languages: repository.facet('language', 40),
        })),
      latestReviews: (_: unknown, { limit }: { limit: number }) => repository.latestReviews(checkLimit(limit)),
    },

    Mutation: {
      resyncShows: () => {
        void tracker.run();
        return true;
      },
      addReview: async (_: unknown, { input }: { input: AddReviewInput }, ctx: AppContext) => {
        const showId = parseId(input.showId);
        const author = input.author.trim();
        const text = input.text.trim();
        if (author.length < 2 || author.length > 60) throw badInput('author must contain 2..60 characters');
        if (text.length < 3 || text.length > 2000) throw badInput('text must contain 3..2000 characters');
        if (!Number.isInteger(input.score) || input.score < 1 || input.score > 10) throw badInput('score must be 1..10');
        if (!(await ctx.showById.load(showId))) {
          throw new GraphQLError(`Show ${showId} not found`, { extensions: { code: 'NOT_FOUND' } });
        }
        const review = repository.addReview(showId, author, text, input.score);
        app.reviewEvents.emit('reviewAdded', review);
        return review;
      },
      deleteReview: (_: unknown, { id }: { id: string }) => repository.deleteReview(parseId(id)),
      toggleFavorite: async (_: unknown, { showId }: { showId: string }, ctx: AppContext) => {
        const id = parseId(showId);
        const show = await ctx.showById.load(id);
        if (!show) throw new GraphQLError(`Show ${id} not found`, { extensions: { code: 'NOT_FOUND' } });
        repository.toggleFavorite(id);
        ctx.isFavorite.clear(id);
        return show;
      },
    },

    Subscription: {
      reviewAdded: {
        subscribe: (_: unknown, { showId }: { showId?: string | null }) =>
          new EventQueueIterator<ReviewRow>(app.reviewEvents, 'reviewAdded', (review) => !showId || String(review.show_id) === showId),
        resolve: (review: ReviewRow) => review,
      },
    },

    Show: {
      genres: (row: ShowRow) => JSON.parse(row.genres) as string[],
      popularity: (row: ShowRow) => row.weight,
      officialSite: (row: ShowRow) => row.official_site,
      imageUrl: (row: ShowRow) => row.image_url,
      imdbId: (row: ShowRow) => row.imdb_id,
      summary: (row: ShowRow, { maxLength }: { maxLength?: number | null }) => {
        if (!row.summary || !maxLength || row.summary.length <= maxLength) return row.summary;
        return `${row.summary.slice(0, maxLength).trimEnd()}…`;
      },
      schedule: (row: ShowRow) => ({ time: row.schedule_time, days: JSON.parse(row.schedule_days) as string[] }),
      network: (row: ShowRow): NetworkRef | null =>
        row.network_key && row.network_name && row.network_kind
          ? { id: row.network_key, name: row.network_name, kind: row.network_kind, countryCode: row.country_code }
          : null,
      // Связь между областями: код страны из TVMaze → запись страны из World Bank (DataLoader = один SQL на список).
      country: (row: ShowRow, _: unknown, ctx: AppContext) =>
        row.country_code ? ctx.countryByCode.load(row.country_code) : null,
      isFavorite: (row: ShowRow, _: unknown, ctx: AppContext) => ctx.isFavorite.load(row.id),
      reviews: (row: ShowRow, args: { page?: number; pageSize?: number }) => {
        const window = normalizePage(args, 10);
        const { rows, total } = repository.reviewsPage(row.id, window);
        return buildPage(rows, window, total);
      },
      reviewStats: async (row: ShowRow, _: unknown, ctx: AppContext) => {
        const stats = await ctx.reviewStats.load(row.id);
        return { count: stats.count, averageScore: stats.average === null ? null : Math.round(stats.average * 10) / 10 };
      },
      similar: (row: ShowRow, { limit }: { limit: number }) =>
        cache.getOrCompute('similar', { id: row.id, limit }, () => repository.findSimilar(row, checkLimit(limit))),
    },

    Network: {
      country: (network: NetworkRef, _: unknown, ctx: AppContext) =>
        network.countryCode ? ctx.countryByCode.load(network.countryCode) : null,
      showCount: (network: NetworkRef, _: unknown, ctx: AppContext) => ctx.showCountByNetwork.load(network.id),
    },

    Review: {
      show: (review: ReviewRow, _: unknown, ctx: AppContext) => ctx.showById.load(review.show_id),
      createdAt: (review: ReviewRow) => review.created_at,
    },

    // Поля страны, которые заполняет каталог сериалов.
    Country: {
      shows: (country: CountryRow, args: ShowListArgs) =>
        listShows({ ...args, filter: { ...(args.filter ?? {}), countryCodes: [country.code] } satisfies ShowFilter }),
      showCount: (country: CountryRow, _: unknown, ctx: AppContext) => ctx.showCountByCountry.load(country.code),
      topGenres: (country: CountryRow, { limit }: { limit: number }) =>
        cache.getOrCompute('countryGenres', { code: country.code, limit }, () =>
          repository.genreFacet(country.code, checkLimit(limit, 20)),
        ),
    },
  };
}

function badInput(message: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

function parseId(id: string | number): number {
  const parsed = Number(id);
  if (!Number.isInteger(parsed) || parsed <= 0) throw badInput(`Invalid id: ${id}`);
  return parsed;
}

function checkLimit(limit: number, max = 50): number {
  if (!Number.isInteger(limit) || limit < 0 || limit > max) throw badInput(`limit must be between 0 and ${max}`);
  return limit;
}

interface AddReviewInput {
  showId: string;
  author: string;
  text: string;
  score: number;
}
