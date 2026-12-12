import { CircuitBreaker, fetchJson, type Logger, type SyncResult } from '@lab5/shared';
import type { CountryRepository } from './CountryRepository';
import type { CountryRow } from './types';

/**
 * СБОР ДАННЫХ: страны и показатели (источник №1 — World Bank API, https://api.worldbank.org/v2).
 *
 * Забираем два вида данных:
 *  1) справочник стран `/country?format=json&per_page=400` — название, ISO-коды, регион,
 *     уровень дохода, тип кредитования, столица, координаты;
 *  2) пять показателей `/country/all/indicator/<КОД>?format=json&per_page=400&mrnev=1` —
 *     население, ВВП на душу, продолжительность жизни, доля интернет-пользователей, площадь.
 *
 * Почему именно эти параметры и именно пять показателей:
 *  - регион и уровень дохода — фильтры и фасеты на странице «Страны»;
 *  - население, ВВП на душу и продолжительность жизни — фильтры «не меньше/не больше» и сортировка;
 *  - площадь нужна, чтобы посчитать плотность населения для карточки страны;
 *  - доля интернет-пользователей — показатель в карточке (и ещё один разрез для сравнения стран);
 *  - координаты и столица — для карточки страны.
 * Пять показателей — это ровно то, что используется в интерфейсе. Каждый дополнительный показатель
 * стоил бы ещё одного HTTP-запроса и колонки, которая нигде не отображается, поэтому список
 * сознательно короткий: 1 запрос за странами + 5 за показателями = 6 запросов на весь источник.
 *
 * Откуда ограничения:
 *  - `per_page=400` — с запасом покрывает все страны и агрегаты одной страницей, поэтому
 *    пагинация источника нам не нужна (приходит около 265 записей, из них 217 — реальные страны).
 *  - `mrnev=1` означает «most recent non-empty value»: сервер сам отдаёт последнее непустое значение
 *    показателя, поэтому не нужно скачивать годы и выбирать максимум самостоятельно. Год значения
 *    берётся из поля `date` и сохраняется как `indicator_year`.
 *  - Агрегаты (регионы, группы доходов) приходят с `region.id = "NA"` — их отфильтровываем,
 *    иначе в каталоге появились бы «страны» вроде «Euro area».
 *  - У World Bank нет жёсткого лимита вроде TVMaze, но мы всё равно ставим таймаут 30 с,
 *    повторы в fetchJson и предохранитель (5 ошибок / 30 с), чтобы не зависать на чужом сбое.
 *
 * Периодичность: та же, что у остальных источников — SyncTracker запускает сбор при старте и далее
 * раз в SYNC_INTERVAL_MIN минут (по умолчанию 720 = 12 часов) или вручную. Для стран это с запасом:
 * World Bank обновляет показатели раз в год.
 */
export const WORLD_BANK_URL = 'https://api.worldbank.org/v2';

interface WbRef {
  id: string;
  value: string;
}

interface WbCountry {
  /** ISO3-код страны (например, USA) — по нему показатели соединяются со страной. */
  id: string;
  /** ISO2-код (US) — он становится ключом страны в нашей таблице и в GraphQL. */
  iso2Code: string;
  name: string;
  /** Регион мира: { id: "ECS", value: "Europe & Central Asia" }. У агрегатов id = "NA". */
  region: WbRef;
  /** Уровень дохода: { id: "HIC", value: "High income" }. */
  incomeLevel: WbRef;
  /** Тип кредитования World Bank; встречается не у всех, значение может быть пустым. */
  lendingType: WbRef;
  capitalCity: string;
  /** Координаты приходят строками, а не числами — отсюда toNumber ниже. */
  longitude: string;
  latitude: string;
}

interface WbIndicatorValue {
  countryiso3code: string;
  date: string;
  value: number | null;
}

/**
 * Ответ World Bank — всегда массив из двух элементов: [метаданные пагинации, массив записей].
 * Первый элемент нам не нужен (там page/pages/total), поэтому везде берётся `?.[1] ?? []`.
 */
type WbResponse<T> = [unknown, T[] | null];

/**
 * Коды показателей World Bank и их смысл.
 * Ключ — имя поля в нашей таблице, значение — код индикатора в API.
 *
 * ------------------- как читать сами коды -------------------
 * Это не наши придуманные строки, а идентификаторы показателей World Bank
 * (World Development Indicators). Они состоят из сегментов, разделённых точкой:
 *   <семейство>.<показатель>.<уточнение>.<единица>
 * Например, NY.GDP.PCAP.CD: NY — семейство «национальные счета/экономика»,
 * GDP — валовой внутренний продукт, PCAP — per capita (на душу населения),
 * CD — current dollars (текущие доллары США). Примерно так же читаются остальные:
 *   SP.POP.TOTL     — SP (social protection), POP (population), TOTL (total: всё население);
 *   SP.DYN.LE00.IN  — SP, DYN (демографическая динамика), LE00 (life expectancy при рождении,
 *                     00 — суммарно по обоим полам), IN — уточнение единицы (годы);
 *   IT.NET.USER.ZS  — IT (ИКТ), NET (сеть), USER (пользователи), ZS (% населения);
 *   AG.LND.TOTL.K2  — AG (сельское хозяйство/земля), LND (land), TOTL (total), K2 (кв. км).
 * Точное название, единицу и методику всегда отдаёт сам API по адресу
 * https://api.worldbank.org/v2/indicator/<КОД>?format=json — оттуда взяты названия ниже:
 *
 *  SP.POP.TOTL      — "Population, total" (население, человек);
 *  NY.GDP.PCAP.CD   — "GDP per capita (current US$)" (ВВП на душу, текущие доллары);
 *  SP.DYN.LE00.IN   — "Life expectancy at birth, total (years)" (ожидаемая продолжительность жизни, лет);
 *  IT.NET.USER.ZS   — "Individuals using the Internet (% of population)" (доля интернет-пользователей, %);
 *  AG.LND.TOTL.K2   — "Land area (sq. km)" (площадь суши, кв. км).
 *
 * Зачем именно эти пять — см. комментарий в шапке файла: каждый используется в интерфейсе
 * (фильтры, сортировка, карточка, расчёт плотности), а каждый лишний код — лишний HTTP-запрос.
 * Коды вынесены в константу: если понадобится другой показатель, меняется одна строка здесь.
 */
const INDICATORS = {
  population: 'SP.POP.TOTL',
  gdpPerCapita: 'NY.GDP.PCAP.CD',
  lifeExpectancy: 'SP.DYN.LE00.IN',
  internetUsers: 'IT.NET.USER.ZS',
  area: 'AG.LND.TOTL.K2',
} as const;

type IndicatorKey = keyof typeof INDICATORS;
type IndicatorValues = Map<string, { value: number; year: number }>;

/** Координаты в ответе приходят строками; пустая строка и мусор превращаются в null. */
function toNumber(value: string): number | null {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Источник №1: World Bank API — справочник стран + 5 индикаторов (последнее непустое значение).
 * Прогресс: 1 шаг за справочником + 5 шагов за показателями, всего 6.
 */
export async function collectCountries(
  repository: CountryRepository,
  logger: Logger,
  reportProgress: (done: number, total: number) => void,
): Promise<SyncResult> {
  // 5 ошибок подряд — источник лежит 30 секунд; таймаут запроса 30 секунд (ответы бывают крупными).
  const breaker = new CircuitBreaker('api.worldbank.org', { failureThreshold: 5, resetTimeoutMs: 30_000 }, logger);
  const request = <T>(path: string) =>
    fetchJson<WbResponse<T>>(`${WORLD_BANK_URL}${path}`, { breaker, logger, timeoutMs: 30_000 });

  const total = 1 + Object.keys(INDICATORS).length;
  // Один запрос за всем справочником: per_page=400 хватает на все страны и агрегаты.
  const countriesResponse = await request<WbCountry>('/country?format=json&per_page=400');
  // Отбрасываем агрегаты (у них region.id = "NA") и всё, что не похоже на двухбуквенный ISO-код.
  const countries = (countriesResponse?.[1] ?? []).filter(
    (country) => country.region.id !== 'NA' && /^[A-Z]{2}$/.test(country.iso2Code),
  );
  if (countries.length === 0) throw new Error('World Bank returned no countries');
  reportProgress(1, total);

  // Индикаторы загружаются параллельно (5 запросов), потому что они независимы друг от друга.
  // Promise.allSettled, а не Promise.all: падение одного показателя не должно отменять остальные —
  // это и есть «частичный успех»: данные сохраняются, а в предупреждении перечислены неудачные.
  let done = 1;
  const indicatorKeys = Object.keys(INDICATORS) as IndicatorKey[];
  const settled = await Promise.allSettled(
    indicatorKeys.map(async (key) => {
      // mrnev=1 — «последнее непустое значение»: не нужно скачивать годы и искать максимум самим.
      const response = await request<WbIndicatorValue>(
        `/country/all/indicator/${INDICATORS[key]}?format=json&per_page=400&mrnev=1`,
      );
      const values: IndicatorValues = new Map();
      for (const row of response?.[1] ?? []) {
        if (row.value !== null) values.set(row.countryiso3code, { value: row.value, year: Number(row.date) });
      }
      done += 1;
      reportProgress(done, total);
      return values;
    }),
  );

  const indicators = new Map<IndicatorKey, IndicatorValues>();
  const failed: string[] = [];
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') indicators.set(indicatorKeys[index], result.value);
    else failed.push(indicatorKeys[index]);
  });

  // Ключевой момент соединения двух справочников: страны у нас идентифицируются по ISO2 (US),
  // а показатели World Bank приходят с ключом ISO3 (USA). Поэтому valueOf принимает ISO3
  // (country.id), а в строку таблицы записывается ISO2 (country.iso2Code).
  const valueOf = (key: IndicatorKey, iso3: string) => indicators.get(key)?.get(iso3);
  // Собираем строки таблицы: страна + её показатели. Показатели ищутся по ISO3 (id страны в World Bank).
  const rows: CountryRow[] = countries.map((country) => {
      // Год показателя — самый свежий из загруженных: у разных индикаторов он может отличаться
      // (например, ВВП обновился за 2023, а площадь — за 2021). Ноль означает «года нет».
      const years = indicatorKeys.map((key) => valueOf(key, country.id)?.year ?? 0);
    return {
      code: country.iso2Code,
      iso3: country.id,
      name: country.name,
      capital: country.capitalCity || null,
      region_id: country.region.id,
      region_name: country.region.value.trim(),
      income_id: country.incomeLevel.id,
      income_name: country.incomeLevel.value.trim(),
      lending_type: country.lendingType.value?.trim() || null,
      latitude: toNumber(country.latitude),
      longitude: toNumber(country.longitude),
      population: valueOf('population', country.id)?.value ?? null,
      gdp_per_capita: valueOf('gdpPerCapita', country.id)?.value ?? null,
      life_expectancy: valueOf('lifeExpectancy', country.id)?.value ?? null,
      internet_users: valueOf('internetUsers', country.id)?.value ?? null,
      area_km2: valueOf('area', country.id)?.value ?? null,
      indicator_year: Math.max(...years) || null,
    };
  });

  // Страны приходят полным снимком (217 строк), поэтому таблицу дешевле заменить целиком,
  // а не обновлять построчно: одна транзакция, никаких «полустёртых» состояний.
  repository.replaceAll(rows);
  return {
    recordCount: rows.length,
    warning: failed.length > 0 ? `Indicators not loaded: ${failed.join(', ')}` : undefined,
  };
}
