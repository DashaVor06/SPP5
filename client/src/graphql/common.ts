import { gql } from '@apollo/client';

export const PAGE_INFO_FIELDS = gql`
  fragment PageInfoFields on PageInfo {
    page
    pageSize
    totalCount
    totalPages
    hasNextPage
    hasPreviousPage
  }
`;

export interface PageInfo {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface Page<T> {
  items: T[];
  pageInfo: PageInfo;
}

export interface FacetValue {
  value: string;
  count: number;
}

export type SortDirection = 'ASC' | 'DESC';

export interface Sort<F extends string> {
  field: F;
  direction: SortDirection;
}

export interface CountryRef {
  code: string;
  name: string;
}
