import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('staff'), // 'admin' | 'staff'
  passwordHash: text('password_hash'),
  assignedBranchId: integer('assigned_branch_id'),
  isActive: boolean('is_active').notNull().default(true),
  createdByEmail: text('created_by_email').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  scope: text('scope').notNull(), // 'expense' | 'inventory' | 'equipment'
  createdByEmail: text('created_by_email').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const mcpTokens = pgTable('mcp_tokens', {
  id: serial('id').primaryKey(),
  label: text('label').notNull(),
  tokenPrefix: text('token_prefix').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  permissions: text('permissions').notNull().default('read'), // 'read' | 'read_write'
  createdByEmail: text('created_by_email').notNull(),
  isRevoked: boolean('is_revoked').notNull().default(false),
  lastUsedAt: timestamp('last_used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const branches = pgTable('branches', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  name: text('name').notNull(),
  type: text('type').notNull(), // 'warehouse' | 'retail_store' | 'project_site'
  location: text('location').notNull(),
  managerName: text('manager_name').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const inventoryItems = pgTable('inventory_items', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  sku: text('sku').notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  quantity: integer('quantity').notNull().default(0),
  unit: text('unit').notNull().default('pcs'),
  reorderLevel: integer('reorder_level').notNull().default(5),
  unitCost: doublePrecision('unit_cost').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  expenseDate: text('expense_date').notNull(), // YYYY-MM-DD
  category: text('category').notNull(),
  description: text('description').notNull(),
  amount: doublePrecision('amount').notNull(),
  paymentMethod: text('payment_method').notNull(), // 'cash' | 'gcash' | 'bank'
  referenceNo: text('reference_no').notNull().default(''),
  createdByEmail: text('created_by_email').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workerPayments = pgTable('worker_payments', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  workerName: text('worker_name').notNull(),
  workerRole: text('worker_role').notNull(),
  paymentDate: text('payment_date').notNull(), // YYYY-MM-DD
  periodLabel: text('period_label').notNull().default('Daily Shift'),
  amount: doublePrecision('amount').notNull(),
  paymentMethod: text('payment_method').notNull(), // 'cash' | 'gcash' | 'bank'
  status: text('status').notNull().default('paid'), // 'paid' | 'pending'
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const equipment = pgTable('equipment', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  assetCode: text('asset_code').notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  status: text('status').notNull().default('operational'), // 'operational' | 'deployed' | 'maintenance' | 'out_of_service'
  assignedTo: text('assigned_to').notNull().default(''),
  lastCheckedDate: text('last_checked_date').notNull(), // YYYY-MM-DD
  notes: text('notes').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  branchId: integer('branch_id').references(() => branches.id, {
    onDelete: 'set null',
  }),
  entityType: text('entity_type').notNull(),
  action: text('action').notNull(),
  summary: text('summary').notNull(),
  actorEmail: text('actor_email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const branchesRelations = relations(branches, ({ many }) => ({
  inventoryItems: many(inventoryItems),
  expenses: many(expenses),
  workerPayments: many(workerPayments),
  equipment: many(equipment),
  activityLogs: many(activityLogs),
}));

export const inventoryItemsRelations = relations(inventoryItems, ({ one }) => ({
  branch: one(branches, {
    fields: [inventoryItems.branchId],
    references: [branches.id],
  }),
}));

export const expensesRelations = relations(expenses, ({ one }) => ({
  branch: one(branches, {
    fields: [expenses.branchId],
    references: [branches.id],
  }),
}));

export const workerPaymentsRelations = relations(workerPayments, ({ one }) => ({
  branch: one(branches, {
    fields: [workerPayments.branchId],
    references: [branches.id],
  }),
}));

export const equipmentRelations = relations(equipment, ({ one }) => ({
  branch: one(branches, {
    fields: [equipment.branchId],
    references: [branches.id],
  }),
}));

export const activityLogsRelations = relations(activityLogs, ({ one }) => ({
  branch: one(branches, {
    fields: [activityLogs.branchId],
    references: [branches.id],
  }),
}));
