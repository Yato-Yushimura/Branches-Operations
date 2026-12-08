import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  CreatedSpreadsheetResult,
  ExistingSpreadsheetInfo,
} from '../lib/sheetsApi';
import {
  isSafeGoogleSheetsUrl,
  parseSpreadsheetId,
  type WorksheetData,
} from '../utils/spreadsheet';

interface SpreadsheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  scopeName: string;
  sheets: WorksheetData[];
  workspaceAccessToken: string | null;
  googleAuthEnabled: boolean;
  onConnectGoogleSheets: () => Promise<string | null>;
  onProxyCreateSheet: (
    title: string,
    sheets: WorksheetData[],
    googleAccessToken: string
  ) => Promise<CreatedSpreadsheetResult>;
  onProxyInspectSheet: (
    spreadsheetId: string,
    googleAccessToken: string
  ) => Promise<ExistingSpreadsheetInfo>;
  onProxySyncSheet: (
    existing: ExistingSpreadsheetInfo,
    sheets: WorksheetData[],
    googleAccessToken: string
  ) => Promise<CreatedSpreadsheetResult>;
  onDownloadXlsx: () => void;
  onDownloadCsv: () => void;
  isExportingCsv: boolean;
}

export function SpreadsheetModal({
  isOpen,
  onClose,
  scopeName,
  sheets,
  workspaceAccessToken,
  googleAuthEnabled,
  onConnectGoogleSheets,
  onProxyCreateSheet,
  onProxyInspectSheet,
  onProxySyncSheet,
  onDownloadXlsx,
  onDownloadCsv,
  isExportingCsv,
}: SpreadsheetModalProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [newSheetTitle, setNewSheetTitle] = useState(
    `BranchLedger — ${scopeName} (${today})`
  );
  const [existingUrlInput, setExistingUrlInput] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSynced, setLastSynced] = useState<CreatedSpreadsheetResult | null>(
    null
  );
  const [pendingOverwrite, setPendingOverwrite] =
    useState<ExistingSpreadsheetInfo | null>(null);

  useEffect(() => {
    if (isOpen) {
      setNewSheetTitle(`BranchLedger — ${scopeName} (${today})`);
      setSyncError(null);
      setPendingOverwrite(null);
    }
  }, [isOpen, scopeName, today]);

  if (!isOpen) return null;

  const totalDataRows = sheets.reduce(
    (acc, s) => acc + Math.max(0, s.rows.length - 1),
    0
  );

  async function ensureToken(): Promise<string | null> {
    if (workspaceAccessToken) return workspaceAccessToken;
    setIsConnecting(true);
    setSyncError(null);
    try {
      const token = await onConnectGoogleSheets();
      if (!token) {
        setSyncError(
          'Google Sheets access token was not granted. Please sign in with Google and allow spreadsheet access.'
        );
      }
      return token;
    } catch (err: any) {
      setSyncError(
        err?.message || 'Unable to connect Google Sheets permission.'
      );
      return null;
    } finally {
      setIsConnecting(false);
    }
  }

  async function handleCreateNewGoogleSheet() {
    setSyncError(null);
    setLastSynced(null);
    const title = newSheetTitle.trim() || `BranchLedger Report (${today})`;
    const token = await ensureToken();
    if (!token) return;

    setIsSyncing(true);
    try {
      const created = await onProxyCreateSheet(title, sheets, token);
      setLastSynced(created);
    } catch (err: any) {
      setSyncError(err?.message || 'Failed to create Google Spreadsheet.');
    } finally {
      setIsSyncing(false);
    }
  }

  async function handleInspectExistingSheet() {
    setSyncError(null);
    setLastSynced(null);
    const spreadsheetId = parseSpreadsheetId(existingUrlInput);
    if (!spreadsheetId) {
      setSyncError('Please paste a valid Google Sheets URL or Spreadsheet ID.');
      return;
    }
    const token = await ensureToken();
    if (!token) return;

    setIsSyncing(true);
    try {
      const info = await onProxyInspectSheet(spreadsheetId, token);
      setPendingOverwrite(info);
    } catch (err: any) {
      setSyncError(err?.message || 'Could not inspect that Google Spreadsheet.');
    } finally {
      setIsSyncing(false);
    }
  }

  async function handleConfirmOverwrite() {
    if (!pendingOverwrite) return;
    setSyncError(null);
    const token = await ensureToken();
    if (!token) return;

    setIsSyncing(true);
    try {
      const updated = await onProxySyncSheet(pendingOverwrite, sheets, token);
      setPendingOverwrite(null);
      setLastSynced(updated);
    } catch (err: any) {
      setSyncError(
        err?.message || 'Failed to sync data into existing spreadsheet.'
      );
    } finally {
      setIsSyncing(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spreadsheet-modal-title"
    >
      <div className="bg-white border border-zinc-200 rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between gap-4 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-zinc-800" aria-hidden="true" />
            <div>
              <h2
                id="spreadsheet-modal-title"
                className="text-sm font-bold text-zinc-950"
              >
                Spreadsheets Export &amp; Sync
              </h2>
              <p className="text-xs text-zinc-500">
                Scope: {scopeName} · {sheets.length} formatted tabs · {totalDataRows} records
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close spreadsheet dialog"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-zinc-800 rounded cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <section className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-zinc-950">
                Download Spreadsheet File
              </h3>
              <p className="text-xs text-zinc-500">
                Download a styled multi-tab Excel workbook (.xlsx) or flat ledger (.csv).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onDownloadXlsx}
                className="flex items-center justify-between gap-3 px-4 py-3 text-left bg-zinc-900 text-white rounded-md hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <div>
                  <span className="block text-sm font-semibold">
                    Download Excel (.xlsx)
                  </span>
                  <span className="block text-xs text-zinc-300">
                    6 styled tabs with frozen headers
                  </span>
                </div>
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onDownloadCsv}
                disabled={isExportingCsv}
                className="flex items-center justify-between gap-3 px-4 py-3 text-left bg-white text-zinc-900 border border-zinc-300 rounded-md hover:bg-zinc-50 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <div>
                  <span className="block text-sm font-semibold">
                    {isExportingCsv ? 'Generating CSV...' : 'Download Ledger (.csv)'}
                  </span>
                  <span className="block text-xs text-zinc-500">
                    Combined Expense &amp; Payroll sheet
                  </span>
                </div>
                <Download className="w-4 h-4 shrink-0 text-zinc-500" aria-hidden="true" />
              </button>
            </div>
          </section>

          <hr className="border-zinc-200" />

          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-zinc-950">
                  Google Sheets Sync
                </h3>
                <p className="text-xs text-zinc-500">
                  Export to a new Google Sheet or sync updates into an existing sheet.
                </p>
              </div>
              {workspaceAccessToken ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Connected</span>
                </span>
              ) : (
                googleAuthEnabled && (
                  <button
                    type="button"
                    onClick={ensureToken}
                    disabled={isConnecting}
                    className="px-3 py-1.5 text-xs font-medium text-zinc-800 bg-zinc-100 hover:bg-zinc-200 rounded-md whitespace-nowrap self-start sm:self-auto cursor-pointer"
                  >
                    {isConnecting ? 'Connecting...' : 'Connect Google Sheets'}
                  </button>
                )
              )}
            </div>

            {syncError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {syncError}
              </div>
            )}

            {lastSynced && (
              <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-emerald-950">
                    Synced to Google Sheets
                  </p>
                  <p className="text-xs text-emerald-800">{lastSynced.title}</p>
                </div>
                {isSafeGoogleSheetsUrl(lastSynced.spreadsheetUrl) && (
                  <a
                    href={lastSynced.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded whitespace-nowrap self-start sm:self-auto"
                  >
                    <span>Open Sheet</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}

            {pendingOverwrite && (
              <div
                role="alertdialog"
                aria-labelledby="overwrite-confirm-title"
                className="p-4 rounded-md bg-amber-50 border border-amber-300 space-y-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <h4
                      id="overwrite-confirm-title"
                      className="text-sm font-semibold text-zinc-950"
                    >
                      Confirm Overwrite in &ldquo;{pendingOverwrite.title}&rdquo;?
                    </h4>
                    <p className="text-xs text-zinc-700 leading-relaxed">
                      This clears and replaces cells across:{' '}
                      {sheets.map((s) => s.name).join(', ')}. Existing tabs:{' '}
                      {pendingOverwrite.sheetTitles.join(', ') || 'None'}.
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingOverwrite(null)}
                    disabled={isSyncing}
                    className="px-3 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded hover:bg-zinc-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmOverwrite}
                    disabled={isSyncing}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded disabled:opacity-60 cursor-pointer"
                  >
                    {isSyncing ? 'Syncing...' : 'Confirm Overwrite & Sync'}
                  </button>
                </div>
              </div>
            )}

            <div className="bg-zinc-50 border border-zinc-200 rounded-md p-4 space-y-3">
              <label
                htmlFor="new-gsheet-title"
                className="block text-xs font-medium text-zinc-700"
              >
                Create New Google Spreadsheet
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="new-gsheet-title"
                  type="text"
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  className="flex-1 h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
                <button
                  type="button"
                  onClick={handleCreateNewGoogleSheet}
                  disabled={isSyncing || isConnecting}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 rounded-md disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isSyncing ? 'Creating...' : 'Export to New Sheet'}</span>
                </button>
              </div>
            </div>

            <div className="bg-zinc-50 border border-zinc-200 rounded-md p-4 space-y-3">
              <label
                htmlFor="existing-gsheet-url"
                className="block text-xs font-medium text-zinc-700"
              >
                Sync to Existing Google Sheet (URL or Spreadsheet ID)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="existing-gsheet-url"
                  type="text"
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  value={existingUrlInput}
                  onChange={(e) => setExistingUrlInput(e.target.value)}
                  className="flex-1 h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
                <button
                  type="button"
                  onClick={handleInspectExistingSheet}
                  disabled={isSyncing || isConnecting}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-medium text-zinc-800 bg-white border border-zinc-300 hover:bg-zinc-100 rounded-md disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sync Existing Sheet</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
