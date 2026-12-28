import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert } from '../components/ui/Alert';
import { AnalyticsFilters } from '../components/analytics/AnalyticsFilters';
import {
  ClientsSection,
  EnquiriesSection,
  FinancialSection,
  OverviewSection,
  ProjectsSection,
  TeamSection,
} from '../components/analytics/AnalyticsSections';
import type { AnalyticsRangePreset } from '../types';

const SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'clients', label: 'Clients' },
  { id: 'enquiries', label: 'Enquiries' },
  { id: 'projects', label: 'Projects & tasks' },
  { id: 'team', label: 'Team' },
  { id: 'financial', label: 'Financial' },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

function localDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function defaultFromDate(): string {
  const date = new Date();
  date.setDate(date.getDate() - 29);
  return localDateInput(date);
}

export function AnalyticsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const sectionParam = searchParams.get('section');
  const section: SectionId = SECTIONS.some((item) => item.id === sectionParam)
    ? (sectionParam as SectionId)
    : 'overview';

  const [preset, setPreset] = useState<AnalyticsRangePreset>('last30');
  const [from, setFrom] = useState(defaultFromDate);
  const [to, setTo] = useState(() => localDateInput(new Date()));

  const customInvalid = preset === 'custom' && (!from || !to || from > to);
  const query = customInvalid
    ? ''
    : preset === 'custom'
      ? `range=custom&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      : `range=${preset}`;

  const selectSection = (next: SectionId) => {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set('section', next);
        return params;
      },
      { replace: true },
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Analytics</p>
        <h1 className="mt-1 font-display text-3xl">Business analytics</h1>
        <p className="mt-2 max-w-3xl text-[15px] text-muted">
          Real figures from your clients, enquiries, projects, tasks, follow-ups and documents. Figures are
          scoped to the records you can access.
        </p>
      </div>

      <AnalyticsFilters
        preset={preset}
        from={from}
        to={to}
        onPresetChange={setPreset}
        onFromChange={setFrom}
        onToChange={setTo}
      />

      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Analytics section">
        {SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={section === item.id}
            onClick={() => selectSection(item.id)}
            className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 ${
              section === item.id
                ? 'border-brand/30 bg-brand-soft font-semibold text-brand-dark'
                : 'border-line bg-surface text-ink-soft hover:bg-surface-muted'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {customInvalid ? (
        <Alert tone="error">Choose a start date and an end date. The end date cannot be before the start date.</Alert>
      ) : section === 'overview' ? (
        <OverviewSection query={query} />
      ) : section === 'clients' ? (
        <ClientsSection query={query} />
      ) : section === 'enquiries' ? (
        <EnquiriesSection query={query} />
      ) : section === 'projects' ? (
        <ProjectsSection query={query} />
      ) : section === 'team' ? (
        <TeamSection query={query} />
      ) : (
        <FinancialSection query={query} />
      )}
    </div>
  );
}
