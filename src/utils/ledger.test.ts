import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLedgerCsv,
  computeAutomatedReport,
  validateBranchInput,
  validateCategoryInput,
  validateEquipmentInput,
  validateExpenseInput,
  validateWorkerPaymentInput,
  type BranchRecord,
  type EquipmentRecord,
  type ExpenseRecord,
  type InventoryItemRecord,
  type WorkerPaymentRecord,
} from './ledger';

const TEST_BRANCHES: BranchRecord[] = [
  {
    id: 1,
    name: 'North Warehouse',
    type: 'warehouse',
    location: 'Quezon City',
    managerName: 'Lead One',
    isActive: true,
  },
  {
    id: 2,
    name: 'South Retail',
    type: 'retail_store',
    location: 'Makati',
    managerName: 'Lead Two',
    isActive: true,
  },
];

const TEST_INVENTORY: InventoryItemRecord[] = [
  {
    id: 1,
    branchId: 1,
    sku: 'MAT-001',
    name: 'Portland Cement',
    category: 'Materials',
    quantity: 4,
    unit: 'bags',
    reorderLevel: 10,
    unitCost: 250,
  },
  {
    id: 2,
    branchId: 2,
    sku: 'MAT-002',
    name: 'Steel Rebar',
    category: 'Materials',
    quantity: 30,
    unit: 'pcs',
    reorderLevel: 10,
    unitCost: 150,
  },
];

const TEST_EXPENSES: ExpenseRecord[] = [
  {
    id: 1,
    branchId: 1,
    expenseDate: '2026-12-08',
    category: 'Materials',
    description: 'Cement batch',
    amount: 10000,
    paymentMethod: 'cash',
    referenceNo: 'REF-1',
    createdByEmail: 'admin@test.local',
  },
  {
    id: 2,
    branchId: 1,
    expenseDate: '2026-12-08',
    category: 'Freight',
    description: 'Hauling fee',
    amount: 5500,
    paymentMethod: 'gcash',
    referenceNo: 'GC-2',
    createdByEmail: 'admin@test.local',
  },
  {
    id: 3,
    branchId: 2,
    expenseDate: '2026-12-08',
    category: 'Utilities',
    description: 'Electric bill',
    amount: 4500,
    paymentMethod: 'bank',
    referenceNo: 'BNK-3',
    createdByEmail: 'admin@test.local',
  },
];

const TEST_PAYROLL: WorkerPaymentRecord[] = [
  {
    id: 1,
    branchId: 1,
    workerName: 'Crew A',
    workerRole: 'Driver',
    paymentDate: '2026-12-08',
    periodLabel: 'Daily',
    amount: 1200,
    paymentMethod: 'gcash',
    status: 'paid',
    notes: '',
  },
  {
    id: 2,
    branchId: 2,
    workerName: 'Crew B',
    workerRole: 'Cashier',
    paymentDate: '2026-12-08',
    periodLabel: 'Daily',
    amount: 900,
    paymentMethod: 'cash',
    status: 'pending',
    notes: '',
  },
];

const TEST_EQUIPMENT: EquipmentRecord[] = [
  {
    id: 1,
    branchId: 1,
    assetCode: 'EQ-01',
    name: 'Forklift',
    category: 'Heavy',
    status: 'operational',
    assignedTo: 'Bay 1',
    lastCheckedDate: '2026-12-08',
    notes: '',
  },
  {
    id: 2,
    branchId: 2,
    assetCode: 'EQ-02',
    name: 'Generator',
    category: 'Power',
    status: 'maintenance',
    assignedTo: 'Shop',
    lastCheckedDate: '2026-12-08',
    notes: '',
  },
];

test('computeAutomatedReport aggregates cash, gcash, and bank totals accurately', () => {
  const report = computeAutomatedReport({
    branches: TEST_BRANCHES,
    inventory: TEST_INVENTORY,
    expenses: TEST_EXPENSES,
    workerPayments: TEST_PAYROLL,
    equipment: TEST_EQUIPMENT,
  });

  assert.equal(report.totalExpenses, 20000);
  assert.equal(report.expensesByMethod.cash, 10000);
  assert.equal(report.expensesByMethod.gcash, 5500);
  assert.equal(report.expensesByMethod.bank, 4500);

  assert.equal(report.totalPayrollPaid, 1200);
  assert.equal(report.totalPayrollPending, 900);
  assert.equal(report.combinedByMethod.total, 21200);
  assert.equal(report.equipmentReadinessPct, 50);
  assert.equal(report.lowStockItemsCount, 1);
  assert.equal(report.totalInventoryValue, 5500);
  assert.equal(report.branchBreakdown.length, 2);
});

test('validation helpers reject missing or invalid fields', () => {
  assert.ok(validateCategoryInput({ name: 'X', scope: 'expense' }));
  assert.ok(validateCategoryInput({ name: 'Fuel', scope: 'invalid' }));
  assert.equal(validateCategoryInput({ name: 'Fuel', scope: 'expense' }), null);

  assert.ok(
    validateExpenseInput({
      branchId: 1,
      expenseDate: '2026-12-08',
      category: 'Fuel',
      description: 'Diesel',
      amount: -50,
      paymentMethod: 'gcash',
    })
  );

  assert.ok(
    validateExpenseInput({
      branchId: 1,
      expenseDate: '12/08/2026',
      category: 'Fuel',
      description: 'Diesel',
      amount: 1500,
      paymentMethod: 'gcash',
    })
  );

  assert.equal(
    validateExpenseInput({
      branchId: 1,
      expenseDate: '2026-12-08',
      category: 'Fuel',
      description: 'Diesel',
      amount: 1500,
      paymentMethod: 'gcash',
    }),
    null
  );

  assert.ok(
    validateWorkerPaymentInput({
      branchId: 1,
      workerName: 'A',
      workerRole: 'Driver',
      paymentDate: '2026-12-08',
      amount: 900,
      paymentMethod: 'cash',
    })
  );

  assert.ok(
    validateEquipmentInput({
      branchId: 1,
      assetCode: 'EQ-01',
      name: 'Mixer',
      category: 'Site',
      status: 'unknown_status',
      lastCheckedDate: '2026-12-08',
    })
  );

  assert.ok(
    validateBranchInput({
      name: 'Branch',
      type: 'invalid_type',
      location: 'Manila',
    })
  );
});

test('buildLedgerCsv produces clean RFC-4180 CSV with expense and payroll rows', () => {
  const csv = buildLedgerCsv({
    branches: TEST_BRANCHES,
    expenses: TEST_EXPENSES,
    workerPayments: TEST_PAYROLL,
  });

  const lines = csv.split('\n');
  assert.equal(lines.length, 1 + TEST_EXPENSES.length + TEST_PAYROLL.length);
  assert.ok(lines[0].includes('Payment Method'));
  assert.ok(csv.includes('GCash'));
  assert.ok(csv.includes('Bank Transfer'));
  assert.ok(csv.includes('Cash'));
});
