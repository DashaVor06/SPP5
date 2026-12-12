import { useQuery } from '@apollo/client/react';
import { useMemo, useState } from 'react';
import { ChipSelect } from '../components/ChipSelect';
import { CountryPicker } from '../components/CountryPicker';
import { useDetail } from '../components/DetailContext';
import { ErrorBanner } from '../components/ErrorBanner';
import { Pagination } from '../components/Pagination';
import { QueryInspector } from '../components/QueryInspector';
import { SortControl } from '../components/SortControl';
import type { CountryRef, Sort } from '../graphql/common';
import {
  COUNTRY_DICTIONARIES,
  REGION_COUNTRY_CODES,
  type CountryDictionariesData,
  type RegionCountryCodesData,
} from '../graphql/countries';
import {
  UNIVERSITIES_LIST,
  UNIVERSITY_FACETS,
  type UniversitiesListData,
  type UniversitiesListVariables,
  type UniversityFacetsData,
  type UniversityFilter,
  type UniversitySortField,
} from '../graphql/universities';
import { flagEmoji } from '../format';
import { useDebounce } from '../hooks/useDebounce';

const SORT_OPTIONS: { value: UniversitySortField; label: string }[] = [
  { value: 'NAME', label: 'Название' },
  { value: 'COUNTRY', label: 'Страна' },
  { value: 'DOMAIN', label: 'Домен' },
];

export function UniversitiesPage() {
  const { open } = useDetail();
  const [searchText, setSearchText] = useState('');
  const [countries, setCountries] = useState<CountryRef[]>([]);
  const [regionId, setRegionId] = useState('');
  const [zones, setZones] = useState<string[]>([]);
  const [stateFilter, setStateFilter] = useState<'' | 'yes' | 'no'>('');
  const [withCountry, setWithCountry] = useState(true);
  const [sort, setSort] = useState<Sort<UniversitySortField>>({ field: 'NAME', direction: 'ASC' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const search = useDebounce(searchText.trim());

  const facets = useQuery<UniversityFacetsData>(UNIVERSITY_FACETS);
  const dictionaries = useQuery<CountryDictionariesData>(COUNTRY_DICTIONARIES);
  // Фильтр по региону — двухшаговый: регион → коды стран (каталог стран) → университеты (каталог университетов).
  const regionCountries = useQuery<RegionCountryCodesData>(REGION_COUNTRY_CODES, {
    variables: { regionIds: [regionId] },
    skip: !regionId,
  });

  const filter = useMemo<UniversityFilter>(() => {
    const picked = countries.map((country) => country.code);
    const fromRegion = regionId ? (regionCountries.data?.countries.items.map((item) => item.code) ?? []) : null;
    const codes = fromRegion ? (picked.length ? picked.filter((code) => fromRegion.includes(code)) : fromRegion) : picked;
    const result: UniversityFilter = {
      countryCodes: codes.length || fromRegion ? codes : undefined,
      domainZones: zones.length ? zones : undefined,
      hasStateProvince: stateFilter === '' ? undefined : stateFilter === 'yes',
    };
    return Object.fromEntries(Object.entries(result).filter(([, value]) => value !== undefined)) as UniversityFilter;
  }, [countries, regionId, regionCountries.data, zones, stateFilter]);

  const variables: UniversitiesListVariables = { search: search || undefined, filter, sort, page, pageSize, withCountry };
  const { data, previousData, loading, error } = useQuery<UniversitiesListData, UniversitiesListVariables>(UNIVERSITIES_LIST, {
    variables,
    skip: Boolean(regionId) && !regionCountries.data,
  });
  const result = (data ?? previousData)?.universities;

  const withReset =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };

  return (
    <div className="page-layout">
      <aside className="filters">
        <input
          className="search"
          type="search"
          placeholder="Поиск по названию, домену, штату…"
          value={searchText}
          onChange={(event) => withReset(setSearchText)(event.target.value)}
        />
        <label>
          Регион мира
          <select value={regionId} onChange={(event) => withReset(setRegionId)(event.target.value)}>
            <option value="">Все регионы</option>
            {dictionaries.data?.regions.map((region) => (
              <option key={region.id} value={region.id}>
                {region.name}
              </option>
            ))}
          </select>
        </label>
        <CountryPicker selected={countries} onChange={withReset(setCountries)} />
        <ChipSelect
          label="Доменная зона"
          options={facets.data?.universityFacets.domainZones ?? []}
          selected={zones}
          onChange={withReset(setZones)}
          initialVisible={12}
          renderLabel={(zone) => `.${zone}`}
        />
        <label>
          Штат / провинция
          <select value={stateFilter} onChange={(event) => withReset(setStateFilter)(event.target.value as '' | 'yes' | 'no')}>
            <option value="">Не важно</option>
            <option value="yes">Указан</option>
            <option value="no">Не указан</option>
          </select>
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={withCountry} onChange={(event) => setWithCountry(event.target.checked)} />
          Данные страны из каталога стран (@include)
        </label>
      </aside>

      <section className="results">
        <div className="toolbar">
          <SortControl options={SORT_OPTIONS} value={sort} onChange={withReset(setSort)} />
          {facets.data && <span className="muted">Всего в базе: {facets.data.universityFacets.total}</span>}
          {loading && <span className="spinner" aria-label="Загрузка" />}
        </div>
        <QueryInspector document={UNIVERSITIES_LIST} variables={variables} operationName="UniversitiesList" />
        <ErrorBanner error={error} />
        {result && (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Университет</th>
                    <th>Страна</th>
                    {withCountry && <th>Регион / доход</th>}
                    <th>Штат</th>
                    <th>Сайт</th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((university) => (
                    <tr key={university.id} className="clickable" onClick={() => open({ kind: 'university', id: university.id })}>
                      <td>
                        <strong>{university.name}</strong>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="link"
                          onClick={(event) => {
                            event.stopPropagation();
                            open({ kind: 'country', code: university.countryCode });
                          }}
                        >
                          {flagEmoji(university.countryCode)} {university.country?.name ?? university.countryName}
                        </button>
                      </td>
                      {withCountry && (
                        <td className="muted">
                          {university.country ? `${university.country.region.name} · ${university.country.incomeLevel.name}` : '—'}
                        </td>
                      )}
                      <td>{university.stateProvince ?? '—'}</td>
                      <td>
                        {university.webPages[0] ? (
                          <a href={university.webPages[0]} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>
                            {university.primaryDomain ?? 'сайт'}
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                  {result.items.length === 0 && (
                    <tr>
                      <td colSpan={5} className="empty">
                        Ничего не найдено
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination pageInfo={result.pageInfo} onPageChange={setPage} pageSize={pageSize} onPageSizeChange={withReset(setPageSize)} />
          </>
        )}
      </section>
    </div>
  );
}
