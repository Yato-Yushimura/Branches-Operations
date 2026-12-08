import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  computeAutomatedReport,
  type ActivityLogRecord,
  type BranchRecord,
  type EquipmentRecord,
  type ExpenseRecord,
  type InventoryItemRecord,
  type WorkerPaymentRecord,
} from './ledger';
import {
  buildWorkbookSheets,
  buildXlsxWorkbookBytes,
  isSafeGoogleSheetsUrl,
  parseSpreadsheetId,
} from './spreadsheet';

const TEST_BRANCHES: BranchRecord[] = [
  {
    id: 1,
    name: 'Central Depot',
    type: 'warehouse',
    location: 'Manila',
    managerName: 'Ops Lead',
    isActive: true,
  },
];

const TEST_INVENTORY: InventoryItemRecord[] = [
  {
    id: 1,
    branchId: 1,
    sku: 'SKU-10',
    name: 'Hydraulic Oil',
    category: 'Consumables',
    quantity: 12,
    unit: 'liters',
    reorderLevel: 5,
    unitCost: 350,
  },
];

const TEST_EXPENSES: ExpenseRecord[] = [
  {
    id: 1,
    branchId: 1,
    expenseDate: '2026-12-08',
    category: 'Operations',
    description: 'Depot maintenance',
    amount: 4200,
    paymentMethod: 'bank',
    referenceNo: 'TRX-10',
    createdByEmail: 'admin@test.local',
  },
];

const TEST_PAYROLL: WorkerPaymentRecord[] = [
  {
    id: 1,
    branchId: 1,
    workerName: 'Worker One',
    workerRole: 'Technician',
    paymentDate: '2026-12-08',
    periodLabel: 'Daily',
    amount: 1100,
    paymentMethod: 'gcash',
    status: 'paid',
    notes: '',
  },
];

const TEST_EQUIPMENT: EquipmentRecord[] = [
  {
    id: 1,
    branchId: 1,
    assetCode: 'ASSET-1',
    name: 'Air Compressor',
    category: 'Tools',
    status: 'operational',
    assignedTo: 'Bay A',
    lastCheckedDate: '2026-12-08',
    notes: '',
  },
];

const TEST_LOGS: ActivityLogRecord[] = [
  {
    id: 1,
    branchId: 1,
    entityType: 'expense',
    action: 'created',
    summary: 'Logged expense',
    actorEmail: 'admin@test.local',
    createdAt: '2026-12-08T08:00:00.000Z',
  },
];

test('buildWorkbookSheets builds all 6 operational tabs with accurate rows', () => {
  const report = computeAutomatedReport({
    branches: TEST_BRANCHES,
    inventory: TEST_INVENTORY,
    expenses: TEST_EXPENSES,
    workerPayments: TEST_PAYROLL,
    equipment: TEST_EQUIPMENT,
  });

  const sheets = buildWorkbookSheets({
    scopeName: 'All Branches',
    report,
    branches: TEST_BRANCHES,
    expenses: TEST_EXPENSES,
    workerPayments: TEST_PAYROLL,
    inventory: TEST_INVENTORY,
    equipment: TEST_EQUIPMENT,
    activityLogs: TEST_LOGS,
  });

  assert.equal(sheets.length, 6);
  assert.deepEqual(
    sheets.map((s) => s.name),
    [
      'Summary',
      'Expenses',
      'Worker Payroll',
      'Inventory Stock',
      'Equipment Status',
      'Audit History',
    ]
  );
  assert.equal(sheets[1].rows.length, 1 + TEST_EXPENSES.length);
  assert.equal(sheets[2].rows.length, 1 + TEST_PAYROLL.length);
  assert.equal(sheets[3].rows.length, 1 + TEST_INVENTORY.length);
  assert.equal(sheets[4].rows.length, 1 + TEST_EQUIPMENT.length);
});

test('buildXlsxWorkbookBytes generates styled OOXML ZIP with minimal monochrome design, frozen headers, and number formats', () => {
  const report = computeAutomatedReport({
    branches: TEST_BRANCHES,
    inventory: TEST_INVENTORY,
    expenses: TEST_EXPENSES,
    workerPayments: TEST_PAYROLL,
    equipment: TEST_EQUIPMENT,
  });

  const sheets = buildWorkbookSheets({
    scopeName: 'All Branches',
    report,
    branches: TEST_BRANCHES,
    expenses: TEST_EXPENSES,
    workerPayments: TEST_PAYROLL,
    inventory: TEST_INVENTORY,
    equipment: TEST_EQUIPMENT,
    activityLogs: TEST_LOGS,
  });

  const bytes = buildXlsxWorkbookBytes(sheets);
  assert.equal(bytes[0], 0x50); // 'P'
  assert.equal(bytes[1], 0x4b); // 'K'

  const verifyScript = `
import io, sys, zipfile
import xml.etree.ElementTree as ET
data = sys.stdin.buffer.read()
with zipfile.ZipFile(io.BytesIO(data), 'r') as zf:
    bad = zf.testzip()
    assert bad is None, f"Corrupt entry: {bad}"
    names = zf.namelist()
    assert '[Content_Types].xml' in names
    assert 'xl/workbook.xml' in names
    assert 'xl/styles.xml' in names
    assert 'xl/worksheets/sheet1.xml' in names
    assert 'xl/worksheets/sheet6.xml' in names
    styles = zf.read('xl/styles.xml').decode('utf-8')
    ET.fromstring(styles)
    assert 'FF18181B' in styles
    assert '#,##0.00' in styles
    assert 'FFE4E4E7' in styles
    sheet2 = zf.read('xl/worksheets/sheet2.xml').decode('utf-8')
    ET.fromstring(sheet2)
    assert '<cols>' in sheet2
    assert 'ySplit="1"' in sheet2
    assert 'state="frozen"' in sheet2
    wb = zf.read('xl/workbook.xml').decode('utf-8')
    assert 'Expenses' in wb and 'Worker Payroll' in wb
print('OK')
`;
  const result = execFileSync('python3', ['-c', verifyScript], {
    input: Buffer.from(bytes),
    encoding: 'utf-8',
  });
  assert.equal(result.trim(), 'OK');
});

test('parseSpreadsheetId and isSafeGoogleSheetsUrl validate Google Sheets links', () => {
  assert.equal(
    parseSpreadsheetId(
      'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0'
    ),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(
    parseSpreadsheetId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(parseSpreadsheetId('not-a-sheet'), null);

  assert.equal(
    isSafeGoogleSheetsUrl(
      'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit'
    ),
    true
  );
  assert.equal(isSafeGoogleSheetsUrl('javascript:alert(1)'), false);
  assert.equal(isSafeGoogleSheetsUrl('https://evil.example.com/spreadsheets/d/123'), false);
});
