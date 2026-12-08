import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Building2,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { auth, googleAuthProvider } from './lib/firebase';
import { AuthScreen } from './components/AuthScreen';
import { OverviewView, type NavTab } from './components/OverviewView';
import { ExpensesInventoryView } from './components/ExpensesInventoryView';
import { PayrollView } from './components/PayrollView';
import { EquipmentView } from './components/EquipmentView';
import { BranchesHistoryView } from './components/BranchesHistoryView';
import {
  buildLedgerCsv,
  computeAutomatedReport,
  formatCurrency,
  type ActivityLogRecord,
  type AutomatedReportSummary,
  type BranchRecord,
  type BranchType,
  type EquipmentRecord,
  type EquipmentStatus,
  type ExpenseRecord,
  type InventoryItemRecord,
  type PaymentMethod,
  type WorkerPaymentRecord,
  type WorkerPaymentStatus,
} from './utils/ledger';
import { INITIAL_SANDBOX_DATA, type WorkspaceSnapshot } from './utils/seedData';

interface WorkspaceResponse extends WorkspaceSnapshot {
  report: AutomatedReportSummary;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [isSandboxMode, setIsSandboxMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  });

  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedBranchId, setSelectedBranchId] = useState<number | 'all'>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [workspace, setWorkspace] = useState<WorkspaceSnapshot>(INITIAL_SANDBOX_DATA);
  const [serverReport, setServerReport] = useState<AutomatedReportSummary | null>(
    null
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const token = await firebaseUser.getIdToken();
          setIdToken(token);
          setIsSandboxMode(false);
        } catch (err) {
          console.error('Failed to acquire auth token:', err);
          setIdToken(null);
        }
      } else {
        setIdToken(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const authorizedFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const currentUser = auth.currentUser;
      const freshToken = currentUser ? await currentUser.getIdToken() : idToken;
      if (!freshToken) {
        throw new Error('Authentication session expired. Please sign in again.');
      }
      const res = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${freshToken}`,
          ...(options.headers || {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    },
    [idToken]
  );

  const loadWorkspace = useCallback(async () => {
    if (!user || !idToken) return;
    setIsLoadingWorkspace(true);
    setWorkspaceError(null);
    try {
      const data: WorkspaceResponse = await authorizedFetch('/api/workspace');
      setWorkspace({
        branches: data.branches,
        inventory: data.inventory,
        expenses: data.expenses,
        workerPayments: data.workerPayments,
        equipment: data.equipment,
        activityLogs: data.activityLogs,
      });
      setServerReport(data.report);
    } catch (err: any) {
      setWorkspaceError(err?.message || 'Unable to load workspace data.');
    } finally {
      setIsLoadingWorkspace(false);
    }
  }, [user, idToken, authorizedFetch]);

  useEffect(() => {
    if (user && idToken) {
      loadWorkspace();
    }
  }, [user, idToken, loadWorkspace]);

  async function handleGoogleSignIn() {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const token = await cred.user.getIdToken();
      setIdToken(token);
      setIsSandboxMode(false);
    } catch (err: any) {
      setAuthError(err?.message || 'Google sign-in was canceled or blocked.');
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleSignOut() {
    if (user) {
      await signOut(auth);
      setIdToken(null);
    }
    setIsSandboxMode(false);
    setWorkspace(INITIAL_SANDBOX_DATA);
    setServerReport(null);
    setSelectedBranchId('all');
    setActiveTab('overview');
  }

  function appendSandboxLog(
    prev: WorkspaceSnapshot,
    branchId: number | null,
    entityType: string,
    action: string,
    summary: string
  ): ActivityLogRecord[] {
    const nextId =
      prev.activityLogs.reduce((max, item) => Math.max(max, item.id), 0) + 1;
    const newLog: ActivityLogRecord = {
      id: nextId,
      branchId,
      entityType,
      action,
      summary,
      actorEmail: 'demo.manager@branchledger.ph',
      createdAt: new Date().toISOString(),
    };
    return [newLog, ...prev.activityLogs];
  }

  async function handleAddBranch(payload: {
    name: string;
    type: BranchType;
    location: string;
    managerName: string;
  }) {
    if (isSandboxMode && !user) {
      setWorkspace((prev) => {
        const nextId =
          prev.branches.reduce((max, b) => Math.max(max, b.id), 0) + 1;
        const created: BranchRecord = {
          id: nextId,
          ...payload,
          isActive: true,
        };
        return {
          ...prev,
          branches: [...prev.branches, created],
          activityLogs: appendSandboxLog(
            prev,
            nextId,
            'branch',
            'created',
            `Added branch "${created.name}" (${created.type}) at ${created.location}`
          ),
        };
      });
      return;
    }

    await authorizedFetch('/api/branches', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadWorkspace();
  }

  async function handleAddExpense(payload: {
    branchId: number;
    expenseDate: string;
    category: string;
    description: string;
    amount: number;
    paymentMethod: PaymentMethod;
    referenceNo: string;
  }) {
    if (isSandboxMode && !user) {
      setWorkspace((prev) => {
        const nextId =
          prev.expenses.reduce((max, e) => Math.max(max, e.id), 0) + 1;
        const created: ExpenseRecord = {
          id: nextId,
          ...payload,
          createdByEmail: 'demo.manager@branchledger.ph',
        };
        return {
          ...prev,
          expenses: [created, ...prev.expenses],
          activityLogs: appendSandboxLog(
            prev,
            payload.branchId,
            'expense',
            'created',
            `Logged ${formatCurrency(payload.amount)} (${payload.paymentMethod.toUpperCase()}) expense: ${payload.description}`
          ),
        };
      });
      return;
    }

    await authorizedFetch('/api/expenses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadWorkspace();
  }

  async function handleDeleteExpense(id: number) {
    if (isSandboxMode && !user) {
      setWorkspace((prev) => {
        const target = prev.expenses.find((e) => e.id === id);
        return {
          ...prev,
          expenses: prev.expenses.filter((e) => e.id !== id),
          activityLogs: appendSandboxLog(
            prev,
            target?.branchId ?? null,
            'expense',
            'deleted',
            `Removed expense entry: ${target?.description || id}`
          ),
        };
      });
      return;
    }

    await authorizedFetch(`/api/expenses/${id}`, { method: 'DELETE' });
    await loadWorkspace();
  }

  async function handleAddInventoryItem(payload: {
    branchId: number;
    sku: string;
    name: string;
    category: string;
    quantity: number;
    unit: string;
    reorderLevel: number;
    unitCost: number;
  }) {
    if (isSandboxMode && !user) {
      setWorkspace((prev) => {
        const nextId =
          prev.inventory.reduce((max, i) => Math.max(max, i.id), 0) + 1;
        const created: InventoryItemRecord = {
          id: nextId,
          ...payload,
          sku: payload.sku.toUpperCase(),
        };
        return {
          ...prev,
          inventory: [created, ...prev.inventory],
          activityLogs: appendSandboxLog(
            prev,
            payload.branchId,
            'inventory',
            'created',
            `Added inventory SKU ${created.sku} (${created.name}) — ${created.quantity} ${created.unit}`
          ),
        };
      });
      return;
    }

    await authorizedFetch('/api/inventory', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadWorkspace();
  }

  async function handleAdjustInventory(id: number, newQuantity: number) {
    if (isSandboxMode && !user) {
      setWorkspace((prev) => {
        const target = prev.inventory.find((i) => i.id === id);
        return {
          ...prev,
          inventory: prev.inventory.map((i) =>
            i.id === id ? { ...i, quantity: Math.max(0, newQuantity) } : i
          ),
          activityLogs: appendSandboxLog(
            prev,
            target?.branchId ?? null,
            'inventory',
            'stock_adjusted',
            `Adjusted ${target?.sku || ''} (${target?.name || ''}) stock to ${newQuantity}`
          ),
        };
      });
      return;
    }

    await authorizedFetch(`/api/inventory/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity: newQuantity }),
    });
    await loadWorkspace();
  }

  async function handleAddWorkerPayment(payload: {
    branchId: number;
    workerName: string;
    workerRole: string;
    paymentDate: string;
    periodLabel: string;
    amount: number;
    paymentMethod: PaymentMethod;
    status: WorkerPaymentStatus;
    notes: string;
  }) {
    if (isSandboxMode && !user) {
      setWorkspace((prev) => {
        const nextId =
          prev.workerPayments.reduce((max, p) => Math.max(max, p.id), 0) + 1;
        const created: WorkerPaymentRecord = {
          id: nextId,
          ...payload,
        };
        return {
          ...prev,
          workerPayments: [created, ...prev.workerPayments],
          activityLogs: appendSandboxLog(
            prev,
            payload.branchId,
            'worker_payment',
            'created',
            `Recorded ${formatCurrency(payload.amount)} (${payload.paymentMethod.toUpperCase()}) worker payment for ${payload.workerName}`
          ),
        };
      });
      return;
    }

    await authorizedFetch('/api/worker-payments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadWorkspace();
  }

  async function handleTogglePaymentStatus(
    id: number,
    nextStatus: WorkerPaymentStatus
  ) {
    if (isSandboxMode && !user) {
      setWorkspace((prev) => {
        const target = prev.workerPayments.find((p) => p.id === id);
        return {
          ...prev,
          workerPayments: prev.workerPayments.map((p) =>
            p.id === id ? { ...p, status: nextStatus } : p
          ),
          activityLogs: appendSandboxLog(
            prev,
            target?.branchId ?? null,
            'worker_payment',
            'status_updated',
            `Marked payroll for ${target?.workerName || id} as ${nextStatus}`
          ),
        };
      });
      return;
    }

    await authorizedFetch(`/api/worker-payments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadWorkspace();
  }

  async function handleAddEquipment(payload: {
    branchId: number;
    assetCode: string;
    name: string;
    category: string;
    status: EquipmentStatus;
    assignedTo: string;
    lastCheckedDate: string;
    notes: string;
  }) {
    if (isSandboxMode && !user) {
      setWorkspace((prev) => {
        const nextId =
          prev.equipment.reduce((max, eq) => Math.max(max, eq.id), 0) + 1;
        const created: EquipmentRecord = {
          id: nextId,
          ...payload,
        };
        return {
          ...prev,
          equipment: [created, ...prev.equipment],
          activityLogs: appendSandboxLog(
            prev,
            payload.branchId,
            'equipment',
            'created',
            `Registered equipment ${created.assetCode} (${created.name})`
          ),
        };
      });
      return;
    }

    await authorizedFetch('/api/equipment', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadWorkspace();
  }

  async function handleUpdateEquipmentStatus(
    id: number,
    nextStatus: EquipmentStatus
  ) {
    if (isSandboxMode && !user) {
      setWorkspace((prev) => {
        const target = prev.equipment.find((eq) => eq.id === id);
        return {
          ...prev,
          equipment: prev.equipment.map((eq) =>
            eq.id === id ? { ...eq, status: nextStatus } : eq
          ),
          activityLogs: appendSandboxLog(
            prev,
            target?.branchId ?? null,
            'equipment',
            'status_updated',
            `Updated ${target?.assetCode || ''} (${target?.name || ''}) status to ${nextStatus}`
          ),
        };
      });
      return;
    }

    await authorizedFetch(`/api/equipment/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadWorkspace();
  }

  // Filter workspace data by active branch
  const scopedBranches = useMemo(
    () =>
      selectedBranchId === 'all'
        ? workspace.branches
        : workspace.branches.filter((b) => b.id === selectedBranchId),
    [workspace.branches, selectedBranchId]
  );

  const scopedExpenses = useMemo(
    () =>
      selectedBranchId === 'all'
        ? workspace.expenses
        : workspace.expenses.filter((e) => e.branchId === selectedBranchId),
    [workspace.expenses, selectedBranchId]
  );

  const scopedInventory = useMemo(
    () =>
      selectedBranchId === 'all'
        ? workspace.inventory
        : workspace.inventory.filter((i) => i.branchId === selectedBranchId),
    [workspace.inventory, selectedBranchId]
  );

  const scopedPayroll = useMemo(
    () =>
      selectedBranchId === 'all'
        ? workspace.workerPayments
        : workspace.workerPayments.filter((p) => p.branchId === selectedBranchId),
    [workspace.workerPayments, selectedBranchId]
  );

  const scopedEquipment = useMemo(
    () =>
      selectedBranchId === 'all'
        ? workspace.equipment
        : workspace.equipment.filter((eq) => eq.branchId === selectedBranchId),
    [workspace.equipment, selectedBranchId]
  );

  const scopedLogs = useMemo(
    () =>
      selectedBranchId === 'all'
        ? workspace.activityLogs
        : workspace.activityLogs.filter((l) => l.branchId === selectedBranchId),
    [workspace.activityLogs, selectedBranchId]
  );

  const activeReport = useMemo(() => {
    if (selectedBranchId === 'all' && user && serverReport) {
      return serverReport;
    }
    return computeAutomatedReport({
      branches: scopedBranches,
      inventory: scopedInventory,
      expenses: scopedExpenses,
      workerPayments: scopedPayroll,
      equipment: scopedEquipment,
      engineLabel:
        user && serverReport
          ? serverReport.engine
          : 'Client Sample Report Engine',
    });
  }, [
    selectedBranchId,
    user,
    serverReport,
    scopedBranches,
    scopedInventory,
    scopedExpenses,
    scopedPayroll,
    scopedEquipment,
  ]);

  async function handleExportCsv() {
    setIsExporting(true);
    try {
      let csvText = '';
      if (user && idToken) {
        const res = await authorizedFetch('/api/reports/export', {
          method: 'POST',
          body: JSON.stringify({
            branchId: selectedBranchId === 'all' ? null : selectedBranchId,
          }),
        });
        csvText = res.csv;
      } else {
        csvText = buildLedgerCsv({
          branches: scopedBranches,
          expenses: scopedExpenses,
          workerPayments: scopedPayroll,
        });
      }

      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `branchledger-report-${new Date()
        .toISOString()
        .slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setWorkspaceError(err?.message || 'Unable to export report.');
    } finally {
      setIsExporting(false);
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Loading workspace...</div>
      </div>
    );
  }

  if (!user && !isSandboxMode) {
    return (
      <AuthScreen
        onGoogleSignIn={handleGoogleSignIn}
        onEnterSandbox={() => setIsSandboxMode(true)}
        isSigningIn={isSigningIn}
        errorMessage={authError}
      />
    );
  }

  const activeBranchName =
    selectedBranchId === 'all'
      ? 'All Branches'
      : workspace.branches.find((b) => b.id === selectedBranchId)?.name ||
        'Branch';

  const navItems: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'expenses', label: 'Expenses & Stock', icon: ClipboardList },
    { id: 'payroll', label: 'Worker Payroll', icon: Users },
    { id: 'equipment', label: 'Equipment Status', icon: Wrench },
    { id: 'branches', label: 'Branches & History', icon: Building2 },
  ];

  const activeNavLabel =
    navItems.find((n) => n.id === activeTab)?.label || 'Overview';

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between p-4">
      <div className="space-y-6">
        <div className="px-2 pt-1 flex items-center justify-between">
          <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
            BranchLedger
          </span>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Synced Branch Selector */}
        <div className="space-y-1.5">
          <label
            htmlFor="sidebar-branch-select"
            className="block px-2 text-xs font-medium text-slate-500"
          >
            Active Branch Scope
          </label>
          <select
            id="sidebar-branch-select"
            value={selectedBranchId}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedBranchId(val === 'all' ? 'all' : Number(val));
              setMobileMenuOpen(false);
            }}
            className="w-full h-10 px-3 text-sm font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 cursor-pointer"
          >
            <option value="all">
              All Branches ({workspace.branches.length})
            </option>
            {workspace.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary sections" className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* User Account Footer */}
      <div className="pt-4 border-t border-slate-200 space-y-3">
        <div className="px-2 space-y-0.5">
          <p className="text-xs font-medium text-slate-900 truncate">
            {user ? user.displayName || user.email : 'Sample Workspace'}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {user ? user.email : 'Local preview mode'}
          </p>
        </div>
        {user ? (
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isSigningIn}
            className="w-full px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
          >
            {isSigningIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full border-r border-slate-200 z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200 cursor-pointer"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden md:inline whitespace-nowrap">
                Operations
              </span>
              <span className="text-slate-300 hidden md:inline" aria-hidden="true">
                /
              </span>
              <span className="text-slate-700 font-medium hidden sm:inline truncate max-w-[180px]">
                {activeBranchName}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="text-slate-900 font-semibold truncate">
                {activeNavLabel}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab !== 'expenses' && (
              <button
                type="button"
                onClick={() => setActiveTab('expenses')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Record Expense</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
          {!user && isSandboxMode && (
            <div className="bg-slate-900 text-white rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
              <span>
                You are previewing the Sample Workspace. Sign in with Google to persist records across branches in PostgreSQL.
              </span>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="px-3 py-1.5 font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-md whitespace-nowrap self-start sm:self-auto cursor-pointer"
              >
                Sign in to Sync
              </button>
            </div>
          )}

          {workspaceError && (
            <div
              role="alert"
              className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between gap-4"
            >
              <span>{workspaceError}</span>
              <button
                type="button"
                onClick={() => setWorkspaceError(null)}
                className="text-xs font-medium underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {isLoadingWorkspace ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((idx) => (
                  <div
                    key={idx}
                    className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse"
                  />
                ))}
              </div>
              <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  report={activeReport}
                  branches={workspace.branches}
                  activityLogs={scopedLogs}
                  activeBranchName={activeBranchName}
                  onNavigate={setActiveTab}
                  onExportCsv={handleExportCsv}
                  isExporting={isExporting}
                />
              )}

              {activeTab === 'expenses' && (
                <ExpensesInventoryView
                  branches={workspace.branches}
                  selectedBranchId={selectedBranchId}
                  expenses={scopedExpenses}
                  inventory={scopedInventory}
                  onAddExpense={handleAddExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onAddInventoryItem={handleAddInventoryItem}
                  onAdjustInventory={handleAdjustInventory}
                />
              )}

              {activeTab === 'payroll' && (
                <PayrollView
                  branches={workspace.branches}
                  selectedBranchId={selectedBranchId}
                  workerPayments={scopedPayroll}
                  onAddWorkerPayment={handleAddWorkerPayment}
                  onTogglePaymentStatus={handleTogglePaymentStatus}
                />
              )}

              {activeTab === 'equipment' && (
                <EquipmentView
                  branches={workspace.branches}
                  selectedBranchId={selectedBranchId}
                  equipment={scopedEquipment}
                  onAddEquipment={handleAddEquipment}
                  onUpdateEquipmentStatus={handleUpdateEquipmentStatus}
                />
              )}

              {activeTab === 'branches' && (
                <BranchesHistoryView
                  branches={workspace.branches}
                  activityLogs={scopedLogs}
                  report={activeReport}
                  onAddBranch={handleAddBranch}
                  onSelectBranch={(bid) => {
                    setSelectedBranchId(bid);
                    setActiveTab('overview');
                  }}
                  onExportCsv={handleExportCsv}
                  isExporting={isExporting}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
