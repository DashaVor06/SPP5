import { useMutation, useQuery } from '@apollo/client/react';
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
  buildShowsQuery,
  DEFAULT_SHOW_FIELDS,
  SHOW_FACETS,
  SHOW_FIELDS,
  TOGGLE_FAVORITE,
  type ShowFacetsData,
  type ShowFilter,
  type ShowListItem,
  type ShowListVariables,
  type ShowsListData,
  type ShowSortField,
} from '../graphql/shows';
import { flagEmoji, formatDecimal } from '../format';
import { useDebounce } from '../hooks/useDebounce';

const SORT_OPTIONS: { value: ShowSortField; label: string }[] = [
  { value: 'POPULARITY', label: 'Популярность' },
  { value: 'RATING', label: 'Рейтинг' },
  { value: 'PREMIERED', label: 'Дата премьеры' },
  { value: 'NAME', label: 'Название' },
  { value: 'RUNTIME', label: 'Длительность' },
];

function toNumber(value: string): number | undefined {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function ShowsPage() {
  const { open } = useDetail();
  const [fields, setFields] = useState<(keyof ShowListItem)[]>(DEFAULT_SHOW_FIELDS);
  const [searchText, setSearchText] = useState('');
  const [genres, setGenres] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [languages, setLanguages] = useState<string[]>([]);
  const [countries, setCountries] = useState<CountryRef[]>([]);
  const [networkKind, setNetworkKind] = useState<'' | 'TV' | 'WEB'>('');
  const [minRating, setMinRating] = useState('');
  const [yearFrom, setYearFrom] = useState('');
  const [yearTo, setYearTo] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sort, setSort] = useState<Sort<ShowSortField>>({ field: 'POPULARITY', direction: 'DESC' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const search = useDebounce(searchText.trim());

  const facets = useQuery<ShowFacetsData>(SHOW_FACETS);
  const document = useMemo(() => buildShowsQuery(fields), [fields]);

  const filter = useMemo<ShowFilter>(() => {
    const result: ShowFilter = {
      genres: genres.length ? genres : undefined,
      statuses: statuses.length ? statuses : undefined,
      types: types.length ? types : undefined,
      languages: languages.length ? languages : undefined,
      countryCodes: countries.length ? countries.map((country) => country.code) : undefined,
      networkKind: networkKind || undefined,
      minRating: toNumber(minRating),
      yearFrom: toNumber(yearFrom),
      yearTo: toNumber(yearTo),
      favoritesOnly: favoritesOnly || undefined,
    };
    return Object.fromEntries(Object.entries(result).filter(([, value]) => value !== undefined)) as ShowFilter;
  }, [genres, statuses, types, languages, countries, networkKind, minRating, yearFrom, yearTo, favoritesOnly]);

  const variables: ShowListVariables = { search: search || undefined, filter, sort, page, pageSize };
  const { data, previousData, loading, error } = useQuery<ShowsListData, ShowListVariables>(document, { variables });
  const result = (data ?? previousData)?.shows;
  const [toggleFavorite] = useMutation(TOGGLE_FAVORITE);

  // Любое изменение фильтра возвращает на первую страницу.
  const withReset =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };

  const resetFilters = () => {
    setSearchText('');
    setGenres([]);
    setStatuses([]);
    setTypes([]);
    setLanguages([]);
    setCountries([]);
    setNetworkKind('');
    setMinRating('');
    setYearFrom('');
    setYearTo('');
    setFavoritesOnly(false);
    setPage(1);
  };

  const shownFields = SHOW_FIELDS.filter((field) => fields.includes(field.key) && field.key !== 'imageUrl');

  const renderCell = (show: ShowListItem, key: keyof ShowListItem) => {
    switch (key) {
      case 'rating':
        return show.rating != null ? <span className="badge">★ {show.rating}</span> : '—';
      case 'genres':
        return (show.genres ?? []).join(', ') || '—';
      case 'network':
        return show.network ? `${show.network.name} (${show.network.kind})` : '—';
      case 'country':
        return show.country ? (
          <button
            type="button"
            className="link"
            onClick={(event) => {
              event.stopPropagation();
              open({ kind: 'country', code: show.country!.code });
            }}
          >
            {flagEmoji(show.country.code)} {show.country.name}
            <span className="muted"> · {show.country.region.name}</span>
          </button>
        ) : (
          '—'
        );
      case 'reviewStats':
        return show.reviewStats?.count ? `${show.reviewStats.count} · ${formatDecimal(show.reviewStats.averageScore)}/10` : '—';
      case 'isFavorite':
        return (
          <button
            type="button"
            className={`star${show.isFavorite ? ' on' : ''}`}
            title="В избранное"
            onClick={(event) => {
              event.stopPropagation();
              void toggleFavorite({ variables: { showId: show.id } });
            }}
          >
            {show.isFavorite ? '★' : '☆'}
          </button>
        );
      case 'runtime':
        return show.runtime ? `${show.runtime} мин` : '—';
      case 'summary':
        return <span className="summary">{show.summary ?? '—'}</span>;
      default: {
        const value = show[key];
        return value == null || value === '' ? '—' : String(value);
      }
    }
  };

  return (
    <div className="page-layout">
      <aside className="filters">
        <input
          className="search"
          type="search"
          placeholder="Поиск по названию, описанию, жанру…"
          value={searchText}
          onChange={(event) => withReset(setSearchText)(event.target.value)}
        />
        <ChipSelect label="Жанры" options={facets.data?.showFacets.genres ?? []} selected={genres} onChange={withReset(setGenres)} />
        <ChipSelect label="Статус" options={facets.data?.showFacets.statuses ?? []} selected={statuses} onChange={withReset(setStatuses)} />
        <ChipSelect label="Тип" options={facets.data?.showFacets.types ?? []} selected={types} onChange={withReset(setTypes)} initialVisible={6} />
        <ChipSelect label="Язык" options={facets.data?.showFacets.languages ?? []} selected={languages} onChange={withReset(setLanguages)} initialVisible={8} />
        <CountryPicker selected={countries} onChange={withReset(setCountries)} />
        <fieldset>
          <legend>Параметры</legend>
          <div className="grid-2">
            <label>
              Рейтинг от
              <input type="number" min={0} max={10} step={0.5} value={minRating} onChange={(e) => withReset(setMinRating)(e.target.value)} />
            </label>
            <label>
              Платформа
              <select value={networkKind} onChange={(e) => withReset(setNetworkKind)(e.target.value as '' | 'TV' | 'WEB')}>
                <option value="">Любая</option>
                <option value="TV">ТВ</option>
                <option value="WEB">Стриминг</option>
              </select>
            </label>
            <label>
              Год с
              <input type="number" min={1900} max={2100} value={yearFrom} onChange={(e) => withReset(setYearFrom)(e.target.value)} />
            </label>
            <label>
              Год по
              <input type="number" min={1900} max={2100} value={yearTo} onChange={(e) => withReset(setYearTo)(e.target.value)} />
            </label>
          </div>
          <label className="checkbox">
            <input type="checkbox" checked={favoritesOnly} onChange={(e) => withReset(setFavoritesOnly)(e.target.checked)} />
            Только избранное
          </label>
        </fieldset>
        <button type="button" onClick={resetFilters}>
          Сбросить фильтры
        </button>
      </aside>

      <section className="results">
        <div className="toolbar">
          <SortControl options={SORT_OPTIONS} value={sort} onChange={withReset(setSort)} />
          <details className="field-picker">
            <summary>Поля запроса ({fields.length})</summary>
            <div className="field-list">
              {SHOW_FIELDS.map((field) => (
                <label key={field.key} className="checkbox">
                  <input
                    type="checkbox"
                    checked={fields.includes(field.key)}
                    onChange={(event) =>
                      setFields(event.target.checked ? [...fields, field.key] : fields.filter((key) => key !== field.key))
                    }
                  />
                  {field.label}
                  {field.linked && <span className="tag">связь</span>}
                </label>
              ))}
            </div>
          </details>
          {loading && <span className="spinner" aria-label="Загрузка" />}
        </div>

        <QueryInspector document={document} variables={variables} operationName="ShowsList" />
        <ErrorBanner error={error} />

        {result && (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Название</th>
                    {shownFields.map((field) => (
                      <th key={field.key}>{field.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((show) => (
                    <tr key={show.id} className="clickable" onClick={() => open({ kind: 'show', id: show.id })}>
                      <td className="title-cell">
                        {fields.includes('imageUrl') &&
                          (show.imageUrl ? <img src={show.imageUrl} alt="" loading="lazy" /> : <span className="no-image" />)}
                        <strong>{show.name}</strong>
                      </td>
                      {shownFields.map((field) => (
                        <td key={field.key}>{renderCell(show, field.key)}</td>
                      ))}
                    </tr>
                  ))}
                  {result.items.length === 0 && (
                    <tr>
                      <td colSpan={shownFields.length + 1} className="empty">
                        Ничего не найдено
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              pageInfo={result.pageInfo}
              onPageChange={setPage}
              pageSize={pageSize}
              onPageSizeChange={withReset(setPageSize)}
            />
          </>
        )}
      </section>
    </div>
  );
}
