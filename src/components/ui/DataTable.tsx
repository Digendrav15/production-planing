import React, { useMemo, useState } from 'react';
import {
  ColumnDef,
  SortingState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Search,
} from 'lucide-react';

export interface TableFilterOption {
  label: string;
  value: string;
}

export interface TableFilterConfig {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: TableFilterOption[];
}

interface DataTableProps<T extends object> {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  renderActions?: (row: T) => React.ReactNode;
  actionsHeader?: string;
  searchPlaceholder?: string;
  filters?: TableFilterConfig[];
  initialPageSize?: number;
  emptyMessage?: string;
  toolbarExtra?: React.ReactNode;
}

export function DataTable<T extends object>({
  data,
  columns,
  renderActions,
  actionsHeader = 'Action',
  searchPlaceholder = 'Search records...',
  filters = [],
  initialPageSize = 10,
  emptyMessage = 'No matching records found.',
  toolbarExtra,
}: DataTableProps<T>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState('');

  // Ensure the Action column is ALWAYS FIRST in every ERP data table
  const fullColumns = useMemo<ColumnDef<T, unknown>[]>(() => {
    if (!renderActions) return columns;
    const actionColumn: ColumnDef<T, unknown> = {
      id: '__action__',
      header: () => <span>{actionsHeader}</span>,
      enableSorting: false,
      enableGlobalFilter: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1 whitespace-nowrap">
          {renderActions(row.original)}
        </div>
      ),
    };
    return [actionColumn, ...columns];
  }, [columns, renderActions, actionsHeader]);

  const table = useReactTable({
    data,
    columns: fullColumns,
    state: {
      sorting,
      globalFilter,
    },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: (row, _columnId, filterValue) => {
      const q = String(filterValue ?? '').trim().toLowerCase();
      if (!q) return true;
      return JSON.stringify(row.original).toLowerCase().includes(q);
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: {
      pagination: {
        pageSize: initialPageSize,
      },
    },
  });

  const totalFiltered = table.getFilteredRowModel().rows.length;
  const pageIndex = table.getState().pagination.pageIndex;
  const pageSize = table.getState().pagination.pageSize;
  const startItem = totalFiltered === 0 ? 0 : pageIndex * pageSize + 1;
  const endItem = Math.min((pageIndex + 1) * pageSize, totalFiltered);

  return (
    <div className="erp-card overflow-hidden rounded-xl border border-surface-border bg-surface-panel">
      {/* Toolbar: Search + Filters */}
      <div className="flex flex-col gap-2.5 border-b border-surface-border bg-surface-subtle/80 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full rounded-lg border border-surface-border bg-surface-panel py-1.5 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-500/20 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          {filters.map((f) => (
            <div key={f.label} className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {f.label}:
              </span>
              <select
                value={f.value}
                onChange={(e) => f.onChange(e.target.value)}
                className="rounded-lg border border-surface-border bg-surface-panel px-2.5 py-1.5 text-xs text-slate-800 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-500/20 dark:bg-slate-900 dark:text-slate-100"
              >
                {f.options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
        {toolbarExtra && <div className="flex flex-wrap items-center gap-2">{toolbarExtra}</div>}
      </div>

      {/* Scrollable Table Container with Sticky Header & Sticky First Action Column */}
      <div className="max-h-[64vh] overflow-auto">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="sticky top-0 z-20 bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-slate-600 shadow-[inset_0_-1px_0_rgb(var(--surface-border))] dark:text-slate-300">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header, colIdx) => {
                  const isActionCol = colIdx === 0 && header.id === '__action__';
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                      className={`whitespace-nowrap px-3.5 py-2.5 ${
                        isActionCol
                          ? 'sticky left-0 z-30 bg-surface-subtle shadow-[1px_0_0_rgb(var(--surface-border))]'
                          : ''
                      } ${canSort ? 'cursor-pointer select-none hover:text-accent-600' : ''}`}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                        {canSort && (
                          <span className="text-slate-400">
                            {sorted === 'asc' ? (
                              <ArrowUp className="h-3 w-3 text-accent-600 dark:text-accent-300" />
                            ) : sorted === 'desc' ? (
                              <ArrowDown className="h-3 w-3 text-accent-600 dark:text-accent-300" />
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-60" />
                            )}
                          </span>
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-surface-border">
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td
                  colSpan={fullColumns.length}
                  className="px-4 py-12 text-center text-xs text-slate-500 dark:text-slate-400"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  className="group transition-colors hover:bg-accent-50/45 dark:hover:bg-accent-900/25"
                >
                  {row.getVisibleCells().map((cell, colIdx) => {
                    const isActionCol = colIdx === 0 && cell.column.id === '__action__';
                    return (
                      <td
                        key={cell.id}
                        className={`px-3.5 py-2.5 text-slate-700 dark:text-slate-200 ${
                          isActionCol
                            ? 'sticky left-0 z-10 bg-surface-panel shadow-[1px_0_0_rgb(var(--surface-border))] group-hover:bg-accent-50/80 dark:group-hover:bg-slate-800'
                            : ''
                        }`}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-col items-center justify-between gap-2.5 border-t border-surface-border bg-surface-subtle/40 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 sm:flex-row">
        <div className="flex items-center gap-3">
          <span>
            Showing <strong className="text-slate-900 dark:text-slate-100">{startItem}</strong>–
            <strong className="text-slate-900 dark:text-slate-100">{endItem}</strong> of{' '}
            <strong className="text-slate-900 dark:text-slate-100">{totalFiltered}</strong>
          </span>
          <select
            value={pageSize}
            onChange={(e) => table.setPageSize(Number(e.target.value))}
            className="rounded-md border border-surface-border bg-surface-panel px-2 py-1 text-xs text-slate-700 focus:border-accent-500 focus:outline-none dark:bg-slate-900 dark:text-slate-200"
          >
            {[10, 25, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size} / page
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
            className="inline-flex items-center gap-1 rounded-md border border-surface-border bg-surface-panel px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </button>
          <span className="px-2 font-mono text-[11px]">
            Page {pageIndex + 1} / {Math.max(1, table.getPageCount())}
          </span>
          <button
            type="button"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
            className="inline-flex items-center gap-1 rounded-md border border-surface-border bg-surface-panel px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
