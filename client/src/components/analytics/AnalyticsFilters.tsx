import { Input } from '../ui/Input';
import type { AnalyticsRangePreset } from '../../types';

const PRESETS: { value: AnalyticsRangePreset; label: string }[] = [
  { value: 'last7', label: 'Last 7 days' },
  { value: 'last30', label: 'Last 30 days' },
  { value: 'last90', label: 'Last 90 days' },
  { value: 'last12m', label: 'Last 12 months' },
  { value: 'custom', label: 'Custom range' },
];

interface AnalyticsFiltersProps {
  preset: AnalyticsRangePreset;
  from: string;
  to: string;
  onPresetChange: (preset: AnalyticsRangePreset) => void;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
}

export function AnalyticsFilters({
  preset,
  from,
  to,
  onPresetChange,
  onFromChange,
  onToChange,
}: AnalyticsFiltersProps) {
  return (
    <section className="rounded-lg border border-line bg-surface p-4 sm:p-5" aria-label="Analytics date filter">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-medium text-ink-soft">Date range</p>
          <p className="mt-0.5 text-[13px] text-muted">
            All figures and charts use the same date boundaries (server local time, end date inclusive).
          </p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Date range presets">
          {PRESETS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={preset === option.value}
              onClick={() => onPresetChange(option.value)}
              className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 ${
                preset === option.value
                  ? 'border-brand/30 bg-brand-soft font-semibold text-brand-dark'
                  : 'border-line bg-surface text-ink-soft hover:bg-surface-muted'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {preset === 'custom' && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:max-w-md">
          <Input
            label="From"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => onFromChange(event.target.value)}
          />
          <Input
            label="To"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => onToChange(event.target.value)}
          />
        </div>
      )}
    </section>
  );
}
