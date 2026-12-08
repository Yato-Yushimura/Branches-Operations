import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  ShieldCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  getCurrentFirebaseIdToken,
  getWorkspaceAccessToken,
  initFirebaseClient,
  signInWithGoogleAndSheets,
  signOutCompletely,
  subscribeFirebaseAuth,
} from './lib/firebase';
import type {
  CreatedSpreadsheetResult,
  ExistingSpreadsheetInfo,
} from './lib/sheetsApi';
import { AuthScreen } from './components/AuthScreen';
import {
  authenticateLocalUser,
  getLocalAuthStatus,
  initializeLocalAdmin,
  localWorkspaceRequest,
} from './lib/offlineWorkspace';
import { OverviewView, type NavTab } from './components/OverviewView';
import { ExpensesInventoryView } from './components/ExpensesInventoryView';
import { PayrollView } from './components/PayrollView';
import { EquipmentView } from './components/EquipmentView';
import { BranchesHistoryView } from './components/BranchesHistoryView';
import { AdminConsoleView } from './components/AdminConsoleView';
import { SpreadsheetModal } from './components/SpreadsheetModal';
import {
  buildLedgerCsv,
  computeAutomatedReport,
  type AutomatedReportSummary,
  type BranchType,
  type CategoryScope,
  type EquipmentStatus,
  type McpTokenRecord,
  type PaymentMethod,
  type UserAccountRecord,
  type UserRole,
  type WorkerPaymentStatus,
} from './utils/ledger';
import { EMPTY_WORKSPACE, type WorkspaceSnapshot } from './utils/seedData';
import {
  buildWorkbookSheets,
  buildXlsxWorkbookBytes,
  type WorksheetData,
} from './utils/spreadsheet';

interface AuthBootstrapState {
  adminInitialized: boolean;
  designatedAdminEmail: string;
  googleAuthEnabled: boolean;
  backendReachable: boolean;
}

interface WorkspaceResponse extends WorkspaceSnapshot {
  user: UserAccountRecord;
  report: AutomatedReportSummary;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthBootstrapState>({
    adminInitialized: true,
    designatedAdminEmail: '',
    googleAuthEnabled: false,
    backendReachable: true,
  });

  // Session auth token kept strictly in React memory (never localStorage/sessionStorage)
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserAccountRecord | null>(null);
  const [usingFirebaseAuth, setUsingFirebaseAuth] = useState(false);

  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedBranchId, setSelectedBranchId] = useState<number | 'all'>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [spreadsheetModalOpen, setSpreadsheetModalOpen] = useState(false);
  const [workspaceAccessToken, setWorkspaceAccessToken] = useState<string | null>(
    () => getWorkspaceAccessToken()
  );

  const [workspace, setWorkspace] = useState<WorkspaceSnapshot>(EMPTY_WORKSPACE);
  const [serverReport, setServerReport] = useState<AutomatedReportSummary | null>(
    null
  );
  const hasLoadedWorkspaceRef = useRef(false);
  const [adminUsers, setAdminUsers] = useState<UserAccountRecord[]>([]);
  const [mcpTokens, setMcpTokens] = useState<McpTokenRecord[]>([]);

  const [apiBase, setApiBase] = useState(() =>
    (
      import.meta.env.VITE_API_BASE_URL ||
      (typeof window !== 'undefined' ? window.localStorage.getItem('branchledger.apiBase') : '') ||
      ''
    ).replace(/\/+$/, '')
  );
  const isGithubPages =
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('.github.io');
  const isLocalMode = isGithubPages && (!apiBase || !authStatus.backendReachable);

  const fetchAuthBootstrap = useCallback(
    async (overrideBase?: string) => {
      const targetBase = (overrideBase ?? apiBase).replace(/\/+$/, '');
      const skipOnStatic =
        typeof window !== 'undefined' &&
        window.location.hostname.endsWith('.github.io') &&
        !targetBase;

      if (skipOnStatic) {
        const localStatus = getLocalAuthStatus();
        setAuthStatus((prev) => ({
          ...prev,
          adminInitialized: localStatus.adminInitialized,
          designatedAdminEmail: localStatus.designatedAdminEmail,
          googleAuthEnabled: false,
          backendReachable: false,
        }));
        return false;
      }
      try {
        const res = await fetch(`${targetBase}/api/auth/status`);
        if (!res.ok) {
          const localStatus = isGithubPages ? getLocalAuthStatus() : null;
          setAuthStatus((prev) => ({
            ...prev,
            ...(localStatus || {}),
            backendReachable: false,
          }));
          return false;
        }
        const data = await res.json();
        setAuthStatus({
          adminInitialized: Boolean(data.adminInitialized),
          designatedAdminEmail: String(data.designatedAdminEmail || ''),
          googleAuthEnabled: Boolean(data.googleAuthEnabled),
          backendReachable: true,
        });
        return true;
      } catch {
        const localStatus = isGithubPages ? getLocalAuthStatus() : null;
        setAuthStatus((prev) => ({
          ...prev,
          ...(localStatus || {}),
          backendReachable: false,
        }));
        return false;
      }
    },
    [apiBase, isGithubPages]
  );

  async function handleConnectBackend(backendUrl: string) {
    const clean = backendUrl.trim().replace(/\/+$/, '');
    const ok = await fetchAuthBootstrap(clean);
    if (!ok) {
      throw new Error(
        'Could not reach /api/auth/status at that URL. Verify the Django server is running, the URL is publicly reachable over HTTPS, and CORS_ALLOWED_ORIGINS includes https://yato-yushimura.github.io.'
      );
    }
    setApiBase(clean);
    window.localStorage.setItem('branchledger.apiBase', clean);
    await initFirebaseClient(clean);
  }

  useEffect(() => {
    let active = true;
    let unsubscribeFirebase: () => void = () => {};

    async function bootstrap() {
      const backendOk = await fetchAuthBootstrap();
      const firebaseReady = isGithubPages && (!apiBase || !backendOk)
        ? false
        : await initFirebaseClient(apiBase || undefined);
      if (!active) return;

      if (firebaseReady) {
        unsubscribeFirebase = subscribeFirebaseAuth(async (firebaseUser) => {
          if (!active) return;
          if (!firebaseUser) {
            setUsingFirebaseAuth(false);
            setAuthReady(true);
            return;
          }
          try {
            const idToken = await firebaseUser.getIdToken();
            const res = await fetch(`${apiBase}/api/auth/me`, {
              headers: { Authorization: `Bearer ${idToken}` },
            });
            const payload = await res.json().catch(() => ({}));
            if (!res.ok || !payload.user) {
              await signOutCompletely();
              setCurrentUser(null);
              setSessionToken(null);
              setUsingFirebaseAuth(false);
              setAuthError(
                payload.error ||
                  'Access denied. Your account must be created by an administrator.'
              );
            } else {
              setSessionToken(idToken);
              setCurrentUser(payload.user);
              setUsingFirebaseAuth(true);
              setAuthError(null);
            }
          } catch {
            // Keep existing state if backend unreachable
          } finally {
            if (active) setAuthReady(true);
          }
        });
      } else {
        setAuthReady(true);
      }
    }

    bootstrap();

    return () => {
      active = false;
      unsubscribeFirebase();
    };
  }, [fetchAuthBootstrap, apiBase, isGithubPages, isLocalMode]);

  const authorizedFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      let tokenToUse = sessionToken;
      if (usingFirebaseAuth) {
        const freshFirebaseToken = await getCurrentFirebaseIdToken();
        if (freshFirebaseToken) {
          tokenToUse = freshFirebaseToken;
        }
      }
      if (!tokenToUse) {
        throw new Error('Authentication session expired. Please sign in again.');
      }

      if (isLocalMode && currentUser) {
        return localWorkspaceRequest(url, options, currentUser);
      }

      const targetUrl = url.startsWith('/api/') ? `${apiBase}${url}` : url;
      const res = await fetch(targetUrl, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenToUse}`,
          ...(options.headers || {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    },
    [sessionToken, usingFirebaseAuth, apiBase, isLocalMode, currentUser]
  );

  const loadWorkspace = useCallback(async () => {
    if (!currentUser || !sessionToken) return;
    if (!hasLoadedWorkspaceRef.current) {
      setIsLoadingWorkspace(true);
    }
    setWorkspaceError(null);
    try {
      const data: WorkspaceResponse = await authorizedFetch('/api/workspace');
      setWorkspace({
        branches: data.branches,
        categories: data.categories || [],
        inventory: data.inventory,
        expenses: data.expenses,
        workerPayments: data.workerPayments,
        equipment: data.equipment,
        activityLogs: data.activityLogs,
      });
      setServerReport(data.report);
      hasLoadedWorkspaceRef.current = true;
      if (data.user) {
        setCurrentUser(data.user);
      }

      if (data.user?.role === 'admin') {
        const [usersRes, mcpRes] = await Promise.all([
          authorizedFetch('/api/admin/users').catch(() => ({ users: [] })),
          authorizedFetch('/api/admin/mcp-tokens').catch(() => ({ tokens: [] })),
        ]);
        setAdminUsers(usersRes.users || []);
        setMcpTokens(mcpRes.tokens || []);
      }
    } catch (err: any) {
      setWorkspaceError(err?.message || 'Unable to load workspace data.');
    } finally {
      setIsLoadingWorkspace(false);
    }
  }, [currentUser?.id, sessionToken, authorizedFetch]);

  useEffect(() => {
    if (currentUser && sessionToken) {
      loadWorkspace();
    }
  }, [currentUser?.id, sessionToken, loadWorkspace]);

  async function handlePasswordLogin(email: string, password: string) {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      if (isLocalMode) {
        const user = await authenticateLocalUser(email, password);
        setUsingFirebaseAuth(false);
        setSessionToken(`local:${crypto.randomUUID()}`);
        setCurrentUser(user);
        setActiveTab('overview');
        return;
      }
      const res = await fetch(`${apiBase}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token || !data.user) {
        throw new Error(data.error || 'Invalid email or password.');
      }
      setUsingFirebaseAuth(false);
      setSessionToken(data.token);
      setCurrentUser(data.user);
      setActiveTab('overview');
    } catch (err: any) {
      setAuthError(err?.message || 'Unable to sign in.');
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleBootstrapAdmin(input: {
    email: string;
    displayName: string;
    password: string;
  }) {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      if (isLocalMode) {
        const user = await initializeLocalAdmin(input);
        setAuthStatus((prev) => ({
          ...prev,
          adminInitialized: true,
          designatedAdminEmail: user.email,
          backendReachable: false,
          googleAuthEnabled: false,
        }));
        setUsingFirebaseAuth(false);
        setSessionToken(`local:${crypto.randomUUID()}`);
        setCurrentUser(user);
        setActiveTab('overview');
        return;
      }
      const res = await fetch(`${apiBase}/api/auth/bootstrap-admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token || !data.user) {
        throw new Error(data.error || 'Unable to initialize admin account.');
      }
      setAuthStatus((prev) => ({ ...prev, adminInitialized: true }));
      setUsingFirebaseAuth(false);
      setSessionToken(data.token);
      setCurrentUser(data.user);
      setActiveTab('overview');
    } catch (err: any) {
      setAuthError(err?.message || 'Unable to initialize admin account.');
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleGoogleSignIn() {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const { user: signedInUser, accessToken } = await signInWithGoogleAndSheets();
      const idToken = await signedInUser.getIdToken();
      const res = await fetch(`${apiBase}/api/auth/me`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.user) {
        await signOutCompletely();
        throw new Error(
          data.error ||
            'Access denied. Only administrator-provisioned accounts may sign in.'
        );
      }
      if (accessToken) {
        setWorkspaceAccessToken(accessToken);
      }
      setUsingFirebaseAuth(true);
      setSessionToken(idToken);
      setCurrentUser(data.user);
      setActiveTab('overview');
    } catch (err: any) {
      setAuthError(err?.message || 'Google sign-in was canceled or denied.');
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleConnectGoogleSheets(): Promise<string | null> {
    const { accessToken } = await signInWithGoogleAndSheets();
    if (accessToken) {
      setWorkspaceAccessToken(accessToken);
    }
    return accessToken;
  }

  async function handleSignOut() {
    await signOutCompletely();
    setUsingFirebaseAuth(false);
    setSessionToken(null);
    setCurrentUser(null);
    setWorkspaceAccessToken(null);
    setWorkspace(EMPTY_WORKSPACE);
    setServerReport(null);
    hasLoadedWorkspaceRef.current = false;
    setAdminUsers([]);
    setMcpTokens([]);
    setSelectedBranchId('all');
    setActiveTab('overview');
    setAuthError(null);
    await fetchAuthBootstrap();
  }

  // --- CRUD Handlers ---
  async function handleAddBranch(payload: {
    name: string;
    type: BranchType;
    location: string;
    managerName: string;
  }) {
    await authorizedFetch('/api/branches', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadWorkspace();
  }

  async function handleDeleteBranch(id: number) {
    await authorizedFetch(`/api/branches/${id}`, { method: 'DELETE' });
    if (selectedBranchId === id) setSelectedBranchId('all');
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
    await authorizedFetch('/api/expenses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadWorkspace();
  }

  async function handleDeleteExpense(id: number) {
    await authorizedFetch(`/api/expenses/${id}`, { method: 'DELETE' });
    await loadWorkspace();
  }

  async function handleUpdateExpense(id: number, payload: {
    expenseDate: string; category: string; description: string; amount: number;
    paymentMethod: PaymentMethod; referenceNo: string;
  }) {
    await authorizedFetch(`/api/expenses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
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
    await authorizedFetch('/api/inventory', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadWorkspace();
  }

  async function handleAdjustInventory(id: number, newQuantity: number) {
    await authorizedFetch(`/api/inventory/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity: newQuantity }),
    });
    await loadWorkspace();
  }

  async function handleUpdateInventoryItem(id: number, payload: {
    sku: string; name: string; category: string; quantity: number; unit: string;
    reorderLevel: number; unitCost: number;
  }) {
    await authorizedFetch(`/api/inventory/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    await loadWorkspace();
  }

  async function handleDeleteInventoryItem(id: number) {
    await authorizedFetch(`/api/inventory/${id}`, { method: 'DELETE' });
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
    await authorizedFetch(`/api/equipment/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadWorkspace();
  }

  // --- Admin Console Handlers ---
  async function handleCreateUser(payload: {
    email: string;
    displayName: string;
    role: UserRole;
    password: string;
    assignedBranchId: number | null;
  }) {
    await authorizedFetch('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadWorkspace();
  }

  async function handleToggleUserActive(userId: number, isActive: boolean) {
    await authorizedFetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
    await loadWorkspace();
  }

  async function handleSetUserPassword(userId: number, password: string) {
    await authorizedFetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ password }),
    });
    await loadWorkspace();
  }

  async function handleDeleteUser(userId: number) {
    await authorizedFetch(`/api/admin/users/${userId}`, { method: 'DELETE' });
    await loadWorkspace();
  }

  async function handleCreateCategory(payload: {
    name: string;
    scope: CategoryScope;
  }) {
    await authorizedFetch('/api/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadWorkspace();
  }

  async function handleDeleteCategory(id: number) {
    await authorizedFetch(`/api/categories/${id}`, { method: 'DELETE' });
    await loadWorkspace();
  }

  async function handleCreateMcpToken(payload: {
    label: string;
    permissions: 'read' | 'read_write';
  }): Promise<string> {
    const res = await authorizedFetch('/api/admin/mcp-tokens', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadWorkspace();
    return res.rawToken;
  }

  async function handleRevokeMcpToken(id: number) {
    await authorizedFetch(`/api/admin/mcp-tokens/${id}`, { method: 'DELETE' });
    await loadWorkspace();
  }

  // --- Google Sheets Proxy Callbacks ---
  async function handleProxyCreateSheet(
    title: string,
    sheets: WorksheetData[],
    googleAccessToken: string
  ): Promise<CreatedSpreadsheetResult> {
    return authorizedFetch('/api/sheets/create', {
      method: 'POST',
      headers: { 'X-Google-Access-Token': googleAccessToken },
      body: JSON.stringify({ title, sheets }),
    });
  }

  async function handleProxyInspectSheet(
    spreadsheetId: string,
    googleAccessToken: string
  ): Promise<ExistingSpreadsheetInfo> {
    return authorizedFetch('/api/sheets/inspect', {
      method: 'POST',
      headers: { 'X-Google-Access-Token': googleAccessToken },
      body: JSON.stringify({ spreadsheetId }),
    });
  }

  async function handleProxySyncSheet(
    existing: ExistingSpreadsheetInfo,
    sheets: WorksheetData[],
    googleAccessToken: string
  ): Promise<CreatedSpreadsheetResult> {
    return authorizedFetch('/api/sheets/sync', {
      method: 'POST',
      headers: { 'X-Google-Access-Token': googleAccessToken },
      body: JSON.stringify({ existing, sheets }),
    });
  }

  // --- Hooks (always called unconditionally before any return) ---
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
    if (selectedBranchId === 'all' && serverReport) {
      return serverReport;
    }
    return computeAutomatedReport({
      branches: scopedBranches,
      inventory: scopedInventory,
      expenses: scopedExpenses,
      workerPayments: scopedPayroll,
      equipment: scopedEquipment,
      engineLabel: serverReport?.engine || 'Automated Ledger Engine',
    });
  }, [
    selectedBranchId,
    serverReport,
    scopedBranches,
    scopedInventory,
    scopedExpenses,
    scopedPayroll,
    scopedEquipment,
  ]);

  const activeBranchName =
    selectedBranchId === 'all'
      ? 'All Branches'
      : workspace.branches.find((b) => b.id === selectedBranchId)?.name ||
        'Branch';

  const workbookSheets = useMemo(
    () =>
      buildWorkbookSheets({
        scopeName: activeBranchName,
        report: activeReport,
        branches: scopedBranches,
        expenses: scopedExpenses,
        workerPayments: scopedPayroll,
        inventory: scopedInventory,
        equipment: scopedEquipment,
        activityLogs: scopedLogs,
      }),
    [
      activeBranchName,
      activeReport,
      scopedBranches,
      scopedExpenses,
      scopedPayroll,
      scopedInventory,
      scopedEquipment,
      scopedLogs,
    ]
  );

  async function handleExportCsv() {
    setIsExporting(true);
    try {
      let csvText = '';
      if (sessionToken) {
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

  function handleDownloadXlsx() {
    const bytes = buildXlsxWorkbookBytes(workbookSheets);
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `branchledger-${activeBranchName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center">
        <div className="text-sm text-zinc-500">Loading workspace...</div>
      </div>
    );
  }

  if (!currentUser || !sessionToken) {
    return (
      <AuthScreen
        adminInitialized={authStatus.adminInitialized}
        designatedAdminEmail={authStatus.designatedAdminEmail}
        googleAuthEnabled={authStatus.googleAuthEnabled}
        backendReachable={authStatus.backendReachable}
        localMode={isLocalMode}
        currentApiBase={apiBase}
        isSigningIn={isSigningIn}
        errorMessage={authError}
        onPasswordLogin={handlePasswordLogin}
        onBootstrapAdmin={handleBootstrapAdmin}
        onGoogleSignIn={handleGoogleSignIn}
        onConnectBackend={handleConnectBackend}
      />
    );
  }

  const isAdmin = currentUser.role === 'admin';

  const navItems: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'expenses', label: 'Expenses & Stock', icon: ClipboardList },
    { id: 'payroll', label: 'Worker Payroll', icon: Users },
    { id: 'equipment', label: 'Equipment Status', icon: Wrench },
    { id: 'branches', label: 'Branches & History', icon: Building2 },
    ...(isAdmin
      ? [{ id: 'admin' as NavTab, label: 'Admin Console', icon: ShieldCheck }]
      : []),
  ];

  const activeNavLabel =
    navItems.find((n) => n.id === activeTab)?.label || 'Overview';

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between p-4">
      <div className="space-y-6">
        <div className="px-2 pt-1 flex items-center justify-between">
          <span className="text-base font-bold tracking-tight text-zinc-950 font-display whitespace-nowrap">
            BranchLedger
          </span>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-zinc-500 hover:text-zinc-950 rounded cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Synced Branch Selector */}
        <div className="space-y-1.5">
          <label
            htmlFor="sidebar-branch-select"
            className="block px-2 text-xs font-medium text-zinc-500"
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
            className="w-full h-9 px-3 text-sm font-medium bg-zinc-50 border border-zinc-200 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900 cursor-pointer"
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
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100'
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
      <div className="pt-4 border-t border-zinc-200 space-y-3">
        <div className="px-2 space-y-0.5">
          <p className="text-xs font-semibold text-zinc-950 truncate">
            {currentUser.displayName}
          </p>
          <p className="text-xs text-zinc-500 truncate">{currentUser.email}</p>
          <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
            {currentUser.role}
          </p>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-md transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-zinc-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white border-r border-zinc-200 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-zinc-950/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full border-r border-zinc-200 z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-zinc-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-zinc-600 hover:text-zinc-950 rounded-md border border-zinc-200 cursor-pointer"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-zinc-500 hidden md:inline whitespace-nowrap">
                Operations
              </span>
              <span className="text-zinc-300 hidden md:inline" aria-hidden="true">
                /
              </span>
              <span className="text-zinc-700 font-medium hidden sm:inline truncate max-w-[180px]">
                {activeBranchName}
              </span>
              <span className="text-zinc-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="text-zinc-950 font-semibold truncate">
                {activeNavLabel}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label="Spreadsheets"
              title="Spreadsheets export & Google Sheets sync"
              onClick={() => setSpreadsheetModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-zinc-800 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-zinc-700" aria-hidden="true" />
              <span className="hidden sm:inline">Spreadsheets</span>
            </button>
            {activeTab !== 'expenses' && (
              <button
                type="button"
                onClick={() => setActiveTab('expenses')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-zinc-900 rounded-md hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  <span className="hidden sm:inline">Record </span>Expense
                </span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
          {isLocalMode && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
              Browser-only mode is active. Changes are saved in this browser and do not sync. This login is not a secure server-side access control system.
            </div>
          )}
          {workspaceError && (
            <div
              role="alert"
              className="p-4 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-4"
            >
              <span>{workspaceError}</span>
              <button
                type="button"
                onClick={() => setWorkspaceError(null)}
                className="font-medium underline cursor-pointer"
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
                    className="h-28 bg-white border border-zinc-200 rounded-lg animate-pulse"
                  />
                ))}
              </div>
              <div className="h-64 bg-white border border-zinc-200 rounded-lg animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  report={activeReport}
                  branches={workspace.branches}
                  activityLogs={scopedLogs}
                  activeBranchName={activeBranchName}
                  isAdmin={isAdmin}
                  categoriesCount={workspace.categories.length}
                  onNavigate={setActiveTab}
                  onDownloadXlsx={handleDownloadXlsx}
                  onOpenSpreadsheets={() => setSpreadsheetModalOpen(true)}
                />
              )}

              {activeTab === 'expenses' && (
                <ExpensesInventoryView
                  branches={workspace.branches}
                  categories={workspace.categories}
                  selectedBranchId={selectedBranchId}
                  expenses={scopedExpenses}
                  inventory={scopedInventory}
                  isAdmin={isAdmin}
                  onNavigate={setActiveTab}
                  onAddExpense={handleAddExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onUpdateExpense={handleUpdateExpense}
                  onAddInventoryItem={handleAddInventoryItem}
                  onAdjustInventory={handleAdjustInventory}
                  onUpdateInventoryItem={handleUpdateInventoryItem}
                  onDeleteInventoryItem={handleDeleteInventoryItem}
                />
              )}

              {activeTab === 'payroll' && (
                <PayrollView
                  branches={workspace.branches}
                  selectedBranchId={selectedBranchId}
                  workerPayments={scopedPayroll}
                  isAdmin={isAdmin}
                  onNavigate={setActiveTab}
                  onAddWorkerPayment={handleAddWorkerPayment}
                  onTogglePaymentStatus={handleTogglePaymentStatus}
                />
              )}

              {activeTab === 'equipment' && (
                <EquipmentView
                  branches={workspace.branches}
                  categories={workspace.categories}
                  selectedBranchId={selectedBranchId}
                  equipment={scopedEquipment}
                  isAdmin={isAdmin}
                  onNavigate={setActiveTab}
                  onAddEquipment={handleAddEquipment}
                  onUpdateEquipmentStatus={handleUpdateEquipmentStatus}
                />
              )}

              {activeTab === 'branches' && (
                <BranchesHistoryView
                  branches={workspace.branches}
                  activityLogs={scopedLogs}
                  report={activeReport}
                  isAdmin={isAdmin}
                  onAddBranch={handleAddBranch}
                  onDeleteBranch={handleDeleteBranch}
                  onSelectBranch={(bid) => {
                    setSelectedBranchId(bid);
                    setActiveTab('overview');
                  }}
                  onDownloadXlsx={handleDownloadXlsx}
                  onOpenSpreadsheets={() => setSpreadsheetModalOpen(true)}
                />
              )}

              {activeTab === 'admin' && isAdmin && (
                <AdminConsoleView
                  currentUserId={currentUser.id}
                  users={adminUsers}
                  branches={workspace.branches}
                  categories={workspace.categories}
                  mcpTokens={mcpTokens}
                  onCreateUser={handleCreateUser}
                  onToggleUserActive={handleToggleUserActive}
                  onSetUserPassword={handleSetUserPassword}
                  onDeleteUser={handleDeleteUser}
                  onCreateCategory={handleCreateCategory}
                  onDeleteCategory={handleDeleteCategory}
                  onCreateMcpToken={handleCreateMcpToken}
                  onRevokeMcpToken={handleRevokeMcpToken}
                />
              )}
            </>
          )}
        </main>
      </div>

      <SpreadsheetModal
        isOpen={spreadsheetModalOpen}
        onClose={() => setSpreadsheetModalOpen(false)}
        scopeName={activeBranchName}
        sheets={workbookSheets}
        workspaceAccessToken={workspaceAccessToken}
        googleAuthEnabled={authStatus.googleAuthEnabled}
        onConnectGoogleSheets={handleConnectGoogleSheets}
        onProxyCreateSheet={handleProxyCreateSheet}
        onProxyInspectSheet={handleProxyInspectSheet}
        onProxySyncSheet={handleProxySyncSheet}
        onDownloadXlsx={handleDownloadXlsx}
        onDownloadCsv={handleExportCsv}
        isExportingCsv={isExporting}
      />
    </div>
  );
}
