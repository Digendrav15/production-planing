import { Clock, History, Layers } from 'lucide-react';

export interface StageTabItem<T extends string> {
  key: T;
  label: string;
  count: number;
  icon?: 'pending' | 'history' | 'extra';
  variant?: 'pending' | 'history' | 'extra';
}

interface StageTabsProps<T extends string> {
  tabs: StageTabItem<T>[];
  activeTab: T;
  onChange: (key: T) => void;
}

export function StageTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
}: StageTabsProps<T>) {
  return (
    <div className="border-b border-surface-border pb-3">
      <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-surface-border bg-surface-subtle/80 p-1">
        {tabs.map((tab) => {
          const isActive = tab.key === activeTab;
          const kind = tab.variant ?? tab.icon ?? 'pending';
          const tabIcon =
            kind === 'history' ? (
              <History className="h-3.5 w-3.5" />
            ) : kind === 'extra' ? (
              <Layers className="h-3.5 w-3.5" />
            ) : (
              <Clock className="h-3.5 w-3.5" />
            );

          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => onChange(tab.key)}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-surface-panel text-accent-700 shadow-sm ring-1 ring-surface-border dark:text-accent-300'
                  : 'text-slate-500 hover:bg-surface-panel/60 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {tabIcon}
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none tabular-nums ${
                  isActive
                    ? 'bg-accent-100 text-accent-800 dark:bg-accent-900/60 dark:text-accent-200'
                    : 'bg-surface-panel text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
