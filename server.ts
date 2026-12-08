import express from 'express';
import dotenv from 'dotenv';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  authenticateWithPassword,
  claimInitialAdmin,
  createUserByAdmin,
  deleteUserByAdmin,
  getAuthBootstrapStatus,
  listAllUsers,
  updateUserByAdmin,
} from './src/db/users.ts';
import {
  authenticateMcpToken,
  createBranch,
  createCategory,
  createEquipment,
  createExpense,
  createInventoryItem,
  createMcpTokenRecord,
  createWorkerPayment,
  deleteBranch,
  deleteCategory,
  deleteExpense,
  deleteInventoryItem,
  getWorkspaceData,
  listMcpTokens,
  revokeMcpToken,
  updateEquipmentStatus,
  updateInventoryQuantity,
  updateWorkerPaymentStatus,
} from './src/db/operations.ts';
import {
  checkRateLimit,
  getPublicFirebaseConfig,
  signSessionToken,
} from './src/lib/security.ts';
import { handleMcpJsonRpc } from './src/lib/mcp.ts';
import {
  buildLedgerCsv,
  computeAutomatedReport,
  validateBranchInput,
  validateCategoryInput,
  validateEquipmentInput,
  validateExpenseInput,
  validateInventoryInput,
  validateWorkerPaymentInput,
  type BranchRecord,
  type CategoryRecord,
  type EquipmentRecord,
  type ExpenseRecord,
  type InventoryItemRecord,
  type WorkerPaymentRecord,
} from './src/utils/ledger.ts';
import {
  createGoogleSpreadsheet,
  getGoogleSpreadsheetMetadata,
  syncToExistingGoogleSpreadsheet,
} from './src/lib/sheetsApi.ts';
import type { WorksheetData } from './src/utils/spreadsheet.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

function runPythonReportEngine(payload: unknown): Promise<{
  report: ReturnType<typeof computeAutomatedReport>;
  csv: string;
}> {
  return new Promise((resolve, reject) => {
    const scriptPath = path.resolve(process.cwd(), 'backend/report_engine.py');
    const child = execFile(
      'python3',
      [scriptPath],
      { timeout: 5000, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          console.error('Report engine error:', stderr || error.message);
          return reject(error);
        }
        try {
          const parsed = JSON.parse(stdout);
          resolve(parsed);
        } catch (parseErr) {
          reject(parseErr);
        }
      }
    );

    if (child.stdin) {
      child.stdin.write(JSON.stringify(payload));
      child.stdin.end();
    }
  });
}

async function generateReportWithPythonFallback(data: {
  branches: BranchRecord[];
  inventory: InventoryItemRecord[];
  expenses: ExpenseRecord[];
  workerPayments: WorkerPaymentRecord[];
  equipment: EquipmentRecord[];
}) {
  try {
    return await runPythonReportEngine(data);
  } catch {
    return {
      report: computeAutomatedReport({
        ...data,
        engineLabel: 'Automated Ledger Engine',
      }),
      csv: buildLedgerCsv({
        branches: data.branches,
        expenses: data.expenses,
        workerPayments: data.workerPayments,
      }),
    };
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Baseline HTTP security headers (iframe-compatible) & optional CORS for split-origin hosting
  const allowedOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    const reqOrigin = req.headers.origin?.replace(/\/+$/, '');
    if (reqOrigin && allowedOrigins.includes(reqOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Google-Access-Token'
      );
      res.setHeader(
        'Access-Control-Allow-Methods',
        'GET, POST, PATCH, DELETE, OPTIONS'
      );
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }
    next();
  });

  app.use(['/api', '/mcp'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public auth status & client web SDK metadata (never returns private secrets)
  app.get('/api/auth/status', async (_req, res) => {
    try {
      const status = await getAuthBootstrapStatus();
      const firebaseConfig = getPublicFirebaseConfig();
      res.json({
        ...status,
        googleAuthEnabled: Boolean(firebaseConfig),
      });
    } catch {
      res.status(500).json({ error: 'Unable to check authentication status.' });
    }
  });

  app.get('/api/auth/config', (_req, res) => {
    const firebaseConfig = getPublicFirebaseConfig();
    if (!firebaseConfig) {
      return res.json({ enabled: false, config: null });
    }
    return res.json({ enabled: true, config: firebaseConfig });
  });

  // One-time atomic first-run admin setup
  app.post('/api/auth/bootstrap-admin', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(`bootstrap:${clientIp}`, 10, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Too many attempts. Please wait and try again.' });
    }

    try {
      const user = await claimInitialAdmin({
        email: String(req.body?.email || ''),
        displayName: String(req.body?.displayName || ''),
        password: String(req.body?.password || ''),
      });
      const token = signSessionToken({
        uid: user.uid,
        email: user.email,
        role: user.role,
      });
      return res.status(201).json({ token, user });
    } catch (error: any) {
      return res.status(400).json({ error: error?.message || 'Unable to initialize admin.' });
    }
  });

  // Email/password login for Admin & Admin-created users
  app.post('/api/auth/login', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(`login:${clientIp}`, 15, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Too many login attempts. Please try again later.' });
    }

    try {
      const user = await authenticateWithPassword(
        String(req.body?.email || ''),
        String(req.body?.password || '')
      );
      const token = signSessionToken({
        uid: user.uid,
        email: user.email,
        role: user.role,
      });
      return res.json({ token, user });
    } catch (error: any) {
      return res.status(401).json({ error: error?.message || 'Invalid credentials.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    res.json({ user: req.authUser });
  });

  // Workspace loader (scoped to assignedBranchId if staff has branch restriction)
  app.get('/api/workspace', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const branchScope =
        authUser.role === 'admin' ? null : authUser.assignedBranchId;
      const raw = await getWorkspaceData(branchScope);

      const serialized = {
        branches: raw.branches.map((b) => ({
          id: b.id,
          name: b.name,
          type: b.type as BranchRecord['type'],
          location: b.location,
          managerName: b.managerName,
          isActive: b.isActive,
          createdAt: b.createdAt.toISOString(),
        })),
        categories: raw.categories.map((c) => ({
          id: c.id,
          name: c.name,
          scope: c.scope as CategoryRecord['scope'],
          createdByEmail: c.createdByEmail,
          createdAt: c.createdAt.toISOString(),
        })),
        inventory: raw.inventory.map((i) => ({
          id: i.id,
          branchId: i.branchId,
          sku: i.sku,
          name: i.name,
          category: i.category,
          quantity: i.quantity,
          unit: i.unit,
          reorderLevel: i.reorderLevel,
          unitCost: i.unitCost,
          updatedAt: i.updatedAt.toISOString(),
        })),
        expenses: raw.expenses.map((e) => ({
          id: e.id,
          branchId: e.branchId,
          expenseDate: e.expenseDate,
          category: e.category,
          description: e.description,
          amount: e.amount,
          paymentMethod: e.paymentMethod as ExpenseRecord['paymentMethod'],
          referenceNo: e.referenceNo,
          createdByEmail: e.createdByEmail,
          createdAt: e.createdAt.toISOString(),
        })),
        workerPayments: raw.workerPayments.map((w) => ({
          id: w.id,
          branchId: w.branchId,
          workerName: w.workerName,
          workerRole: w.workerRole,
          paymentDate: w.paymentDate,
          periodLabel: w.periodLabel,
          amount: w.amount,
          paymentMethod: w.paymentMethod as WorkerPaymentRecord['paymentMethod'],
          status: w.status as WorkerPaymentRecord['status'],
          notes: w.notes,
          createdAt: w.createdAt.toISOString(),
        })),
        equipment: raw.equipment.map((eqRow) => ({
          id: eqRow.id,
          branchId: eqRow.branchId,
          assetCode: eqRow.assetCode,
          name: eqRow.name,
          category: eqRow.category,
          status: eqRow.status as EquipmentRecord['status'],
          assignedTo: eqRow.assignedTo,
          lastCheckedDate: eqRow.lastCheckedDate,
          notes: eqRow.notes,
          updatedAt: eqRow.updatedAt.toISOString(),
        })),
        activityLogs: raw.activityLogs.map((l) => ({
          id: l.id,
          branchId: l.branchId,
          entityType: l.entityType,
          action: l.action,
          summary: l.summary,
          actorEmail: l.actorEmail,
          createdAt: l.createdAt.toISOString(),
        })),
      };

      const { report } = await generateReportWithPythonFallback(serialized);

      res.json({
        user: authUser,
        ...serialized,
        report,
      });
    } catch (error: any) {
      res
        .status(500)
        .json({ error: error?.message || 'Failed to load workspace data.' });
    }
  });

  app.post('/api/reports/export', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const branchScope =
        authUser.role === 'admin' ? null : authUser.assignedBranchId;
      const requestedBranchId =
        typeof req.body?.branchId === 'number' ? req.body.branchId : null;
      const branchIdFilter = branchScope ?? requestedBranchId;

      const raw = await getWorkspaceData(branchScope);

      const filterByBranch = <T extends { branchId: number }>(rows: T[]) =>
        branchIdFilter ? rows.filter((r) => r.branchId === branchIdFilter) : rows;

      const payload = {
        branches: (branchIdFilter
          ? raw.branches.filter((b) => b.id === branchIdFilter)
          : raw.branches
        ).map((b) => ({
          id: b.id,
          name: b.name,
          type: b.type as BranchRecord['type'],
          location: b.location,
          managerName: b.managerName,
          isActive: b.isActive,
        })),
        inventory: filterByBranch(raw.inventory).map((i) => ({
          id: i.id,
          branchId: i.branchId,
          sku: i.sku,
          name: i.name,
          category: i.category,
          quantity: i.quantity,
          unit: i.unit,
          reorderLevel: i.reorderLevel,
          unitCost: i.unitCost,
          updatedAt: i.updatedAt.toISOString(),
        })),
        expenses: filterByBranch(raw.expenses).map((e) => ({
          id: e.id,
          branchId: e.branchId,
          expenseDate: e.expenseDate,
          category: e.category,
          description: e.description,
          amount: e.amount,
          paymentMethod: e.paymentMethod as ExpenseRecord['paymentMethod'],
          referenceNo: e.referenceNo,
          createdByEmail: e.createdByEmail,
          createdAt: e.createdAt.toISOString(),
        })),
        workerPayments: filterByBranch(raw.workerPayments).map((w) => ({
          id: w.id,
          branchId: w.branchId,
          workerName: w.workerName,
          workerRole: w.workerRole,
          paymentDate: w.paymentDate,
          periodLabel: w.periodLabel,
          amount: w.amount,
          paymentMethod: w.paymentMethod as WorkerPaymentRecord['paymentMethod'],
          status: w.status as WorkerPaymentRecord['status'],
          notes: w.notes,
          createdAt: w.createdAt.toISOString(),
        })),
        equipment: filterByBranch(raw.equipment).map((eqRow) => ({
          id: eqRow.id,
          branchId: eqRow.branchId,
          assetCode: eqRow.assetCode,
          name: eqRow.name,
          category: eqRow.category,
          status: eqRow.status as EquipmentRecord['status'],
          assignedTo: eqRow.assignedTo,
          lastCheckedDate: eqRow.lastCheckedDate,
          notes: eqRow.notes,
          updatedAt: eqRow.updatedAt.toISOString(),
        })),
      };

      const result = await generateReportWithPythonFallback(payload);
      res.json(result);
    } catch (error: any) {
      res
        .status(500)
        .json({ error: error?.message || 'Failed to generate automated report.' });
    }
  });

  // --- Admin-Only User Management ---
  app.get('/api/admin/users', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const rows = await listAllUsers();
      res.json({ users: rows });
    } catch (error: any) {
      res.status(500).json({ error: error?.message || 'Unable to list users.' });
    }
  });

  app.post('/api/admin/users', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const assignedBranchId =
        req.body?.assignedBranchId && Number(req.body.assignedBranchId) > 0
          ? Number(req.body.assignedBranchId)
          : null;
      const created = await createUserByAdmin({
        email: String(req.body?.email || ''),
        displayName: String(req.body?.displayName || ''),
        role: req.body?.role === 'admin' ? 'admin' : 'staff',
        password: String(req.body?.password || ''),
        assignedBranchId,
        actorEmail: req.authUser!.email,
      });
      res.status(201).json({ user: created });
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Unable to create user.' });
    }
  });

  app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    try {
      const updated = await updateUserByAdmin(
        userId,
        {
          ...(req.body?.role ? { role: req.body.role } : {}),
          ...(typeof req.body?.isActive === 'boolean'
            ? { isActive: req.body.isActive }
            : {}),
          ...(req.body?.assignedBranchId !== undefined
            ? {
                assignedBranchId:
                  req.body.assignedBranchId && Number(req.body.assignedBranchId) > 0
                    ? Number(req.body.assignedBranchId)
                    : null,
              }
            : {}),
          ...(req.body?.password ? { password: String(req.body.password) } : {}),
        },
        req.authUser!.uid,
        req.authUser!.email
      );
      res.json({ user: updated });
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Unable to update user.' });
    }
  });

  app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    try {
      await deleteUserByAdmin(userId, req.authUser!.uid, req.authUser!.email);
      res.json({ deleted: true });
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Unable to delete user.' });
    }
  });

  // --- Admin-Only Categories ---
  app.post('/api/categories', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const err = validateCategoryInput(req.body || {});
    if (err) return res.status(400).json({ error: err });
    try {
      const created = await createCategory(
        req.authUser!.uid,
        req.authUser!.email,
        {
          name: String(req.body.name),
          scope: req.body.scope,
        }
      );
      res.status(201).json(created);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to create category.' });
    }
  });

  app.delete('/api/categories/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const categoryId = Number(req.params.id);
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      return res.status(400).json({ error: 'Invalid category ID.' });
    }
    try {
      await deleteCategory(req.authUser!.uid, req.authUser!.email, categoryId);
      res.json({ deleted: true });
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to delete category.' });
    }
  });

  // --- Admin-Only Branches ---
  app.post('/api/branches', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const err = validateBranchInput(req.body || {});
    if (err) return res.status(400).json({ error: err });
    try {
      const created = await createBranch(
        req.authUser!.uid,
        req.authUser!.email,
        {
          name: req.body.name,
          type: req.body.type,
          location: req.body.location,
          managerName: req.body.managerName || '',
        }
      );
      res.status(201).json(created);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to create branch.' });
    }
  });

  app.delete('/api/branches/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const branchId = Number(req.params.id);
    if (!Number.isInteger(branchId) || branchId <= 0) {
      return res.status(400).json({ error: 'Invalid branch ID.' });
    }
    try {
      await deleteBranch(req.authUser!.uid, req.authUser!.email, branchId);
      res.json({ deleted: true });
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to delete branch.' });
    }
  });

  // --- Expenses ---
  app.post('/api/expenses', requireAuth, async (req: AuthRequest, res) => {
    const body = {
      ...req.body,
      branchId: Number(req.body?.branchId),
      amount: Number(req.body?.amount),
    };
    const err = validateExpenseInput(body);
    if (err) return res.status(400).json({ error: err });
    try {
      const authUser = req.authUser!;
      const created = await createExpense(
        authUser.uid,
        authUser.email,
        authUser.role === 'admin' ? null : authUser.assignedBranchId,
        {
          branchId: body.branchId,
          expenseDate: body.expenseDate,
          category: body.category,
          description: body.description,
          amount: body.amount,
          paymentMethod: body.paymentMethod,
          referenceNo: body.referenceNo || '',
        }
      );
      res.status(201).json(created);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to log expense.' });
    }
  });

  app.delete('/api/expenses/:id', requireAuth, async (req: AuthRequest, res) => {
    const expenseId = Number(req.params.id);
    if (!Number.isInteger(expenseId) || expenseId <= 0) {
      return res.status(400).json({ error: 'Invalid expense ID.' });
    }
    try {
      const authUser = req.authUser!;
      await deleteExpense(
        authUser.uid,
        authUser.email,
        authUser.role === 'admin',
        authUser.role === 'admin' ? null : authUser.assignedBranchId,
        expenseId
      );
      res.json({ deleted: true });
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to delete expense.' });
    }
  });

  // --- Inventory (Admin creates/deletes items; Staff & Admin adjust counts) ---
  app.post('/api/inventory', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const body = {
      ...req.body,
      branchId: Number(req.body?.branchId),
      quantity: Number(req.body?.quantity),
      reorderLevel: Number(req.body?.reorderLevel ?? 5),
      unitCost: Number(req.body?.unitCost ?? 0),
    };
    const err = validateInventoryInput(body);
    if (err) return res.status(400).json({ error: err });
    try {
      const created = await createInventoryItem(
        req.authUser!.uid,
        req.authUser!.email,
        {
          branchId: body.branchId,
          sku: body.sku,
          name: body.name,
          category: body.category,
          quantity: body.quantity,
          unit: body.unit || 'pcs',
          reorderLevel: body.reorderLevel,
          unitCost: body.unitCost,
        }
      );
      res.status(201).json(created);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to create inventory item.' });
    }
  });

  app.patch('/api/inventory/:id', requireAuth, async (req: AuthRequest, res) => {
    const itemId = Number(req.params.id);
    const quantity = Number(req.body?.quantity);
    if (!Number.isInteger(itemId) || itemId <= 0 || !Number.isFinite(quantity) || quantity < 0) {
      return res.status(400).json({ error: 'Invalid inventory adjustment.' });
    }
    try {
      const authUser = req.authUser!;
      const updated = await updateInventoryQuantity(
        authUser.uid,
        authUser.email,
        authUser.role === 'admin' ? null : authUser.assignedBranchId,
        itemId,
        quantity
      );
      res.json(updated);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to adjust inventory.' });
    }
  });

  app.delete('/api/inventory/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const itemId = Number(req.params.id);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      return res.status(400).json({ error: 'Invalid inventory item ID.' });
    }
    try {
      await deleteInventoryItem(req.authUser!.uid, req.authUser!.email, itemId);
      res.json({ deleted: true });
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to delete inventory item.' });
    }
  });

  // --- Worker Payroll ---
  app.post('/api/worker-payments', requireAuth, async (req: AuthRequest, res) => {
    const body = {
      ...req.body,
      branchId: Number(req.body?.branchId),
      amount: Number(req.body?.amount),
    };
    const err = validateWorkerPaymentInput(body);
    if (err) return res.status(400).json({ error: err });
    try {
      const authUser = req.authUser!;
      const created = await createWorkerPayment(
        authUser.uid,
        authUser.email,
        authUser.role === 'admin' ? null : authUser.assignedBranchId,
        {
          branchId: body.branchId,
          workerName: body.workerName,
          workerRole: body.workerRole,
          paymentDate: body.paymentDate,
          periodLabel: body.periodLabel || 'Daily Shift',
          amount: body.amount,
          paymentMethod: body.paymentMethod,
          status: body.status || 'paid',
          notes: body.notes || '',
        }
      );
      res.status(201).json(created);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to record worker payment.' });
    }
  });

  app.patch('/api/worker-payments/:id', requireAuth, async (req: AuthRequest, res) => {
    const paymentId = Number(req.params.id);
    const status = req.body?.status;
    if (!Number.isInteger(paymentId) || paymentId <= 0 || !['paid', 'pending'].includes(status)) {
      return res.status(400).json({ error: 'Invalid payment status update.' });
    }
    try {
      const authUser = req.authUser!;
      const updated = await updateWorkerPaymentStatus(
        authUser.uid,
        authUser.email,
        authUser.role === 'admin' ? null : authUser.assignedBranchId,
        paymentId,
        status
      );
      res.json(updated);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to update worker payment.' });
    }
  });

  // --- Equipment (Admin registers; Staff & Admin update status) ---
  app.post('/api/equipment', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const body = {
      ...req.body,
      branchId: Number(req.body?.branchId),
    };
    const err = validateEquipmentInput(body);
    if (err) return res.status(400).json({ error: err });
    try {
      const created = await createEquipment(
        req.authUser!.uid,
        req.authUser!.email,
        {
          branchId: body.branchId,
          assetCode: body.assetCode,
          name: body.name,
          category: body.category,
          status: body.status,
          assignedTo: body.assignedTo || '',
          lastCheckedDate: body.lastCheckedDate,
          notes: body.notes || '',
        }
      );
      res.status(201).json(created);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to register equipment.' });
    }
  });

  app.patch('/api/equipment/:id', requireAuth, async (req: AuthRequest, res) => {
    const equipmentId = Number(req.params.id);
    const status = req.body?.status;
    if (
      !Number.isInteger(equipmentId) ||
      equipmentId <= 0 ||
      !['operational', 'deployed', 'maintenance', 'out_of_service'].includes(status)
    ) {
      return res.status(400).json({ error: 'Invalid equipment status update.' });
    }
    try {
      const authUser = req.authUser!;
      const updated = await updateEquipmentStatus(
        authUser.uid,
        authUser.email,
        authUser.role === 'admin' ? null : authUser.assignedBranchId,
        equipmentId,
        {
          status,
          assignedTo: req.body?.assignedTo,
          lastCheckedDate: req.body?.lastCheckedDate,
          notes: req.body?.notes,
        }
      );
      res.json(updated);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to update equipment.' });
    }
  });

  // --- Server-proxied Google Sheets endpoints (OAuth token remains client-side and passes via header) ---
  app.post('/api/sheets/create', requireAuth, async (req, res) => {
    const googleToken = String(req.headers['x-google-access-token'] || '').trim();
    if (!googleToken) {
      return res.status(400).json({ error: 'Missing Google Sheets access token.' });
    }
    const title = String(req.body?.title || '').trim();
    const sheets = Array.isArray(req.body?.sheets)
      ? (req.body.sheets as WorksheetData[])
      : [];
    if (!title || sheets.length === 0) {
      return res.status(400).json({ error: 'Spreadsheet title and sheets are required.' });
    }
    try {
      const created = await createGoogleSpreadsheet(googleToken, title, sheets);
      res.status(201).json(created);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Unable to create Google Sheet.' });
    }
  });

  app.post('/api/sheets/inspect', requireAuth, async (req, res) => {
    const googleToken = String(req.headers['x-google-access-token'] || '').trim();
    if (!googleToken) {
      return res.status(400).json({ error: 'Missing Google Sheets access token.' });
    }
    const spreadsheetId = String(req.body?.spreadsheetId || '').trim();
    if (!/^[a-zA-Z0-9_-]{15,}$/.test(spreadsheetId)) {
      return res.status(400).json({ error: 'Invalid Google Spreadsheet ID.' });
    }
    try {
      const info = await getGoogleSpreadsheetMetadata(googleToken, spreadsheetId);
      res.json(info);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Unable to inspect Google Sheet.' });
    }
  });

  app.post('/api/sheets/sync', requireAuth, async (req, res) => {
    const googleToken = String(req.headers['x-google-access-token'] || '').trim();
    if (!googleToken) {
      return res.status(400).json({ error: 'Missing Google Sheets access token.' });
    }
    const existing = req.body?.existing;
    const sheets = Array.isArray(req.body?.sheets)
      ? (req.body.sheets as WorksheetData[])
      : [];
    if (!existing?.spreadsheetId || sheets.length === 0) {
      return res.status(400).json({ error: 'Target spreadsheet info and sheets are required.' });
    }
    try {
      const synced = await syncToExistingGoogleSpreadsheet(
        googleToken,
        existing,
        sheets
      );
      res.json(synced);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Unable to sync Google Sheet.' });
    }
  });

  // --- Admin-Only MCP Connections Token Management ---
  app.get('/api/admin/mcp-tokens', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const tokens = await listMcpTokens();
      res.json({ tokens });
    } catch (error: any) {
      res.status(500).json({ error: error?.message || 'Unable to list MCP tokens.' });
    }
  });

  app.post('/api/admin/mcp-tokens', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const created = await createMcpTokenRecord({
        label: String(req.body?.label || ''),
        permissions: req.body?.permissions === 'read_write' ? 'read_write' : 'read',
        actorUid: req.authUser!.uid,
        actorEmail: req.authUser!.email,
      });
      res.status(201).json(created);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Unable to create MCP token.' });
    }
  });

  app.delete('/api/admin/mcp-tokens/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const tokenId = Number(req.params.id);
    if (!Number.isInteger(tokenId) || tokenId <= 0) {
      return res.status(400).json({ error: 'Invalid token ID.' });
    }
    try {
      await revokeMcpToken(tokenId, req.authUser!.uid, req.authUser!.email);
      res.json({ revoked: true });
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Unable to revoke MCP token.' });
    }
  });

  // --- Model Context Protocol (MCP) JSON-RPC 2.0 Streamable Endpoint ---
  app.post('/mcp', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        error: { code: -32001, message: 'Unauthorized: Missing MCP Bearer token' },
      });
    }
    const rawToken = authHeader.slice('Bearer '.length).trim();
    const tokenRow = await authenticateMcpToken(rawToken);
    if (!tokenRow) {
      return res.status(401).json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        error: { code: -32001, message: 'Unauthorized: Invalid or revoked MCP token' },
      });
    }

    try {
      const rpcResponse = await handleMcpJsonRpc(req.body || {}, {
        permissions: tokenRow.permissions === 'read_write' ? 'read_write' : 'read',
        actorEmail: `mcp:${tokenRow.label}`,
        loadWorkspace: () => getWorkspaceData(null),
        recordExpense: (input) =>
          createExpense(`mcp:${tokenRow.id}`, `mcp:${tokenRow.label}`, null, input),
      });

      if (rpcResponse === null) {
        return res.status(204).end();
      }
      return res.json(rpcResponse);
    } catch (error: any) {
      return res.status(500).json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        error: {
          code: -32603,
          message: error?.message || 'Internal MCP server error',
        },
      });
    }
  });

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BranchLedger server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
