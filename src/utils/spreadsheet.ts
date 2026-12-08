import {
  formatBranchType,
  formatCurrency,
  formatEquipmentStatus,
  formatPaymentMethod,
  type ActivityLogRecord,
  type AutomatedReportSummary,
  type BranchRecord,
  type EquipmentRecord,
  type ExpenseRecord,
  type InventoryItemRecord,
  type WorkerPaymentRecord,
} from './ledger';

export interface WorksheetData {
  name: string;
  rows: (string | number)[][];
}

export function buildWorkbookSheets(params: {
  scopeName: string;
  report: AutomatedReportSummary;
  branches: BranchRecord[];
  expenses: ExpenseRecord[];
  workerPayments: WorkerPaymentRecord[];
  inventory: InventoryItemRecord[];
  equipment: EquipmentRecord[];
  activityLogs: ActivityLogRecord[];
}): WorksheetData[] {
  const branchMap = new Map(params.branches.map((b) => [b.id, b.name]));

  const summaryRows: (string | number)[][] = [
    ['BranchLedger Operations Report', '', '', '', '', ''],
    ['Branch Scope', params.scopeName, '', '', '', ''],
    ['Generated At', params.report.generatedAt, '', '', '', ''],
    ['', '', '', '', '', ''],
    ['Financial & Operational KPIs', 'Amount / Value', 'Notes', '', '', ''],
    ['Total Cash Outflow', params.report.totalCombinedOutflow, 'Expenses + Paid Payroll', '', '', ''],
    ['Operating Expenses', params.report.totalExpenses, 'All recorded expenses', '', '', ''],
    ['Worker Payroll (Paid)', params.report.totalPayrollPaid, 'Disbursed worker payments', '', '', ''],
    ['Worker Payroll (Pending)', params.report.totalPayrollPending, 'Awaiting disbursement', '', '', ''],
    ['Total Inventory Valuation', params.report.totalInventoryValue, `${params.report.lowStockItemsCount} low-stock alerts`, '', '', ''],
    ['Equipment Readiness (%)', params.report.equipmentReadinessPct, 'Operational + Deployed share', '', '', ''],
    ['', '', '', '', '', ''],
    ['Payment Channel Breakdown', 'Expenses (PHP)', 'Payroll (PHP)', 'Combined (PHP)', '', ''],
    [
      'Cash',
      params.report.expensesByMethod.cash,
      params.report.payrollByMethod.cash,
      params.report.combinedByMethod.cash,
      '',
      '',
    ],
    [
      'GCash',
      params.report.expensesByMethod.gcash,
      params.report.payrollByMethod.gcash,
      params.report.combinedByMethod.gcash,
      '',
      '',
    ],
    [
      'Bank Transfer',
      params.report.expensesByMethod.bank,
      params.report.payrollByMethod.bank,
      params.report.combinedByMethod.bank,
      '',
      '',
    ],
    ['', '', '', '', '', ''],
    [
      'Branch Rollup',
      'Facility Type',
      'Expenses (PHP)',
      'Payroll Paid (PHP)',
      'Inventory Value (PHP)',
      'Equipment Ready',
    ],
    ...params.report.branchBreakdown.map((row) => [
      row.branchName,
      formatBranchType(row.branchType),
      row.expensesTotal,
      row.payrollTotal,
      row.inventoryValue,
      `${row.operationalEquipmentCount}/${row.equipmentCount}`,
    ]),
  ];

  const expenseRows: (string | number)[][] = [
    [
      'Date',
      'Branch',
      'Category',
      'Description',
      'Payment Method',
      'Reference No.',
      'Amount (PHP)',
      'Recorded By',
    ],
    ...params.expenses.map((exp) => [
      exp.expenseDate,
      branchMap.get(exp.branchId) || `Branch #${exp.branchId}`,
      exp.category,
      exp.description,
      formatPaymentMethod(exp.paymentMethod),
      exp.referenceNo || '',
      exp.amount,
      exp.createdByEmail || '',
    ]),
  ];

  const payrollRows: (string | number)[][] = [
    [
      'Payment Date',
      'Worker Name',
      'Role / Trade',
      'Branch',
      'Period / Shift',
      'Payment Method',
      'Status',
      'Amount (PHP)',
      'Notes',
    ],
    ...params.workerPayments.map((pay) => [
      pay.paymentDate,
      pay.workerName,
      pay.workerRole,
      branchMap.get(pay.branchId) || `Branch #${pay.branchId}`,
      pay.periodLabel,
      formatPaymentMethod(pay.paymentMethod),
      pay.status === 'paid' ? 'Paid' : 'Pending',
      pay.amount,
      pay.notes || '',
    ]),
  ];

  const inventoryRows: (string | number)[][] = [
    [
      'SKU',
      'Item Name',
      'Branch',
      'Category',
      'Quantity',
      'Unit',
      'Reorder Level',
      'Unit Cost (PHP)',
      'Total Value (PHP)',
      'Stock Status',
    ],
    ...params.inventory.map((item) => [
      item.sku,
      item.name,
      branchMap.get(item.branchId) || `Branch #${item.branchId}`,
      item.category,
      item.quantity,
      item.unit,
      item.reorderLevel,
      item.unitCost,
      Number((item.quantity * item.unitCost).toFixed(2)),
      item.quantity <= item.reorderLevel ? 'Low Stock' : 'In Stock',
    ]),
  ];

  const equipmentRows: (string | number)[][] = [
    [
      'Asset Code',
      'Equipment Name',
      'Branch',
      'Category',
      'Status',
      'Assigned To',
      'Last Checked',
      'Notes',
    ],
    ...params.equipment.map((eq) => [
      eq.assetCode,
      eq.name,
      branchMap.get(eq.branchId) || `Branch #${eq.branchId}`,
      eq.category,
      formatEquipmentStatus(eq.status),
      eq.assignedTo || 'Unassigned',
      eq.lastCheckedDate,
      eq.notes || '',
    ]),
  ];

  const historyRows: (string | number)[][] = [
    ['Timestamp', 'Branch', 'Module', 'Action', 'Summary', 'User'],
    ...params.activityLogs.map((log) => [
      log.createdAt,
      log.branchId
        ? branchMap.get(log.branchId) || `Branch #${log.branchId}`
        : 'All Branches',
      log.entityType,
      log.action,
      log.summary,
      log.actorEmail,
    ]),
  ];

  return [
    { name: 'Summary', rows: summaryRows },
    { name: 'Expenses', rows: expenseRows },
    { name: 'Worker Payroll', rows: payrollRows },
    { name: 'Inventory Stock', rows: inventoryRows },
    { name: 'Equipment Status', rows: equipmentRows },
    { name: 'Audit History', rows: historyRows },
  ];
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnIndexToLetters(colIndex: number): string {
  let letters = '';
  let n = colIndex + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function sanitizeSheetName(name: string): string {
  const cleaned = name.replace(/[\\/*?:[\]]/g, '').trim();
  return (cleaned || 'Sheet').slice(0, 31);
}

const SUMMARY_SECTION_HEADERS = new Set([
  'Financial & Operational KPIs',
  'Payment Channel Breakdown',
  'Branch Rollup',
]);

function computeColumnWidths(rows: (string | number)[][]): number[] {
  const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const widths: number[] = [];
  for (let c = 0; c < maxCols; c++) {
    let maxLen = 10;
    for (let r = 0; r < rows.length; r++) {
      const val = rows[r]?.[c];
      const str = typeof val === 'number' ? val.toFixed(2) : String(val ?? '');
      if (str.length > maxLen) maxLen = str.length;
    }
    widths.push(Math.min(44, Math.max(12, maxLen + 4)));
  }
  return widths;
}

// Style indices matching xl/styles.xml below:
// 0 = regular text cell (thin light border)
// 1 = dark minimal header cell (#18181B fill, white bold text)
// 2 = report title (14pt bold)
// 3 = subtle section header (#F4F4F5 fill, dark bold text, bottom border)
// 4 = currency/decimal numeric cell (#,##0.00, right-aligned, thin light border)
// 5 = integer numeric cell (#,##0, right-aligned, thin light border)
function buildSheetXml(sheetName: string, rows: (string | number)[][]): string {
  const isSummary = sheetName === 'Summary';
  const colWidths = computeColumnWidths(rows);

  const colsXml =
    colWidths.length > 0
      ? `<cols>${colWidths
          .map(
            (w, idx) =>
              `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`
          )
          .join('')}</cols>`
      : '';

  const sheetViewsXml = isSummary
    ? `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`
    : `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`;

  const rowXmlParts: string[] = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const firstCellStr = String(row[0] ?? '');
    const isTitleRow = isSummary && r === 0;
    const isSectionHeader = isSummary && SUMMARY_SECTION_HEADERS.has(firstCellStr);
    const isTableHeader = !isSummary && r === 0;

    const rowHeight = isTitleRow ? 28 : isTableHeader || isSectionHeader ? 24 : 20;
    const cellParts: string[] = [];

    for (let c = 0; c < row.length; c++) {
      const val = row[c];
      const cellRef = `${columnIndexToLetters(c)}${r + 1}`;
      if (typeof val === 'number' && Number.isFinite(val)) {
        const isIntMetric =
          sheetName === 'Inventory Stock' && (c === 4 || c === 6);
        const numStyle = isIntMetric ? '5' : '4';
        cellParts.push(`<c r="${cellRef}" s="${numStyle}"><v>${val}</v></c>`);
      } else {
        const text = String(val ?? '');
        let styleIdx = '0';
        if (isTitleRow) styleIdx = '2';
        else if (isTableHeader) styleIdx = '1';
        else if (isSectionHeader) styleIdx = '3';
        cellParts.push(
          `<c r="${cellRef}" t="inlineStr" s="${styleIdx}"><is><t>${escapeXml(
            text
          )}</t></is></c>`
        );
      }
    }

    rowXmlParts.push(
      `<row r="${r + 1}" ht="${rowHeight}" customHeight="1">${cellParts.join('')}</row>`
    );
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${sheetViewsXml}
  ${colsXml}
  <sheetData>${rowXmlParts.join('')}</sheetData>
</worksheet>`;
}

// CRC32 lookup table for valid uncompressed ZIP archive generation
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  path: string;
  data: Uint8Array;
}

function createZipArchive(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const data = entry.data;
    const crc = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralParts.reduce((acc, part) => acc + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of localParts) {
    result.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    result.set(part, cursor);
    cursor += part.length;
  }
  result.set(eocd, cursor);
  return result;
}

export function buildXlsxWorkbookBytes(sheets: WorksheetData[]): Uint8Array {
  const encoder = new TextEncoder();
  const safeSheets = sheets.map((s) => ({
    name: sanitizeSheetName(s.name),
    rows: s.rows,
  }));

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${safeSheets
    .map(
      (_s, idx) =>
        `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('\n  ')}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${safeSheets
      .map(
        (s, idx) =>
          `<sheet name="${escapeXml(s.name)}" sheetId="${idx + 1}" r:id="rId${
            idx + 1
          }"/>`
      )
      .join('\n    ')}
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${safeSheets
    .map(
      (_s, idx) =>
        `<Relationship Id="rId${
          idx + 1
        }" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${
          idx + 1
        }.xml"/>`
    )
    .join('\n  ')}
  <Relationship Id="rId${
    safeSheets.length + 1
  }" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="#,##0.00"/>
  </numFmts>
  <fonts count="4">
    <font><sz val="10.5"/><color rgb="FF18181B"/><name val="Calibri"/></font>
    <font><b/><sz val="10.5"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FF09090B"/><name val="Calibri"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF18181B"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF18181B"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF4F4F5"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE4E4E7"/></left>
      <right style="thin"><color rgb="FFE4E4E7"/></right>
      <top style="thin"><color rgb="FFE4E4E7"/></top>
      <bottom style="thin"><color rgb="FFE4E4E7"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FFD4D4D8"/></left>
      <right style="thin"><color rgb="FFD4D4D8"/></right>
      <top style="thin"><color rgb="FFD4D4D8"/></top>
      <bottom style="thin"><color rgb="FFA1A1AA"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="6">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;

  const entries: ZipEntry[] = [
    { path: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
    { path: '_rels/.rels', data: encoder.encode(rootRelsXml) },
    { path: 'xl/workbook.xml', data: encoder.encode(workbookXml) },
    { path: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRelsXml) },
    { path: 'xl/styles.xml', data: encoder.encode(stylesXml) },
    ...safeSheets.map((s, idx) => ({
      path: `xl/worksheets/sheet${idx + 1}.xml`,
      data: encoder.encode(buildSheetXml(s.name, s.rows)),
    })),
  ];

  return createZipArchive(entries);
}

export function parseSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function isSafeGoogleSheetsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'docs.google.com' &&
      parsed.pathname.startsWith('/spreadsheets/')
    );
  } catch {
    return false;
  }
}

export function summarizeSyncPreview(sheets: WorksheetData[]): string {
  const totalRows = sheets.reduce((acc, s) => acc + Math.max(0, s.rows.length - 1), 0);
  return `${sheets.length} worksheets (${totalRows} data rows across ${formatCurrency(0).slice(0, 1)} ledger)`;
}
