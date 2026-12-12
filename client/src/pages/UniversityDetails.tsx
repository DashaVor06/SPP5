import { useQuery } from '@apollo/client/react';
import { useDetail } from '../components/DetailContext';
import { ErrorBanner } from '../components/ErrorBanner';
import { UNIVERSITY_DETAILS, type UniversityDetailsData } from '../graphql/universities';
import { flagEmoji, formatCompact, formatDecimal, formatUsd } from '../format';

export function UniversityDetails({ id }: { id: string }) {
  const { open } = useDetail();
  const { data, loading, error } = useQuery<UniversityDetailsData>(UNIVERSITY_DETAILS, { variables: { id } });
  const university = data?.university;
  if (!university) return loading ? <div className="spinner" /> : <ErrorBanner error={error ?? new Error('Университет не найден')} />;
  const { country } = university;

  return (
    <div className="detail">
      <ErrorBanner error={error} />
      <dl className="props">
        <dt>Страна</dt>
        <dd>
          {flagEmoji(university.countryCode)} {university.countryName}
        </dd>
        <dt>Штат / провинция</dt>
        <dd>{university.stateProvince ?? '—'}</dd>
        <dt>Домены</dt>
        <dd>{university.domains.join(', ') || '—'}</dd>
        <dt>Сайты</dt>
        <dd>
          {university.webPages.map((page) => (
            <a key={page} href={page} target="_blank" rel="noreferrer">
              {page}{' '}
            </a>
          ))}
        </dd>
      </dl>

      {country && (
        <section className="card">
          <h3>
            Страна <span className="tag">World Bank</span>
          </h3>
          <button type="button" className="link big" onClick={() => open({ kind: 'country', code: country.code })}>
            {flagEmoji(country.code)} {country.name}
          </button>
          <p className="muted">
            {country.region.name} · {country.incomeLevel.name} · столица {country.capital ?? '—'}
          </p>
          <div className="stats">
            <div>
              <b>{formatCompact(country.indicators.population)}</b>
              <span>население</span>
            </div>
            <div>
              <b>{formatUsd(country.indicators.gdpPerCapita)}</b>
              <span>ВВП на душу</span>
            </div>
            <div>
              <b>{formatDecimal(country.indicators.internetUsersPercent)}%</b>
              <span>в интернете</span>
            </div>
            <div>
              <b>{country.universityCount ?? '—'}</b>
              <span>университетов</span>
            </div>
            <div>
              <b>{country.showCount ?? '—'}</b>
              <span>сериалов</span>
            </div>
          </div>
          {country.shows && country.shows.items.length > 0 && (
            <p>
              Лучшие сериалы страны <span className="tag">TVMaze</span>:{' '}
              {country.shows.items.map((show, index) => (
                <span key={show.id}>
                  {index > 0 && ', '}
                  <button type="button" className="link" onClick={() => open({ kind: 'show', id: show.id })}>
                    {show.name}
                  </button>
                  {show.rating != null && <span className="muted"> ★{show.rating}</span>}
                </span>
              ))}
            </p>
          )}
        </section>
      )}

      {university.sameCountry.length > 0 && (
        <section className="card">
          <h3>Другие университеты страны</h3>
          <ul className="list">
            {university.sameCountry.map((item) => (
              <li key={item.id}>
                <button type="button" className="link" onClick={() => open({ kind: 'university', id: item.id })}>
                  {item.name}
                </button>
                {item.stateProvince && <span className="muted"> · {item.stateProvince}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
