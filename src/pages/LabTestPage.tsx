import React, { useMemo, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, Pencil } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { DataTable } from '../components/ui/DataTable';
import {
  FormErrorBanner,
  FormField,
  ModalFooter,
  inputClassName,
} from '../components/ui/FormField';
import { Modal } from '../components/ui/Modal';
import { OrderJourneyModal } from '../components/ui/OrderJourneyModal';
import { PageHeader } from '../components/ui/PageHeader';
import { StageTabs } from '../components/ui/StageTabs';
import { StatusBadge } from '../components/ui/StatusBadge';
import { canEditModule } from '../services/permissions';
import { erpService, useErpStore } from '../store/useErpStore';
import { FgReceiptRecord, LabTestRecord } from '../types/erp';

interface QueuedReceiptLabRow {
  rowType: 'queued';
  id: string;
  testNo: string;
  attemptNo: number;
  receiptId: string;
  receiptNo: string;
  orderId: string;
  orderNo: string;
  product: string;
  batch: string;
  testDate: string;
  technician: string;
  remarks: string;
  status: 'QC Hold';
  receipt: FgReceiptRecord;
}

type LabTableRow = (LabTestRecord & { rowType: 'test' }) | QueuedReceiptLabRow;

const labDecisionSchema = z.object({
  testDate: z.string().min(1, 'Test date is required'),
  testedBy: z.string().min(2, 'Tested By is required'),
  status: z.enum(['Pass', 'Fail', 'Hold']),
  remarks: z.string().max(500).default(''),
});

type LabDecisionFormValues = z.infer<typeof labDecisionSchema>;

export const LabTestPage: React.FC = () => {
  const data = useErpStore((s) => s.data);
  const user = useErpStore((s) => s.getCurrentUser());
  const execute = useErpStore((s) => s.execute);
  const canEdit = canEditModule(user.role, 'labTest');

  const [activeTab, setActiveTab] = useState<'pending' | 'history'>('pending');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [testModalOpen, setTestModalOpen] = useState(false);
  const [editingTest, setEditingTest] = useState<LabTestRecord | null>(null);
  const [selectedReceiptForModal, setSelectedReceiptForModal] =
    useState<FgReceiptRecord | null>(null);
  const [viewingOrderId, setViewingOrderId] = useState<string | null>(null);

  const form = useForm<LabDecisionFormValues>({
    resolver: zodResolver(labDecisionSchema),
    defaultValues: {
      testDate: new Date().toISOString().slice(0, 10),
      testedBy: user.name,
      status: 'Pass',
      remarks: '',
    },
  });

  const tableRows = useMemo<LabTableRow[]>(() => {
    const testedIds = new Set(data.labTests.map((t) => t.receiptId));
    const queuedRows: QueuedReceiptLabRow[] = data.fgReceipts
      .filter(
        (r) => !testedIds.has(r.id) && r.qcStatus !== 'Passed' && r.qcStatus !== 'Rejected'
      )
      .map((r) => ({
        rowType: 'queued',
        id: `queue_lab_${r.id}`,
        testNo: 'Awaiting Lab Test',
        attemptNo: 0,
        receiptId: r.id,
        receiptNo: r.receiptNo,
        orderId: r.orderId,
        orderNo: r.orderNo,
        product: r.fgName,
        batch: r.batch,
        testDate: '-',
        technician: '-',
        remarks: r.remarks || '-',
        status: 'QC Hold',
        receipt: r,
      }));

    const existingRows: LabTableRow[] = data.labTests.map((t) => ({
      ...t,
      rowType: 'test',
    }));

    return [...queuedRows, ...existingRows];
  }, [data.fgReceipts, data.labTests]);

  const pendingRows = useMemo(
    () =>
      tableRows.filter(
        (t) =>
          t.rowType === 'queued' ||
          (t.status !== 'Passed' && t.status !== 'Rejected')
      ),
    [tableRows]
  );

  const historyRows = useMemo(
    () =>
      tableRows.filter(
        (t) =>
          t.rowType === 'test' &&
          (t.status === 'Passed' || t.status === 'Rejected')
      ),
    [tableRows]
  );

  const filteredRows = useMemo(() => {
    const base = activeTab === 'pending' ? pendingRows : historyRows;
    if (statusFilter === 'ALL') return base;
    return base.filter((t) => t.status === statusFilter);
  }, [activeTab, pendingRows, historyRows, statusFilter]);

  const openCreateForReceipt = (receipt: FgReceiptRecord) => {
    setEditingTest(null);
    setSelectedReceiptForModal(receipt);
    form.reset({
      testDate: new Date().toISOString().slice(0, 10),
      testedBy: user.name,
      status: 'Pass',
      remarks: '',
    });
    setTestModalOpen(true);
  };

  const openUpdateLabTest = (test: LabTestRecord) => {
    setEditingTest(test);
    setSelectedReceiptForModal(null);
    const defaultStatus: 'Pass' | 'Fail' | 'Hold' =
      test.status === 'Quality Hold' ? 'Hold' : 'Pass';
    form.reset({
      testDate: test.testDate || new Date().toISOString().slice(0, 10),
      testedBy: test.technician || user.name,
      status: defaultStatus,
      remarks: test.remarks || '',
    });
    setTestModalOpen(true);
  };

  const onSubmit = (values: LabDecisionFormValues) => {
    const receiptId = editingTest?.receiptId ?? selectedReceiptForModal?.id;
    if (!receiptId) return;

    const label =
      values.status === 'Pass'
        ? 'Lab Passed & Moved to FG Stock'
        : values.status === 'Fail'
          ? 'Lab Test Failed (Rejected)'
          : 'Batch Placed on Quality Hold';

    const res = execute(
      (state) =>
        erpService.recordLabResult(state, {
          testId: editingTest?.id,
          receiptId,
          testDate: values.testDate,
          testedBy: values.testedBy,
          status: values.status,
          remarks: values.remarks,
        }),
      label,
      `Status updated to ${values.status} by ${values.testedBy}.`
    );

    if (res.ok) {
      setTestModalOpen(false);
    } else if (res.error) {
      form.setError('root', { message: res.error });
    }
  };

  const columns = useMemo<ColumnDef<LabTableRow, unknown>[]>(
    () => [
      {
        accessorKey: 'testNo',
        header: 'Lab Test No',
        cell: ({ row }) => (
          <div className="whitespace-nowrap">
            <span
              className={`font-mono font-semibold ${
                row.original.rowType === 'queued'
                  ? 'italic text-slate-500'
                  : 'text-accent-700 dark:text-accent-300'
              }`}
            >
              {row.original.testNo}
            </span>
          </div>
        ),
      },
      {
        accessorKey: 'receiptNo',
        header: 'Receipt',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono">{row.original.receiptNo}</span>
        ),
      },
      {
        accessorKey: 'orderNo',
        header: 'Order',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono">{row.original.orderNo}</span>
        ),
      },
      {
        accessorKey: 'product',
        header: 'Product',
        cell: ({ row }) => (
          <span className="block min-w-[180px]">{row.original.product}</span>
        ),
      },
      {
        accessorKey: 'batch',
        header: 'Batch',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs">{row.original.batch}</span>
        ),
      },
      {
        accessorKey: 'testDate',
        header: 'Test Date',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs">
            {row.original.testDate || '-'}
          </span>
        ),
      },
      {
        accessorKey: 'technician',
        header: 'Tested By',
        cell: ({ row }) => (
          <span className="whitespace-nowrap">{row.original.technician || '-'}</span>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge value={row.original.status} />,
      },
      {
        accessorKey: 'remarks',
        header: 'Remarks',
        cell: ({ row }) => (
          <span className="block max-w-[220px] truncate text-slate-500 dark:text-slate-400">
            {row.original.remarks || '-'}
          </span>
        ),
      },
    ],
    []
  );

  const modalContext = useMemo(() => {
    const receipt = editingTest
      ? data.fgReceipts.find((r) => r.id === editingTest.receiptId) ?? null
      : selectedReceiptForModal;
    const order = data.orders.find(
      (o) => o.id === (editingTest?.orderId ?? receipt?.orderId)
    );
    const jobWork = receipt
      ? data.jobWorks.find((jw) => jw.id === receipt.jobWorkId)
      : undefined;

    return {
      receipt,
      orderNo: order?.orderNo ?? editingTest?.orderNo ?? receipt?.orderNo ?? '-',
      customerName: order?.customer ?? '-',
      supplierName: receipt?.vendorName ?? jobWork?.vendorName ?? '-',
      productName: editingTest?.product ?? receipt?.fgName ?? '-',
      batchNo: editingTest?.batch ?? receipt?.batch ?? '-',
      receiptNo: editingTest?.receiptNo ?? receipt?.receiptNo ?? '-',
      qtyGiven: jobWork?.dispatchQty ?? receipt?.expected ?? 0,
      qtyReceived: receipt?.received ?? 0,
    };
  }, [data.fgReceipts, data.orders, data.jobWorks, editingTest, selectedReceiptForModal]);

  const modalSubtitle = `Receipt ${modalContext.receiptNo} | Order ${modalContext.orderNo} | Batch ${modalContext.batchNo}`;

  return (
    <div className="space-y-4">
      <PageHeader
        module="labTest"
        title="Quality Lab Testing & Release"
        description="FG Receipts in QC Hold flow here automatically. Click Update to record Test Date, Tested By, Status (Pass / Fail / Hold), and Remarks."
      />

      <StageTabs
        activeTab={activeTab}
        onChange={(tab) => {
          setActiveTab(tab);
          setStatusFilter('ALL');
        }}
        tabs={[
          { key: 'pending', label: 'Pending', count: pendingRows.length, icon: 'pending' },
          { key: 'history', label: 'History', count: historyRows.length, icon: 'history' },
        ]}
      />

      <DataTable
        data={filteredRows}
        columns={columns}
        searchPlaceholder="Search test no, receipt, order, product, batch..."
        filters={[
          {
            label: 'Status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { label: 'All Statuses', value: 'ALL' },
              { label: 'QC Hold', value: 'QC Hold' },
              { label: 'Quality Hold', value: 'Quality Hold' },
              { label: 'Retest', value: 'Retest' },
              { label: 'Passed', value: 'Passed' },
              { label: 'Rejected', value: 'Rejected' },
            ],
          },
        ]}
        renderActions={(row) => {
          const isFinal =
            row.rowType === 'test' &&
            (row.status === 'Passed' || row.status === 'Rejected');
          return (
            <>
              <button
                type="button"
                disabled={!canEdit || isFinal}
                onClick={() =>
                  row.rowType === 'queued'
                    ? openCreateForReceipt(row.receipt)
                    : openUpdateLabTest(row)
                }
                className="inline-flex items-center gap-1 rounded-md border border-accent-200 bg-accent-50 px-2.5 py-1 text-xs font-semibold text-accent-700 transition hover:bg-accent-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-accent-800 dark:bg-accent-900/50 dark:text-accent-300"
              >
                <Pencil className="h-3 w-3" />
                Update
              </button>
              <button
                type="button"
                onClick={() => setViewingOrderId(row.orderId)}
                className="inline-flex items-center gap-1 rounded-md border border-surface-border px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-surface-subtle dark:text-slate-300"
              >
                <Eye className="h-3 w-3" />
                View
              </button>
            </>
          );
        }}
      />

      {/* Simplified Lab Test Modal */}
      <Modal
        open={testModalOpen}
        onClose={() => setTestModalOpen(false)}
        title={
          editingTest
            ? `Update Lab Test — ${editingTest.testNo}`
            : `Update Lab Test — ${selectedReceiptForModal?.receiptNo ?? ''}`
        }
        subtitle={modalSubtitle}
        size="lg"
      >
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <FormErrorBanner message={form.formState.errors.root?.message} />

          {/* Pre-filled Existing Stage Details */}
          <div className="rounded-xl border border-surface-border bg-surface-subtle p-3.5">
            <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Existing Dispatch &amp; Receipt Details
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FormField label="Order No.">
                <input
                  readOnly
                  value={modalContext.orderNo}
                  className={`${inputClassName(false)} bg-surface-panel font-mono font-semibold text-accent-700 dark:text-accent-300`}
                />
              </FormField>
              <FormField label="Customer Name">
                <input
                  readOnly
                  value={modalContext.customerName}
                  className={`${inputClassName(false)} bg-surface-panel`}
                />
              </FormField>
              <FormField label="Supplier Name">
                <input
                  readOnly
                  value={modalContext.supplierName}
                  className={`${inputClassName(false)} bg-surface-panel`}
                />
              </FormField>
              <FormField label="Qty Given (Dispatched)">
                <input
                  readOnly
                  value={modalContext.qtyGiven}
                  className={`${inputClassName(false)} bg-surface-panel font-mono font-semibold`}
                />
              </FormField>
              <FormField label="Qty Received">
                <input
                  readOnly
                  value={modalContext.qtyReceived}
                  className={`${inputClassName(false)} bg-surface-panel font-mono font-semibold text-emerald-700 dark:text-emerald-300`}
                />
              </FormField>
              <FormField label="Product / Batch">
                <input
                  readOnly
                  value={`${modalContext.productName} (${modalContext.batchNo})`}
                  className={`${inputClassName(false)} bg-surface-panel text-xs`}
                />
              </FormField>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <FormField
              label="Test Date"
              required
              error={form.formState.errors.testDate?.message}
            >
              <input
                type="date"
                {...form.register('testDate')}
                className={inputClassName(!!form.formState.errors.testDate)}
              />
            </FormField>

            <FormField
              label="Tested By"
              required
              error={form.formState.errors.testedBy?.message}
            >
              <input
                type="text"
                placeholder="Enter technician / inspector name"
                {...form.register('testedBy')}
                className={inputClassName(!!form.formState.errors.testedBy)}
              />
            </FormField>

            <FormField
              label="Status"
              required
              error={form.formState.errors.status?.message}
              className="sm:col-span-2"
            >
              <select
                {...form.register('status')}
                className={inputClassName(!!form.formState.errors.status)}
              >
                <option value="Pass">Pass</option>
                <option value="Fail">Fail</option>
                <option value="Hold">Hold</option>
              </select>
            </FormField>

            <FormField
              label="Remarks"
              error={form.formState.errors.remarks?.message}
              className="sm:col-span-2"
            >
              <textarea
                rows={3}
                placeholder="Enter test observations or QC remarks..."
                {...form.register('remarks')}
                className={inputClassName(!!form.formState.errors.remarks)}
              />
            </FormField>
          </div>

          <ModalFooter
            onCancel={() => setTestModalOpen(false)}
            submitLabel="Save Lab Test"
            isSubmitting={form.formState.isSubmitting}
          />
        </form>
      </Modal>

      <OrderJourneyModal
        orderId={viewingOrderId}
        onClose={() => setViewingOrderId(null)}
        focusLabel="Lab Test"
      />
    </div>
  );
};
