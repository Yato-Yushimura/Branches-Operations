export type BranchType = 'warehouse' | 'retail_store' | 'project_site';
export type CategoryScope = 'expense' | 'inventory' | 'equipment';
export type PaymentMethod = 'cash' | 'gcash' | 'bank';
export type WorkerPaymentStatus = 'paid' | 'pending';
export type EquipmentStatus =
  | 'operational'
  | 'deployed'
  | 'maintenance'
  | 'out_of_service';
export type UserRole = 'admin' | 'staff';

export interface UserAccountRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  assignedBranchId: number | null;
  isActive: boolean;
  createdByEmail: string;
  createdAt: string;
}

export interface CategoryRecord {
  id: number;
  name: string;
  scope: CategoryScope;
  createdByEmail: string;
  createdAt?: string;
}

export interface McpTokenRecord {
  id: number;
  label: string;
  tokenPrefix: string;
  permissions: 'read' | 'read_write';
  createdByEmail: string;
  isRevoked: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface BranchRecord {
  id: number;
  name: string;
  type: BranchType;
  location: string;
  managerName: string;
  isActive: boolean;
  createdAt?: string;
}

export interface InventoryItemRecord {
  id: number;
  branchId: number;
  sku: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  reorderLevel: number;
  unitCost: number;
  updatedAt?: string;
}

export interface ExpenseRecord {
  id: number;
  branchId: number;
  expenseDate: string;
  category: string;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNo: string;
  createdByEmail: string;
  createdAt?: string;
}

export interface WorkerPaymentRecord {
  id: number;
  branchId: number;
  workerName: string;
  workerRole: string;
  paymentDate: string;
  periodLabel: string;
  amount: number;
  paymentMethod: PaymentMethod;
  status: WorkerPaymentStatus;
  notes: string;
  createdAt?: string;
}

export interface EquipmentRecord {
  id: number;
  branchId: number;
  assetCode: string;
  name: string;
  category: string;
  status: EquipmentStatus;
  assignedTo: string;
  lastCheckedDate: string;
  notes: string;
  updatedAt?: string;
}

export interface ActivityLogRecord {
  id: number;
  branchId: number | null;
  entityType: string;
  action: string;
  summary: string;
  actorEmail: string;
  createdAt: string;
}

export interface PaymentChannelSummary {
  cash: number;
  gcash: number;
  bank: number;
  total: number;
}

export interface BranchReportRow {
  branchId: number;
  branchName: string;
  branchType: BranchType;
  expensesTotal: number;
  payrollTotal: number;
  inventoryValue: number;
  lowStockCount: number;
  equipmentCount: number;
  operationalEquipmentCount: number;
}

export interface AutomatedReportSummary {
  generatedAt: string;
  engine: string;
  totalExpenses: number;
  totalPayrollPaid: number;
  totalPayrollPending: number;
  totalCombinedOutflow: number;
  totalInventoryValue: number;
  lowStockItemsCount: number;
  equipmentReadinessPct: number;
  equipmentByStatus: Record<EquipmentStatus, number>;
  expensesByMethod: PaymentChannelSummary;
  payrollByMethod: PaymentChannelSummary;
  combinedByMethod: PaymentChannelSummary;
  branchBreakdown: BranchReportRow[];
  alerts: string[];
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatBranchType(type: BranchType): string {
  switch (type) {
    case 'warehouse':
      return 'Warehouse';
    case 'retail_store':
      return 'Retail Store';
    case 'project_site':
      return 'Remote Project Site';
  }
}

export function formatCategoryScope(scope: CategoryScope): string {
  switch (scope) {
    case 'expense':
      return 'Expense Category';
    case 'inventory':
      return 'Inventory Category';
    case 'equipment':
      return 'Equipment Category';
  }
}

export function formatPaymentMethod(method: PaymentMethod): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'gcash':
      return 'GCash';
    case 'bank':
      return 'Bank Transfer';
  }
}

export function formatEquipmentStatus(status: EquipmentStatus): string {
  switch (status) {
    case 'operational':
      return 'Operational';
    case 'deployed':
      return 'Deployed';
    case 'maintenance':
      return 'Maintenance';
    case 'out_of_service':
      return 'Out of Service';
  }
}

export function isValidIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

export function validateCategoryInput(input: {
  name?: string;
  scope?: string;
}): string | null {
  if (!input.name || input.name.trim().length < 2) {
    return 'Category name must be at least 2 characters.';
  }
  if (!['expense', 'inventory', 'equipment'].includes(input.scope || '')) {
    return 'Category scope must be Expense, Inventory, or Equipment.';
  }
  return null;
}

export function validateExpenseInput(input: {
  branchId?: number;
  expenseDate?: string;
  category?: string;
  description?: string;
  amount?: number;
  paymentMethod?: string;
}): string | null {
  if (!input.branchId || input.branchId <= 0) {
    return 'Please select a branch.';
  }
  if (!input.expenseDate || !isValidIsoDate(input.expenseDate)) {
    return 'Please provide a valid expense date (YYYY-MM-DD).';
  }
  if (!input.category || input.category.trim().length < 2) {
    return 'Please select or enter an expense category.';
  }
  if (!input.description || input.description.trim().length < 2) {
    return 'Please enter a short description.';
  }
  if (typeof input.amount !== 'number' || !Number.isFinite(input.amount) || input.amount <= 0) {
    return 'Amount must be greater than zero.';
  }
  if (!['cash', 'gcash', 'bank'].includes(input.paymentMethod || '')) {
    return 'Payment method must be Cash, GCash, or Bank.';
  }
  return null;
}

export function validateWorkerPaymentInput(input: {
  branchId?: number;
  workerName?: string;
  workerRole?: string;
  paymentDate?: string;
  amount?: number;
  paymentMethod?: string;
}): string | null {
  if (!input.branchId || input.branchId <= 0) {
    return 'Please select a branch.';
  }
  if (!input.workerName || input.workerName.trim().length < 2) {
    return 'Worker name is required.';
  }
  if (!input.workerRole || input.workerRole.trim().length < 2) {
    return 'Worker role is required.';
  }
  if (!input.paymentDate || !isValidIsoDate(input.paymentDate)) {
    return 'Please provide a valid payment date (YYYY-MM-DD).';
  }
  if (typeof input.amount !== 'number' || !Number.isFinite(input.amount) || input.amount <= 0) {
    return 'Payment amount must be greater than zero.';
  }
  if (!['cash', 'gcash', 'bank'].includes(input.paymentMethod || '')) {
    return 'Payment method must be Cash, GCash, or Bank.';
  }
  return null;
}

export function validateInventoryInput(input: {
  branchId?: number;
  sku?: string;
  name?: string;
  category?: string;
  quantity?: number;
  unitCost?: number;
}): string | null {
  if (!input.branchId || input.branchId <= 0) {
    return 'Please select a branch.';
  }
  if (!input.sku || input.sku.trim().length < 2) {
    return 'SKU code is required.';
  }
  if (!input.name || input.name.trim().length < 2) {
    return 'Item name is required.';
  }
  if (!input.category || input.category.trim().length < 2) {
    return 'Category is required.';
  }
  if (typeof input.quantity !== 'number' || !Number.isFinite(input.quantity) || input.quantity < 0) {
    return 'Quantity cannot be negative.';
  }
  if (typeof input.unitCost !== 'number' || !Number.isFinite(input.unitCost) || input.unitCost < 0) {
    return 'Unit cost cannot be negative.';
  }
  return null;
}

export function validateEquipmentInput(input: {
  branchId?: number;
  assetCode?: string;
  name?: string;
  category?: string;
  status?: string;
  lastCheckedDate?: string;
}): string | null {
  if (!input.branchId || input.branchId <= 0) {
    return 'Please select a branch.';
  }
  if (!input.assetCode || input.assetCode.trim().length < 2) {
    return 'Asset code is required.';
  }
  if (!input.name || input.name.trim().length < 2) {
    return 'Equipment name is required.';
  }
  if (!input.category || input.category.trim().length < 2) {
    return 'Equipment category is required.';
  }
  if (
    !['operational', 'deployed', 'maintenance', 'out_of_service'].includes(
      input.status || ''
    )
  ) {
    return 'Invalid equipment status.';
  }
  if (!input.lastCheckedDate || !isValidIsoDate(input.lastCheckedDate)) {
    return 'Please provide a valid inspection date (YYYY-MM-DD).';
  }
  return null;
}

export function validateBranchInput(input: {
  name?: string;
  type?: string;
  location?: string;
}): string | null {
  if (!input.name || input.name.trim().length < 2) {
    return 'Branch name is required.';
  }
  if (!['warehouse', 'retail_store', 'project_site'].includes(input.type || '')) {
    return 'Branch type must be Warehouse, Retail Store, or Remote Project Site.';
  }
  if (!input.location || input.location.trim().length < 2) {
    return 'Branch location is required.';
  }
  return null;
}

function emptyMethodSummary(): PaymentChannelSummary {
  return { cash: 0, gcash: 0, bank: 0, total: 0 };
}

export function computeAutomatedReport(params: {
  branches: BranchRecord[];
  inventory: InventoryItemRecord[];
  expenses: ExpenseRecord[];
  workerPayments: WorkerPaymentRecord[];
  equipment: EquipmentRecord[];
  engineLabel?: string;
}): AutomatedReportSummary {
  const expensesByMethod = emptyMethodSummary();
  const payrollByMethod = emptyMethodSummary();
  const combinedByMethod = emptyMethodSummary();

  let totalExpenses = 0;
  for (const exp of params.expenses) {
    const amt = Number(exp.amount) || 0;
    totalExpenses += amt;
    if (exp.paymentMethod === 'cash') expensesByMethod.cash += amt;
    if (exp.paymentMethod === 'gcash') expensesByMethod.gcash += amt;
    if (exp.paymentMethod === 'bank') expensesByMethod.bank += amt;
  }
  expensesByMethod.total = totalExpenses;

  let totalPayrollPaid = 0;
  let totalPayrollPending = 0;
  for (const pay of params.workerPayments) {
    const amt = Number(pay.amount) || 0;
    if (pay.status === 'paid') {
      totalPayrollPaid += amt;
      if (pay.paymentMethod === 'cash') payrollByMethod.cash += amt;
      if (pay.paymentMethod === 'gcash') payrollByMethod.gcash += amt;
      if (pay.paymentMethod === 'bank') payrollByMethod.bank += amt;
    } else {
      totalPayrollPending += amt;
    }
  }
  payrollByMethod.total = totalPayrollPaid;

  combinedByMethod.cash = expensesByMethod.cash + payrollByMethod.cash;
  combinedByMethod.gcash = expensesByMethod.gcash + payrollByMethod.gcash;
  combinedByMethod.bank = expensesByMethod.bank + payrollByMethod.bank;
  combinedByMethod.total = combinedByMethod.cash + combinedByMethod.gcash + combinedByMethod.bank;

  let totalInventoryValue = 0;
  let lowStockItemsCount = 0;
  for (const item of params.inventory) {
    totalInventoryValue += (Number(item.quantity) || 0) * (Number(item.unitCost) || 0);
    if (item.quantity <= item.reorderLevel) {
      lowStockItemsCount += 1;
    }
  }

  const equipmentByStatus: Record<EquipmentStatus, number> = {
    operational: 0,
    deployed: 0,
    maintenance: 0,
    out_of_service: 0,
  };
  for (const eq of params.equipment) {
    equipmentByStatus[eq.status] = (equipmentByStatus[eq.status] || 0) + 1;
  }

  const totalEq = params.equipment.length;
  const readyEq = equipmentByStatus.operational + equipmentByStatus.deployed;
  const equipmentReadinessPct = totalEq > 0 ? Math.round((readyEq / totalEq) * 100) : 100;

  const branchBreakdown: BranchReportRow[] = params.branches.map((branch) => {
    const branchExpenses = params.expenses
      .filter((e) => e.branchId === branch.id)
      .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
    const branchPayroll = params.workerPayments
      .filter((p) => p.branchId === branch.id && p.status === 'paid')
      .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
    const branchInv = params.inventory.filter((i) => i.branchId === branch.id);
    const inventoryValue = branchInv.reduce(
      (acc, i) => acc + (Number(i.quantity) || 0) * (Number(i.unitCost) || 0),
      0
    );
    const lowStockCount = branchInv.filter((i) => i.quantity <= i.reorderLevel).length;
    const branchEq = params.equipment.filter((eq) => eq.branchId === branch.id);
    const operationalEquipmentCount = branchEq.filter(
      (eq) => eq.status === 'operational' || eq.status === 'deployed'
    ).length;

    return {
      branchId: branch.id,
      branchName: branch.name,
      branchType: branch.type,
      expensesTotal: branchExpenses,
      payrollTotal: branchPayroll,
      inventoryValue,
      lowStockCount,
      equipmentCount: branchEq.length,
      operationalEquipmentCount,
    };
  });

  const alerts: string[] = [];
  if (lowStockItemsCount > 0) {
    alerts.push(
      `${lowStockItemsCount} inventory item${lowStockItemsCount === 1 ? '' : 's'} at or below reorder threshold.`
    );
  }
  if (equipmentByStatus.maintenance > 0 || equipmentByStatus.out_of_service > 0) {
    const offline = equipmentByStatus.maintenance + equipmentByStatus.out_of_service;
    alerts.push(
      `${offline} equipment unit${offline === 1 ? '' : 's'} currently in maintenance or out of service.`
    );
  }
  if (totalPayrollPending > 0) {
    alerts.push(
      `${formatCurrency(totalPayrollPending)} in pending worker payments awaiting disbursement.`
    );
  }

  return {
    generatedAt: new Date().toISOString(),
    engine: params.engineLabel || 'Operations Ledger Engine',
    totalExpenses,
    totalPayrollPaid,
    totalPayrollPending,
    totalCombinedOutflow: combinedByMethod.total,
    totalInventoryValue,
    lowStockItemsCount,
    equipmentReadinessPct,
    equipmentByStatus,
    expensesByMethod,
    payrollByMethod,
    combinedByMethod,
    branchBreakdown,
    alerts,
  };
}

export function buildLedgerCsv(params: {
  branches: BranchRecord[];
  expenses: ExpenseRecord[];
  workerPayments: WorkerPaymentRecord[];
}): string {
  const branchMap = new Map(params.branches.map((b) => [b.id, b.name]));
  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows: string[] = [
    [
      'Record Type',
      'Date',
      'Branch',
      'Category / Role',
      'Description / Worker',
      'Payment Method',
      'Status',
      'Amount (PHP)',
      'Reference / Notes',
    ].join(','),
  ];

  for (const exp of params.expenses) {
    rows.push(
      [
        'Expense',
        exp.expenseDate,
        branchMap.get(exp.branchId) || `Branch #${exp.branchId}`,
        exp.category,
        exp.description,
        formatPaymentMethod(exp.paymentMethod),
        'Recorded',
        exp.amount.toFixed(2),
        exp.referenceNo,
      ]
        .map(escapeCsv)
        .join(',')
    );
  }

  for (const pay of params.workerPayments) {
    rows.push(
      [
        'Worker Payment',
        pay.paymentDate,
        branchMap.get(pay.branchId) || `Branch #${pay.branchId}`,
        pay.workerRole,
        `${pay.workerName} (${pay.periodLabel})`,
        formatPaymentMethod(pay.paymentMethod),
        pay.status === 'paid' ? 'Paid' : 'Pending',
        pay.amount.toFixed(2),
        pay.notes,
      ]
        .map(escapeCsv)
        .join(',')
    );
  }

  return rows.join('\n');
}
