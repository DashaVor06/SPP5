import { gql } from '@apollo/client';
import { PAGE_INFO_FIELDS, type FacetValue, type Page, type Sort } from './common';

export type UniversitySortField = 'NAME' | 'COUNTRY' | 'DOMAIN';

export interface UniversityFilter {
  countryCodes?: string[];
  domainZones?: string[];
  hasStateProvince?: boolean;
}

export const UNIVERSITIES_LIST = gql`
  query UniversitiesList(
    $search: String
    $filter: UniversityFilter
    $sort: UniversitySort
    $page: Int!
    $pageSize: Int!
    $withCountry: Boolean!
  ) {
    universities(search: $search, filter: $filter, sort: $sort, page: $page, pageSize: $pageSize) {
      items {
        id
        name
        countryCode
        countryName
        stateProvince
        primaryDomain
        domainZone
        webPages
        country @include(if: $withCountry) {
          code
          name
          region { id name }
          incomeLevel { id name }
        }
      }
      pageInfo { ...PageInfoFields }
    }
  }
  ${PAGE_INFO_FIELDS}
`;

export interface UniversityListItem {
  id: string;
  name: string;
  countryCode: string;
  countryName: string;
  stateProvince: string | null;
  primaryDomain: string | null;
  domainZone: string | null;
  webPages: string[];
  country?: { code: string; name: string; region: { id: string; name: string }; incomeLevel: { id: string; name: string } } | null;
}

export interface UniversitiesListData {
  universities: Page<UniversityListItem>;
}

export interface UniversitiesListVariables {
  search?: string;
  filter?: UniversityFilter;
  sort: Sort<UniversitySortField>;
  page: number;
  pageSize: number;
  withCountry: boolean;
}

export const UNIVERSITY_FACETS = gql`
  query UniversityFacets {
    universityFacets {
      total
      domainZones { value count }
    }
  }
`;

export interface UniversityFacetsData {
  universityFacets: { total: number; domainZones: FacetValue[] };
}

export const UNIVERSITY_DETAILS = gql`
  query UniversityDetails($id: ID!) {
    university(id: $id) {
      id
      name
      countryCode
      countryName
      stateProvince
      domains
      webPages
      domainZone
      sameCountry(limit: 8) { id name stateProvince }
      country {
        code
        name
        capital
        region { id name }
        incomeLevel { id name }
        indicators { population gdpPerCapita lifeExpectancy internetUsersPercent }
        universityCount
        showCount
        shows(pageSize: 5, sort: { field: RATING, direction: DESC }) {
          items { id name rating year }
        }
      }
    }
  }
`;

export interface UniversityDetailsData {
  university: {
    id: string;
    name: string;
    countryCode: string;
    countryName: string;
    stateProvince: string | null;
    domains: string[];
    webPages: string[];
    domainZone: string | null;
    sameCountry: { id: string; name: string; stateProvince: string | null }[];
    country: {
      code: string;
      name: string;
      capital: string | null;
      region: { id: string; name: string };
      incomeLevel: { id: string; name: string };
      indicators: {
        population: number | null;
        gdpPerCapita: number | null;
        lifeExpectancy: number | null;
        internetUsersPercent: number | null;
      };
      universityCount: number | null;
      showCount: number | null;
      shows: { items: { id: string; name: string; rating: number | null; year: number | null }[] } | null;
    } | null;
  } | null;
}
