export interface CountryRow {
  code: string;
  iso3: string;
  name: string;
  capital: string | null;
  region_id: string;
  region_name: string;
  income_id: string;
  income_name: string;
  lending_type: string | null;
  latitude: number | null;
  longitude: number | null;
  population: number | null;
  gdp_per_capita: number | null;
  life_expectancy: number | null;
  internet_users: number | null;
  area_km2: number | null;
  indicator_year: number | null;
}

export interface GroupRow {
  id: string;
  name: string;
  country_count: number;
  total_population: number | null;
}

export interface CountryFilter {
  regionIds?: string[] | null;
  incomeLevelIds?: string[] | null;
  minPopulation?: number | null;
  maxPopulation?: number | null;
  minGdpPerCapita?: number | null;
  maxGdpPerCapita?: number | null;
  minLifeExpectancy?: number | null;
}

export type CountrySortField = 'NAME' | 'POPULATION' | 'GDP_PER_CAPITA' | 'LIFE_EXPECTANCY' | 'AREA' | 'INTERNET_USERS';

export interface CountrySort {
  field: CountrySortField;
  direction: 'ASC' | 'DESC';
}

export interface CountryListArgs {
  search?: string | null;
  filter?: CountryFilter | null;
  sort?: CountrySort | null;
  page?: number | null;
  pageSize?: number | null;
}
