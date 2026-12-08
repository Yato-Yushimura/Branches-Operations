import {
  computeAutomatedReport,
  validateExpenseInput,
  type BranchRecord,
  type EquipmentRecord,
  type ExpenseRecord,
  type InventoryItemRecord,
  type WorkerPaymentRecord,
} from '../utils/ledger.ts';

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, any>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
  };
}

export interface McpContext {
  permissions: 'read' | 'read_write';
  actorEmail: string;
  loadWorkspace: () => Promise<{
    branches: any[];
    categories: any[];
    inventory: any[];
    expenses: any[];
    workerPayments: any[];
    equipment: any[];
  }>;
  recordExpense: (input: {
    branchId: number;
    expenseDate: string;
    category: string;
    description: string;
    amount: number;
    paymentMethod: 'cash' | 'gcash' | 'bank';
    referenceNo: string;
  }) => Promise<any>;
}

export const MCP_TOOLS = [
  {
    name: 'list_branches',
    description: 'List all active branches (warehouses, retail stores, and project sites).',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'list_categories',
    description: 'List admin-defined operational categories across expense, inventory, and equipment scopes.',
    inputSchema: {
      type: 'object',
      properties: {
        scope: {
          type: 'string',
          enum: ['expense', 'inventory', 'equipment'],
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_operations_report',
    description: 'Compute real-time operational totals across Cash, GCash, Bank Transfer, inventory valuation, and equipment readiness.',
    inputSchema: {
      type: 'object',
      properties: {
        branchId: { type: 'number' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_expenses',
    description: 'List recorded expense entries, optionally filtered by branchId.',
    inputSchema: {
      type: 'object',
      properties: {
        branchId: { type: 'number' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_inventory',
    description: 'List inventory stock items and low-stock indicators.',
    inputSchema: {
      type: 'object',
      properties: {
        branchId: { type: 'number' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_equipment',
    description: 'List equipment assets and current operational status.',
    inputSchema: {
      type: 'object',
      properties: {
        branchId: { type: 'number' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'record_expense',
    description: 'Record a new dated expense (requires read_write MCP token permission).',
    inputSchema: {
      type: 'object',
      required: ['branchId', 'expenseDate', 'category', 'description', 'amount', 'paymentMethod'],
      properties: {
        branchId: { type: 'number' },
        expenseDate: { type: 'string', description: 'YYYY-MM-DD' },
        category: { type: 'string' },
        description: { type: 'string' },
        amount: { type: 'number' },
        paymentMethod: { type: 'string', enum: ['cash', 'gcash', 'bank'] },
        referenceNo: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
];

export const MCP_RESOURCES = [
  {
    uri: 'branchledger://report/summary',
    name: 'Operations Summary Report',
    description: 'Real-time financial, payroll, inventory, and equipment status summary.',
    mimeType: 'application/json',
  },
  {
    uri: 'branchledger://branches',
    name: 'Branches Directory',
    description: 'Configured warehouses, retail stores, and project sites.',
    mimeType: 'application/json',
  },
];

export async function handleMcpJsonRpc(
  reqBody: JsonRpcRequest,
  ctx: McpContext
): Promise<JsonRpcResponse | null> {
  const id = reqBody.id !== undefined ? reqBody.id : null;
  const method = reqBody.method || '';

  if (method === 'notifications/initialized') {
    return null;
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        serverInfo: {
          name: 'branchledger-mcp',
          version: '1.0.0',
        },
        capabilities: {
          tools: {},
          resources: {},
        },
      },
    };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        tools: MCP_TOOLS,
      },
    };
  }

  if (method === 'resources/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        resources: MCP_RESOURCES,
      },
    };
  }

  if (method === 'resources/read') {
    const uri = String(reqBody.params?.uri || '');
    const ws = await ctx.loadWorkspace();
    if (uri === 'branchledger://branches') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri,
              mimeType: 'application/json',
              text: JSON.stringify(ws.branches, null, 2),
            },
          ],
        },
      };
    }
    if (uri === 'branchledger://report/summary') {
      const report = computeAutomatedReport({
        branches: ws.branches as BranchRecord[],
        inventory: ws.inventory as InventoryItemRecord[],
        expenses: ws.expenses as ExpenseRecord[],
        workerPayments: ws.workerPayments as WorkerPaymentRecord[],
        equipment: ws.equipment as EquipmentRecord[],
      });
      return {
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri,
              mimeType: 'application/json',
              text: JSON.stringify(report, null, 2),
            },
          ],
        },
      };
    }
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32602, message: `Unknown resource URI: ${uri}` },
    };
  }

  if (method === 'tools/call') {
    const toolName = String(reqBody.params?.name || '');
    const args = (reqBody.params?.arguments || {}) as Record<string, any>;
    const ws = await ctx.loadWorkspace();
    const branchFilter =
      typeof args.branchId === 'number' && Number.isFinite(args.branchId)
        ? args.branchId
        : null;

    const filterRows = <T extends { branchId: number }>(rows: T[]) =>
      branchFilter ? rows.filter((r) => r.branchId === branchFilter) : rows;

    let output: unknown;
    switch (toolName) {
      case 'list_branches':
        output = ws.branches;
        break;
      case 'list_categories':
        output = args.scope
          ? ws.categories.filter((c) => c.scope === args.scope)
          : ws.categories;
        break;
      case 'get_operations_report':
        output = computeAutomatedReport({
          branches: (branchFilter
            ? ws.branches.filter((b) => b.id === branchFilter)
            : ws.branches) as BranchRecord[],
          inventory: filterRows(ws.inventory) as InventoryItemRecord[],
          expenses: filterRows(ws.expenses) as ExpenseRecord[],
          workerPayments: filterRows(ws.workerPayments) as WorkerPaymentRecord[],
          equipment: filterRows(ws.equipment) as EquipmentRecord[],
        });
        break;
      case 'list_expenses':
        output = filterRows(ws.expenses);
        break;
      case 'list_inventory':
        output = filterRows(ws.inventory);
        break;
      case 'list_equipment':
        output = filterRows(ws.equipment);
        break;
      case 'record_expense': {
        if (ctx.permissions !== 'read_write') {
          return {
            jsonrpc: '2.0',
            id,
            error: {
              code: -32003,
              message: 'Permission denied: token has read-only MCP access.',
            },
          };
        }
        const payload = {
          branchId: Number(args.branchId),
          expenseDate: String(args.expenseDate || ''),
          category: String(args.category || ''),
          description: String(args.description || ''),
          amount: Number(args.amount),
          paymentMethod: String(args.paymentMethod || '') as 'cash' | 'gcash' | 'bank',
          referenceNo: String(args.referenceNo || ''),
        };
        const validationErr = validateExpenseInput(payload);
        if (validationErr) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: validationErr },
          };
        }
        output = await ctx.recordExpense(payload);
        break;
      }
      default:
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Tool not found: ${toolName}` },
        };
    }

    return {
      jsonrpc: '2.0',
      id,
      result: {
        content: [
          {
            type: 'text',
            text: JSON.stringify(output, null, 2),
          },
        ],
      },
    };
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}
