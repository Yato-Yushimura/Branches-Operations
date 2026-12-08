import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs,
  branches,
  equipment,
  expenses,
  inventoryItems,
  workerPayments,
} from './schema.ts';
import { INITIAL_SANDBOX_DATA } from '../utils/seedData.ts';

function wrapDbError(context: string, error: unknown): never {
  console.error(`${context}:`, error);
  throw new Error(`${context}. Please try again.`, { cause: error });
}

export async function ensureDefaultWorkspace(ownerUid: string, email: string) {
  try {
    const existingBranches = await db
      .select()
      .from(branches)
      .where(eq(branches.ownerUid, ownerUid))
      .orderBy(branches.id);

    if (existingBranches.length > 0) {
      return;
    }

    const branchIdMap = new Map<number, number>();
    for (const b of INITIAL_SANDBOX_DATA.branches) {
      const [inserted] = await db
        .insert(branches)
        .values({
          ownerUid,
          name: b.name,
          type: b.type,
          location: b.location,
          managerName: b.managerName,
          isActive: b.isActive,
        })
        .returning();
      branchIdMap.set(b.id, inserted.id);
    }

    for (const item of INITIAL_SANDBOX_DATA.inventory) {
      const mappedBranchId = branchIdMap.get(item.branchId);
      if (!mappedBranchId) continue;
      await db.insert(inventoryItems).values({
        ownerUid,
        branchId: mappedBranchId,
        sku: item.sku,
        name: item.name,
        category: item.category,
        quantity: item.quantity,
        unit: item.unit,
        reorderLevel: item.reorderLevel,
        unitCost: item.unitCost,
      });
    }

    for (const exp of INITIAL_SANDBOX_DATA.expenses) {
      const mappedBranchId = branchIdMap.get(exp.branchId);
      if (!mappedBranchId) continue;
      await db.insert(expenses).values({
        ownerUid,
        branchId: mappedBranchId,
        expenseDate: exp.expenseDate,
        category: exp.category,
        description: exp.description,
        amount: exp.amount,
        paymentMethod: exp.paymentMethod,
        referenceNo: exp.referenceNo,
        createdByEmail: email || exp.createdByEmail,
      });
    }

    for (const pay of INITIAL_SANDBOX_DATA.workerPayments) {
      const mappedBranchId = branchIdMap.get(pay.branchId);
      if (!mappedBranchId) continue;
      await db.insert(workerPayments).values({
        ownerUid,
        branchId: mappedBranchId,
        workerName: pay.workerName,
        workerRole: pay.workerRole,
        paymentDate: pay.paymentDate,
        periodLabel: pay.periodLabel,
        amount: pay.amount,
        paymentMethod: pay.paymentMethod,
        status: pay.status,
        notes: pay.notes,
      });
    }

    for (const eqRow of INITIAL_SANDBOX_DATA.equipment) {
      const mappedBranchId = branchIdMap.get(eqRow.branchId);
      if (!mappedBranchId) continue;
      await db.insert(equipment).values({
        ownerUid,
        branchId: mappedBranchId,
        assetCode: eqRow.assetCode,
        name: eqRow.name,
        category: eqRow.category,
        status: eqRow.status,
        assignedTo: eqRow.assignedTo,
        lastCheckedDate: eqRow.lastCheckedDate,
        notes: eqRow.notes,
      });
    }

    await db.insert(activityLogs).values({
      ownerUid,
      branchId: branchIdMap.get(1) ?? null,
      entityType: 'workspace',
      action: 'initialized',
      summary: 'Initialized multi-branch operations workspace (Warehouse, Retail Store, Project Site)',
      actorEmail: email || 'manager@branchledger.ph',
    });
  } catch (error) {
    wrapDbError('Failed to initialize workspace records', error);
  }
}

export async function getWorkspaceData(ownerUid: string, email: string) {
  try {
    await ensureDefaultWorkspace(ownerUid, email);

    const [
      branchRows,
      inventoryRows,
      expenseRows,
      payrollRows,
      equipmentRows,
      logRows,
    ] = await Promise.all([
      db
        .select()
        .from(branches)
        .where(eq(branches.ownerUid, ownerUid))
        .orderBy(branches.id),
      db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.ownerUid, ownerUid))
        .orderBy(desc(inventoryItems.updatedAt), desc(inventoryItems.id)),
      db
        .select()
        .from(expenses)
        .where(eq(expenses.ownerUid, ownerUid))
        .orderBy(desc(expenses.expenseDate), desc(expenses.id)),
      db
        .select()
        .from(workerPayments)
        .where(eq(workerPayments.ownerUid, ownerUid))
        .orderBy(desc(workerPayments.paymentDate), desc(workerPayments.id)),
      db
        .select()
        .from(equipment)
        .where(eq(equipment.ownerUid, ownerUid))
        .orderBy(desc(equipment.updatedAt), desc(equipment.id)),
      db
        .select()
        .from(activityLogs)
        .where(eq(activityLogs.ownerUid, ownerUid))
        .orderBy(desc(activityLogs.createdAt), desc(activityLogs.id))
        .limit(80),
    ]);

    return {
      branches: branchRows,
      inventory: inventoryRows,
      expenses: expenseRows,
      workerPayments: payrollRows,
      equipment: equipmentRows,
      activityLogs: logRows,
    };
  } catch (error) {
    wrapDbError('Failed to fetch workspace operations data', error);
  }
}

async function assertBranchOwned(ownerUid: string, branchId: number) {
  const [branch] = await db
    .select()
    .from(branches)
    .where(and(eq(branches.id, branchId), eq(branches.ownerUid, ownerUid)));
  if (!branch) {
    throw new Error('Branch not found or access denied.');
  }
  return branch;
}

export async function createBranch(
  ownerUid: string,
  actorEmail: string,
  input: { name: string; type: string; location: string; managerName: string }
) {
  try {
    const [created] = await db
      .insert(branches)
      .values({
        ownerUid,
        name: input.name.trim(),
        type: input.type,
        location: input.location.trim(),
        managerName: input.managerName.trim(),
        isActive: true,
      })
      .returning();

    await db.insert(activityLogs).values({
      ownerUid,
      branchId: created.id,
      entityType: 'branch',
      action: 'created',
      summary: `Added branch "${created.name}" (${created.type}) at ${created.location}`,
      actorEmail,
    });

    return created;
  } catch (error) {
    wrapDbError('Failed to create branch', error);
  }
}

export async function createExpense(
  ownerUid: string,
  actorEmail: string,
  input: {
    branchId: number;
    expenseDate: string;
    category: string;
    description: string;
    amount: number;
    paymentMethod: string;
    referenceNo: string;
  }
) {
  try {
    const branch = await assertBranchOwned(ownerUid, input.branchId);
    const [created] = await db
      .insert(expenses)
      .values({
        ownerUid,
        branchId: input.branchId,
        expenseDate: input.expenseDate.trim(),
        category: input.category.trim(),
        description: input.description.trim(),
        amount: Number(input.amount),
        paymentMethod: input.paymentMethod,
        referenceNo: input.referenceNo.trim(),
        createdByEmail: actorEmail,
      })
      .returning();

    await db.insert(activityLogs).values({
      ownerUid,
      branchId: branch.id,
      entityType: 'expense',
      action: 'created',
      summary: `Logged ₱${Number(created.amount).toLocaleString('en-PH', {
        minimumFractionDigits: 2,
      })} (${created.paymentMethod.toUpperCase()}) at ${branch.name}: ${created.description}`,
      actorEmail,
    });

    return created;
  } catch (error) {
    wrapDbError('Failed to create expense entry', error);
  }
}

export async function deleteExpense(
  ownerUid: string,
  actorEmail: string,
  expenseId: number
) {
  try {
    const [deleted] = await db
      .delete(expenses)
      .where(and(eq(expenses.id, expenseId), eq(expenses.ownerUid, ownerUid)))
      .returning();

    if (!deleted) {
      throw new Error('Expense record not found.');
    }

    await db.insert(activityLogs).values({
      ownerUid,
      branchId: deleted.branchId,
      entityType: 'expense',
      action: 'deleted',
      summary: `Removed expense entry: ${deleted.description}`,
      actorEmail,
    });

    return deleted;
  } catch (error) {
    wrapDbError('Failed to delete expense entry', error);
  }
}

export async function createInventoryItem(
  ownerUid: string,
  actorEmail: string,
  input: {
    branchId: number;
    sku: string;
    name: string;
    category: string;
    quantity: number;
    unit: string;
    reorderLevel: number;
    unitCost: number;
  }
) {
  try {
    const branch = await assertBranchOwned(ownerUid, input.branchId);
    const [created] = await db
      .insert(inventoryItems)
      .values({
        ownerUid,
        branchId: input.branchId,
        sku: input.sku.trim().toUpperCase(),
        name: input.name.trim(),
        category: input.category.trim(),
        quantity: Math.round(Number(input.quantity)),
        unit: input.unit.trim() || 'pcs',
        reorderLevel: Math.round(Number(input.reorderLevel)),
        unitCost: Number(input.unitCost),
      })
      .returning();

    await db.insert(activityLogs).values({
      ownerUid,
      branchId: branch.id,
      entityType: 'inventory',
      action: 'created',
      summary: `Added inventory SKU ${created.sku} (${created.name}) — ${created.quantity} ${created.unit} at ${branch.name}`,
      actorEmail,
    });

    return created;
  } catch (error) {
    wrapDbError('Failed to add inventory item', error);
  }
}

export async function updateInventoryQuantity(
  ownerUid: string,
  actorEmail: string,
  itemId: number,
  quantity: number
) {
  try {
    const [updated] = await db
      .update(inventoryItems)
      .set({
        quantity: Math.max(0, Math.round(Number(quantity))),
        updatedAt: new Date(),
      })
      .where(
        and(eq(inventoryItems.id, itemId), eq(inventoryItems.ownerUid, ownerUid))
      )
      .returning();

    if (!updated) {
      throw new Error('Inventory item not found.');
    }

    await db.insert(activityLogs).values({
      ownerUid,
      branchId: updated.branchId,
      entityType: 'inventory',
      action: 'stock_adjusted',
      summary: `Adjusted ${updated.sku} (${updated.name}) stock to ${updated.quantity} ${updated.unit}`,
      actorEmail,
    });

    return updated;
  } catch (error) {
    wrapDbError('Failed to update inventory quantity', error);
  }
}

export async function createWorkerPayment(
  ownerUid: string,
  actorEmail: string,
  input: {
    branchId: number;
    workerName: string;
    workerRole: string;
    paymentDate: string;
    periodLabel: string;
    amount: number;
    paymentMethod: string;
    status: string;
    notes: string;
  }
) {
  try {
    const branch = await assertBranchOwned(ownerUid, input.branchId);
    const [created] = await db
      .insert(workerPayments)
      .values({
        ownerUid,
        branchId: input.branchId,
        workerName: input.workerName.trim(),
        workerRole: input.workerRole.trim(),
        paymentDate: input.paymentDate.trim(),
        periodLabel: input.periodLabel.trim() || 'Daily Shift',
        amount: Number(input.amount),
        paymentMethod: input.paymentMethod,
        status: input.status === 'pending' ? 'pending' : 'paid',
        notes: input.notes.trim(),
      })
      .returning();

    await db.insert(activityLogs).values({
      ownerUid,
      branchId: branch.id,
      entityType: 'worker_payment',
      action: 'created',
      summary: `Recorded worker payment of ₱${Number(created.amount).toLocaleString(
        'en-PH',
        { minimumFractionDigits: 2 }
      )} (${created.paymentMethod.toUpperCase()}, ${created.status}) for ${created.workerName}`,
      actorEmail,
    });

    return created;
  } catch (error) {
    wrapDbError('Failed to record worker payment', error);
  }
}

export async function updateWorkerPaymentStatus(
  ownerUid: string,
  actorEmail: string,
  paymentId: number,
  status: string
) {
  try {
    const safeStatus = status === 'pending' ? 'pending' : 'paid';
    const [updated] = await db
      .update(workerPayments)
      .set({ status: safeStatus })
      .where(
        and(
          eq(workerPayments.id, paymentId),
          eq(workerPayments.ownerUid, ownerUid)
        )
      )
      .returning();

    if (!updated) {
      throw new Error('Worker payment record not found.');
    }

    await db.insert(activityLogs).values({
      ownerUid,
      branchId: updated.branchId,
      entityType: 'worker_payment',
      action: 'status_updated',
      summary: `Marked payroll for ${updated.workerName} as ${safeStatus}`,
      actorEmail,
    });

    return updated;
  } catch (error) {
    wrapDbError('Failed to update worker payment status', error);
  }
}

export async function createEquipment(
  ownerUid: string,
  actorEmail: string,
  input: {
    branchId: number;
    assetCode: string;
    name: string;
    category: string;
    status: string;
    assignedTo: string;
    lastCheckedDate: string;
    notes: string;
  }
) {
  try {
    const branch = await assertBranchOwned(ownerUid, input.branchId);
    const [created] = await db
      .insert(equipment)
      .values({
        ownerUid,
        branchId: input.branchId,
        assetCode: input.assetCode.trim().toUpperCase(),
        name: input.name.trim(),
        category: input.category.trim(),
        status: input.status,
        assignedTo: input.assignedTo.trim(),
        lastCheckedDate: input.lastCheckedDate.trim(),
        notes: input.notes.trim(),
      })
      .returning();

    await db.insert(activityLogs).values({
      ownerUid,
      branchId: branch.id,
      entityType: 'equipment',
      action: 'created',
      summary: `Registered equipment ${created.assetCode} (${created.name}) at ${branch.name}`,
      actorEmail,
    });

    return created;
  } catch (error) {
    wrapDbError('Failed to register equipment', error);
  }
}

export async function updateEquipmentStatus(
  ownerUid: string,
  actorEmail: string,
  equipmentId: number,
  input: {
    status: string;
    assignedTo?: string;
    lastCheckedDate?: string;
    notes?: string;
  }
) {
  try {
    const [updated] = await db
      .update(equipment)
      .set({
        status: input.status,
        ...(input.assignedTo !== undefined ? { assignedTo: input.assignedTo.trim() } : {}),
        ...(input.lastCheckedDate !== undefined
          ? { lastCheckedDate: input.lastCheckedDate.trim() }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes.trim() } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(equipment.id, equipmentId), eq(equipment.ownerUid, ownerUid))
      )
      .returning();

    if (!updated) {
      throw new Error('Equipment record not found.');
    }

    await db.insert(activityLogs).values({
      ownerUid,
      branchId: updated.branchId,
      entityType: 'equipment',
      action: 'status_updated',
      summary: `Updated ${updated.assetCode} (${updated.name}) status to ${updated.status}`,
      actorEmail,
    });

    return updated;
  } catch (error) {
    wrapDbError('Failed to update equipment status', error);
  }
}
