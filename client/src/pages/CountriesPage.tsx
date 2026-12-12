import { useQuery } from '@apollo/client/react';
import { useMemo, useState } from 'react';
import { ChipSelect } from '../components/ChipSelect';
import { useDetail } from '../components/DetailContext';
import { ErrorBanner } from '../components/ErrorBanner';
import { Pagination } from '../components/Pagination';
import { QueryInspector } from '../components/QueryInspector';
import { SortControl } from '../components/SortControl';
import type { Sort } from '../graphql/common';
import {
  COUNTRIES_LIST,
  COUNTRY_DICTIONARIES,
  type CountriesListData,
  type CountriesListVariables,
  type CountryDictionariesData,
  type CountryFilter,
  type CountrySortField,
} from '../graphql/countries';
import { flagEmoji, formatCompact, formatDecimal, formatUsd } from '../format';
import { useDebounce } from '../hooks/useDebounce';

const SORT_OPTIONS: { value: CountrySortField; label: string }[] = [
  { value: 'NAME', label: 'Название' },
  { value: 'POPULATION', label: 'Население' },
  { value: 'GDP_PER_CAPITA', label: 'ВВП на душу' },
  { value: 'LIFE_EXPECTANCY', label: 'Продолжительность жизни' },
  { value: 'AREA', label: 'Площадь' },
  { value: 'INTERNET_USERS', label: 'Интернет-пользователи' },
];

function toNumber(value: string, multiplier = 1): number | undefined {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed * multiplier : undefined;
}

export function CountriesPage() {
  const { open } = useDetail();
  const [searchText, setSearchText] = useState('');
  const [regionIds, setRegionIds] = useState<string[]>([]);
  const [incomeIds, setIncomeIds] = useState<string[]>([]);
  const [minPopulation, setMinPopulation] = useState('');
  const [minGdp, setMinGdp] = useState('');
  const [minLife, setMinLife] = useState('');
  const [withShows, setWithShows] = useState(true);
  const [withUniversities, setWithUniversities] = useState(true);
  const [sort, setSort] = useState<Sort<CountrySortField>>({ field: 'POPULATION', direction: 'DESC' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const search = useDebounce(searchText.trim());

  const dictionaries = useQuery<CountryDictionariesData>(COUNTRY_DICTIONARIES);
  const filter = useMemo<CountryFilter>(() => {
    const result: CountryFilter = {
      regionIds: regionIds.length ? regionIds : undefined,
      incomeLevelIds: incomeIds.length ? incomeIds : undefined,
      minPopulation: toNumber(minPopulation, 1_000_000),
      minGdpPerCapita: toNumber(minGdp),
      minLifeExpectancy: toNumber(minLife),
    };
    return Object.fromEntries(Object.entries(result).filter(([, value]) => value !== undefined)) as CountryFilter;
  }, [regionIds, incomeIds, minPopulation, minGdp, minLife]);

  const variables: CountriesListVariables = {
    search: search || undefined,
    filter,
    sort,
    page,
    pageSize,
    withShows,
    withUniversities,
  };
  const { data, previousData, loading, error } = useQuery<CountriesListData, CountriesListVariables>(COUNTRIES_LIST, {
    variables,
  });
  const result = (data ?? previousData)?.countries;

  const withReset =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };

  const regionOptions = (dictionaries.data?.regions ?? []).map((region) => ({ value: region.id, count: region.countryCount }));
  const incomeOptions = (dictionaries.data?.incomeLevels ?? []).map((level) => ({ value: level.id, count: level.countryCount }));
  const regionName = (id: string) => dictionaries.data?.regions.find((region) => region.id === id)?.name ?? id;
  const incomeName = (id: string) => dictionaries.data?.incomeLevels.find((level) => level.id === id)?.name ?? id;

  return (
    <div className="page-layout">
      <aside className="filters">
        <input
          className="search"
          type="search"
          placeholder="Поиск по стране, столице, региону…"
          value={searchText}
          onChange={(event) => withReset(setSearchText)(event.target.value)}
        />
        <ChipSelect label="Регион" options={regionOptions} selected={regionIds} onChange={withReset(setRegionIds)} renderLabel={regionName} />
        <ChipSelect label="Уровень дохода" options={incomeOptions} selected={incomeIds} onChange={withReset(setIncomeIds)} renderLabel={incomeName} />
        <fieldset>
          <legend>Показатели</legend>
          <label>
            Население от, млн
            <input type="number" min={0} value={minPopulation} onChange={(e) => withReset(setMinPopulation)(e.target.value)} />
          </label>
          <label>
            ВВП на душу от, $
            <input type="number" min={0} value={minGdp} onChange={(e) => withReset(setMinGdp)(e.target.value)} />
          </label>
          <label>
            Продолжительность жизни от, лет
            <input type="number" min={0} max={100} value={minLife} onChange={(e) => withReset(setMinLife)(e.target.value)} />
          </label>
        </fieldset>
        <fieldset>
          <legend>Вложенные данные (@include)</legend>
          <label className="checkbox">
            <input type="checkbox" checked={withShows} onChange={(e) => setWithShows(e.target.checked)} />
            Сериалы (TVMaze)
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={withUniversities} onChange={(e) => setWithUniversities(e.target.checked)} />
            Университеты (Hipolabs)
          </label>
        </fieldset>
      </aside>

      <section className="results">
        <div className="toolbar">
          <SortControl options={SORT_OPTIONS} value={sort} onChange={withReset(setSort)} />
          {loading && <span className="spinner" aria-label="Загрузка" />}
        </div>
        <QueryInspector document={COUNTRIES_LIST} variables={variables} operationName="CountriesList" />
        <ErrorBanner error={error ?? dictionaries.error} />
        {result && (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Страна</th>
                    <th>Регион</th>
                    <th>Доход</th>
                    <th className="num">Население</th>
                    <th className="num">ВВП/чел.</th>
                    <th className="num">Жизнь, лет</th>
                    <th className="num">Интернет, %</th>
                    {withShows && <th className="num">Сериалов</th>}
                    {withShows && <th>Топ-жанры</th>}
                    {withUniversities && <th className="num">Вузов</th>}
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((country) => (
                    <tr key={country.code} className="clickable" onClick={() => open({ kind: 'country', code: country.code })}>
                      <td>
                        <strong>
                          {flagEmoji(country.code)} {country.name}
                        </strong>
                        <div className="muted">{country.capital}</div>
                      </td>
                      <td>{country.region.name}</td>
                      <td>{country.incomeLevel.name}</td>
                      <td className="num">{formatCompact(country.indicators.population)}</td>
                      <td className="num">{formatUsd(country.indicators.gdpPerCapita)}</td>
                      <td className="num">{formatDecimal(country.indicators.lifeExpectancy)}</td>
                      <td className="num">{formatDecimal(country.indicators.internetUsersPercent)}</td>
                      {withShows && <td className="num">{country.showCount ?? '—'}</td>}
                      {withShows && <td>{country.topGenres?.map((genre) => genre.value).join(', ') || '—'}</td>}
                      {withUniversities && <td className="num">{country.universityCount ?? '—'}</td>}
                    </tr>
                  ))}
                  {result.items.length === 0 && (
                    <tr>
                      <td colSpan={10} className="empty">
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
