import { Fragment, useState, type FormEvent } from 'react';
import { Minus, Plus, Search, Trash2 } from 'lucide-react';
import {
  formatCurrency,
  formatPaymentMethod,
  validateExpenseInput,
  validateInventoryInput,
  type BranchRecord,
  type CategoryRecord,
  type ExpenseRecord,
  type InventoryItemRecord,
  type PaymentMethod,
} from '../utils/ledger';
import type { NavTab } from './OverviewView';

interface ExpensesInventoryViewProps {
  branches: BranchRecord[];
  categories: CategoryRecord[];
  selectedBranchId: number | 'all';
  expenses: ExpenseRecord[];
  inventory: InventoryItemRecord[];
  isAdmin: boolean;
  onNavigate: (tab: NavTab) => void;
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
  onUpdateExpense: (id: number, payload: {
    expenseDate: string; category: string; description: string; amount: number;
    paymentMethod: PaymentMethod; referenceNo: string;
  }) => Promise<void>;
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
  onUpdateInventoryItem: (id: number, payload: {
    sku: string; name: string; category: string; quantity: number; unit: string;
    reorderLevel: number; unitCost: number;
  }) => Promise<void>;
  onDeleteInventoryItem: (id: number) => Promise<void>;
}

export function ExpensesInventoryView({
  branches,
  categories,
  selectedBranchId,
  expenses,
  inventory,
  isAdmin,
  onNavigate,
  onAddExpense,
  onDeleteExpense,
  onUpdateExpense,
  onAddInventoryItem,
  onAdjustInventory,
  onUpdateInventoryItem,
  onDeleteInventoryItem,
}: ExpensesInventoryViewProps) {
  const [subTab, setSubTab] = useState<'expenses' | 'inventory'>('expenses');
  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');

  const expenseCategories = categories.filter((c) => c.scope === 'expense');
  const inventoryCategories = categories.filter((c) => c.scope === 'inventory');

  // Expense form state
  const [expBranchId, setExpBranchId] = useState<number>(0);
  const [expDate, setExpDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [expCategory, setExpCategory] = useState('');
  const [expDescription, setExpDescription] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('cash');
  const [expRef, setExpRef] = useState('');
  const [expError, setExpError] = useState<string | null>(null);
  const [isSubmittingExp, setIsSubmittingExp] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<number | null>(null);
  const [expenseDraft, setExpenseDraft] = useState<{
    expenseDate: string; category: string; description: string; amount: string;
    paymentMethod: PaymentMethod; referenceNo: string;
  } | null>(null);

  // Inventory form state (Admin only)
  const [invBranchId, setInvBranchId] = useState<number>(0);
  const [invSku, setInvSku] = useState('');
  const [invName, setInvName] = useState('');
  const [invCategory, setInvCategory] = useState('');
  const [invQty, setInvQty] = useState('0');
  const [invUnit, setInvUnit] = useState('pcs');
  const [invReorder, setInvReorder] = useState('5');
  const [invCost, setInvCost] = useState('0');
  const [invError, setInvError] = useState<string | null>(null);
  const [isSubmittingInv, setIsSubmittingInv] = useState(false);
  const [editingInventoryId, setEditingInventoryId] = useState<number | null>(null);
  const [inventoryDraft, setInventoryDraft] = useState<{
    sku: string; name: string; category: string; quantity: string; unit: string;
    reorderLevel: string; unitCost: string;
  } | null>(null);

  const branchMap = new Map(branches.map((b) => [b.id, b.name]));

  const effectiveExpBranchId =
    selectedBranchId !== 'all'
      ? selectedBranchId
      : branches.some((b) => b.id === expBranchId)
      ? expBranchId
      : branches[0]?.id || 0;

  const effectiveInvBranchId =
    selectedBranchId !== 'all'
      ? selectedBranchId
      : branches.some((b) => b.id === invBranchId)
      ? invBranchId
      : branches[0]?.id || 0;

  const effectiveExpCategory = expenseCategories.some((c) => c.name === expCategory)
    ? expCategory
    : expenseCategories[0]?.name || '';

  const effectiveInvCategory = inventoryCategories.some(
    (c) => c.name === invCategory
  )
    ? invCategory
    : inventoryCategories[0]?.name || '';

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

  const filteredInventory = inventory
    .filter((item) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (branchMap.get(item.branchId) || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const dateA = Date.parse(a.updatedAt || '');
      const dateB = Date.parse(b.updatedAt || '');
      const orderA = Number.isNaN(dateA) ? Number.POSITIVE_INFINITY : dateA;
      const orderB = Number.isNaN(dateB) ? Number.POSITIVE_INFINITY : dateB;
      return orderA - orderB || a.id - b.id;
    });

  async function handleExpenseSubmit(e: FormEvent) {
    e.preventDefault();
    setExpError(null);
    const amountNum = Number(expAmount);
    const err = validateExpenseInput({
      branchId: effectiveExpBranchId,
      expenseDate: expDate,
      category: effectiveExpCategory,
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
        category: effectiveExpCategory.trim(),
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
      category: effectiveInvCategory,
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
        category: effectiveInvCategory.trim(),
        quantity: qtyNum,
        unit: invUnit.trim() || 'pcs',
        reorderLevel: Number.isFinite(reorderNum) ? reorderNum : 5,
        unitCost: costNum,
      });
      setInvSku('');
      setInvName('');
      setInvQty('0');
      setInvCost('0');
    } catch (submitErr: any) {
      setInvError(submitErr?.message || 'Unable to add inventory item.');
    } finally {
      setIsSubmittingInv(false);
    }
  }

  async function saveExpenseEdit(e: FormEvent, id: number) {
    e.preventDefault();
    if (!expenseDraft) return;
    setExpError(null);
    const amount = Number(expenseDraft.amount);
    const err = validateExpenseInput({
      branchId: expenses.find((item) => item.id === id)?.branchId || 0,
      expenseDate: expenseDraft.expenseDate,
      category: expenseDraft.category,
      description: expenseDraft.description,
      amount,
      paymentMethod: expenseDraft.paymentMethod,
    });
    if (err) { setExpError(err); return; }
    setIsSubmittingExp(true);
    try {
      await onUpdateExpense(id, { ...expenseDraft, amount, category: expenseDraft.category.trim(), description: expenseDraft.description.trim(), referenceNo: expenseDraft.referenceNo.trim() });
      setEditingExpenseId(null);
      setExpenseDraft(null);
    } catch (submitErr: any) {
      setExpError(submitErr?.message || 'Unable to update expense.');
    } finally { setIsSubmittingExp(false); }
  }

  async function saveInventoryEdit(e: FormEvent, id: number) {
    e.preventDefault();
    if (!inventoryDraft) return;
    setInvError(null);
    const quantity = Number(inventoryDraft.quantity);
    const reorderLevel = Number(inventoryDraft.reorderLevel);
    const unitCost = Number(inventoryDraft.unitCost);
    const err = validateInventoryInput({
      branchId: inventory.find((item) => item.id === id)?.branchId || 0,
      sku: inventoryDraft.sku,
      name: inventoryDraft.name,
      category: inventoryDraft.category,
      quantity,
      unitCost,
    });
    if (err || !Number.isInteger(reorderLevel) || reorderLevel < 0) { setInvError(err || 'Reorder level must be a non-negative whole number.'); return; }
    setIsSubmittingInv(true);
    try {
      await onUpdateInventoryItem(id, { ...inventoryDraft, quantity, reorderLevel, unitCost, sku: inventoryDraft.sku.trim(), name: inventoryDraft.name.trim(), category: inventoryDraft.category.trim(), unit: inventoryDraft.unit.trim() || 'pcs' });
      setEditingInventoryId(null);
      setInventoryDraft(null);
    } catch (submitErr: any) {
      setInvError(submitErr?.message || 'Unable to update inventory item.');
    } finally { setIsSubmittingInv(false); }
  }

  const canSubmitExpense =
    branches.length > 0 && expenseCategories.length > 0 && !isSubmittingExp;
  const canSubmitInventory =
    branches.length > 0 && inventoryCategories.length > 0 && !isSubmittingInv;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950">
            Expenses &amp; Inventory Stock
          </h1>
          <p className="text-sm text-zinc-600 mt-0.5">
            Record dated operational expenses and monitor branch stock levels.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Expenses and Inventory sections"
          className="inline-flex items-center gap-1 p-1 bg-zinc-100 border border-zinc-200 rounded-md self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'expenses'}
            onClick={() => setSubTab('expenses')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'expenses'
                ? 'bg-white text-zinc-950 shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Expenses ({expenses.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'inventory'}
            onClick={() => setSubTab('inventory')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'inventory'
                ? 'bg-white text-zinc-950 shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Inventory ({inventory.length})
          </button>
        </div>
      </div>

      {subTab === 'expenses' ? (
        <div className="space-y-6">
          {/* Expense Entry Form */}
          <form
            onSubmit={handleExpenseSubmit}
            className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4"
          >
            <h2 className="text-sm font-semibold text-zinc-950">
              Record New Expense
            </h2>

            {(branches.length === 0 || expenseCategories.length === 0) && (
              <div className="p-3 rounded-md bg-zinc-50 border border-zinc-200 text-xs text-zinc-700 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {branches.length === 0
                    ? 'A branch must be created before recording expenses.'
                    : 'At least one expense category must be configured before recording expenses.'}
                </span>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(branches.length === 0 ? 'branches' : 'admin')
                    }
                    className="font-semibold text-zinc-950 underline cursor-pointer"
                  >
                    {branches.length === 0 ? 'Add Branch' : 'Configure Categories'}
                  </button>
                )}
              </div>
            )}

            {expError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {expError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label
                  htmlFor="exp-branch"
                  className="block text-xs font-medium text-zinc-700 mb-1"
                >
                  Branch
                </label>
                <select
                  id="exp-branch"
                  value={effectiveExpBranchId}
                  onChange={(e) => setExpBranchId(Number(e.target.value))}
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
                  htmlFor="exp-date"
                  className="block text-xs font-medium text-zinc-700 mb-1"
                >
                  Expense Date
                </label>
                <input
                  id="exp-date"
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
              </div>

              <div>
                <label
                  htmlFor="exp-category"
                  className="block text-xs font-medium text-zinc-700 mb-1"
                >
                  Category
                </label>
                <select
                  id="exp-category"
                  value={effectiveExpCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  disabled={expenseCategories.length === 0}
                  className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                >
                  {expenseCategories.length === 0 ? (
                    <option value="">No expense categories</option>
                  ) : (
                    expenseCategories.map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="exp-amount"
                  className="block text-xs font-medium text-zinc-700 mb-1"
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
                  className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-5">
                <label
                  htmlFor="exp-description"
                  className="block text-xs font-medium text-zinc-700 mb-1"
                >
                  Description
                </label>
                <input
                  id="exp-description"
                  type="text"
                  placeholder="Expense description"
                  value={expDescription}
                  onChange={(e) => setExpDescription(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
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
                      onClick={() => setExpMethod(method)}
                      aria-pressed={expMethod === method}
                      className={`py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                        expMethod === method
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
                  htmlFor="exp-ref"
                  className="block text-xs font-medium text-zinc-700 mb-1"
                >
                  Reference No.
                </label>
                <input
                  id="exp-ref"
                  type="text"
                  placeholder="Optional"
                  value={expRef}
                  onChange={(e) => setExpRef(e.target.value)}
                  className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
              </div>

              <div className="lg:col-span-2">
                <button
                  type="submit"
                  disabled={!canSubmitExpense}
                  className="w-full h-9 px-4 text-xs font-semibold text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isSubmittingExp ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </div>
          </form>

          {/* Expense Filter & Table */}
          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search
                  className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search expenses"
                  placeholder="Search description, category, or ref..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-9 pl-9 pr-3 text-sm bg-zinc-50 border border-zinc-200 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 border border-zinc-200 rounded-md self-start">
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
                      ? 'All'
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
                  <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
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
                <tbody className="divide-y divide-zinc-200 text-sm">
                {filteredExpenses.map((exp) => (
                  <Fragment key={exp.id}>
                    <tr key={exp.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-zinc-600 whitespace-nowrap">
                        {exp.expenseDate}
                      </td>
                      <td className="py-3 px-4 text-zinc-700 whitespace-nowrap">
                        {branchMap.get(exp.branchId) || `Branch #${exp.branchId}`}
                      </td>
                      <td className="py-3 px-4 text-zinc-600 whitespace-nowrap">
                        {exp.category}
                      </td>
                      <td className="py-3 px-4 text-zinc-950 font-medium">
                        {exp.description}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-zinc-800 font-medium">
                        {formatPaymentMethod(exp.paymentMethod)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-zinc-500 whitespace-nowrap">
                        {exp.referenceNo || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-zinc-950 whitespace-nowrap">
                        {formatCurrency(exp.amount)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button type="button" onClick={() => {
                          setEditingExpenseId(exp.id);
                          setExpenseDraft({ expenseDate: exp.expenseDate, category: exp.category, description: exp.description, amount: String(exp.amount), paymentMethod: exp.paymentMethod, referenceNo: exp.referenceNo });
                        }} className="px-2 py-1 text-xs font-medium border border-zinc-300 rounded hover:bg-zinc-100 cursor-pointer">Edit</button>
                        {isAdmin && <button
                          type="button"
                          aria-label={`Delete expense ${exp.description}`}
                          onClick={() => onDeleteExpense(exp.id)}
                          className="p-1.5 text-zinc-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>}
                      </td>
                    </tr>
                    {editingExpenseId === exp.id && expenseDraft && (
                      <tr key={`${exp.id}-edit`} className="bg-zinc-50">
                        <td colSpan={8} className="p-4">
                          <form onSubmit={(e) => saveExpenseEdit(e, exp.id)} className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-3 items-end">
                            <label className="text-xs text-zinc-600">Date<input type="date" value={expenseDraft.expenseDate} onChange={(e) => setExpenseDraft({ ...expenseDraft, expenseDate: e.target.value })} className="mt-1 w-full h-9 px-2 border border-zinc-300 rounded bg-white text-sm" /></label>
                            <label className="text-xs text-zinc-600">Category<input value={expenseDraft.category} onChange={(e) => setExpenseDraft({ ...expenseDraft, category: e.target.value })} className="mt-1 w-full h-9 px-2 border border-zinc-300 rounded bg-white text-sm" /></label>
                            <label className="text-xs text-zinc-600 xl:col-span-2">Description<input value={expenseDraft.description} onChange={(e) => setExpenseDraft({ ...expenseDraft, description: e.target.value })} className="mt-1 w-full h-9 px-2 border border-zinc-300 rounded bg-white text-sm" /></label>
                            <label className="text-xs text-zinc-600">Amount<input type="number" min="0.01" step="0.01" value={expenseDraft.amount} onChange={(e) => setExpenseDraft({ ...expenseDraft, amount: e.target.value })} className="mt-1 w-full h-9 px-2 border border-zinc-300 rounded bg-white text-sm" /></label>
                            <label className="text-xs text-zinc-600">Method<select value={expenseDraft.paymentMethod} onChange={(e) => setExpenseDraft({ ...expenseDraft, paymentMethod: e.target.value as PaymentMethod })} className="mt-1 w-full h-9 px-2 border border-zinc-300 rounded bg-white text-sm"><option value="cash">Cash</option><option value="gcash">GCash</option><option value="bank">Bank</option></select></label>
                            <label className="text-xs text-zinc-600">Reference<input value={expenseDraft.referenceNo} onChange={(e) => setExpenseDraft({ ...expenseDraft, referenceNo: e.target.value })} className="mt-1 w-full h-9 px-2 border border-zinc-300 rounded bg-white text-sm" /></label>
                            <div className="flex gap-2"><button type="submit" disabled={isSubmittingExp} className="h-9 px-3 text-xs font-semibold text-white bg-zinc-900 rounded disabled:opacity-50">{isSubmittingExp ? 'Saving…' : 'Save changes'}</button><button type="button" onClick={() => { setEditingExpenseId(null); setExpenseDraft(null); }} className="h-9 px-3 text-xs border border-zinc-300 rounded">Cancel</button></div>
                          </form>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                  ))}
                  {filteredExpenses.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-sm text-zinc-500">
                        No expense entries recorded yet.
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
          {/* Admin-only Inventory Creation Form */}
          {isAdmin ? (
            <form
              onSubmit={handleInventorySubmit}
              className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4"
            >
              <h2 className="text-sm font-semibold text-zinc-950">
                Add Inventory Item (Admin)
              </h2>

              {(branches.length === 0 || inventoryCategories.length === 0) && (
                <div className="p-3 rounded-md bg-zinc-50 border border-zinc-200 text-xs text-zinc-700 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {branches.length === 0
                      ? 'Create a branch first before adding inventory items.'
                      : 'Add at least one Inventory category in Admin Console first.'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(branches.length === 0 ? 'branches' : 'admin')
                    }
                    className="font-semibold text-zinc-950 underline cursor-pointer"
                  >
                    {branches.length === 0 ? 'Add Branch' : 'Add Category'}
                  </button>
                </div>
              )}

              {invError && (
                <div
                  role="alert"
                  className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  {invError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label
                    htmlFor="inv-branch"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    Branch
                  </label>
                  <select
                    id="inv-branch"
                    value={effectiveInvBranchId}
                    onChange={(e) => setInvBranchId(Number(e.target.value))}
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
                    htmlFor="inv-sku"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    SKU Code
                  </label>
                  <input
                    id="inv-sku"
                    type="text"
                    placeholder="SKU code"
                    value={invSku}
                    onChange={(e) => setInvSku(e.target.value)}
                    required
                    className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inv-name"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    Item Name
                  </label>
                  <input
                    id="inv-name"
                    type="text"
                    placeholder="Item name"
                    value={invName}
                    onChange={(e) => setInvName(e.target.value)}
                    required
                    className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inv-category"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="inv-category"
                    value={effectiveInvCategory}
                    onChange={(e) => setInvCategory(e.target.value)}
                    disabled={inventoryCategories.length === 0}
                    className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  >
                    {inventoryCategories.length === 0 ? (
                      <option value="">No inventory categories</option>
                    ) : (
                      inventoryCategories.map((cat) => (
                        <option key={cat.id} value={cat.name}>
                          {cat.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 items-end">
                <div>
                  <label
                    htmlFor="inv-qty"
                    className="block text-xs font-medium text-zinc-700 mb-1"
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
                    className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inv-unit"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    Unit
                  </label>
                  <input
                    id="inv-unit"
                    type="text"
                    placeholder="pcs"
                    value={invUnit}
                    onChange={(e) => setInvUnit(e.target.value)}
                    required
                    className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inv-reorder"
                    className="block text-xs font-medium text-zinc-700 mb-1"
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
                    className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inv-cost"
                    className="block text-xs font-medium text-zinc-700 mb-1"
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
                    className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!canSubmitInventory}
                  className="col-span-2 sm:col-span-1 h-9 px-4 text-xs font-semibold text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isSubmittingInv ? 'Adding...' : 'Add Item'}
                </button>
              </div>
            </form>
          ) : (
            <div className="bg-white border border-zinc-200 rounded-lg px-5 py-3 text-xs text-zinc-600">
              New inventory SKUs are added by an administrator. You can search stock and adjust quantities below.
            </div>
          )}

          {/* Inventory Table */}
          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-zinc-200">
              <div className="relative max-w-sm">
                <Search
                  className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search inventory"
                  placeholder="Search SKU, item name, or branch..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-9 pl-9 pr-3 text-sm bg-zinc-50 border border-zinc-200 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                    <th className="py-2.5 px-4">SKU</th>
                    <th className="py-2.5 px-4">Item Name</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Branch</th>
                    <th className="py-2.5 px-4">Last Updated</th>
                    <th className="py-2.5 px-4 text-right">Unit Cost</th>
                    <th className="py-2.5 px-4 text-right">Stock</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-sm">
                  {filteredInventory.map((item) => {
                    const isLow = item.quantity <= item.reorderLevel;
                    const updatedAt = item.updatedAt ? Date.parse(item.updatedAt) : NaN;
                    const updatedAtLabel = Number.isNaN(updatedAt)
                      ? '—'
                      : new Date(updatedAt).toLocaleDateString();
                    return (
                      <Fragment key={item.id}>
                      <tr className="hover:bg-zinc-50/70 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs text-zinc-600 whitespace-nowrap">
                          {item.sku}
                        </td>
                        <td className="py-3 px-4 font-medium text-zinc-950">
                          {item.name}
                        </td>
                        <td className="py-3 px-4 text-xs text-zinc-600 whitespace-nowrap">
                          {item.category}
                        </td>
                        <td className="py-3 px-4 text-zinc-700 whitespace-nowrap">
                          {branchMap.get(item.branchId) || `Branch #${item.branchId}`}
                        </td>
                        <td className="py-3 px-4 text-zinc-600 whitespace-nowrap">
                          {updatedAtLabel}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-700 whitespace-nowrap">
                          {formatCurrency(item.unitCost)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-zinc-950 whitespace-nowrap">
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
                              aria-label={`Edit ${item.name}`}
                              onClick={() => {
                                setEditingInventoryId(item.id);
                                setInventoryDraft({ sku: item.sku, name: item.name, category: item.category, quantity: String(item.quantity), unit: item.unit, reorderLevel: String(item.reorderLevel), unitCost: String(item.unitCost) });
                              }}
                              className="px-2 py-1 text-xs font-medium border border-zinc-300 rounded hover:bg-zinc-100 cursor-pointer"
                            >Edit</button>
                            <button
                              type="button"
                              aria-label={`Decrease stock for ${item.name}`}
                              onClick={() =>
                                onAdjustInventory(item.id, Math.max(0, item.quantity - 1))
                              }
                              className="p-1.5 border border-zinc-200 rounded hover:bg-zinc-100 text-zinc-700 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Increase stock for ${item.name}`}
                              onClick={() => onAdjustInventory(item.id, item.quantity + 1)}
                              className="p-1.5 border border-zinc-200 rounded hover:bg-zinc-100 text-zinc-700 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                aria-label={`Delete item ${item.name}`}
                                onClick={() => onDeleteInventoryItem(item.id)}
                                className="p-1.5 text-zinc-400 hover:text-red-600 rounded ml-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {editingInventoryId === item.id && inventoryDraft && (
                        <tr className="bg-zinc-50">
                          <td colSpan={9} className="p-4">
                            <form onSubmit={(e) => saveInventoryEdit(e, item.id)} className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3 items-end">
                              <label className="text-xs text-zinc-600">SKU<input value={inventoryDraft.sku} onChange={(e) => setInventoryDraft({ ...inventoryDraft, sku: e.target.value })} className="mt-1 w-full h-9 px-2 border border-zinc-300 rounded bg-white text-sm" /></label>
                              <label className="text-xs text-zinc-600">Item name<input value={inventoryDraft.name} onChange={(e) => setInventoryDraft({ ...inventoryDraft, name: e.target.value })} className="mt-1 w-full h-9 px-2 border border-zinc-300 rounded bg-white text-sm" /></label>
                              <label className="text-xs text-zinc-600">Category<input value={inventoryDraft.category} onChange={(e) => setInventoryDraft({ ...inventoryDraft, category: e.target.value })} className="mt-1 w-full h-9 px-2 border border-zinc-300 rounded bg-white text-sm" /></label>
                              <label className="text-xs text-zinc-600">Quantity<input type="number" min="0" step="1" value={inventoryDraft.quantity} onChange={(e) => setInventoryDraft({ ...inventoryDraft, quantity: e.target.value })} className="mt-1 w-full h-9 px-2 border border-zinc-300 rounded bg-white text-sm" /></label>
                              <label className="text-xs text-zinc-600">Unit<input value={inventoryDraft.unit} onChange={(e) => setInventoryDraft({ ...inventoryDraft, unit: e.target.value })} className="mt-1 w-full h-9 px-2 border border-zinc-300 rounded bg-white text-sm" /></label>
                              <label className="text-xs text-zinc-600">Reorder level<input type="number" min="0" step="1" value={inventoryDraft.reorderLevel} onChange={(e) => setInventoryDraft({ ...inventoryDraft, reorderLevel: e.target.value })} className="mt-1 w-full h-9 px-2 border border-zinc-300 rounded bg-white text-sm" /></label>
                              <label className="text-xs text-zinc-600">Unit cost<input type="number" min="0" step="0.01" value={inventoryDraft.unitCost} onChange={(e) => setInventoryDraft({ ...inventoryDraft, unitCost: e.target.value })} className="mt-1 w-full h-9 px-2 border border-zinc-300 rounded bg-white text-sm" /></label>
                              <div className="col-span-2 sm:col-span-4 xl:col-span-7 flex gap-2">
                                {invError && <span role="alert" className="self-center text-xs text-red-700">{invError}</span>}
                                <button type="submit" disabled={isSubmittingInv} className="h-9 px-3 text-xs font-semibold text-white bg-zinc-900 rounded disabled:opacity-50">{isSubmittingInv ? 'Saving…' : 'Save changes'}</button>
                                <button type="button" onClick={() => { setEditingInventoryId(null); setInventoryDraft(null); setInvError(null); }} className="h-9 px-3 text-xs border border-zinc-300 rounded">Cancel</button>
                              </div>
                            </form>
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    );
                  })}
                  {filteredInventory.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-sm text-zinc-500">
                        No inventory items added yet.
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
