import React from 'react';
import { Lock } from 'lucide-react';
import { MODULE_PERMISSIONS, canEditModule } from '../../services/permissions';
import { useErpStore } from '../../store/useErpStore';
import { ModuleKey } from '../../types/erp';

interface PageHeaderProps {
  module: ModuleKey;
  title: string;
  description: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  module,
  title,
  description,
  actions,
}) => {
  const user = useErpStore((s) => s.getCurrentUser());
  const canEdit = canEditModule(user.role, module);
  const allowedRoles = MODULE_PERMISSIONS[module].editRoles.join(', ');

  return (
    <div className="mb-5 flex flex-col gap-3 border-b border-surface-border/75 pb-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="h-5 w-1 rounded-full bg-accent-600 dark:bg-accent-400" />
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {title}
          </h1>
          {!canEdit && (
            <span
              title={`Editable only by: ${allowedRoles}`}
              className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
            >
              <Lock className="h-3 w-3" />
              Read-only ({user.role}) — Owners: {allowedRoles}
            </span>
          )}
        </div>
        <p className="mt-1 pl-3.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
};
