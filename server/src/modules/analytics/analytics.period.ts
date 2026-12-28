import { z } from 'zod';
import { AppError } from '../../utils/errors.js';
import { toLocalDateKey, toLocalMonthKey } from '../../utils/format.js';

/**
 * Date-range rules shared by analytics and reports.
 * Every calculation uses a half-open interval [from, toExclusive) on the
 * record's business date (for example receivedAt for enquiries, createdAt for
 * clients/projects/tasks/follow-ups, completedAt for completion trends).
 * Boundaries use the server's local time zone, like the rest of ClientFlow.
 */
export const ANALYTICS_RANGE_PRESETS = ['last7', 'last30', 'last90', 'last12m', 'custom'] as const;
export type AnalyticsRangePreset = (typeof ANALYTICS_RANGE_PRESETS)[number];

export const MAX_RANGE_DAYS = 1830; // About 5 years.
const DAY_MS = 24 * 60 * 60 * 1000;

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date format YYYY-MM-DD.');

export const analyticsRangeQuerySchema = z
  .object({
    range: z.enum(ANALYTICS_RANGE_PRESETS).default('last30'),
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
  })
  .strict();

export interface AnalyticsRangeInput {
  range?: AnalyticsRangePreset;
  from?: string;
  to?: string;
}

export interface ResolvedRange {
  preset: AnalyticsRangePreset;
  from: Date;
  toExclusive: Date;
  fromDate: string;
  toDate: string;
  days: number;
  bucket: 'day' | 'month';
}

export function startOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

export function parseDateOnly(value: string, field: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Use the date format YYYY-MM-DD.', [
      { path: field, message: 'Use the date format YYYY-MM-DD.' },
    ]);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Enter a real calendar date.', [
      { path: field, message: 'Enter a real calendar date.' },
    ]);
  }
  return startOfDay(date);
}

export function resolveAnalyticsRange(input: AnalyticsRangeInput, now: Date = new Date()): ResolvedRange {
  const preset = input.range ?? 'last30';
  let from: Date;
  let toExclusive: Date;

  if (preset === 'custom') {
    if (!input.from || !input.to) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Choose a start date and an end date for a custom range.', [
        { path: !input.from ? 'from' : 'to', message: !input.from ? 'Start date is required.' : 'End date is required.' },
      ]);
    }
    from = parseDateOnly(input.from, 'from');
    const toDay = parseDateOnly(input.to, 'to');
    if (toDay.getTime() < from.getTime()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'The end date cannot be before the start date.', [
        { path: 'to', message: 'The end date cannot be before the start date.' },
      ]);
    }
    toExclusive = addDays(toDay, 1);
  } else {
    toExclusive = startOfDay(addDays(now, 1));
    if (preset === 'last7') from = startOfDay(addDays(now, -6));
    else if (preset === 'last30') from = startOfDay(addDays(now, -29));
    else if (preset === 'last90') from = startOfDay(addDays(now, -89));
    else from = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  }

  const dayCount = Math.round((toExclusive.getTime() - from.getTime()) / DAY_MS);
  if (dayCount > MAX_RANGE_DAYS) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The date range cannot be longer than 5 years.', [
      { path: 'from', message: 'The date range cannot be longer than 5 years.' },
    ]);
  }

  const endInclusive = new Date(toExclusive.getTime() - 1);
  return {
    preset,
    from,
    toExclusive,
    fromDate: toLocalDateKey(from),
    toDate: toLocalDateKey(endInclusive),
    days: Math.max(1, dayCount),
    bucket: preset === 'last12m' || dayCount > 90 ? 'month' : 'day',
  };
}

export interface TrendBucket {
  key: string;
  start: Date;
  end: Date;
}

/** Buckets that cover the range exactly: daily up to 90 days, monthly above. */
export function buildTrendBuckets(range: ResolvedRange): TrendBucket[] {
  const buckets: TrendBucket[] = [];
  if (range.bucket === 'day') {
    let cursor = startOfDay(range.from);
    while (cursor.getTime() < range.toExclusive.getTime()) {
      const end = startOfDay(addDays(cursor, 1));
      buckets.push({ key: toLocalDateKey(cursor), start: cursor, end });
      cursor = end;
    }
  } else {
    let cursor = new Date(range.from.getFullYear(), range.from.getMonth(), 1);
    while (cursor.getTime() < range.toExclusive.getTime()) {
      const end = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      buckets.push({ key: toLocalMonthKey(cursor), start: cursor, end });
      cursor = end;
    }
  }
  return buckets;
}

export function bucketKey(date: Date, bucket: 'day' | 'month'): string {
  return bucket === 'day' ? toLocalDateKey(date) : toLocalMonthKey(date);
}

export interface TrendPoint {
  bucket: string;
  count: number;
}

export function countTrend(dates: Date[], range: ResolvedRange): TrendPoint[] {
  const buckets = buildTrendBuckets(range);
  const counts = new Map<string, number>(buckets.map((bucket) => [bucket.key, 0]));
  for (const date of dates) {
    const key = bucketKey(date, range.bucket);
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return buckets.map((bucket) => ({ bucket: bucket.key, count: counts.get(bucket.key) ?? 0 }));
}

export interface MoneyTrendPoint {
  bucket: string;
  estimatedBudget: number;
  actualCost: number;
}

export function moneyTrend(
  rows: Array<{ createdAt: Date; estimatedBudget: unknown; actualCost: unknown }>,
  range: ResolvedRange,
): MoneyTrendPoint[] {
  const buckets = buildTrendBuckets(range);
  const totals = new Map<string, { estimatedBudget: number; actualCost: number }>(
    buckets.map((bucket) => [bucket.key, { estimatedBudget: 0, actualCost: 0 }]),
  );
  for (const row of rows) {
    const entry = totals.get(bucketKey(row.createdAt, range.bucket));
    if (!entry) continue;
    entry.estimatedBudget += Number(row.estimatedBudget ?? 0) || 0;
    entry.actualCost += Number(row.actualCost ?? 0) || 0;
  }
  return buckets.map((bucket) => {
    const entry = totals.get(bucket.key) ?? { estimatedBudget: 0, actualCost: 0 };
    return {
      bucket: bucket.key,
      estimatedBudget: Math.round(entry.estimatedBudget * 100) / 100,
      actualCost: Math.round(entry.actualCost * 100) / 100,
    };
  });
}
