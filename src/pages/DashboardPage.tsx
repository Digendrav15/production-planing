import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  Factory,
  FlaskConical,
  Hammer,
  PackageCheck,
  PackageOpen,
  ShieldAlert,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { KpiCard } from '../components/ui/KpiCard';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import {
  buildRmStockLookup,
  calcDashboardKpis,
  calcFreeStock,
  calcKittingShortage,
  calcOrderCost,
  calcOrderProgressPercent,
  isOrderDelayed,
} from '../services/calculations';
import { useErpStore } from '../store/useErpStore';
import { THEME_PALETTES } from '../styles/themes';

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const data = useErpStore((s) => s.data);
  const theme = useErpStore((s) => s.theme);
  const colorMode = useErpStore((s) => s.colorMode);
  const palette = THEME_PALETTES[theme] ?? THEME_PALETTES.Teal;
  const todayStr = new Date().toISOString().slice(0, 10);

  const axisTickColor = colorMode === 'dark' ? '#94a3b8' : '#64748b';
  const gridStroke = colorMode === 'dark' ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.16)';
  const tooltipStyle: React.CSSProperties = {
    backgroundColor: 'rgb(var(--surface-panel))',
    borderColor: 'rgb(var(--surface-border))',
    borderRadius: '10px',
    fontSize: '12px',
    color: colorMode === 'dark' ? '#f1f5f9' : '#0f172a',
    boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.18)',
  };
  const pieColors = [
    palette.chart.passed,
    palette.chart.pending,
    palette.chart.failed,
    palette.chart.secondary,
  ];

  const kpis = useMemo(() => calcDashboardKpis(data, todayStr), [data, todayStr]);

  const orderProgressRows = useMemo(
    () =>
      data.orders.map((o) => ({
        order: o,
        progress: calcOrderProgressPercent(o, data),
        delayed: isOrderDelayed(o, todayStr),
      })),
    [data, todayStr]
  );

  const stageChartData = useMemo(() => {
    const totalPlanned = data.orders.reduce((s, o) => s + o.planningQty, 0);
    const totalDispatchedSales = data.salesDispatches.reduce((s, d) => s + d.qty, 0);
    const totalLabApprovedFg = data.fgStock.reduce((s, f) => s + f.approved, 0);
    return [
      { stage: 'Planned', qty: totalPlanned },
      { stage: 'SFG Prod', qty: kpis.sfgProduced },
      { stage: 'Vendor JW', qty: kpis.sentToVendors },
      { stage: 'FG Recvd', qty: kpis.fgReceived },
      { stage: 'Lab Approved', qty: totalLabApprovedFg },
      { stage: 'Dispatched', qty: totalDispatchedSales },
    ];
  }, [data.orders, data.salesDispatches, data.fgStock, kpis]);

  const costChartData = useMemo(
    () =>
      data.orders.map((o) => {
        const c = calcOrderCost(o, data);
        return {
          orderNo: o.orderNo.replace('ORD-2026-', '#'),
          rmCost: c.materialConsumedCost,
          jwCharges: c.jobWorkCharges,
        };
      }),
    [data]
  );

  const labPieData = useMemo(
    () =>
      [
        { name: 'Passed', value: kpis.labPassed },
        { name: 'Pending', value: kpis.labPending },
        { name: 'Hold / Failed', value: kpis.labFailed },
      ].filter((d) => d.value > 0),
    [kpis]
  );

  const alerts = useMemo(() => {
    const list: Array<{
      id: string;
      severity: 'danger' | 'warning';
      title: string;
      detail: string;
      to: string;
    }> = [];

    for (const o of data.orders) {
      if (isOrderDelayed(o, todayStr)) {
        list.push({
          id: `del_${o.id}`,
          severity: 'danger',
          title: `Delayed Order ${o.orderNo}`,
          detail: `${o.customer} — Due ${o.deliveryDate} (${o.status})`,
          to: '/orders',
        });
      }
    }

    for (const jc of data.jobCards) {
      if (jc.status === 'Pending Approval') {
        list.push({
          id: `jc_${jc.id}`,
          severity: 'warning',
          title: `Partial-Kit Approval Needed: ${jc.jobCardNo}`,
          detail: `${jc.orderNo} (${jc.plannedQty} ${jc.sfgCode}) awaiting Admin release`,
          to: '/job-cards',
        });
      }
    }

    for (const lt of data.labTests) {
      if (lt.status === 'Quality Hold') {
        list.push({
          id: `lab_${lt.id}`,
          severity: 'danger',
          title: `Quality Hold: ${lt.testNo}`,
          detail: `${lt.product} (Batch ${lt.batch}) failed mandatory test — Retest or Reject`,
          to: '/lab-test',
        });
      }
    }

    const rmById = buildRmStockLookup(data.rmStock);
    for (const k of data.kitting) {
      if (k.kitStatus === 'Full' || k.kitStatus === 'Closed') continue;
      const rm = rmById[k.rmItemId];
      const free = rm ? calcFreeStock(rm.stock, rm.reserved) : 0;
      const shortage = calcKittingShortage(k.required, k.issued, k.reserved, free);
      if (shortage > 0) {
        list.push({
          id: `sh_${k.id}`,
          severity: 'warning',
          title: `RM Shortage: ${k.materialCode} (${k.orderNo})`,
          detail: `Short by ${shortage} ${k.uom} (Required ${k.required}, Free ${free})`,
          to: '/kitting',
        });
      }
    }

    return list;
  }, [data, todayStr]);

  return (
    <div className="space-y-5">
      <PageHeader
        module="dashboard"
        title="Manufacturing Control Tower"
        description="Real-time visibility across Raw Material Kitting, In-House SFG Production, Outside Job Work, Lab QC Hold, and Approved FG Dispatch."
      />

      {/* 15 Exact KPI Cards */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard
          label="Total Orders"
          value={kpis.totalOrders}
          icon={<ClipboardList className="h-4 w-4" />}
          tone="accent"
          onClick={() => navigate('/orders')}
        />
        <KpiCard
          label="Pending Orders"
          value={kpis.pendingOrders}
          icon={<Clock className="h-4 w-4" />}
          onClick={() => navigate('/orders')}
        />
        <KpiCard
          label="Kitting Pending"
          value={kpis.kittingPending}
          sublabel="Orders not fully kitted"
          icon={<PackageOpen className="h-4 w-4" />}
          tone={kpis.kittingPending > 0 ? 'warning' : 'success'}
          onClick={() => navigate('/kitting')}
        />
        <KpiCard
          label="RM Shortage"
          value={kpis.rmShortageLines}
          sublabel={`${kpis.rmShortageQty} units short`}
          icon={<AlertTriangle className="h-4 w-4" />}
          tone={kpis.rmShortageLines > 0 ? 'danger' : 'success'}
          onClick={() => navigate('/kitting')}
        />
        <KpiCard
          label="Job Cards In Progress"
          value={kpis.jobCardsInProgress}
          icon={<Hammer className="h-4 w-4" />}
          tone="accent"
          onClick={() => navigate('/job-cards')}
        />

        <KpiCard
          label="SFG Produced"
          value={kpis.sfgProduced}
          sublabel="Accepted SFG units"
          icon={<Factory className="h-4 w-4" />}
          tone="success"
          onClick={() => navigate('/actual-sfg')}
        />
        <KpiCard
          label="SFG Stock"
          value={kpis.sfgStock}
          sublabel="Ready for Job Work"
          icon={<Factory className="h-4 w-4" />}
          onClick={() => navigate('/job-work')}
        />
        <KpiCard
          label="Sent to Vendors"
          value={kpis.sentToVendors}
          icon={<Truck className="h-4 w-4" />}
          onClick={() => navigate('/job-work')}
        />
        <KpiCard
          label="Vendor Pending"
          value={kpis.vendorPending}
          sublabel="With outside vendors"
          icon={<Truck className="h-4 w-4" />}
          tone={kpis.vendorPending > 0 ? 'warning' : 'default'}
          onClick={() => navigate('/job-work')}
        />
        <KpiCard
          label="FG Received"
          value={kpis.fgReceived}
          icon={<PackageCheck className="h-4 w-4" />}
          onClick={() => navigate('/fg-receipt')}
        />

        <KpiCard
          label="Lab Pending"
          value={kpis.labPending}
          sublabel="QC Hold / Testing"
          icon={<FlaskConical className="h-4 w-4" />}
          tone={kpis.labPending > 0 ? 'warning' : 'default'}
          onClick={() => navigate('/lab-test')}
        />
        <KpiCard
          label="Lab Passed"
          value={kpis.labPassed}
          icon={<CheckCircle2 className="h-4 w-4" />}
          tone="success"
          onClick={() => navigate('/lab-test')}
        />
        <KpiCard
          label="Lab Failed"
          value={kpis.labFailed}
          sublabel="Quality Hold / Rejected"
          icon={<XCircle className="h-4 w-4" />}
          tone={kpis.labFailed > 0 ? 'danger' : 'default'}
          onClick={() => navigate('/lab-test')}
        />
        <KpiCard
          label="Approved FG Stock"
          value={kpis.approvedFgStock}
          sublabel="Available for dispatch"
          icon={<PackageCheck className="h-4 w-4" />}
          tone="success"
          onClick={() => navigate('/fg-stock')}
        />
        <KpiCard
          label="Delayed Orders"
          value={kpis.delayedOrders}
          icon={<ShieldAlert className="h-4 w-4" />}
          tone={kpis.delayedOrders > 0 ? 'danger' : 'success'}
          onClick={() => navigate('/orders')}
        />
      </section>

      {/* Charts Row */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="erp-card rounded-xl border border-surface-border bg-surface-panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Production &amp; Conversion Funnel (Qty)
            </h3>
            <span className="rounded-md bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
              Units
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stageChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="stage"
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  axisLine={{ stroke: gridStroke }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  cursor={{
                    fill:
                      colorMode === 'dark'
                        ? 'rgba(255, 255, 255, 0.04)'
                        : 'rgba(15, 23, 42, 0.04)',
                  }}
                />
                <Bar
                  dataKey="qty"
                  name="Quantity"
                  fill={palette.chart.primary}
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="erp-card rounded-xl border border-surface-border bg-surface-panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Order Cost Breakdown (INR)
            </h3>
            <span className="rounded-md bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
              RM + JW
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={costChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="orderNo"
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  axisLine={{ stroke: gridStroke }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: number) => [`Rs. ${value.toLocaleString('en-IN')}`]}
                  cursor={{
                    fill:
                      colorMode === 'dark'
                        ? 'rgba(255, 255, 255, 0.04)'
                        : 'rgba(15, 23, 42, 0.04)',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11, color: axisTickColor }} />
                <Bar
                  dataKey="rmCost"
                  stackId="a"
                  name="RM Consumed"
                  fill={palette.chart.primary}
                />
                <Bar
                  dataKey="jwCharges"
                  stackId="a"
                  name="Job Work Charges"
                  fill={palette.chart.secondary}
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="erp-card rounded-xl border border-surface-border bg-surface-panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Lab Quality Disposition
            </h3>
            <span className="rounded-md bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
              Batches
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={labPieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={4}
                  strokeWidth={0}
                  label={{ fontSize: 11, fill: axisTickColor }}
                >
                  {labPieData.map((entry, idx) => (
                    <Cell key={entry.name} fill={pieColors[idx % pieColors.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 11, color: axisTickColor }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Order Progress Bars & Actionable Alerts */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="erp-card rounded-xl border border-surface-border bg-surface-panel p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Order Progress Tracking
            </h3>
            <button
              type="button"
              onClick={() => navigate('/orders')}
              className="rounded-md px-2 py-1 text-xs font-semibold text-accent-600 transition hover:bg-accent-50 dark:text-accent-300 dark:hover:bg-accent-900/40"
            >
              View all orders &rarr;
            </button>
          </div>
          <div className="space-y-2.5">
            {orderProgressRows.map(({ order, progress, delayed }) => (
              <div
                key={order.id}
                onClick={() => navigate('/orders')}
                className="cursor-pointer rounded-lg border border-surface-border bg-surface-subtle/60 p-3 transition hover:border-accent-300 hover:bg-surface-subtle dark:hover:border-accent-700"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-accent-700 dark:text-accent-300">
                      {order.orderNo}
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-100">
                      {order.customer}
                    </span>
                    <span className="text-slate-400">&bull;</span>
                    <span className="text-slate-500 dark:text-slate-400">{order.product}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {delayed && <StatusBadge value="Delayed" />}
                    <StatusBadge value={order.status} />
                  </div>
                </div>
                <div className="mt-2.5 flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-border/80">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        delayed ? 'bg-rose-500' : 'bg-accent-600 dark:bg-accent-400'
                      }`}
                      style={{ width: `${progress.percent}%` }}
                    />
                  </div>
                  <span className="w-32 text-right font-mono text-[11px] font-medium tabular-nums text-slate-600 dark:text-slate-300">
                    {progress.stage} ({progress.percent}%)
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="erp-card rounded-xl border border-surface-border bg-surface-panel p-4 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Shop Floor &amp; Quality Alerts
            </h3>
            <span className="rounded-full bg-surface-subtle px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300">
              {alerts.length} Active
            </span>
          </div>
          <div className="max-h-[380px] space-y-2.5 overflow-y-auto pr-1">
            {alerts.length === 0 ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                All orders, kitting lines, and lab tests are operating normally.
              </div>
            ) : (
              alerts.map((al) => (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => navigate(al.to)}
                  className={`flex w-full items-start gap-2.5 rounded-lg border p-3 text-left transition hover:shadow-sm ${
                    al.severity === 'danger'
                      ? 'border-rose-200 bg-rose-50/70 hover:bg-rose-50 dark:border-rose-800 dark:bg-rose-950/30'
                      : 'border-amber-200 bg-amber-50/70 hover:bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30'
                  }`}
                >
                  <AlertTriangle
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      al.severity === 'danger' ? 'text-rose-600' : 'text-amber-600'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {al.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {al.detail}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
