import type {
  ActivityLogRecord,
  BranchRecord,
  CategoryRecord,
  EquipmentRecord,
  ExpenseRecord,
  InventoryItemRecord,
  WorkerPaymentRecord,
} from './ledger.ts';

export interface WorkspaceSnapshot {
  branches: BranchRecord[];
  categories: CategoryRecord[];
  inventory: InventoryItemRecord[];
  expenses: ExpenseRecord[];
  workerPayments: WorkerPaymentRecord[];
  equipment: EquipmentRecord[];
  activityLogs: ActivityLogRecord[];
}

export const EMPTY_WORKSPACE: WorkspaceSnapshot = {
  branches: [],
  categories: [],
  inventory: [],
  expenses: [],
  workerPayments: [],
  equipment: [],
  activityLogs: [],
};
