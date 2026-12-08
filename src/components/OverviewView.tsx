import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Download,
  Wrench,
} from 'lucide-react';
import {
  formatBranchType,
  formatCurrency,
  type ActivityLogRecord,
  type AutomatedReportSummary,
  type BranchRecord,
} from '../utils/ledger';

export type NavTab =
  | 'overview'
  | 'expenses'
  | 'payroll'
  | 'equipment'
  | 'branches';

interface OverviewViewProps {
  report: AutomatedReportSummary;
  branches: BranchRecord[];
  activityLogs: ActivityLogRecord[];
  activeBranchName: string;
  onNavigate: (tab: NavTab) => void;
  onExportCsv: () => void;
  isExporting: boolean;
}

export function OverviewView({
  report,
  branches,
  activityLogs,
  activeBranchName,
  onNavigate,
  onExportCsv,
  isExporting,
}: OverviewViewProps) {
  const branchMap = new Map(branches.map((b) => [b.id, b.name]));
  const combinedTotal = Math.max(report.combinedByMethod.total, 1);

  const channelRows = [
    {
      key: 'cash',
      label: 'Cash Disbursements',
      expenses: report.expensesByMethod.cash,
      payroll: report.payrollByMethod.cash,
      total: report.combinedByMethod.cash,
      barClass: 'bg-slate-700',
    },
    {
      key: 'gcash',
      label: 'GCash E-Wallet',
      expenses: report.expensesByMethod.gcash,
      payroll: report.payrollByMethod.gcash,
      total: report.combinedByMethod.gcash,
      barClass: 'bg-teal-600',
    },
    {
      key: 'bank',
      label: 'Bank Transfer',
      expenses: report.expensesByMethod.bank,
      payroll: report.payrollByMethod.bank,
      total: report.combinedByMethod.bank,
      barClass: 'bg-sky-700',
    },
  ];

  const equipmentRows = [
    {
      label: 'Operational',
      count: report.equipmentByStatus.operational,
      textClass: 'text-emerald-700',
      barClass: 'bg-emerald-600',
    },
    {
      label: 'Deployed',
      count: report.equipmentByStatus.deployed,
      textClass: 'text-sky-700',
      barClass: 'bg-sky-600',
    },
    {
      label: 'Maintenance',
      count: report.equipmentByStatus.maintenance,
      textClass: 'text-amber-700',
      barClass: 'bg-amber-600',
    },
    {
      label: 'Out of Service',
      count: report.equipmentByStatus.out_of_service,
      textClass: 'text-red-700',
      barClass: 'bg-red-600',
    },
  ];
  const totalEquipmentCount = Math.max(
    equipmentRows.reduce((acc, row) => acc + row.count, 0),
    1
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Automated Operations Report
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Scope: {activeBranchName} · Computed via {report.engine}
          </p>
        </div>
        <button
          type="button"
          onClick={onExportCsv}
          disabled={isExporting}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 text-slate-600" aria-hidden="true" />
          <span>{isExporting ? 'Exporting...' : 'Download CSV Report'}</span>
        </button>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Total Cash Outflow</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatCurrency(report.totalCombinedOutflow)}
          </p>
          <p className="text-xs text-slate-500">
            Expenses + paid worker disbursements
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Operating Expenses</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatCurrency(report.totalExpenses)}
          </p>
          <p className="text-xs text-slate-500">
            Inventory value: <span className="font-mono tabular-nums">{formatCurrency(report.totalInventoryValue)}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Worker Payroll Paid</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatCurrency(report.totalPayrollPaid)}
          </p>
          <p className="text-xs text-amber-700 font-medium">
            Pending: <span className="font-mono tabular-nums">{formatCurrency(report.totalPayrollPending)}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Equipment Readiness</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {report.equipmentReadinessPct}%
          </p>
          <p className="text-xs text-slate-500">
            {report.equipmentByStatus.operational + report.equipmentByStatus.deployed} ready ·{' '}
            {report.equipmentByStatus.maintenance + report.equipmentByStatus.out_of_service} offline
          </p>
        </div>
      </div>

      {/* Actionable Operational Alerts */}
      {report.alerts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="w-5 h-5 text-amber-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900">
                Attention Required Across Active Scope
              </h2>
              <ul className="text-xs text-slate-700 space-y-0.5">
                {report.alerts.map((alertText, idx) => (
                  <li key={idx}>{alertText}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('expenses')}
              className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-amber-300 rounded-md hover:bg-amber-100/60 transition-colors whitespace-nowrap cursor-pointer"
            >
              Review Stock
            </button>
            <button
              type="button"
              onClick={() => onNavigate('equipment')}
              className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-amber-300 rounded-md hover:bg-amber-100/60 transition-colors whitespace-nowrap cursor-pointer"
            >
              Check Fleet
            </button>
          </div>
        </div>
      )}

      {/* Payment Channels & Equipment Fleet Readiness */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Payment Channel Breakdown
              </h2>
              <p className="text-xs text-slate-500">
                Cash, GCash, and Bank Transfer totals across expenses and payroll
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('expenses')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap cursor-pointer"
            >
              <span>Open Ledger</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-4">
            {channelRows.map((row) => {
              const pct = Math.round((row.total / combinedTotal) * 100);
              return (
                <div key={row.key} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <span className="font-medium text-slate-800">{row.label}</span>
                    <div className="flex items-center gap-3 font-mono tabular-nums">
                      <span className="text-xs text-slate-500">{pct}%</span>
                      <span className="font-semibold text-slate-900">
                        {formatCurrency(row.total)}
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${row.barClass}`}
                      style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                    />
                  </div>
                  <div className="flex items-center gap-4 text-xs text-slate-500 font-mono tabular-nums">
                    <span>Expenses: {formatCurrency(row.expenses)}</span>
                    <span aria-hidden="true">·</span>
                    <span>Payroll: {formatCurrency(row.payroll)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Real-Time Equipment Status
              </h2>
              <p className="text-xs text-slate-500">
                Live operational distribution across active branches
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('equipment')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Manage Fleet</span>
            </button>
          </div>

          <div className="space-y-3.5">
            {equipmentRows.map((item) => {
              const pct = Math.round((item.count / totalEquipmentCount) * 100);
              return (
                <div key={item.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className={`font-medium ${item.textClass}`}>
                      {item.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-900 font-semibold">
                      {item.count} {item.count === 1 ? 'unit' : 'units'}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${item.barClass}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Synced Branch Comparison Grid */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              Branch Financial &amp; Asset Rollup
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('branches')}
            className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap cursor-pointer"
          >
            Manage Branches
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6">Branch Name</th>
                <th className="py-2.5 px-4">Facility Type</th>
                <th className="py-2.5 px-4 text-right">Expenses</th>
                <th className="py-2.5 px-4 text-right">Payroll Paid</th>
                <th className="py-2.5 px-4 text-right">Inventory Value</th>
                <th className="py-2.5 px-4 text-right">Low Stock</th>
                <th className="py-2.5 px-6 text-right">Equipment Ready</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {report.branchBreakdown.map((row) => (
                <tr key={row.branchId} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-6 font-medium text-slate-900">
                    {row.branchName}
                  </td>
                  <td className="py-3 px-4 text-slate-600">
                    {formatBranchType(row.branchType)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    {formatCurrency(row.expensesTotal)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    {formatCurrency(row.payrollTotal)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                    {formatCurrency(row.inventoryValue)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    <span
                      className={
                        row.lowStockCount > 0
                          ? 'text-amber-700 font-semibold'
                          : 'text-slate-600'
                      }
                    >
                      {row.lowStockCount}
                    </span>
                  </td>
                  <td className="py-3 px-6 text-right font-mono tabular-nums text-slate-800">
                    {row.operationalEquipmentCount} / {row.equipmentCount}
                  </td>
                </tr>
              ))}
              {report.branchBreakdown.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm text-slate-500">
                    No branches available in the current scope.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Historical Activity */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">
            Recent Historical Audit Records
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('branches')}
            className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap cursor-pointer"
          >
            View Full History
          </button>
        </div>
        <ul className="divide-y divide-slate-200">
          {activityLogs.slice(0, 6).map((log) => (
            <li
              key={log.id}
              className="px-6 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-sm"
            >
              <div className="space-y-0.5">
                <p className="text-slate-900">{log.summary}</p>
                <p className="text-xs text-slate-500">
                  {log.branchId ? branchMap.get(log.branchId) || 'Branch' : 'All Branches'} ·{' '}
                  {log.actorEmail}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                {new Date(log.createdAt).toLocaleString('en-PH', {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </li>
          ))}
          {activityLogs.length === 0 && (
            <li className="px-6 py-6 text-center text-sm text-slate-500">
              No historical actions recorded yet.
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}
