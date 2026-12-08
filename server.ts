import express from 'express';
import dotenv from 'dotenv';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  createBranch,
  createEquipment,
  createExpense,
  createInventoryItem,
  createWorkerPayment,
  deleteExpense,
  getWorkspaceData,
  updateEquipmentStatus,
  updateInventoryQuantity,
  updateWorkerPaymentStatus,
} from './src/db/operations.ts';
import {
  buildLedgerCsv,
  computeAutomatedReport,
  validateBranchInput,
  validateEquipmentInput,
  validateExpenseInput,
  validateInventoryInput,
  validateWorkerPaymentInput,
  type BranchRecord,
  type EquipmentRecord,
  type ExpenseRecord,
  type InventoryItemRecord,
  type WorkerPaymentRecord,
} from './src/utils/ledger.ts';

dotenv.config();

const PORT = 3000;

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
          console.error('Python report engine error:', stderr || error.message);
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
        engineLabel: 'TypeScript Fallback Report Engine',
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
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/workspace', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || '';
      const raw = await getWorkspaceData(uid, email);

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
        ...serialized,
        report,
      });
    } catch (error: any) {
      console.error('Failed to load workspace:', error);
      res
        .status(500)
        .json({ error: error.message || 'Failed to load workspace data.' });
    }
  });

  app.post('/api/reports/export', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || '';
      const branchIdFilter =
        typeof req.body?.branchId === 'number' ? req.body.branchId : null;
      const raw = await getWorkspaceData(uid, email);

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
      console.error('Failed to generate automated report:', error);
      res
        .status(500)
        .json({ error: error.message || 'Failed to generate automated report.' });
    }
  });

  app.post('/api/branches', requireAuth, async (req: AuthRequest, res) => {
    const err = validateBranchInput(req.body || {});
    if (err) return res.status(400).json({ error: err });
    try {
      const created = await createBranch(
        req.user!.uid,
        req.user!.email || '',
        {
          name: req.body.name,
          type: req.body.type,
          location: req.body.location,
          managerName: req.body.managerName || '',
        }
      );
      res.status(201).json(created);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to create branch.' });
    }
  });

  app.post('/api/expenses', requireAuth, async (req: AuthRequest, res) => {
    const body = {
      ...req.body,
      branchId: Number(req.body?.branchId),
      amount: Number(req.body?.amount),
    };
    const err = validateExpenseInput(body);
    if (err) return res.status(400).json({ error: err });
    try {
      const created = await createExpense(
        req.user!.uid,
        req.user!.email || '',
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
      res.status(500).json({ error: error.message || 'Failed to log expense.' });
    }
  });

  app.delete('/api/expenses/:id', requireAuth, async (req: AuthRequest, res) => {
    const expenseId = Number(req.params.id);
    if (!Number.isInteger(expenseId) || expenseId <= 0) {
      return res.status(400).json({ error: 'Invalid expense ID.' });
    }
    try {
      await deleteExpense(req.user!.uid, req.user!.email || '', expenseId);
      res.json({ deleted: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to delete expense.' });
    }
  });

  app.post('/api/inventory', requireAuth, async (req: AuthRequest, res) => {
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
        req.user!.uid,
        req.user!.email || '',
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
      res.status(500).json({ error: error.message || 'Failed to create inventory item.' });
    }
  });

  app.patch('/api/inventory/:id', requireAuth, async (req: AuthRequest, res) => {
    const itemId = Number(req.params.id);
    const quantity = Number(req.body?.quantity);
    if (!Number.isInteger(itemId) || itemId <= 0 || !Number.isFinite(quantity) || quantity < 0) {
      return res.status(400).json({ error: 'Invalid inventory adjustment.' });
    }
    try {
      const updated = await updateInventoryQuantity(
        req.user!.uid,
        req.user!.email || '',
        itemId,
        quantity
      );
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to adjust inventory.' });
    }
  });

  app.post('/api/worker-payments', requireAuth, async (req: AuthRequest, res) => {
    const body = {
      ...req.body,
      branchId: Number(req.body?.branchId),
      amount: Number(req.body?.amount),
    };
    const err = validateWorkerPaymentInput(body);
    if (err) return res.status(400).json({ error: err });
    try {
      const created = await createWorkerPayment(
        req.user!.uid,
        req.user!.email || '',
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
      res.status(500).json({ error: error.message || 'Failed to record worker payment.' });
    }
  });

  app.patch('/api/worker-payments/:id', requireAuth, async (req: AuthRequest, res) => {
    const paymentId = Number(req.params.id);
    const status = req.body?.status;
    if (!Number.isInteger(paymentId) || paymentId <= 0 || !['paid', 'pending'].includes(status)) {
      return res.status(400).json({ error: 'Invalid payment status update.' });
    }
    try {
      const updated = await updateWorkerPaymentStatus(
        req.user!.uid,
        req.user!.email || '',
        paymentId,
        status
      );
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to update worker payment.' });
    }
  });

  app.post('/api/equipment', requireAuth, async (req: AuthRequest, res) => {
    const body = {
      ...req.body,
      branchId: Number(req.body?.branchId),
    };
    const err = validateEquipmentInput(body);
    if (err) return res.status(400).json({ error: err });
    try {
      const created = await createEquipment(
        req.user!.uid,
        req.user!.email || '',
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
      res.status(500).json({ error: error.message || 'Failed to register equipment.' });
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
      const updated = await updateEquipmentStatus(
        req.user!.uid,
        req.user!.email || '',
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
      res.status(500).json({ error: error.message || 'Failed to update equipment.' });
    }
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
