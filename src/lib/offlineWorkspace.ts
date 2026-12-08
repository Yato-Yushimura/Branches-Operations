import { buildLedgerCsv, computeAutomatedReport } from '../utils/ledger';
import { EMPTY_WORKSPACE, type WorkspaceSnapshot } from '../utils/seedData';
import type { McpTokenRecord, UserAccountRecord, UserRole } from '../utils/ledger';

const STORAGE_KEY = 'branchledger.local.v1';

interface StoredUser extends UserAccountRecord {
  passwordSalt: string;
  passwordHash: string;
}

interface LocalDatabase {
  users: StoredUser[];
  workspace: WorkspaceSnapshot;
  mcpTokens: McpTokenRecord[];
}

const emptyDatabase = (): LocalDatabase => ({
  users: [],
  workspace: JSON.parse(JSON.stringify(EMPTY_WORKSPACE)) as WorkspaceSnapshot,
  mcpTokens: [],
});

function readDatabase(): LocalDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyDatabase();
    const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
    const defaultWorkspace = JSON.parse(JSON.stringify(EMPTY_WORKSPACE)) as WorkspaceSnapshot;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      workspace: { ...defaultWorkspace, ...(parsed.workspace || {}) },
      mcpTokens: Array.isArray(parsed.mcpTokens) ? parsed.mcpTokens : [],
    };
  } catch {
    return emptyDatabase();
  }
}

function writeDatabase(database: LocalDatabase) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(database));
}

function safeUser(user: StoredUser): UserAccountRecord {
  const { passwordSalt: _salt, passwordHash: _hash, ...record } = user;
  return record;
}

function randomHex(length = 16) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password: string, salt: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 120_000, hash: 'SHA-256' },
    key,
    256
  );
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function getLocalAuthStatus() {
  const admin = readDatabase().users.find((user) => user.role === 'admin');
  return {
    adminInitialized: Boolean(admin),
    designatedAdminEmail: admin?.email || '',
  };
}

export async function initializeLocalAdmin(input: {
  email: string;
  displayName: string;
  password: string;
}): Promise<UserAccountRecord> {
  const database = readDatabase();
  if (database.users.some((user) => user.role === 'admin')) {
    throw new Error('A local administrator is already set up in this browser.');
  }
  const email = input.email.trim().toLowerCase();
  if (!email.includes('@')) throw new Error('Enter a valid email address.');
  if (input.password.length < 8) throw new Error('Admin password must be at least 8 characters.');
  const passwordSalt = randomHex();
  const admin: StoredUser = {
    id: 1,
    uid: `local-${randomHex(12)}`,
    email,
    displayName: input.displayName.trim() || 'Administrator',
    role: 'admin',
    assignedBranchId: null,
    isActive: true,
    createdByEmail: email,
    createdAt: new Date().toISOString(),
    passwordSalt,
    passwordHash: await hashPassword(input.password, passwordSalt),
  };
  database.users = [admin];
  writeDatabase(database);
  return safeUser(admin);
}

export async function authenticateLocalUser(emailInput: string, password: string) {
  const database = readDatabase();
  const email = emailInput.trim().toLowerCase();
  const user = database.users.find((entry) => entry.email === email && entry.isActive);
  if (!user || (await hashPassword(password, user.passwordSalt)) !== user.passwordHash) {
    throw new Error('Invalid email or password.');
  }
  return safeUser(user);
}

type RequestOptions = { method?: string; body?: BodyInit | null };

export async function localWorkspaceRequest(
  url: string,
  options: RequestOptions,
  actor: UserAccountRecord
): Promise<any> {
  const pathname = new URL(url, window.location.origin).pathname.replace(/\/+$/, '') || '/';
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? JSON.parse(String(options.body)) : {};
  const database = readDatabase();
  const workspace = database.workspace;
  const now = () => new Date().toISOString();
  const nextId = (rows: Array<{ id: number }>) => rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;
  const log = (entityType: string, action: string, summary: string, branchId: number | null = null) => {
    workspace.activityLogs.unshift({
      id: nextId(workspace.activityLogs), branchId, entityType, action, summary,
      actorEmail: actor.email, createdAt: now(),
    });
    workspace.activityLogs = workspace.activityLogs.slice(0, 200);
  };
  const persist = (result: any = { ok: true }) => {
    writeDatabase(database);
    return result;
  };

  if (pathname === '/api/workspace' && method === 'GET') {
    return {
      ...workspace,
      user: actor,
      report: computeAutomatedReport({
        branches: workspace.branches,
        inventory: workspace.inventory,
        expenses: workspace.expenses,
        workerPayments: workspace.workerPayments,
        equipment: workspace.equipment,
        engineLabel: 'Browser-only report engine',
      }),
    };
  }

  if (pathname === '/api/admin/users' && method === 'GET') {
    return { users: database.users.map(safeUser) };
  }
  if (pathname === '/api/admin/users' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    if (!email.includes('@')) throw new Error('Please enter a valid user email.');
    if (database.users.some((user) => user.email === email)) throw new Error('That email already has an account.');
    if (String(body.password || '').length < 8) throw new Error('Password must be at least 8 characters.');
    const passwordSalt = randomHex();
    const user: StoredUser = {
      id: nextId(database.users), uid: `local-${randomHex(12)}`, email,
      displayName: String(body.displayName || 'Team member').trim(),
      role: (body.role === 'admin' ? 'admin' : 'staff') as UserRole,
      assignedBranchId: body.assignedBranchId == null ? null : Number(body.assignedBranchId),
      isActive: true, createdByEmail: actor.email, createdAt: now(), passwordSalt,
      passwordHash: await hashPassword(String(body.password), passwordSalt),
    };
    database.users.push(user);
    log('user', 'created', `Created local account for ${email}`);
    return persist({ user: safeUser(user) });
  }
  const userMatch = pathname.match(/^\/api\/admin\/users\/(\d+)$/);
  if (userMatch) {
    const id = Number(userMatch[1]);
    const user = database.users.find((entry) => entry.id === id);
    if (!user) throw new Error('User not found.');
    if (method === 'PATCH') {
      if (typeof body.isActive === 'boolean') user.isActive = body.isActive;
      if (typeof body.password === 'string') {
        if (body.password.length < 8) throw new Error('Password must be at least 8 characters.');
        user.passwordSalt = randomHex();
        user.passwordHash = await hashPassword(body.password, user.passwordSalt);
      }
      log('user', 'updated', `Updated local account for ${user.email}`);
      return persist({ user: safeUser(user) });
    }
    if (method === 'DELETE') {
      if (user.id === actor.id) throw new Error('You cannot delete the account currently signed in.');
      database.users = database.users.filter((entry) => entry.id !== id);
      log('user', 'deleted', `Deleted local account for ${user.email}`);
      return persist();
    }
  }

  if (pathname === '/api/admin/mcp-tokens' && method === 'GET') return { tokens: [] };
  if (pathname.startsWith('/api/admin/mcp-tokens')) {
    throw new Error('MCP tokens require the hosted backend and are unavailable in browser-only mode.');
  }

  if (pathname === '/api/reports/export' && method === 'POST') {
    const branchId = body.branchId == null ? null : Number(body.branchId);
    const branches = branchId == null ? workspace.branches : workspace.branches.filter((row) => row.id === branchId);
    const expenses = branchId == null ? workspace.expenses : workspace.expenses.filter((row) => row.branchId === branchId);
    const workerPayments = branchId == null ? workspace.workerPayments : workspace.workerPayments.filter((row) => row.branchId === branchId);
    return { csv: buildLedgerCsv({ branches, expenses, workerPayments }) };
  }
  if (pathname.startsWith('/api/sheets/')) {
    throw new Error('Google Sheets sync requires a hosted backend; browser-only data stays in this browser.');
  }

  const categoryMatch = pathname.match(/^\/api\/categories(?:\/(\d+))?$/);
  if (categoryMatch && method === 'GET') return { categories: workspace.categories };
  if (categoryMatch && method === 'POST') {
    const name = String(body.name || '').trim();
    if (!name) throw new Error('Category name is required.');
    if (workspace.categories.some((row) => row.scope === body.scope && row.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('That category already exists.');
    }
    const category = { id: nextId(workspace.categories), name, scope: body.scope, createdByEmail: actor.email, createdAt: now() };
    workspace.categories.push(category);
    log('category', 'created', `Added ${name}`);
    return persist({ category });
  }
  if (categoryMatch && method === 'DELETE' && categoryMatch[1]) {
    workspace.categories = workspace.categories.filter((row) => row.id !== Number(categoryMatch[1]));
    log('category', 'deleted', 'Removed a category');
    return persist();
  }

  const tableByResource: Record<string, keyof WorkspaceSnapshot> = {
    branches: 'branches', expenses: 'expenses', inventory: 'inventory',
    'worker-payments': 'workerPayments', equipment: 'equipment',
  };
  const resourceMatch = pathname.match(/^\/api\/(branches|expenses|inventory|worker-payments|equipment)(?:\/(\d+))?$/);
  if (resourceMatch) {
    const resource = resourceMatch[1];
    const table = tableByResource[resource];
    const rows = workspace[table] as Array<any>;
    const id = resourceMatch[2] ? Number(resourceMatch[2]) : null;
    if (method === 'POST' && !id) {
      const row = { ...body, id: nextId(rows), createdAt: now(), updatedAt: now() };
      if (resource === 'branches') row.isActive = true;
      if (resource === 'expenses') row.createdByEmail = actor.email;
      if (resource === 'inventory') row.updatedAt = now();
      rows.push(row);
      log(resource, 'created', `Added ${row.name || row.description || row.workerName || row.assetCode || resource}`, row.branchId ?? null);
      return persist({ [resource]: row });
    }
    if (id && method === 'DELETE') {
      const removed = rows.find((row) => row.id === id);
      const remaining = rows.filter((row) => row.id !== id);
      if (resource === 'branches') workspace.branches = remaining;
      if (resource === 'expenses') workspace.expenses = remaining;
      if (resource === 'inventory') workspace.inventory = remaining;
      if (resource === 'worker-payments') workspace.workerPayments = remaining;
      if (resource === 'equipment') workspace.equipment = remaining;
      if (resource === 'branches') {
        workspace.inventory = workspace.inventory.filter((row) => row.branchId !== id);
        workspace.expenses = workspace.expenses.filter((row) => row.branchId !== id);
        workspace.workerPayments = workspace.workerPayments.filter((row) => row.branchId !== id);
        workspace.equipment = workspace.equipment.filter((row) => row.branchId !== id);
        workspace.activityLogs = workspace.activityLogs.map((row) => row.branchId === id ? { ...row, branchId: null } : row);
      }
      log(resource, 'deleted', `Deleted ${removed?.name || removed?.description || resource}`, resource === 'branches' ? null : removed?.branchId ?? null);
      return persist();
    }
    if (id && method === 'PATCH') {
      const row = rows.find((entry) => entry.id === id);
      if (!row) throw new Error('Record not found.');
      Object.assign(row, body, { updatedAt: now() });
      log(resource, 'updated', `Updated ${row.name || row.description || row.workerName || resource}`, row.branchId ?? null);
      return persist({ [resource]: row });
    }
  }

  throw new Error('This action is not available in browser-only mode.');
}
