import { createHash } from 'node:crypto';
import { CircuitBreaker, fetchJson, type Logger, type SyncResult } from '@lab5/shared';
import type { UniversityRepository } from './UniversityRepository';
import type { UniversityRow } from './types';

/**
 * СБОР ДАННЫХ: университеты (источник №3 — Hipolabs Universities API).
 *
 * Что забираем: `GET /search` отдаёт весь справочник одним ответом (около 2 МБ, ~10 000 записей).
 * Пагинации у источника нет, поэтому и у нас один запрос — но с длинным таймаутом: большой ответ
 * может идти долго.
 *
 * Какие параметры и зачем:
 *  - `alpha_two_code` → код страны; по нему университет связывается с каталогом стран
 *    (карточка показывает регион, доход и число сериалов страны);
 *  - `country` → название страны для поиска и отображения без соединения с таблицей стран;
 *  - `state-province` → фильтр «штат указан / не указан» и строка в карточке;
 *  - `domains` → домены вуза (поиск, карточка), из первого домена считается `primary_domain`;
 *  - `web_pages` → ссылки на сайты в карточке;
 *  - `domain_zone` (последняя часть основного домена: `edu`, `uk`, `de`) → фильтр по доменной зоне
 *    и фасеты `.edu/.uk/...`. Этого поля в ответе нет — вычисляем сами из домена.
 *
 * Почему записей около десяти тысяч: это ровно то, что отдаёт источник. Мы ничего не досочиняем и
 * не отбрасываем, кроме записей без названия или без кода страны — без них нельзя ни показать вуз,
 * ни связать его со страной.
 *
 * Откуда ограничения:
 *  - у Hipolabs нет документированного лимита частоты, но ответ большой, поэтому один запрос
 *    с таймаутом 90 секунд; 3 повтора с паузой 2 секунды и предохранитель (3 ошибки / 30 с) —
 *    чтобы не зависнуть, если сервис недоступен;
 *  - свой идентификатор источник не отдаёт. Считаем его как sha1(код страны | название в нижнем
 *    регистре), первые 12 символов. Хэш стабилен между пересборами: id в GraphQL и ссылки в
 *    интерфейсе не меняются от запуска к запуску.
 *
 * Периодичность: как и у остальных источников — SyncTracker запускает сбор при старте сервера,
 * далее раз в SYNC_INTERVAL_MIN минут (по умолчанию 720 = 12 часов) и по мутации вручную.
 * Справочник вузов меняется редко, поэтому 12 часов — это скорее «чтобы данные когда-нибудь
 * обновились», чем реальная потребность.
 */
export const UNIVERSITIES_URL = 'http://universities.hipolabs.com/search';

interface HipolabsUniversity {
  alpha_two_code: string | null;
  name: string;
  country: string;
  'state-province': string | null;
  domains: string[] | null;
  web_pages: string[] | null;
}

/** Стабильный идентификатор: источник не отдаёт id, поэтому берём хэш «страна + название». */
function stableId(code: string, name: string): string {
  return createHash('sha1').update(`${code}|${name.toLowerCase()}`).digest('hex').slice(0, 12);
}

/**
 * Источник №3: Hipolabs Universities API — полный список (~10 000 университетов) одним запросом.
 * Прогресс: 0/2 — старт, 1/2 — ответ получен, 2/2 — преобразование и запись закончены.
 */
export async function collectUniversities(
  repository: UniversityRepository,
  logger: Logger,
  reportProgress: (done: number, total: number) => void,
): Promise<SyncResult> {
  // 3 ошибки подряд — источник лежит 30 секунд. Таймаут 90 с: ответ около 2 МБ.
  const breaker = new CircuitBreaker('universities.hipolabs.com', { failureThreshold: 3, resetTimeoutMs: 30_000 }, logger);
  reportProgress(0, 2);
  const data = await fetchJson<HipolabsUniversity[]>(UNIVERSITIES_URL, {
    breaker,
    logger,
    timeoutMs: 90_000,
    retries: 3,
    backoffMs: 2000,
  });
  if (!data || data.length === 0) throw new Error('Hipolabs returned no universities');
  reportProgress(1, 2);

  const rows: UniversityRow[] = [];
  for (const item of data) {
    // Нормализуем код страны и название; без них запись бесполезна (не с чем связать и нечего показать).
    const code = item.alpha_two_code?.trim().toUpperCase();
    if (!code || !item.name) continue;
    const domains = (item.domains ?? []).map((domain) => domain.trim().toLowerCase()).filter(Boolean);
    const primaryDomain = domains[0] ?? null;
    rows.push({
      id: stableId(code, item.name.trim()),
      name: item.name.trim(),
      country_code: code,
      country_name: item.country,
      state_province: item['state-province']?.trim() || null,
      domains: JSON.stringify(domains),
      web_pages: JSON.stringify(item.web_pages ?? []),
      primary_domain: primaryDomain,
      // Доменная зона вычисляется из основного домена: "mit.edu" → "edu", "cam.ac.uk" → "uk".
      domain_zone: primaryDomain ? (primaryDomain.split('.').pop() ?? null) : null,
    });
  }

  // Источник отдаёт полный снимок, поэтому таблица заменяется целиком (одна транзакция).
  // Повторный сбор не создаёт дубликатов: id детерминированный.
  repository.replaceAll(rows);
  reportProgress(2, 2);
  return { recordCount: repository.count() };
}
