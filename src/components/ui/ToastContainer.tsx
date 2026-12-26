import React from 'react';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { useErpStore } from '../../store/useErpStore';

const TOAST_STYLES = {
  success: {
    wrap: 'erp-popover border-emerald-200 bg-surface-panel dark:border-emerald-800',
    icon: <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />,
  },
  error: {
    wrap: 'erp-popover border-rose-200 bg-surface-panel dark:border-rose-800',
    icon: <AlertCircle className="h-5 w-5 text-rose-600 dark:text-rose-400" />,
  },
  warning: {
    wrap: 'erp-popover border-amber-200 bg-surface-panel dark:border-amber-800',
    icon: <TriangleAlert className="h-5 w-5 text-amber-600 dark:text-amber-400" />,
  },
  info: {
    wrap: 'erp-popover border-sky-200 bg-surface-panel dark:border-sky-800',
    icon: <Info className="h-5 w-5 text-sky-600 dark:text-sky-400" />,
  },
};

export const ToastContainer: React.FC = () => {
  const toasts = useErpStore((s) => s.toasts);
  const dismissToast = useErpStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[100] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const style = TOAST_STYLES[toast.type];
        return (
          <div
            key={toast.id}
            className={`flex items-start gap-3 rounded-lg border p-3.5 shadow-lg transition-all ${style.wrap}`}
          >
            <div className="mt-0.5 shrink-0">{style.icon}</div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {toast.title}
              </p>
              {toast.message && (
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {toast.message}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
