import { useQuery } from '@apollo/client/react';
import { useState } from 'react';
import { useDetail } from '../components/DetailContext';
import { ErrorBanner } from '../components/ErrorBanner';
import { Pagination } from '../components/Pagination';
import { COUNTRY_DETAILS, type CountryDetailsData } from '../graphql/countries';
import { flagEmoji, formatCompact, formatDecimal, formatInt, formatUsd } from '../format';
import { useDebounce } from '../hooks/useDebounce';

/** Карточка страны: данные трёх каталогов в одном запросе, у вложенных списков — своя пагинация. */
export function CountryDetails({ code }: { code: string }) {
  const { open } = useDetail();
  const [showsPage, setShowsPage] = useState(1);
  const [universitiesPage, setUniversitiesPage] = useState(1);
  const [universityText, setUniversityText] = useState('');
  const universitySearch = useDebounce(universityText.trim());

  const { data, previousData, loading, error } = useQuery<CountryDetailsData>(COUNTRY_DETAILS, {
    variables: { code, showsPage, universitiesPage, universitySearch: universitySearch || undefined },
  });
  const country = (data ?? previousData)?.country;
  if (!country) return loading ? <div className="spinner" /> : <ErrorBanner error={error ?? new Error('Страна не найдена')} />;

  const { indicators } = country;
  return (
    <div className="detail">
      <ErrorBanner error={error} />
      <p className="lead">
        {flagEmoji(country.code)} {country.name} ({country.code} / {country.iso3}) · столица {country.capital ?? '—'}
      </p>
      <p className="muted">
        {country.region.name} ({country.region.countryCount} стран, {formatCompact(country.region.totalPopulation)} чел.) ·{' '}
        {country.incomeLevel.name} · {country.lendingType ?? ''}
        {country.location && ` · ${country.location.latitude.toFixed(2)}, ${country.location.longitude.toFixed(2)}`}
      </p>
      <div className="stats">
        <div>
          <b>{formatCompact(indicators.population)}</b>
          <span>население</span>
        </div>
        <div>
          <b>{formatUsd(indicators.gdpPerCapita)}</b>
          <span>ВВП на душу</span>
        </div>
        <div>
          <b>{formatDecimal(indicators.lifeExpectancy)}</b>
          <span>продолж. жизни</span>
        </div>
        <div>
          <b>{formatDecimal(indicators.internetUsersPercent)}%</b>
          <span>в интернете</span>
        </div>
        <div>
          <b>{formatInt(indicators.areaKm2)}</b>
          <span>площадь, км²</span>
        </div>
        <div>
          <b>{formatDecimal(indicators.populationDensity)}</b>
          <span>чел./км²</span>
        </div>
      </div>
      {indicators.year && <p className="muted small">Данные World Bank, последний год: {indicators.year}</p>}

      {country.similarCountries.length > 0 && (
        <p>
          Похожие страны (регион + доход):{' '}
          {country.similarCountries.map((item, index) => (
            <span key={item.code}>
              {index > 0 && ', '}
              <button type="button" className="link" onClick={() => open({ kind: 'country', code: item.code })}>
                {flagEmoji(item.code)} {item.name}
              </button>
            </span>
          ))}
        </p>
      )}

      <div className="two-columns">
        <section className="card">
          <h3>
            Сериалы: {country.showCount ?? '—'} <span className="tag">TVMaze</span>
          </h3>
          {country.topGenres && country.topGenres.length > 0 && (
            <p className="muted">Популярные жанры: {country.topGenres.map((genre) => `${genre.value} (${genre.count})`).join(', ')}</p>
          )}
          <ul className="list">
            {country.shows?.items.map((show) => (
              <li key={show.id}>
                <button type="button" className="link" onClick={() => open({ kind: 'show', id: show.id })}>
                  {show.name}
                </button>
                <span className="muted">
                  {' '}
                  {show.year ?? ''} {show.rating != null && `★ ${show.rating}`}
                </span>
              </li>
            ))}
          </ul>
          {country.shows && country.shows.pageInfo.totalPages > 1 && (
            <Pagination pageInfo={country.shows.pageInfo} onPageChange={setShowsPage} compact />
          )}
        </section>

        <section className="card">
          <h3>
            Университеты: {country.universityCount ?? '—'} <span className="tag">Hipolabs</span>
          </h3>
          <input
            type="search"
            placeholder="Поиск среди университетов страны…"
            value={universityText}
            onChange={(event) => {
              setUniversityText(event.target.value);
              setUniversitiesPage(1);
            }}
          />
          <ul className="list">
            {country.universities?.items.map((university) => (
              <li key={university.id}>
                <button type="button" className="link" onClick={() => open({ kind: 'university', id: university.id })}>
                  {university.name}
                </button>
                <span className="muted"> {university.stateProvince ?? ''} {university.primaryDomain ?? ''}</span>
              </li>
            ))}
          </ul>
          {country.universities && country.universities.pageInfo.totalPages > 1 && (
            <Pagination pageInfo={country.universities.pageInfo} onPageChange={setUniversitiesPage} compact />
          )}
        </section>
      </div>
    </div>
  );
}
