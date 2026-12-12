import { useMutation, useQuery, useSubscription } from '@apollo/client/react';
import { useState, type FormEvent } from 'react';
import { useDetail } from '../components/DetailContext';
import { ErrorBanner } from '../components/ErrorBanner';
import { Pagination } from '../components/Pagination';
import {
  ADD_REVIEW,
  DELETE_REVIEW,
  REVIEW_ADDED,
  SHOW_DETAILS,
  TOGGLE_FAVORITE,
  type ReviewAddedData,
  type ShowDetailsData,
} from '../graphql/shows';
import { flagEmoji, formatCompact, formatDate, formatDecimal, formatUsd } from '../format';

export function ShowDetails({ id }: { id: string }) {
  const { open } = useDetail();
  const [reviewsPage, setReviewsPage] = useState(1);
  const [author, setAuthor] = useState('');
  const [text, setText] = useState('');
  const [score, setScore] = useState(8);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);

  const { data, previousData, loading, error, refetch } = useQuery<ShowDetailsData>(SHOW_DETAILS, {
    variables: { id, reviewsPage },
  });
  const [addReview, addState] = useMutation(ADD_REVIEW);
  const [deleteReview] = useMutation(DELETE_REVIEW);
  const [toggleFavorite] = useMutation(TOGGLE_FAVORITE);

  // Подписка: отзывы, добавленные в других вкладках/браузерах, появляются без перезагрузки.
  useSubscription<ReviewAddedData>(REVIEW_ADDED, {
    variables: { showId: id },
    onData: ({ data: event }) => {
      const review = event.data?.reviewAdded;
      if (!review) return;
      setLiveNotice(`Новый отзыв от ${review.author} (${review.score}/10)`);
      void refetch();
    },
  });

  const show = (data ?? previousData)?.show;
  if (!show) return loading ? <div className="spinner" /> : <ErrorBanner error={error ?? new Error('Сериал не найден')} />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await addReview({ variables: { input: { showId: id, author, text, score } } });
      setText('');
      setReviewsPage(1);
      await refetch({ id, reviewsPage: 1 });
    } catch {
      // ошибка отображается из addState.error
    }
  };

  return (
    <div className="detail">
      <ErrorBanner error={error} />
      <div className="detail-hero">
        {show.imageUrl && <img src={show.imageUrl} alt={show.name} />}
        <div>
          <div className="row">
            {show.rating != null && <span className="badge big">★ {show.rating}</span>}
            <button type="button" className={`star${show.isFavorite ? ' on' : ''}`} onClick={() => void toggleFavorite({ variables: { showId: id } })}>
              {show.isFavorite ? '★ В избранном' : '☆ В избранное'}
            </button>
          </div>
          <dl className="props">
            <dt>Жанры</dt>
            <dd>{show.genres.join(', ') || '—'}</dd>
            <dt>Тип / язык</dt>
            <dd>
              {show.type ?? '—'} / {show.language ?? '—'}
            </dd>
            <dt>Статус</dt>
            <dd>{show.status ?? '—'}</dd>
            <dt>Выход</dt>
            <dd>
              {show.premiered ?? '?'} — {show.ended ?? 'н.в.'}
            </dd>
            <dt>Расписание</dt>
            <dd>
              {show.schedule.days.join(', ') || '—'} {show.schedule.time}
            </dd>
            <dt>Канал</dt>
            <dd>
              {show.network ? `${show.network.name} (${show.network.kind}), всего сериалов: ${show.network.showCount}` : '—'}
            </dd>
            <dt>Ссылки</dt>
            <dd>
              {show.officialSite && (
                <a href={show.officialSite} target="_blank" rel="noreferrer">
                  сайт
                </a>
              )}{' '}
              {show.imdbId && (
                <a href={`https://www.imdb.com/title/${show.imdbId}`} target="_blank" rel="noreferrer">
                  IMDb
                </a>
              )}
            </dd>
          </dl>
        </div>
      </div>
      {show.summary && <p className="summary-full">{show.summary}</p>}

      {show.country && (
        <section className="card">
          <h3>
            Страна производства <span className="tag">World Bank</span>
          </h3>
          <button type="button" className="link big" onClick={() => open({ kind: 'country', code: show.country!.code })}>
            {flagEmoji(show.country.code)} {show.country.name}
          </button>
          <p className="muted">
            {show.country.region.name} · {show.country.incomeLevel.name} · столица {show.country.capital ?? '—'}
          </p>
          <div className="stats">
            <div>
              <b>{formatCompact(show.country.indicators.population)}</b>
              <span>население</span>
            </div>
            <div>
              <b>{formatUsd(show.country.indicators.gdpPerCapita)}</b>
              <span>ВВП на душу</span>
            </div>
            <div>
              <b>{formatDecimal(show.country.indicators.lifeExpectancy)}</b>
              <span>прод. жизни</span>
            </div>
            <div>
              <b>{show.country.showCount ?? '—'}</b>
              <span>сериалов</span>
            </div>
            <div>
              <b>{show.country.universityCount ?? '—'}</b>
              <span>университетов</span>
            </div>
          </div>
          <p className="muted">
            Университеты страны <span className="tag">Hipolabs</span>:{' '}
            {(show.country.universities?.items ?? []).map((university, index) => (
              <span key={university.id}>
                {index > 0 && ', '}
                <button type="button" className="link" onClick={() => open({ kind: 'university', id: university.id })}>
                  {university.name}
                </button>
              </span>
            ))}
          </p>
        </section>
      )}

      {show.similar.length > 0 && (
        <section className="card">
          <h3>Похожие сериалы</h3>
          <div className="mini-cards">
            {show.similar.map((item) => (
              <button type="button" key={item.id} className="mini-card" onClick={() => open({ kind: 'show', id: item.id })}>
                {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : <span className="no-image" />}
                <span>{item.name}</span>
                {item.rating != null && <span className="badge">★ {item.rating}</span>}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <h3>
          Отзывы ({show.reviewStats.count}
          {show.reviewStats.averageScore != null && `, средняя оценка ${show.reviewStats.averageScore}/10`})
        </h3>
        {liveNotice && <div className="notice">🔔 {liveNotice} (получено по подписке)</div>}
        <form className="review-form" onSubmit={submit}>
          <input placeholder="Ваше имя" value={author} onChange={(e) => setAuthor(e.target.value)} required minLength={2} maxLength={60} />
          <label className="inline">
            Оценка
            <select value={score} onChange={(e) => setScore(Number(e.target.value))}>
              {Array.from({ length: 10 }, (_, index) => 10 - index).map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <textarea placeholder="Текст отзыва" value={text} onChange={(e) => setText(e.target.value)} required minLength={3} maxLength={2000} />
          <button type="submit" className="primary" disabled={addState.loading}>
            Отправить (мутация addReview)
          </button>
        </form>
        <ErrorBanner error={addState.error} />
        <ul className="reviews">
          {show.reviews.items.map((review) => (
            <li key={review.id}>
              <div className="row">
                <strong>{review.author}</strong>
                <span className="badge">{review.score}/10</span>
                <span className="muted">{formatDate(review.createdAt)}</span>
                <button
                  type="button"
                  className="ghost small"
                  title="Удалить"
                  onClick={async () => {
                    await deleteReview({ variables: { id: review.id } });
                    await refetch();
                  }}
                >
                  🗑
                </button>
              </div>
              <p>{review.text}</p>
            </li>
          ))}
        </ul>
        {show.reviews.pageInfo.totalCount > show.reviews.pageInfo.pageSize && (
          <Pagination pageInfo={show.reviews.pageInfo} onPageChange={setReviewsPage} compact />
        )}
      </section>
    </div>
  );
}
