import type { ReactNode } from 'react';

type Tone = 'neutral' | 'brand' | 'success' | 'danger' | 'warning';

const tones: Record<Tone, string> = {
  neutral: 'border-line bg-surface-muted text-ink-soft',
  brand: 'border-brand/20 bg-brand-soft text-brand-dark',
  success: 'border-success/20 bg-success-soft text-success',
  danger: 'border-danger/20 bg-danger-soft text-danger',
  warning: 'border-warning/20 bg-warning-soft text-warning',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium leading-4 ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
