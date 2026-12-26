import React from 'react';

interface KpiCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'accent' | 'success' | 'warning' | 'danger';
  onClick?: () => void;
}

const TONE_MAP: Record<
  NonNullable<KpiCardProps['tone']>,
  { strip: string; iconWrap: string; valueText: string }
> = {
  default: {
    strip: 'bg-slate-300 dark:bg-slate-700',
    iconWrap: 'bg-surface-subtle text-slate-500 dark:text-slate-400',
    valueText: 'text-slate-900 dark:text-slate-100',
  },
  accent: {
    strip: 'bg-accent-600 dark:bg-accent-400',
    iconWrap: 'bg-accent-50 text-accent-600 dark:bg-accent-900/50 dark:text-accent-300',
    valueText: 'text-slate-900 dark:text-slate-100',
  },
  success: {
    strip: 'bg-emerald-500',
    iconWrap: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300',
    valueText: 'text-slate-900 dark:text-slate-100',
  },
  warning: {
    strip: 'bg-amber-500',
    iconWrap: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300',
    valueText: 'text-slate-900 dark:text-slate-100',
  },
  danger: {
    strip: 'bg-rose-500',
    iconWrap: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300',
    valueText: 'text-rose-600 dark:text-rose-400',
  },
};

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  sublabel,
  icon,
  tone = 'default',
  onClick,
}) => {
  const cls = TONE_MAP[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`erp-card group relative flex w-full flex-col overflow-hidden rounded-xl border border-surface-border bg-surface-panel px-3.5 py-3 text-left transition-all ${
        onClick
          ? 'cursor-pointer hover:-translate-y-0.5 hover:border-accent-400 hover:shadow-md dark:hover:border-accent-500'
          : 'cursor-default'
      }`}
    >
      <span className={`absolute inset-x-0 top-0 h-[2.5px] ${cls.strip}`} />
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </span>
        {icon && (
          <span
            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105 ${cls.iconWrap}`}
          >
            {icon}
          </span>
        )}
      </div>
      <div className={`mt-1.5 text-2xl font-bold leading-none tracking-tight tabular-nums ${cls.valueText}`}>
        {value}
      </div>
      <div className="mt-1.5 min-h-[15px] truncate text-[11px] text-slate-500 dark:text-slate-400">
        {sublabel ?? '\u00A0'}
      </div>
    </button>
  );
};
