export interface ShowRow {
  id: number;
  name: string;
  type: string | null;
  language: string | null;
  status: string | null;
  runtime: number | null;
  premiered: string | null;
  ended: string | null;
  year: number | null;
  rating: number | null;
  weight: number | null;
  official_site: string | null;
  image_url: string | null;
  summary: string | null;
  imdb_id: string | null;
  schedule_time: string | null;
  schedule_days: string;
  genres: string;
  network_key: string | null;
  network_name: string | null;
  network_kind: 'TV' | 'WEB' | null;
  country_code: string | null;
  updated: number | null;
}

export interface ReviewRow {
  id: number;
  show_id: number;
  author: string;
  text: string;
  score: number;
  created_at: string;
}

export interface FacetRow {
  value: string;
  count: number;
}

export interface ShowFilter {
  genres?: string[] | null;
  statuses?: string[] | null;
  types?: string[] | null;
  languages?: string[] | null;
  countryCodes?: string[] | null;
  networkKind?: 'TV' | 'WEB' | null;
  minRating?: number | null;
  maxRating?: number | null;
  yearFrom?: number | null;
  yearTo?: number | null;
  favoritesOnly?: boolean | null;
}

export type ShowSortField = 'NAME' | 'RATING' | 'PREMIERED' | 'RUNTIME' | 'POPULARITY';

export interface ShowSort {
  field: ShowSortField;
  direction: 'ASC' | 'DESC';
}

export interface ShowListArgs {
  search?: string | null;
  filter?: ShowFilter | null;
  sort?: ShowSort | null;
  page?: number | null;
  pageSize?: number | null;
}

export interface NetworkRef {
  id: string;
  name: string;
  kind: 'TV' | 'WEB';
  countryCode: string | null;
}
