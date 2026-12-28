/**
 * Formatting helpers for server-generated reports (CSV and PDF) and analytics
 * labels. The currency comes from one place, matching the client CURRENCY_CONFIG.
 * Reports use the INR currency code (for example "INR 1,23,456") because the
 * standard PDF fonts do not contain the rupee glyph.
 */
export const CURRENCY_CONFIG = {
  locale: 'en-IN',
  currency: 'INR',
  symbol: '₹',
} as const;

const numberFormatter = new Intl.NumberFormat(CURRENCY_CONFIG.locale, {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export type NumericLike =
  | number
  | string
  | { toNumber?: () => number; toString: () => string }
  | null
  | undefined;

export function toNumber(value: NumericLike): number | null {
  if (value === null || value === undefined || value === '') return null;
  let amount: number;
  if (typeof value === 'number') amount = value;
  else if (typeof value === 'string') amount = Number(value);
  else amount = typeof value.toNumber === 'function' ? value.toNumber() : Number(value.toString());
  return Number.isFinite(amount) ? amount : null;
}

export function formatINR(value: NumericLike): string {
  const amount = toNumber(value);
  if (amount === null) return '—';
  return `${CURRENCY_CONFIG.currency} ${numberFormatter.format(amount)}`;
}

export function formatNumber(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString(CURRENCY_CONFIG.locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = roundTo(value, 1);
  return `${formatNumber(rounded, Number.isInteger(rounded) ? 0 : 1)}%`;
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Local calendar date in YYYY-MM-DD form. */
export function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Local month in YYYY-MM form. */
export function toLocalMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function formatDate(date: Date | null | undefined): string {
  if (!date) return '—';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(date: Date | null | undefined): string {
  if (!date) return '—';
  return `${formatDate(date)} ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

/** Round to a fixed number of decimals without floating point noise. */
export function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}
