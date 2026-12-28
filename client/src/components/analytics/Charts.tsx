import type { ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency } from '../../lib/format';

export const CHART_COLORS = {
  brand: '#6161ff',
  brandDark: '#a25ddc',
  warning: '#d6a900',
  success: '#00a968',
  danger: '#ff784b',
  inkSoft: '#1abcfe',
  muted: '#a5a7b5',
  grid: '#e5e6ef',
  label: '#626477',
  border: '#d2d4e2',
  surface: '#ffffff',
} as const;

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
}

export interface CategoryDatum {
  label: string;
  [key: string]: string | number;
}

/** Turn a YYYY-MM-DD or YYYY-MM bucket into a short chart label. */
export function formatBucketLabel(bucket: string, granularity: 'day' | 'month'): string {
  if (granularity === 'month') {
    const [year, month] = bucket.split('-').map(Number);
    if (!year || !month) return bucket;
    return new Date(year, month - 1, 1).toLocaleDateString(undefined, {
      month: 'short',
      year: '2-digit',
    });
  }
  const [year, month, day] = bucket.split('-').map(Number);
  if (!year || !month || !day) return bucket;
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  });
}

interface ChartCardProps {
  title: string;
  description?: string;
  footnote?: string;
  children: ReactNode;
  className?: string;
}

export function ChartCard({ title, description, footnote, children, className = '' }: ChartCardProps) {
  return (
    <section className={`rounded-lg border border-line bg-surface p-4 sm:p-5 ${className}`}>
      <h3 className="font-display text-lg">{title}</h3>
      {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
      <div className="mt-4 h-56 w-full" role="img" aria-label={title}>
        {children}
      </div>
      {footnote && <p className="mt-3 text-[12px] text-muted">{footnote}</p>}
    </section>
  );
}

interface TrendChartProps {
  data: Array<Record<string, string | number>>;
  series: ChartSeries[];
  granularity: 'day' | 'month';
  valueFormatter?: (value: number) => string;
}

/** Line chart over time buckets with one or more series. */
export function TrendLineChart({ data, series, granularity, valueFormatter }: TrendChartProps) {
  const chartData = data.map((row) => ({
    ...row,
    label: formatBucketLabel(String(row.bucket ?? ''), granularity),
  }));

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={chartData} margin={{ top: 6, right: 12, bottom: 0, left: -12 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e6ef" vertical={false} />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 11, fill: '#626477' }}
          tickLine={false}
          axisLine={{ stroke: '#d2d4e2' }}
          minTickGap={18}
        />
        <YAxis
          tick={{ fontSize: 11, fill: '#626477' }}
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
          width={46}
          tickFormatter={(value: number) =>
            valueFormatter ? valueFormatter(value) : String(value)
          }
        />
        <Tooltip
          formatter={(value) => {
            const numeric = typeof value === 'number' ? value : Number(value);
            return valueFormatter && Number.isFinite(numeric)
              ? valueFormatter(numeric)
              : String(value ?? '');
          }}
          contentStyle={{
            borderRadius: 8,
            borderColor: '#d2d4e2',
            backgroundColor: '#ffffff',
            fontSize: 12,
          }}
        />
        {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
        {series.map((item) => (
          <Line
            key={item.key}
            type="monotone"
            dataKey={item.key}
            name={item.label}
            stroke={item.color}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

interface CategoryChartProps {
  data: CategoryDatum[];
  series: ChartSeries[];
  horizontal?: boolean;
  stacked?: boolean;
  valueFormatter?: (value: number) => string;
}

/** Bar chart for categories (status, source, service, team members). */
export function CategoryBarChart({
  data,
  series,
  horizontal = false,
  stacked = false,
  valueFormatter,
}: CategoryChartProps) {
  const formatValue = (value: number) =>
    valueFormatter ? valueFormatter(value) : String(value);

  return (
    <ResponsiveContainer width="100%" height="100%">
      {horizontal ? (
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 16, bottom: 0, left: 4 }}
          barCategoryGap={8}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e6ef" horizontal={false} />
          <XAxis
            type="number"
            tick={{ fontSize: 11, fill: '#626477' }}
            tickLine={false}
            axisLine={{ stroke: '#d2d4e2' }}
            allowDecimals={false}
            tickFormatter={(value: number) => formatValue(value)}
          />
          <YAxis
            type="category"
            dataKey="label"
            width={140}
            tick={{ fontSize: 11, fill: '#626477' }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            formatter={(value) => {
              const numeric = typeof value === 'number' ? value : Number(value);
              return Number.isFinite(numeric) ? formatValue(numeric) : String(value ?? '');
            }}
            contentStyle={{
              borderRadius: 8,
              borderColor: '#d2d4e2',
              backgroundColor: '#ffffff',
              fontSize: 12,
            }}
          />
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
          {series.map((item) => (
            <Bar
              key={item.key}
              dataKey={item.key}
              name={item.label}
              fill={item.color}
              stackId={stacked ? 'stack' : undefined}
              radius={stacked ? [0, 0, 0, 0] : [0, 3, 3, 0]}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      ) : (
        <BarChart data={data} margin={{ top: 4, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e6ef" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: '#626477' }}
            tickLine={false}
            axisLine={{ stroke: '#d2d4e2' }}
            interval={0}
            minTickGap={4}
          />
          <YAxis
            tick={{ fontSize: 11, fill: '#626477' }}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={46}
            tickFormatter={(value: number) => formatValue(value)}
          />
          <Tooltip
            formatter={(value) => {
              const numeric = typeof value === 'number' ? value : Number(value);
              return Number.isFinite(numeric) ? formatValue(numeric) : String(value ?? '');
            }}
            contentStyle={{
              borderRadius: 8,
              borderColor: '#d2d4e2',
              backgroundColor: '#ffffff',
              fontSize: 12,
            }}
          />
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
          {series.map((item) => (
            <Bar
              key={item.key}
              dataKey={item.key}
              name={item.label}
              fill={item.color}
              stackId={stacked ? 'stack' : undefined}
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      )}
    </ResponsiveContainer>
  );
}

export function formatMoneyValue(value: number): string {
  return formatCurrency(value);
}
