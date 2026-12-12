import { gql } from '@apollo/client';
import { PAGE_INFO_FIELDS, type FacetValue, type Page, type Sort } from './common';

export type CountrySortField = 'NAME' | 'POPULATION' | 'GDP_PER_CAPITA' | 'LIFE_EXPECTANCY' | 'AREA' | 'INTERNET_USERS';

export interface CountryFilter {
  regionIds?: string[];
  incomeLevelIds?: string[];
  minPopulation?: number;
  maxPopulation?: number;
  minGdpPerCapita?: number;
  maxGdpPerCapita?: number;
  minLifeExpectancy?: number;
}

export interface Indicators {
  population: number | null;
  gdpPerCapita: number | null;
  lifeExpectancy: number | null;
  internetUsersPercent: number | null;
  areaKm2: number | null;
  populationDensity: number | null;
  year: number | null;
}

export const INDICATOR_FIELDS = gql`
  fragment IndicatorFields on Indicators {
    population
    gdpPerCapita
    lifeExpectancy
    internetUsersPercent
    areaKm2
    populationDensity
    year
  }
`;

/**
 * Директивы @include управляют вложенными данными из каталогов сериалов и университетов:
 * при выключенных флагах сервер не выполняет соответствующие резолверы.
 */
export const COUNTRIES_LIST = gql`
  query CountriesList(
    $search: String
    $filter: CountryFilter
    $sort: CountrySort
    $page: Int!
    $pageSize: Int!
    $withShows: Boolean!
    $withUniversities: Boolean!
  ) {
    countries(search: $search, filter: $filter, sort: $sort, page: $page, pageSize: $pageSize) {
      items {
        code
        name
        capital
        region { id name }
        incomeLevel { id name }
        indicators { ...IndicatorFields }
        showCount @include(if: $withShows)
        topGenres(limit: 3) @include(if: $withShows) { value count }
        universityCount @include(if: $withUniversities)
      }
      pageInfo { ...PageInfoFields }
    }
  }
  ${INDICATOR_FIELDS}
  ${PAGE_INFO_FIELDS}
`;

export interface CountryListItem {
  code: string;
  name: string;
  capital: string | null;
  region: { id: string; name: string };
  incomeLevel: { id: string; name: string };
  indicators: Indicators;
  showCount?: number | null;
  topGenres?: FacetValue[] | null;
  universityCount?: number | null;
}

export interface CountriesListData {
  countries: Page<CountryListItem>;
}

export interface CountriesListVariables {
  search?: string;
  filter?: CountryFilter;
  sort: Sort<CountrySortField>;
  page: number;
  pageSize: number;
  withShows: boolean;
  withUniversities: boolean;
}

export const COUNTRY_DICTIONARIES = gql`
  query CountryDictionaries {
    regions { id name countryCount totalPopulation }
    incomeLevels { id name countryCount }
  }
`;

export interface CountryDictionariesData {
  regions: { id: string; name: string; countryCount: number; totalPopulation: number | null }[];
  incomeLevels: { id: string; name: string; countryCount: number }[];
}

export const COUNTRY_SEARCH = gql`
  query CountrySearch($search: String) {
    countries(search: $search, pageSize: 8, sort: { field: POPULATION, direction: DESC }) {
      items { code name }
    }
  }
`;

export interface CountrySearchData {
  countries: { items: { code: string; name: string }[] };
}

/** Коды стран региона — для фильтра университетов по региону (данные каталога стран). */
export const REGION_COUNTRY_CODES = gql`
  query RegionCountryCodes($regionIds: [ID!]) {
    countries(filter: { regionIds: $regionIds }, pageSize: 100) {
      items { code }
    }
  }
`;

export interface RegionCountryCodesData {
  countries: { items: { code: string }[] };
}

export const COUNTRY_DETAILS = gql`
  query CountryDetails($code: ID!, $showsPage: Int!, $universitiesPage: Int!, $universitySearch: String) {
    country(code: $code) {
      code
      iso3
      name
      capital
      lendingType
      location { latitude longitude }
      region { id name countryCount totalPopulation }
      incomeLevel { id name countryCount }
      indicators { ...IndicatorFields }
      similarCountries(limit: 6) { code name }
      showCount
      topGenres(limit: 5) { value count }
      shows(page: $showsPage, pageSize: 8, sort: { field: RATING, direction: DESC }) {
        items { id name rating year genres }
        pageInfo { ...PageInfoFields }
      }
      universityCount
      universities(page: $universitiesPage, pageSize: 8, search: $universitySearch) {
        items { id name stateProvince primaryDomain }
        pageInfo { ...PageInfoFields }
      }
    }
  }
  ${INDICATOR_FIELDS}
  ${PAGE_INFO_FIELDS}
`;

export interface CountryDetailsData {
  country: {
    code: string;
    iso3: string;
    name: string;
    capital: string | null;
    lendingType: string | null;
    location: { latitude: number; longitude: number } | null;
    region: { id: string; name: string; countryCount: number; totalPopulation: number | null };
    incomeLevel: { id: string; name: string; countryCount: number };
    indicators: Indicators;
    similarCountries: { code: string; name: string }[];
    showCount: number | null;
    topGenres: FacetValue[] | null;
    shows: Page<{ id: string; name: string; rating: number | null; year: number | null; genres: string[] }> | null;
    universityCount: number | null;
    universities: Page<{ id: string; name: string; stateProvince: string | null; primaryDomain: string | null }> | null;
  } | null;
}
