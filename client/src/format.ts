const compact = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

export const formatCompact = (value: number | null | undefined): string => (value == null ? '—' : compact.format(value));
export const formatInt = (value: number | null | undefined): string => (value == null ? '—' : integer.format(value));
export const formatDecimal = (value: number | null | undefined): string => (value == null ? '—' : decimal.format(value));
export const formatUsd = (value: number | null | undefined): string => (value == null ? '—' : `$${integer.format(value)}`);

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
}

export function flagEmoji(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map((char) => 0x1f1a5 + char.charCodeAt(0)));
}
