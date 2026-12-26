import React from 'react';

interface FormFieldProps {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}

export const FormField: React.FC<FormFieldProps> = ({
  label,
  required,
  error,
  hint,
  children,
  className = '',
}) => {
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
        {label}
        {required && <span className="ml-0.5 text-rose-500">*</span>}
      </label>
      {children}
      {error ? (
        <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">{error}</p>
      ) : hint ? (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
};

export const inputClassName = (hasError?: boolean) =>
  `w-full rounded-lg border px-3 py-2 text-sm bg-surface-panel dark:bg-surface-subtle text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition ${
    hasError
      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20 dark:border-rose-700'
      : 'border-surface-border focus:border-accent-500 focus:ring-accent-500/20'
  }`;

export const FormErrorBanner: React.FC<{ message?: string }> = ({ message }) => {
  if (!message) return null;
  return (
    <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
      {message}
    </div>
  );
};

export const ModalFooter: React.FC<{
  onCancel: () => void;
  submitLabel?: string;
  isSubmitting?: boolean;
  disabled?: boolean;
}> = ({ onCancel, submitLabel = 'Save Record', isSubmitting, disabled }) => (
  <div className="sticky bottom-0 z-10 -mx-4 -mb-4 mt-5 flex items-center justify-end gap-2.5 border-t border-surface-border bg-surface-panel/95 px-4 py-3 backdrop-blur-sm sm:-mx-5 sm:px-5">
    <button
      type="button"
      onClick={onCancel}
      className="rounded-lg border border-surface-border px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-surface-subtle dark:text-slate-200"
    >
      Cancel
    </button>
    <button
      type="submit"
      disabled={isSubmitting || disabled}
      className="rounded-lg bg-accent-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-accent-700 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {isSubmitting ? 'Saving...' : submitLabel}
    </button>
  </div>
);
