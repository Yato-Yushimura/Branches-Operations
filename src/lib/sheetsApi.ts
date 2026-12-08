import type { WorksheetData } from '../utils/spreadsheet.ts';

export interface CreatedSpreadsheetResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
}

export interface ExistingSpreadsheetInfo {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetTitles: string[];
  sheetIds?: Record<string, number>;
}

export async function createGoogleSpreadsheet(
  accessToken: string,
  title: string,
  sheets: WorksheetData[]
): Promise<CreatedSpreadsheetResult> {
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
      sheets: sheets.map((s) => ({
        properties: {
          title: s.name,
          gridProperties: {
            frozenRowCount: s.name === 'Summary' ? 0 : 1,
          },
        },
      })),
    }),
  });

  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok) {
    throw new Error(
      created?.error?.message || `Unable to create Google Sheet (${createRes.status}).`
    );
  }

  const spreadsheetId: string = created.spreadsheetId;
  const spreadsheetUrl: string = created.spreadsheetUrl;

  const sheetIdMap = new Map<string, number>();
  if (Array.isArray(created.sheets)) {
    for (const s of created.sheets) {
      if (s?.properties?.title && typeof s?.properties?.sheetId === 'number') {
        sheetIdMap.set(s.properties.title, s.properties.sheetId);
      }
    }
  }

  await writeSheetValuesBatch(accessToken, spreadsheetId, sheets);
  await applyMinimalSheetDesign(accessToken, spreadsheetId, sheets, sheetIdMap);

  return {
    spreadsheetId,
    spreadsheetUrl,
    title,
  };
}

export async function getGoogleSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<ExistingSpreadsheetInfo> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data?.error?.message || `Unable to inspect Google Sheet (${res.status}).`
    );
  }

  const sheetTitles: string[] = [];
  const sheetIds: Record<string, number> = {};
  if (Array.isArray(data.sheets)) {
    for (const s of data.sheets) {
      const t = s?.properties?.title;
      const id = s?.properties?.sheetId;
      if (t) {
        sheetTitles.push(t);
        if (typeof id === 'number') {
          sheetIds[t] = id;
        }
      }
    }
  }

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    sheetTitles,
    sheetIds,
  };
}

export async function syncToExistingGoogleSpreadsheet(
  accessToken: string,
  existing: ExistingSpreadsheetInfo,
  sheets: WorksheetData[]
): Promise<CreatedSpreadsheetResult> {
  const existingSet = new Set(existing.sheetTitles);
  const missingSheets = sheets.filter((s) => !existingSet.has(s.name));
  const sheetIdMap = new Map<string, number>(
    Object.entries(existing.sheetIds || {})
  );

  if (missingSheets.length > 0) {
    const batchRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        existing.spreadsheetId
      )}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: missingSheets.map((s) => ({
            addSheet: {
              properties: {
                title: s.name,
                gridProperties: {
                  frozenRowCount: s.name === 'Summary' ? 0 : 1,
                },
              },
            },
          })),
        }),
      }
    );
    const batchData = await batchRes.json().catch(() => ({}));
    if (!batchRes.ok) {
      throw new Error(
        batchData?.error?.message ||
          `Unable to prepare worksheets (${batchRes.status}).`
      );
    }
    if (Array.isArray(batchData.replies)) {
      for (const reply of batchData.replies) {
        const props = reply?.addSheet?.properties;
        if (props?.title && typeof props?.sheetId === 'number') {
          sheetIdMap.set(props.title, props.sheetId);
        }
      }
    }
  }

  const clearRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      existing.spreadsheetId
    )}/values:batchClear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ranges: sheets.map((s) => `'${s.name.replace(/'/g, "''")}'!A:Z`),
      }),
    }
  );
  if (!clearRes.ok) {
    const clearErr = await clearRes.json().catch(() => ({}));
    throw new Error(
      clearErr?.error?.message || `Unable to clear sheet ranges (${clearRes.status}).`
    );
  }

  await writeSheetValuesBatch(accessToken, existing.spreadsheetId, sheets);
  await applyMinimalSheetDesign(
    accessToken,
    existing.spreadsheetId,
    sheets,
    sheetIdMap
  );

  return {
    spreadsheetId: existing.spreadsheetId,
    spreadsheetUrl: existing.spreadsheetUrl,
    title: existing.title,
  };
}

async function writeSheetValuesBatch(
  accessToken: string,
  spreadsheetId: string,
  sheets: WorksheetData[]
) {
  const valueRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: sheets.map((s) => ({
          range: `'${s.name.replace(/'/g, "''")}'!A1`,
          majorDimension: 'ROWS',
          values: s.rows,
        })),
      }),
    }
  );

  const valData = await valueRes.json().catch(() => ({}));
  if (!valueRes.ok) {
    throw new Error(
      valData?.error?.message ||
        `Unable to write rows to Google Sheet (${valueRes.status}).`
    );
  }
}

async function applyMinimalSheetDesign(
  accessToken: string,
  spreadsheetId: string,
  sheets: WorksheetData[],
  sheetIdMap: Map<string, number>
) {
  const requests: Record<string, unknown>[] = [];

  for (const sheet of sheets) {
    const sheetId = sheetIdMap.get(sheet.name);
    if (sheetId === undefined) continue;
    const colCount = Math.max(1, sheet.rows[0]?.length || 1);

    if (sheet.name === 'Summary') {
      // Title row styling
      requests.push({
        repeatCell: {
          range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: colCount },
          cell: {
            userEnteredFormat: {
              textFormat: { bold: true, fontSize: 13, foregroundColor: { red: 0.04, green: 0.04, blue: 0.05 } },
              verticalAlignment: 'MIDDLE',
            },
          },
          fields: 'userEnteredFormat(textFormat,verticalAlignment)',
        },
      });
      // Section header rows (0-indexed: 4, 12, 17)
      for (const rowIdx of [4, 12, 17]) {
        requests.push({
          repeatCell: {
            range: { sheetId, startRowIndex: rowIdx, endRowIndex: rowIdx + 1, startColumnIndex: 0, endColumnIndex: colCount },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0.96, green: 0.96, blue: 0.97 },
                textFormat: { bold: true, fontSize: 10, foregroundColor: { red: 0.09, green: 0.09, blue: 0.11 } },
                verticalAlignment: 'MIDDLE',
              },
            },
            fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)',
          },
        });
      }
    } else {
      // Dark minimal header row for ledger tabs
      requests.push({
        repeatCell: {
          range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: colCount },
          cell: {
            userEnteredFormat: {
              backgroundColor: { red: 0.09, green: 0.09, blue: 0.11 },
              textFormat: { bold: true, fontSize: 10, foregroundColor: { red: 1, green: 1, blue: 1 } },
              verticalAlignment: 'MIDDLE',
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)',
        },
      });
    }

    requests.push({
      autoResizeDimensions: {
        dimensions: {
          sheetId,
          dimension: 'COLUMNS',
          startIndex: 0,
          endIndex: colCount,
        },
      },
    });
  }

  if (requests.length === 0) return;

  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    }
  ).catch(() => {});
}
