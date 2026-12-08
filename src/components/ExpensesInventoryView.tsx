import { useState, type FormEvent } from 'react';
import { Minus, Plus, Search, Trash2 } from 'lucide-react';
import {
  formatCurrency,
  formatPaymentMethod,
  validateExpenseInput,
  validateInventoryInput,
  type BranchRecord,
  type ExpenseRecord,
  type InventoryItemRecord,
  type PaymentMethod,
} from '../utils/ledger';

interface ExpensesInventoryViewProps {
  branches: BranchRecord[];
  selectedBranchId: number | 'all';
  expenses: ExpenseRecord[];
  inventory: InventoryItemRecord[];
  onAddExpense: (payload: {
    branchId: number;
    expenseDate: string;
    category: string;
    description: string;
    amount: number;
    paymentMethod: PaymentMethod;
    referenceNo: string;
  }) => Promise<void>;
  onDeleteExpense: (id: number) => Promise<void>;
  onAddInventoryItem: (payload: {
    branchId: number;
    sku: string;
    name: string;
    category: string;
    quantity: number;
    unit: string;
    reorderLevel: number;
    unitCost: number;
  }) => Promise<void>;
  onAdjustInventory: (id: number, newQuantity: number) => Promise<void>;
}

export function ExpensesInventoryView({
  branches,
  selectedBranchId,
  expenses,
  inventory,
  onAddExpense,
  onDeleteExpense,
  onAddInventoryItem,
  onAdjustInventory,
}: ExpensesInventoryViewProps) {
  const [subTab, setSubTab] = useState<'expenses' | 'inventory'>('expenses');
  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');

  const defaultBranchId =
    selectedBranchId !== 'all' ? selectedBranchId : branches[0]?.id || 1;

  // Expense form state
  const [expBranchId, setExpBranchId] = useState<number>(defaultBranchId);
  const [expDate, setExpDate] = useState('2026-12-08');
  const [expCategory, setExpCategory] = useState('Materials Purchase');
  const [expDescription, setExpDescription] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('cash');
  const [expRef, setExpRef] = useState('');
  const [expError, setExpError] = useState<string | null>(null);
  const [isSubmittingExp, setIsSubmittingExp] = useState(false);

  // Inventory form state
  const [invBranchId, setInvBranchId] = useState<number>(defaultBranchId);
  const [invSku, setInvSku] = useState('');
  const [invName, setInvName] = useState('');
  const [invCategory, setInvCategory] = useState('Building Supplies');
  const [invQty, setInvQty] = useState('10');
  const [invUnit, setInvUnit] = useState('pcs');
  const [invReorder, setInvReorder] = useState('5');
  const [invCost, setInvCost] = useState('0');
  const [invError, setInvError] = useState<string | null>(null);
  const [isSubmittingInv, setIsSubmittingInv] = useState(false);

  const branchMap = new Map(branches.map((b) => [b.id, b.name]));

  const effectiveExpBranchId =
    selectedBranchId !== 'all' ? selectedBranchId : expBranchId;
  const effectiveInvBranchId =
    selectedBranchId !== 'all' ? selectedBranchId : invBranchId;

  const filteredExpenses = expenses.filter((exp) => {
    if (methodFilter !== 'all' && exp.paymentMethod !== methodFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      exp.description.toLowerCase().includes(q) ||
      exp.category.toLowerCase().includes(q) ||
      exp.referenceNo.toLowerCase().includes(q) ||
      (branchMap.get(exp.branchId) || '').toLowerCase().includes(q)
    );
  });

  const filteredInventory = inventory.filter((item) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.name.toLowerCase().includes(q) ||
      item.sku.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      (branchMap.get(item.branchId) || '').toLowerCase().includes(q)
    );
  });

  async function handleExpenseSubmit(e: FormEvent) {
    e.preventDefault();
    setExpError(null);
    const amountNum = Number(expAmount);
    const err = validateExpenseInput({
      branchId: effectiveExpBranchId,
      expenseDate: expDate,
      category: expCategory,
      description: expDescription,
      amount: amountNum,
      paymentMethod: expMethod,
    });
    if (err) {
      setExpError(err);
      return;
    }

    setIsSubmittingExp(true);
    try {
      await onAddExpense({
        branchId: effectiveExpBranchId,
        expenseDate: expDate,
        category: expCategory.trim(),
        description: expDescription.trim(),
        amount: amountNum,
        paymentMethod: expMethod,
        referenceNo: expRef.trim(),
      });
      setExpDescription('');
      setExpAmount('');
      setExpRef('');
    } catch (submitErr: any) {
      setExpError(submitErr?.message || 'Unable to record expense.');
    } finally {
      setIsSubmittingExp(false);
    }
  }

  async function handleInventorySubmit(e: FormEvent) {
    e.preventDefault();
    setInvError(null);
    const qtyNum = Number(invQty);
    const reorderNum = Number(invReorder);
    const costNum = Number(invCost);
    const err = validateInventoryInput({
      branchId: effectiveInvBranchId,
      sku: invSku,
      name: invName,
      category: invCategory,
      quantity: qtyNum,
      unitCost: costNum,
    });
    if (err) {
      setInvError(err);
      return;
    }

    setIsSubmittingInv(true);
    try {
      await onAddInventoryItem({
        branchId: effectiveInvBranchId,
        sku: invSku.trim(),
        name: invName.trim(),
        category: invCategory.trim(),
        quantity: qtyNum,
        unit: invUnit.trim() || 'pcs',
        reorderLevel: Number.isFinite(reorderNum) ? reorderNum : 5,
        unitCost: costNum,
      });
      setInvSku('');
      setInvName('');
      setInvQty('10');
      setInvCost('0');
    } catch (submitErr: any) {
      setInvError(submitErr?.message || 'Unable to add inventory item.');
    } finally {
      setIsSubmittingInv(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Expenses &amp; Inventory Stock
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Log dated operational expenses with Cash, GCash, or Bank payment methods and manage branch inventory.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Expenses and Inventory sections"
          className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'expenses'}
            onClick={() => setSubTab('expenses')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'expenses'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Expense Ledger ({expenses.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'inventory'}
            onClick={() => setSubTab('inventory')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'inventory'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Inventory Stock ({inventory.length})
          </button>
        </div>
      </div>

      {subTab === 'expenses' ? (
        <div className="space-y-6">
          {/* Expense Entry Form */}
          <form
            onSubmit={handleExpenseSubmit}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Record New Expense
            </h2>

            {expError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
              >
                {expError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label
                  htmlFor="exp-branch"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Branch
                </label>
                <select
                  id="exp-branch"
                  value={effectiveExpBranchId}
                  onChange={(e) => setExpBranchId(Number(e.target.value))}
                  disabled={selectedBranchId !== 'all'}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="exp-date"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Expense Date
                </label>
                <input
                  id="exp-date"
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  required
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label
                  htmlFor="exp-category"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Category
                </label>
                <select
                  id="exp-category"
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="Materials Purchase">Materials Purchase</option>
                  <option value="Freight & Logistics">Freight &amp; Logistics</option>
                  <option value="Fuel & Utilities">Fuel &amp; Utilities</option>
                  <option value="Equipment Maintenance">Equipment Maintenance</option>
                  <option value="Store Operations">Store Operations</option>
                  <option value="Site Supplies">Site Supplies</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="exp-amount"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Amount (PHP)
                </label>
                <input
                  id="exp-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="0.00"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  required
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-5">
                <label
                  htmlFor="exp-description"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Item or Expense Description
                </label>
                <input
                  id="exp-description"
                  type="text"
                  placeholder="e.g., Cement delivery or generator fuel refill"
                  value={expDescription}
                  onChange={(e) => setExpDescription(e.target.value)}
                  required
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="lg:col-span-3">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  Payment Method
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['cash', 'gcash', 'bank'] as PaymentMethod[]).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setExpMethod(method)}
                      aria-pressed={expMethod === method}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        expMethod === method
                          ? 'bg-white text-teal-800 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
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
                  htmlFor="exp-ref"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Reference No.
                </label>
                <input
                  id="exp-ref"
                  type="text"
                  placeholder="Optional"
                  value={expRef}
                  onChange={(e) => setExpRef(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="lg:col-span-2">
                <button
                  type="submit"
                  disabled={isSubmittingExp}
                  className="w-full h-10 px-4 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isSubmittingExp ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </div>
          </form>

          {/* Expense Filter & Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search expenses"
                  placeholder="Search description, category, or ref..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-9 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
                {(['all', 'cash', 'gcash', 'bank'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethodFilter(m)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      methodFilter === m
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m === 'all'
                      ? 'All Methods'
                      : m === 'cash'
                      ? 'Cash'
                      : m === 'gcash'
                      ? 'GCash'
                      : 'Bank'}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Branch</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Description</th>
                    <th className="py-2.5 px-4">Method</th>
                    <th className="py-2.5 px-4">Reference</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredExpenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {exp.expenseDate}
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {branchMap.get(exp.branchId) || `Branch #${exp.branchId}`}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {exp.category}
                      </td>
                      <td className="py-3 px-4 text-slate-900 font-medium">
                        {exp.description}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-800 font-medium">
                        {formatPaymentMethod(exp.paymentMethod)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {exp.referenceNo || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(exp.amount)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          aria-label={`Delete expense ${exp.description}`}
                          onClick={() => onDeleteExpense(exp.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredExpenses.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                        No expenses match the current branch or payment filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Inventory Entry Form */}
          <form
            onSubmit={handleInventorySubmit}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Add Inventory Stock Item
            </h2>

            {invError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
              >
                {invError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label
                  htmlFor="inv-branch"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Branch
                </label>
                <select
                  id="inv-branch"
                  value={effectiveInvBranchId}
                  onChange={(e) => setInvBranchId(Number(e.target.value))}
                  disabled={selectedBranchId !== 'all'}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="inv-sku"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  SKU Code
                </label>
                <input
                  id="inv-sku"
                  type="text"
                  placeholder="e.g., WH-CEM-041"
                  value={invSku}
                  onChange={(e) => setInvSku(e.target.value)}
                  required
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label
                  htmlFor="inv-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Item Name
                </label>
                <input
                  id="inv-name"
                  type="text"
                  placeholder="e.g., Galvanized Iron Sheet"
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  required
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label
                  htmlFor="inv-category"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Category
                </label>
                <input
                  id="inv-category"
                  type="text"
                  value={invCategory}
                  onChange={(e) => setInvCategory(e.target.value)}
                  required
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 items-end">
              <div>
                <label
                  htmlFor="inv-qty"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Initial Qty
                </label>
                <input
                  id="inv-qty"
                  type="number"
                  min="0"
                  value={invQty}
                  onChange={(e) => setInvQty(e.target.value)}
                  required
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label
                  htmlFor="inv-unit"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Unit
                </label>
                <input
                  id="inv-unit"
                  type="text"
                  placeholder="pcs / bags"
                  value={invUnit}
                  onChange={(e) => setInvUnit(e.target.value)}
                  required
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label
                  htmlFor="inv-reorder"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Reorder At
                </label>
                <input
                  id="inv-reorder"
                  type="number"
                  min="0"
                  value={invReorder}
                  onChange={(e) => setInvReorder(e.target.value)}
                  required
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label
                  htmlFor="inv-cost"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Unit Cost (PHP)
                </label>
                <input
                  id="inv-cost"
                  type="number"
                  step="0.01"
                  min="0"
                  value={invCost}
                  onChange={(e) => setInvCost(e.target.value)}
                  required
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmittingInv}
                className="col-span-2 sm:col-span-1 h-10 px-4 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
              >
                {isSubmittingInv ? 'Adding...' : 'Add Item'}
              </button>
            </div>
          </form>

          {/* Inventory Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <div className="relative max-w-sm">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search inventory"
                  placeholder="Search SKU, item name, or branch..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-9 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">SKU</th>
                    <th className="py-2.5 px-4">Item Name</th>
                    <th className="py-2.5 px-4">Branch</th>
                    <th className="py-2.5 px-4 text-right">Unit Cost</th>
                    <th className="py-2.5 px-4 text-right">Stock Level</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Adjust Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredInventory.map((item) => {
                    const isLow = item.quantity <= item.reorderLevel;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {item.sku}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {item.name}
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {branchMap.get(item.branchId) || `Branch #${item.branchId}`}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatCurrency(item.unitCost)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">
                          {isLow ? (
                            <span className="text-amber-700">
                              Low Stock (Min {item.reorderLevel})
                            </span>
                          ) : (
                            <span className="text-emerald-700">In Stock</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Decrease stock for ${item.name}`}
                              onClick={() =>
                                onAdjustInventory(item.id, Math.max(0, item.quantity - 1))
                              }
                              className="p-1.5 border border-slate-200 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Increase stock for ${item.name}`}
                              onClick={() => onAdjustInventory(item.id, item.quantity + 1)}
                              className="p-1.5 border border-slate-200 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredInventory.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                        No inventory items match your filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
