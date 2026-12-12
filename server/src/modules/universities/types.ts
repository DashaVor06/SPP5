export interface UniversityRow {
  id: string;
  name: string;
  country_code: string;
  country_name: string;
  state_province: string | null;
  domains: string;
  web_pages: string;
  primary_domain: string | null;
  domain_zone: string | null;
}

export interface FacetRow {
  value: string;
  count: number;
}

export interface UniversityFilter {
  countryCodes?: string[] | null;
  domainZones?: string[] | null;
  hasStateProvince?: boolean | null;
  stateProvince?: string | null;
}

export type UniversitySortField = 'NAME' | 'COUNTRY' | 'DOMAIN';

export interface UniversitySort {
  field: UniversitySortField;
  direction: 'ASC' | 'DESC';
}

export interface UniversityListArgs {
  search?: string | null;
  filter?: UniversityFilter | null;
  sort?: UniversitySort | null;
  page?: number | null;
  pageSize?: number | null;
}
