import { useState, type FormEvent } from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import {
  formatCurrency,
  formatPaymentMethod,
  validateWorkerPaymentInput,
  type BranchRecord,
  type PaymentMethod,
  type WorkerPaymentRecord,
  type WorkerPaymentStatus,
} from '../utils/ledger';
import type { NavTab } from './OverviewView';

interface PayrollViewProps {
  branches: BranchRecord[];
  selectedBranchId: number | 'all';
  workerPayments: WorkerPaymentRecord[];
  isAdmin: boolean;
  onNavigate: (tab: NavTab) => void;
  onAddWorkerPayment: (payload: {
    branchId: number;
    workerName: string;
    workerRole: string;
    paymentDate: string;
    periodLabel: string;
    amount: number;
    paymentMethod: PaymentMethod;
    status: WorkerPaymentStatus;
    notes: string;
  }) => Promise<void>;
  onTogglePaymentStatus: (
    id: number,
    nextStatus: WorkerPaymentStatus
  ) => Promise<void>;
}

export function PayrollView({
  branches,
  selectedBranchId,
  workerPayments,
  isAdmin,
  onNavigate,
  onAddWorkerPayment,
  onTogglePaymentStatus,
}: PayrollViewProps) {
  const [branchId, setBranchId] = useState<number>(0);
  const [workerName, setWorkerName] = useState('');
  const [workerRole, setWorkerRole] = useState('');
  const [paymentDate, setPaymentDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [periodLabel, setPeriodLabel] = useState('Daily Shift');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [status, setStatus] = useState<WorkerPaymentStatus>('paid');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | WorkerPaymentStatus>('all');

  const effectiveBranchId =
    selectedBranchId !== 'all'
      ? selectedBranchId
      : branches.some((b) => b.id === branchId)
      ? branchId
      : branches[0]?.id || 0;

  const branchMap = new Map(branches.map((b) => [b.id, b.name]));

  const filteredPayments = workerPayments.filter((p) => {
    if (methodFilter !== 'all' && p.paymentMethod !== methodFilter) return false;
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    return true;
  });

  const paidTotal = workerPayments
    .filter((p) => p.status === 'paid')
    .reduce((acc, p) => acc + p.amount, 0);
  const pendingTotal = workerPayments
    .filter((p) => p.status === 'pending')
    .reduce((acc, p) => acc + p.amount, 0);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const amountNum = Number(amount);
    const err = validateWorkerPaymentInput({
      branchId: effectiveBranchId,
      workerName,
      workerRole,
      paymentDate,
      amount: amountNum,
      paymentMethod,
    });
    if (err) {
      setError(err);
      return;
    }

    setIsSubmitting(true);
    try {
      await onAddWorkerPayment({
        branchId: effectiveBranchId,
        workerName: workerName.trim(),
        workerRole: workerRole.trim(),
        paymentDate,
        periodLabel: periodLabel.trim() || 'Daily Shift',
        amount: amountNum,
        paymentMethod,
        status,
        notes: notes.trim(),
      });
      setWorkerName('');
      setWorkerRole('');
      setAmount('');
      setNotes('');
    } catch (submitErr: any) {
      setError(submitErr?.message || 'Unable to record worker payment.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950">
            Worker Payments &amp; Payroll
          </h1>
          <p className="text-sm text-zinc-600 mt-0.5">
            Track crew wages and payment methods across active branches.
          </p>
        </div>

        <div className="flex items-center gap-6 text-sm font-mono tabular-nums">
          <div>
            <span className="text-zinc-500 font-sans text-xs block">Disbursed</span>
            <span className="font-semibold text-zinc-950">
              {formatCurrency(paidTotal)}
            </span>
          </div>
          <div>
            <span className="text-zinc-500 font-sans text-xs block">Pending</span>
            <span className="font-semibold text-amber-700">
              {formatCurrency(pendingTotal)}
            </span>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4"
      >
        <h2 className="text-sm font-semibold text-zinc-950">
          Record Worker Payment
        </h2>

        {branches.length === 0 && (
          <div className="p-3 rounded-md bg-zinc-50 border border-zinc-200 text-xs text-zinc-700 flex items-center justify-between gap-2">
            <span>A branch must be created before recording worker payroll.</span>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('branches')}
                className="font-semibold text-zinc-950 underline cursor-pointer"
              >
                Add Branch
              </button>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700"
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label
              htmlFor="pay-branch"
              className="block text-xs font-medium text-zinc-700 mb-1"
            >
              Branch
            </label>
            <select
              id="pay-branch"
              value={effectiveBranchId}
              onChange={(e) => setBranchId(Number(e.target.value))}
              disabled={selectedBranchId !== 'all' || branches.length === 0}
              className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
            >
              {branches.length === 0 ? (
                <option value={0}>No branches available</option>
              ) : (
                branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="pay-worker"
              className="block text-xs font-medium text-zinc-700 mb-1"
            >
              Worker Name
            </label>
            <input
              id="pay-worker"
              type="text"
              placeholder="Worker full name"
              value={workerName}
              onChange={(e) => setWorkerName(e.target.value)}
              required
              className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
            />
          </div>

          <div>
            <label
              htmlFor="pay-role"
              className="block text-xs font-medium text-zinc-700 mb-1"
            >
              Role / Trade
            </label>
            <input
              id="pay-role"
              type="text"
              placeholder="Role or trade"
              value={workerRole}
              onChange={(e) => setWorkerRole(e.target.value)}
              required
              className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
            />
          </div>

          <div>
            <label
              htmlFor="pay-date"
              className="block text-xs font-medium text-zinc-700 mb-1"
            >
              Payment Date
            </label>
            <input
              id="pay-date"
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              required
              className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-2">
            <label
              htmlFor="pay-period"
              className="block text-xs font-medium text-zinc-700 mb-1"
            >
              Shift / Period
            </label>
            <input
              id="pay-period"
              type="text"
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="pay-amount"
              className="block text-xs font-medium text-zinc-700 mb-1"
            >
              Amount (PHP)
            </label>
            <input
              id="pay-amount"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-zinc-900"
            />
          </div>

          <div className="lg:col-span-3">
            <span className="block text-xs font-medium text-zinc-700 mb-1">
              Payment Method
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 bg-zinc-100 border border-zinc-200 rounded-md">
              {(['cash', 'gcash', 'bank'] as PaymentMethod[]).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  aria-pressed={paymentMethod === method}
                  className={`py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    paymentMethod === method
                      ? 'bg-white text-zinc-950 shadow-2xs'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  {method === 'cash'
                    ? 'Cash'
                    : method === 'gcash'
                    ? 'GCash'
                    : 'Bank'}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="pay-status"
              className="block text-xs font-medium text-zinc-700 mb-1"
            >
              Status
            </label>
            <select
              id="pay-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as WorkerPaymentStatus)}
              className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
            >
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
            </select>
          </div>

          <div className="lg:col-span-3 flex items-end gap-2">
            <div className="flex-1">
              <label
                htmlFor="pay-notes"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Notes
              </label>
              <input
                id="pay-notes"
                type="text"
                placeholder="Optional"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
              />
            </div>
            <button
              type="submit"
              disabled={branches.length === 0 || isSubmitting}
              className="h-9 px-4 text-xs font-semibold text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              {isSubmitting ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </form>

      {/* Payroll Table */}
      <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 border border-zinc-200 rounded-md">
            {(['all', 'cash', 'gcash', 'bank'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethodFilter(m)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  methodFilter === m
                    ? 'bg-white text-zinc-950 shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {m === 'all'
                  ? 'All Channels'
                  : m === 'cash'
                  ? 'Cash'
                  : m === 'gcash'
                  ? 'GCash'
                  : 'Bank'}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 border border-zinc-200 rounded-md">
            {(['all', 'paid', 'pending'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === s
                    ? 'bg-white text-zinc-950 shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {s === 'all' ? 'All Statuses' : s === 'paid' ? 'Paid' : 'Pending'}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Worker</th>
                <th className="py-2.5 px-4">Branch</th>
                <th className="py-2.5 px-4">Period</th>
                <th className="py-2.5 px-4">Method</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-sm">
              {filteredPayments.map((pay) => (
                <tr key={pay.id} className="hover:bg-zinc-50/70 transition-colors">
                  <td className="py-3 px-4 font-mono tabular-nums text-xs text-zinc-600 whitespace-nowrap">
                    {pay.paymentDate}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-zinc-950">{pay.workerName}</div>
                    <div className="text-xs text-zinc-500">{pay.workerRole}</div>
                  </td>
                  <td className="py-3 px-4 text-zinc-700 whitespace-nowrap">
                    {branchMap.get(pay.branchId) || `Branch #${pay.branchId}`}
                  </td>
                  <td className="py-3 px-4 text-zinc-600 whitespace-nowrap">
                    {pay.periodLabel}
                  </td>
                  <td className="py-3 px-4 font-medium text-zinc-800 whitespace-nowrap">
                    {formatPaymentMethod(pay.paymentMethod)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {pay.status === 'paid' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Paid</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pending</span>
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-zinc-950 whitespace-nowrap">
                    {formatCurrency(pay.amount)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        onTogglePaymentStatus(
                          pay.id,
                          pay.status === 'paid' ? 'pending' : 'paid'
                        )
                      }
                      className="px-2.5 py-1 text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded transition-colors cursor-pointer"
                    >
                      {pay.status === 'paid' ? 'Mark Pending' : 'Mark Paid'}
                    </button>
                  </td>
                </tr>
              ))}
              {filteredPayments.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-zinc-500">
                    No worker payments recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
