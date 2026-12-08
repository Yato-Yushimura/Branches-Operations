import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLedgerCsv,
  computeAutomatedReport,
  validateBranchInput,
  validateEquipmentInput,
  validateExpenseInput,
  validateWorkerPaymentInput,
} from './ledger';
import { INITIAL_SANDBOX_DATA } from './seedData';

test('computeAutomatedReport aggregates cash, gcash, and bank totals accurately', () => {
  const report = computeAutomatedReport({
    branches: INITIAL_SANDBOX_DATA.branches,
    inventory: INITIAL_SANDBOX_DATA.inventory,
    expenses: INITIAL_SANDBOX_DATA.expenses,
    workerPayments: INITIAL_SANDBOX_DATA.workerPayments,
    equipment: INITIAL_SANDBOX_DATA.equipment,
  });

  assert.equal(report.totalExpenses, 57750);
  assert.equal(report.expensesByMethod.bank, 14500);
  assert.equal(report.expensesByMethod.gcash, 33000);
  assert.equal(report.expensesByMethod.cash, 10250);

  assert.equal(report.totalPayrollPaid, 19200);
  assert.equal(report.totalPayrollPending, 5400);
  assert.equal(report.combinedByMethod.total, 76950);
  assert.equal(report.equipmentReadinessPct, 60);
  assert.equal(report.lowStockItemsCount, 3);
  assert.equal(report.branchBreakdown.length, 3);
});

test('validation helpers reject missing or invalid fields', () => {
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
    branches: INITIAL_SANDBOX_DATA.branches,
    expenses: INITIAL_SANDBOX_DATA.expenses,
    workerPayments: INITIAL_SANDBOX_DATA.workerPayments,
  });

  const lines = csv.split('\n');
  assert.equal(
    lines.length,
    1 + INITIAL_SANDBOX_DATA.expenses.length + INITIAL_SANDBOX_DATA.workerPayments.length
  );
  assert.ok(lines[0].includes('Payment Method'));
  assert.ok(csv.includes('GCash'));
  assert.ok(csv.includes('Bank Transfer'));
  assert.ok(csv.includes('Cash'));
});
