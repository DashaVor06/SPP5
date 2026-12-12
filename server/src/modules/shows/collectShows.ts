import { setTimeout as sleep } from 'node:timers/promises';
import {
  CircuitBreaker,
  fetchJson,
  mapWithConcurrency,
  type Logger,
  type SyncResult,
} from '@lab5/shared';
import type { ShowRepository } from './ShowRepository';
import type { ShowRow } from './types';

/**
 * СБОР ДАННЫХ: сериалы (источник №2 — TVMaze API, https://api.tvmaze.com).
 *
 * Что забираем: постраничный индекс сериалов `/shows?page=N` — по 250 записей на страницу.
 * Зачем именно эти поля: приложение показывает каталог с фильтрами и сортировкой, поэтому нужны
 * название, жанры, статус, тип, язык, длительность, даты премьеры/окончания, рейтинг, популярность,
 * канал вещания и его страна (по коду страны сериал связывается с каталогом стран), постер,
 * описание, расписание и ссылки. Всё остальное из ответа TVMaze (например, `_links`, `image.original`,
 * `externals.tvrage`) не используется и в таблицу не попадает.
 *
 * Откуда ограничения:
 *  - TVMaze документирует лимит 20 запросов за 10 секунд, то есть 2 запроса в секунду в среднем.
 *    Поэтому работают 2 воркера, и каждый делает не чаще одного запроса в секунду — итого ровно 2 rps,
 *    без риска получить 429.
 *  - 50 страниц — наш верхний предел (SHOWS_PAGES, можно переопределить переменной окружения).
 *    50 × 250 = до 12 500 записей; фактически в базе 11 719, потому что последние страницы отдают
 *    неполные наборы, а страница за концом данных отвечает 404 (allowNotFound трактует это как
 *    «записей больше нет», а не как ошибку).
 *  - Пауза считается от старта запроса (elapsed), поэтому медленный ответ не добавляет лишнего ожидания.
 *
 * Периодичность: сбор запускает SyncTracker — при старте сервера (если данных нет, они устарели или
 * прошлый сбор упал), далее раз в SYNC_INTERVAL_MIN минут (по умолчанию 720 = 12 часов) и вручную
 * (мутация resyncShows или npm run collect). 12 часов — компромисс: каталог TVMaze меняется
 * ежедневно, а не ежесекундно, поэтому чаще опрашивать смысла нет, а реже — данные будут заметно
 * отставать. Значение переопределяется переменной окружения при необходимости.
 */
export const TVMAZE_URL = 'https://api.tvmaze.com';

interface TvMazeChannel {
  id: number;
  name: string;
  country: { code: string; name: string } | null;
}

interface TvMazeShow {
  id: number;
  name: string;
  type: string | null;
  language: string | null;
  genres: string[];
  status: string | null;
  runtime: number | null;
  averageRuntime: number | null;
  premiered: string | null;
  ended: string | null;
  officialSite: string | null;
  schedule: { time: string; days: string[] } | null;
  rating: { average: number | null } | null;
  weight: number | null;
  network: TvMazeChannel | null;
  webChannel: TvMazeChannel | null;
  externals: { imdb: string | null } | null;
  image: { medium: string; original: string } | null;
  summary: string | null;
  updated: number | null;
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>', '&nbsp;': ' ' };

/**
 * TVMaze отдаёт описание с HTML-тегами (`<p>`, `<b>`) и HTML-сущностями.
 * В базе и в интерфейсе нужен чистый текст, поэтому теги заменяются пробелом,
 * сущности раскрываются, лишние пробелы схлопываются.
 */
function stripHtml(html: string | null): string | null {
  if (!html) return null;
  const text = html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|quot|#39|lt|gt|nbsp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim();
  return text || null;
}

/**
 * Преобразование ответа TVMaze в строку таблицы `shows`.
 * Здесь видно, какие параметры источника нам реально нужны и во что они превращаются:
 *  - `premiered` → год (`year`) для фильтра «год от/до»;
 *  - `rating.average` → рейтинг (сортировка и фильтр «рейтинг от»);
 *  - `weight` → популярность (сортировка по умолчанию);
 *  - `schedule` → время и дни показа (карточка сериала);
 *  - `network`/`webChannel` → канал, его тип (ТВ/стриминг) и код страны канала;
 *    именно `country_code` связывает сериал с каталогом стран;
 *  - `genres` → JSON-строка (фильтр по жанрам и фасеты жанров);
 *  - `image.medium` → постер, `externals.imdb` → ссылка на IMDb.
 */
function toRow(show: TvMazeShow): ShowRow {
  const channel = show.network ?? show.webChannel;
  const kind = show.network ? 'TV' : show.webChannel ? 'WEB' : null;
  return {
    id: show.id,
    name: show.name,
    type: show.type || null,
    language: show.language || null,
    status: show.status || null,
    // У части сериалов нет текущей длительности, но есть средняя — берём её как запасной вариант.
    runtime: show.runtime ?? show.averageRuntime ?? null,
    premiered: show.premiered,
    ended: show.ended,
    year: show.premiered ? Number(show.premiered.slice(0, 4)) : null,
    rating: show.rating?.average ?? null,
    weight: show.weight,
    official_site: show.officialSite,
    image_url: show.image?.medium ?? null,
    summary: stripHtml(show.summary),
    imdb_id: show.externals?.imdb ?? null,
    schedule_time: show.schedule?.time || null,
    schedule_days: JSON.stringify(show.schedule?.days ?? []),
    genres: JSON.stringify(show.genres ?? []),
    // Ключ канала вида "tv-1" / "web-3": по нему считаются сериалы канала (Network.showCount).
    network_key: channel && kind ? `${kind.toLowerCase()}-${channel.id}` : null,
    network_name: channel?.name ?? null,
    network_kind: kind,
    country_code: channel?.country?.code ?? null,
    updated: show.updated,
  };
}

/**
 * Источник №2: TVMaze API — постраничный индекс сериалов (250 записей на страницу).
 * Ограничение TVMaze — 20 запросов / 10 с, поэтому 2 воркера и не более 1 запроса в секунду на воркер.
 * Прогресс (done/pages) сохраняется в состоянии трекера; результат — число записей и признак
 * частичного успеха.
 */
export async function collectShows(
  repository: ShowRepository,
  logger: Logger,
  reportProgress: (done: number, total: number) => void,
): Promise<SyncResult> {
  // 50 страниц по 250 — верхняя граница ~12 500 записей. Меняется переменной SHOWS_PAGES.
  const pages = Number(process.env.SHOWS_PAGES ?? 50);
  // 8 ошибок подряд — источник считаем лежащим на 20 секунд; после этого один пробный запрос.
  const breaker = new CircuitBreaker('api.tvmaze.com', { failureThreshold: 8, resetTimeoutMs: 20_000 }, logger);
  let done = 0;

  // Два воркера: каждый берёт следующую страницу, когда закончил предыдущую (пул, а не «всё сразу»).
  const results = await mapWithConcurrency(
    Array.from({ length: pages }, (_, page) => page),
    2,
    async (page) => {
      const started = Date.now();
      // allowNotFound: страница за концом данных — это не ошибка, а «записей больше нет».
      const shows = await fetchJson<TvMazeShow[]>(`${TVMAZE_URL}/shows?page=${page}`, {
        breaker,
        logger,
        allowNotFound: true,
        retries: 5,
        backoffMs: 1000,
      });
      // UPSERT, а не замена таблицы: страницы приходят по одной, данные должны быть доступны
      // читателям в процессе сбора, а повторный запуск не должен дублировать записи.
      if (shows && shows.length > 0) repository.upsertMany(shows.map(toRow));
      done += 1;
      reportProgress(done, pages);
      const elapsed = Date.now() - started;
      // Не чаще одного запроса в секунду на воркер: пауза считается от старта запроса.
      if (elapsed < 1000) await sleep(1000 - elapsed);
      return shows?.length ?? 0;
    },
  );

  const failedPages = results.filter((result) => result.status === 'rejected').length;
  // Политика частичного успеха: потеряли больше половины страниц — сбор считается неудачным
  // (в базе остаются старые данные, статус FAILED); иначе сохраняем что есть и отдаём предупреждение.
  if (failedPages > pages / 2) {
    throw new Error(`TVMaze: ${failedPages} of ${pages} pages failed`);
  }
  // Полнотекстовый индекс пересобирается один раз в конце: до этого он не должен «видеть» половину данных.
  repository.rebuildSearchIndex();
  return {
    recordCount: repository.count(),
    warning: failedPages > 0 ? `${failedPages} of ${pages} pages failed, data is partial` : undefined,
  };
}
