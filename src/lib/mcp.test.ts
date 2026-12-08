import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMcpJsonRpc, MCP_TOOLS, type McpContext } from './mcp';

function createMockMcpContext(permissions: 'read' | 'read_write'): {
  ctx: McpContext;
  recordedExpenses: any[];
} {
  const recordedExpenses: any[] = [];
  const state = {
    branches: [
      {
        id: 1,
        name: 'Main Warehouse',
        type: 'warehouse',
        location: 'Manila',
        managerName: 'Ops',
        isActive: true,
      },
    ],
    categories: [
      { id: 1, name: 'Operations', scope: 'expense', createdByEmail: 'admin@test.local' },
    ],
    inventory: [],
    expenses: [
      {
        id: 1,
        branchId: 1,
        expenseDate: '2026-12-08',
        category: 'Operations',
        description: 'Packaging tape',
        amount: 500,
        paymentMethod: 'cash',
        referenceNo: 'REF-1',
        createdByEmail: 'admin@test.local',
      },
    ],
    workerPayments: [],
    equipment: [],
  };

  const ctx: McpContext = {
    permissions,
    actorEmail: 'mcp:test-client',
    loadWorkspace: async () => state,
    recordExpense: async (input) => {
      const created = { id: state.expenses.length + 1, ...input, createdByEmail: 'mcp:test-client' };
      state.expenses.push(created);
      recordedExpenses.push(created);
      return created;
    },
  };

  return { ctx, recordedExpenses };
}

test('MCP initialize and tools/list return protocol version and all operational tools', async () => {
  const { ctx } = createMockMcpContext('read');

  const initRes = await handleMcpJsonRpc(
    { jsonrpc: '2.0', id: 1, method: 'initialize' },
    ctx
  );
  assert.ok(initRes?.result);
  assert.equal((initRes!.result as any).protocolVersion, '2024-11-05');
  assert.equal((initRes!.result as any).serverInfo.name, 'branchledger-mcp');

  const toolsRes = await handleMcpJsonRpc(
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    ctx
  );
  const tools = (toolsRes?.result as any).tools;
  assert.equal(tools.length, MCP_TOOLS.length);
  assert.ok(tools.some((t: any) => t.name === 'get_operations_report'));
  assert.ok(tools.some((t: any) => t.name === 'record_expense'));
});

test('MCP read-only token rejects record_expense while allowing get_operations_report', async () => {
  const { ctx } = createMockMcpContext('read');

  const reportRes = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'get_operations_report', arguments: {} },
    },
    ctx
  );
  const reportText = (reportRes?.result as any).content[0].text;
  const parsedReport = JSON.parse(reportText);
  assert.equal(parsedReport.totalExpenses, 500);

  const deniedRes = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'record_expense',
        arguments: {
          branchId: 1,
          expenseDate: '2026-12-08',
          category: 'Operations',
          description: 'Diesel',
          amount: 1200,
          paymentMethod: 'gcash',
        },
      },
    },
    ctx
  );
  assert.equal(deniedRes?.error?.code, -32003);
});

test('MCP read_write token records expense and validates payload', async () => {
  const { ctx, recordedExpenses } = createMockMcpContext('read_write');

  const okRes = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'record_expense',
        arguments: {
          branchId: 1,
          expenseDate: '2026-12-08',
          category: 'Operations',
          description: 'Forklift fuel',
          amount: 1200,
          paymentMethod: 'gcash',
          referenceNo: 'GC-99',
        },
      },
    },
    ctx
  );
  assert.ok(okRes?.result);
  assert.equal(recordedExpenses.length, 1);
  assert.equal(recordedExpenses[0].amount, 1200);
});
