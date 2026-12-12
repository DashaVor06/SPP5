import { gql } from '@apollo/client';
import { parse, type DocumentNode } from 'graphql';
import { PAGE_INFO_FIELDS, type FacetValue, type Page, type Sort } from './common';

export type ShowSortField = 'NAME' | 'RATING' | 'PREMIERED' | 'RUNTIME' | 'POPULARITY';

export interface ShowFilter {
  genres?: string[];
  statuses?: string[];
  types?: string[];
  languages?: string[];
  countryCodes?: string[];
  networkKind?: 'TV' | 'WEB';
  minRating?: number;
  maxRating?: number;
  yearFrom?: number;
  yearTo?: number;
  favoritesOnly?: boolean;
}

export interface ShowListVariables {
  search?: string;
  filter?: ShowFilter;
  sort: Sort<ShowSortField>;
  page: number;
  pageSize: number;
}

/** Строка списка: набор полей зависит от выбора пользователя, поэтому всё опционально. */
export interface ShowListItem {
  id: string;
  name: string;
  rating?: number | null;
  year?: number | null;
  genres?: string[];
  status?: string | null;
  language?: string | null;
  type?: string | null;
  runtime?: number | null;
  popularity?: number | null;
  imageUrl?: string | null;
  summary?: string | null;
  isFavorite?: boolean;
  network?: { id: string; name: string; kind: 'TV' | 'WEB' } | null;
  country?: { code: string; name: string; region: { id: string; name: string } } | null;
  reviewStats?: { count: number; averageScore: number | null };
}

export interface ShowField {
  key: keyof ShowListItem;
  label: string;
  selection: string;
  /** Поле-связь с каталогом стран: заполняется резолвером Country. */
  linked?: boolean;
}

export const SHOW_FIELDS: ShowField[] = [
  { key: 'imageUrl', label: 'Постер', selection: 'imageUrl' },
  { key: 'rating', label: 'Рейтинг', selection: 'rating' },
  { key: 'year', label: 'Год', selection: 'year' },
  { key: 'genres', label: 'Жанры', selection: 'genres' },
  { key: 'status', label: 'Статус', selection: 'status' },
  { key: 'type', label: 'Тип', selection: 'type' },
  { key: 'language', label: 'Язык', selection: 'language' },
  { key: 'runtime', label: 'Длительность', selection: 'runtime' },
  { key: 'popularity', label: 'Популярность', selection: 'popularity' },
  { key: 'network', label: 'Канал', selection: 'network { id name kind }' },
  { key: 'country', label: 'Страна и регион', selection: 'country { code name region { id name } }', linked: true },
  { key: 'reviewStats', label: 'Отзывы', selection: 'reviewStats { count averageScore }' },
  { key: 'isFavorite', label: 'Избранное', selection: 'isFavorite' },
  { key: 'summary', label: 'Описание', selection: 'summary(maxLength: 160)' },
];

export const DEFAULT_SHOW_FIELDS: (keyof ShowListItem)[] = ['imageUrl', 'rating', 'year', 'genres', 'network', 'country', 'isFavorite'];

const documentCache = new Map<string, DocumentNode>();

/** Динамическое формирование запроса: в selection set попадают только выбранные пользователем поля. */
export function buildShowsQuery(fields: readonly (keyof ShowListItem)[]): DocumentNode {
  const selected = SHOW_FIELDS.filter((field) => fields.includes(field.key)).map((field) => field.selection);
  const key = selected.join('|');
  const cached = documentCache.get(key);
  if (cached) return cached;
  const document = parse(`
    query ShowsList($search: String, $filter: ShowFilter, $sort: ShowSort, $page: Int!, $pageSize: Int!) {
      shows(search: $search, filter: $filter, sort: $sort, page: $page, pageSize: $pageSize) {
        items {
          id
          name
          ${selected.join('\n          ')}
        }
        pageInfo { ...PageInfoFields }
      }
    }
    fragment PageInfoFields on PageInfo { page pageSize totalCount totalPages hasNextPage hasPreviousPage }
  `);
  documentCache.set(key, document);
  return document;
}

export interface ShowsListData {
  shows: Page<ShowListItem>;
}

export const SHOW_FACETS = gql`
  query ShowFacets {
    showFacets {
      total
      genres { value count }
      statuses { value count }
      types { value count }
      languages { value count }
    }
  }
`;

export interface ShowFacetsData {
  showFacets: {
    total: number;
    genres: FacetValue[];
    statuses: FacetValue[];
    types: FacetValue[];
    languages: FacetValue[];
  };
}

export const REVIEW_FIELDS = gql`
  fragment ReviewFields on Review {
    id
    author
    text
    score
    createdAt
  }
`;

export interface Review {
  id: string;
  author: string;
  text: string;
  score: number;
  createdAt: string;
}

export const SHOW_DETAILS = gql`
  query ShowDetails($id: ID!, $reviewsPage: Int!) {
    show(id: $id) {
      id
      name
      type
      language
      genres
      status
      runtime
      premiered
      ended
      rating
      popularity
      officialSite
      imageUrl
      summary
      imdbId
      isFavorite
      schedule { time days }
      network {
        id
        name
        kind
        showCount
      }
      country {
        code
        name
        capital
        region { id name }
        incomeLevel { id name }
        indicators { population gdpPerCapita lifeExpectancy }
        showCount
        universityCount
        universities(pageSize: 5) {
          items { id name }
        }
      }
      reviewStats { count averageScore }
      reviews(page: $reviewsPage, pageSize: 5) {
        items { ...ReviewFields }
        pageInfo { ...PageInfoFields }
      }
      similar(limit: 6) {
        id
        name
        rating
        imageUrl
      }
    }
  }
  ${REVIEW_FIELDS}
  ${PAGE_INFO_FIELDS}
`;

export interface ShowDetailsData {
  show: {
    id: string;
    name: string;
    type: string | null;
    language: string | null;
    genres: string[];
    status: string | null;
    runtime: number | null;
    premiered: string | null;
    ended: string | null;
    rating: number | null;
    popularity: number | null;
    officialSite: string | null;
    imageUrl: string | null;
    summary: string | null;
    imdbId: string | null;
    isFavorite: boolean;
    schedule: { time: string | null; days: string[] };
    network: { id: string; name: string; kind: 'TV' | 'WEB'; showCount: number } | null;
    country: {
      code: string;
      name: string;
      capital: string | null;
      region: { id: string; name: string };
      incomeLevel: { id: string; name: string };
      indicators: { population: number | null; gdpPerCapita: number | null; lifeExpectancy: number | null };
      showCount: number | null;
      universityCount: number | null;
      universities: { items: { id: string; name: string }[] } | null;
    } | null;
    reviewStats: { count: number; averageScore: number | null };
    reviews: Page<Review>;
    similar: { id: string; name: string; rating: number | null; imageUrl: string | null }[];
  } | null;
}

export const ADD_REVIEW = gql`
  mutation AddReview($input: AddReviewInput!) {
    addReview(input: $input) {
      ...ReviewFields
      show {
        id
        reviewStats { count averageScore }
      }
    }
  }
  ${REVIEW_FIELDS}
`;

export const DELETE_REVIEW = gql`
  mutation DeleteReview($id: ID!) {
    deleteReview(id: $id)
  }
`;

export const TOGGLE_FAVORITE = gql`
  mutation ToggleFavorite($showId: ID!) {
    toggleFavorite(showId: $showId) {
      id
      isFavorite
    }
  }
`;

export const REVIEW_ADDED = gql`
  subscription ReviewAdded($showId: ID) {
    reviewAdded(showId: $showId) {
      ...ReviewFields
      show { id name }
    }
  }
  ${REVIEW_FIELDS}
`;

export interface ReviewAddedData {
  reviewAdded: Review & { show: { id: string; name: string } };
}

export const LATEST_REVIEWS = gql`
  query LatestReviews {
    latestReviews(limit: 8) {
      ...ReviewFields
      show { id name }
    }
  }
  ${REVIEW_FIELDS}
`;

export interface LatestReviewsData {
  latestReviews: (Review & { show: { id: string; name: string } })[];
}
