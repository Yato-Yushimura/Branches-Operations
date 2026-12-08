import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs,
  branches,
  categories,
  equipment,
  expenses,
  inventoryItems,
  mcpTokens,
  workerPayments,
} from './schema.ts';
import { generateMcpToken, hashMcpToken } from '../lib/security.ts';

function wrapDbError(context: string, error: unknown): never {
  console.error(`${context}:`, error);
  if (
    error instanceof Error &&
    (error.message.includes('not found') ||
      error.message.includes('already exists') ||
      error.message.includes('Invalid') ||
      error.message.includes('Access restricted') ||
      error.message.includes('Forbidden'))
  ) {
    throw error;
  }
  throw new Error(`${context}. Please try again.`);
}

export async function getWorkspaceData(assignedBranchId: number | null = null) {
  try {
    const [
      branchRows,
      categoryRows,
      inventoryRows,
      expenseRows,
      payrollRows,
      equipmentRows,
      logRows,
    ] = await Promise.all([
      assignedBranchId
        ? db.select().from(branches).where(eq(branches.id, assignedBranchId)).orderBy(branches.id)
        : db.select().from(branches).orderBy(branches.id),
      db.select().from(categories).orderBy(asc(categories.scope), asc(categories.name)),
      assignedBranchId
        ? db
            .select()
            .from(inventoryItems)
            .where(eq(inventoryItems.branchId, assignedBranchId))
            .orderBy(desc(inventoryItems.updatedAt), desc(inventoryItems.id))
        : db
            .select()
            .from(inventoryItems)
            .orderBy(desc(inventoryItems.updatedAt), desc(inventoryItems.id)),
      assignedBranchId
        ? db
            .select()
            .from(expenses)
            .where(eq(expenses.branchId, assignedBranchId))
            .orderBy(desc(expenses.expenseDate), desc(expenses.id))
        : db
            .select()
            .from(expenses)
            .orderBy(desc(expenses.expenseDate), desc(expenses.id)),
      assignedBranchId
        ? db
            .select()
            .from(workerPayments)
            .where(eq(workerPayments.branchId, assignedBranchId))
            .orderBy(desc(workerPayments.paymentDate), desc(workerPayments.id))
        : db
            .select()
            .from(workerPayments)
            .orderBy(desc(workerPayments.paymentDate), desc(workerPayments.id)),
      assignedBranchId
        ? db
            .select()
            .from(equipment)
            .where(eq(equipment.branchId, assignedBranchId))
            .orderBy(desc(equipment.updatedAt), desc(equipment.id))
        : db
            .select()
            .from(equipment)
            .orderBy(desc(equipment.updatedAt), desc(equipment.id)),
      assignedBranchId
        ? db
            .select()
            .from(activityLogs)
            .where(eq(activityLogs.branchId, assignedBranchId))
            .orderBy(desc(activityLogs.createdAt), desc(activityLogs.id))
            .limit(80)
        : db
            .select()
            .from(activityLogs)
            .orderBy(desc(activityLogs.createdAt), desc(activityLogs.id))
            .limit(80),
    ]);

    return {
      branches: branchRows,
      categories: categoryRows,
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

async function assertBranchAccessible(
  branchId: number,
  assignedBranchId: number | null
) {
  if (assignedBranchId && assignedBranchId !== branchId) {
    throw new Error('Forbidden: Access restricted to your assigned branch.');
  }
  const [branch] = await db
    .select()
    .from(branches)
    .where(eq(branches.id, branchId));
  if (!branch) {
    throw new Error('Branch not found.');
  }
  return branch;
}

// --- Categories (Admin-managed) ---
export async function createCategory(
  actorUid: string,
  actorEmail: string,
  input: { name: string; scope: 'expense' | 'inventory' | 'equipment' }
) {
  try {
    const cleanName = input.name.trim();
    const existing = await db
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.scope, input.scope),
          sql`lower(${categories.name}) = ${cleanName.toLowerCase()}`
        )
      );
    if (existing.length > 0) {
      throw new Error(`Category "${cleanName}" already exists under ${input.scope}.`);
    }

    const [created] = await db
      .insert(categories)
      .values({
        name: cleanName,
        scope: input.scope,
        createdByEmail: actorEmail,
      })
      .returning();

    await db.insert(activityLogs).values({
      ownerUid: actorUid,
      branchId: null,
      entityType: 'category',
      action: 'created',
      summary: `Admin added ${created.scope} category "${created.name}"`,
      actorEmail,
    });

    return created;
  } catch (error) {
    wrapDbError('Failed to create category', error);
  }
}

export async function deleteCategory(
  actorUid: string,
  actorEmail: string,
  categoryId: number
) {
  try {
    const [deleted] = await db
      .delete(categories)
      .where(eq(categories.id, categoryId))
      .returning();
    if (!deleted) {
      throw new Error('Category not found.');
    }
    await db.insert(activityLogs).values({
      ownerUid: actorUid,
      branchId: null,
      entityType: 'category',
      action: 'deleted',
      summary: `Admin removed ${deleted.scope} category "${deleted.name}"`,
      actorEmail,
    });
    return deleted;
  } catch (error) {
    wrapDbError('Failed to delete category', error);
  }
}

// --- Branches (Admin-managed) ---
export async function createBranch(
  actorUid: string,
  actorEmail: string,
  input: { name: string; type: string; location: string; managerName: string }
) {
  try {
    const [created] = await db
      .insert(branches)
      .values({
        ownerUid: actorUid,
        name: input.name.trim(),
        type: input.type,
        location: input.location.trim(),
        managerName: input.managerName.trim(),
        isActive: true,
      })
      .returning();

    await db.insert(activityLogs).values({
      ownerUid: actorUid,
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

export async function deleteBranch(
  actorUid: string,
  actorEmail: string,
  branchId: number
) {
  try {
    const [deleted] = await db
      .delete(branches)
      .where(eq(branches.id, branchId))
      .returning();
    if (!deleted) {
      throw new Error('Branch not found.');
    }
    await db.insert(activityLogs).values({
      ownerUid: actorUid,
      branchId: null,
      entityType: 'branch',
      action: 'deleted',
      summary: `Admin removed branch "${deleted.name}"`,
      actorEmail,
    });
    return deleted;
  } catch (error) {
    wrapDbError('Failed to delete branch', error);
  }
}

// --- Expenses ---
export async function createExpense(
  actorUid: string,
  actorEmail: string,
  assignedBranchId: number | null,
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
    const branch = await assertBranchAccessible(input.branchId, assignedBranchId);
    const [created] = await db
      .insert(expenses)
      .values({
        ownerUid: actorUid,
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
      ownerUid: actorUid,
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
  actorUid: string,
  actorEmail: string,
  isAdmin: boolean,
  assignedBranchId: number | null,
  expenseId: number
) {
  try {
    const [existing] = await db
      .select()
      .from(expenses)
      .where(eq(expenses.id, expenseId));
    if (!existing) {
      throw new Error('Expense record not found.');
    }
    if (assignedBranchId && existing.branchId !== assignedBranchId) {
      throw new Error('Forbidden: Access restricted to your assigned branch.');
    }
    if (!isAdmin && existing.ownerUid !== actorUid) {
      throw new Error('Forbidden: Only an administrator or the creator can remove this entry.');
    }

    const [deleted] = await db
      .delete(expenses)
      .where(eq(expenses.id, expenseId))
      .returning();

    await db.insert(activityLogs).values({
      ownerUid: actorUid,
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

// --- Inventory Items (Admin creates/deletes items; Staff & Admin adjust counts) ---
export async function createInventoryItem(
  actorUid: string,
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
    const branch = await assertBranchAccessible(input.branchId, null);
    const [created] = await db
      .insert(inventoryItems)
      .values({
        ownerUid: actorUid,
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
      ownerUid: actorUid,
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
  actorUid: string,
  actorEmail: string,
  assignedBranchId: number | null,
  itemId: number,
  quantity: number
) {
  try {
    const [existing] = await db
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.id, itemId));
    if (!existing) {
      throw new Error('Inventory item not found.');
    }
    if (assignedBranchId && existing.branchId !== assignedBranchId) {
      throw new Error('Forbidden: Access restricted to your assigned branch.');
    }

    const [updated] = await db
      .update(inventoryItems)
      .set({
        quantity: Math.max(0, Math.round(Number(quantity))),
        updatedAt: new Date(),
      })
      .where(eq(inventoryItems.id, itemId))
      .returning();

    await db.insert(activityLogs).values({
      ownerUid: actorUid,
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

export async function deleteInventoryItem(
  actorUid: string,
  actorEmail: string,
  itemId: number
) {
  try {
    const [deleted] = await db
      .delete(inventoryItems)
      .where(eq(inventoryItems.id, itemId))
      .returning();
    if (!deleted) {
      throw new Error('Inventory item not found.');
    }
    await db.insert(activityLogs).values({
      ownerUid: actorUid,
      branchId: deleted.branchId,
      entityType: 'inventory',
      action: 'deleted',
      summary: `Removed inventory item ${deleted.sku} (${deleted.name})`,
      actorEmail,
    });
    return deleted;
  } catch (error) {
    wrapDbError('Failed to delete inventory item', error);
  }
}

// --- Worker Payments ---
export async function createWorkerPayment(
  actorUid: string,
  actorEmail: string,
  assignedBranchId: number | null,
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
    const branch = await assertBranchAccessible(input.branchId, assignedBranchId);
    const [created] = await db
      .insert(workerPayments)
      .values({
        ownerUid: actorUid,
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
      ownerUid: actorUid,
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
  actorUid: string,
  actorEmail: string,
  assignedBranchId: number | null,
  paymentId: number,
  status: string
) {
  try {
    const [existing] = await db
      .select()
      .from(workerPayments)
      .where(eq(workerPayments.id, paymentId));
    if (!existing) {
      throw new Error('Worker payment record not found.');
    }
    if (assignedBranchId && existing.branchId !== assignedBranchId) {
      throw new Error('Forbidden: Access restricted to your assigned branch.');
    }

    const safeStatus = status === 'pending' ? 'pending' : 'paid';
    const [updated] = await db
      .update(workerPayments)
      .set({ status: safeStatus })
      .where(eq(workerPayments.id, paymentId))
      .returning();

    await db.insert(activityLogs).values({
      ownerUid: actorUid,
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

// --- Equipment (Admin registers; Staff & Admin update status) ---
export async function createEquipment(
  actorUid: string,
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
    const branch = await assertBranchAccessible(input.branchId, null);
    const [created] = await db
      .insert(equipment)
      .values({
        ownerUid: actorUid,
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
      ownerUid: actorUid,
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
  actorUid: string,
  actorEmail: string,
  assignedBranchId: number | null,
  equipmentId: number,
  input: {
    status: string;
    assignedTo?: string;
    lastCheckedDate?: string;
    notes?: string;
  }
) {
  try {
    const [existing] = await db
      .select()
      .from(equipment)
      .where(eq(equipment.id, equipmentId));
    if (!existing) {
      throw new Error('Equipment record not found.');
    }
    if (assignedBranchId && existing.branchId !== assignedBranchId) {
      throw new Error('Forbidden: Access restricted to your assigned branch.');
    }

    const [updated] = await db
      .update(equipment)
      .set({
        status: input.status,
        ...(input.assignedTo !== undefined
          ? { assignedTo: input.assignedTo.trim() }
          : {}),
        ...(input.lastCheckedDate !== undefined
          ? { lastCheckedDate: input.lastCheckedDate.trim() }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes.trim() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(equipment.id, equipmentId))
      .returning();

    await db.insert(activityLogs).values({
      ownerUid: actorUid,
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

// --- MCP Connection Tokens (Admin-managed) ---
export async function listMcpTokens() {
  const rows = await db
    .select({
      id: mcpTokens.id,
      label: mcpTokens.label,
      tokenPrefix: mcpTokens.tokenPrefix,
      permissions: mcpTokens.permissions,
      createdByEmail: mcpTokens.createdByEmail,
      isRevoked: mcpTokens.isRevoked,
      lastUsedAt: mcpTokens.lastUsedAt,
      createdAt: mcpTokens.createdAt,
    })
    .from(mcpTokens)
    .orderBy(desc(mcpTokens.id));

  return rows.map((r) => ({
    ...r,
    lastUsedAt: r.lastUsedAt ? r.lastUsedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function createMcpTokenRecord(input: {
  label: string;
  permissions: 'read' | 'read_write';
  actorUid: string;
  actorEmail: string;
}) {
  const cleanLabel = input.label.trim();
  if (cleanLabel.length < 2) {
    throw new Error('Connection label must be at least 2 characters.');
  }
  const { rawToken, prefix, hash } = generateMcpToken();
  const safePerm = input.permissions === 'read_write' ? 'read_write' : 'read';

  const [created] = await db
    .insert(mcpTokens)
    .values({
      label: cleanLabel,
      tokenPrefix: prefix,
      tokenHash: hash,
      permissions: safePerm,
      createdByEmail: input.actorEmail,
      isRevoked: false,
    })
    .returning();

  await db.insert(activityLogs).values({
    ownerUid: input.actorUid,
    branchId: null,
    entityType: 'mcp',
    action: 'created',
    summary: `Issued MCP connection token "${created.label}" (${created.permissions})`,
    actorEmail: input.actorEmail,
  });

  return {
    record: {
      id: created.id,
      label: created.label,
      tokenPrefix: created.tokenPrefix,
      permissions: created.permissions,
      createdByEmail: created.createdByEmail,
      isRevoked: created.isRevoked,
      lastUsedAt: null,
      createdAt: created.createdAt.toISOString(),
    },
    rawToken,
  };
}

export async function revokeMcpToken(
  tokenId: number,
  actorUid: string,
  actorEmail: string
) {
  const [updated] = await db
    .update(mcpTokens)
    .set({ isRevoked: true })
    .where(eq(mcpTokens.id, tokenId))
    .returning();
  if (!updated) {
    throw new Error('MCP token not found.');
  }
  await db.insert(activityLogs).values({
    ownerUid: actorUid,
    branchId: null,
    entityType: 'mcp',
    action: 'revoked',
    summary: `Revoked MCP connection token "${updated.label}"`,
    actorEmail,
  });
}

export async function authenticateMcpToken(rawToken: string) {
  const hash = hashMcpToken(rawToken);
  const [row] = await db
    .select()
    .from(mcpTokens)
    .where(and(eq(mcpTokens.tokenHash, hash), eq(mcpTokens.isRevoked, false)));

  if (!row) return null;

  await db
    .update(mcpTokens)
    .set({ lastUsedAt: new Date() })
    .where(eq(mcpTokens.id, row.id));

  return row;
}
