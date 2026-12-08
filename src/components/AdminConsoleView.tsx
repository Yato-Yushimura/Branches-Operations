import { useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, Plus, Trash2, UserPlus } from 'lucide-react';
import {
  formatCategoryScope,
  type BranchRecord,
  type CategoryRecord,
  type CategoryScope,
  type McpTokenRecord,
  type UserAccountRecord,
  type UserRole,
} from '../utils/ledger';

interface AdminConsoleViewProps {
  currentUserId: number;
  users: UserAccountRecord[];
  branches: BranchRecord[];
  categories: CategoryRecord[];
  mcpTokens: McpTokenRecord[];
  onCreateUser: (payload: {
    email: string;
    displayName: string;
    role: UserRole;
    password: string;
    assignedBranchId: number | null;
  }) => Promise<void>;
  onToggleUserActive: (userId: number, isActive: boolean) => Promise<void>;
  onSetUserPassword: (userId: number, password: string) => Promise<void>;
  onDeleteUser: (userId: number) => Promise<void>;
  onCreateCategory: (payload: {
    name: string;
    scope: CategoryScope;
  }) => Promise<void>;
  onDeleteCategory: (id: number) => Promise<void>;
  onCreateMcpToken: (payload: {
    label: string;
    permissions: 'read' | 'read_write';
  }) => Promise<string>;
  onRevokeMcpToken: (id: number) => Promise<void>;
}

export function AdminConsoleView({
  currentUserId,
  users,
  branches,
  categories,
  mcpTokens,
  onCreateUser,
  onToggleUserActive,
  onSetUserPassword,
  onDeleteUser,
  onCreateCategory,
  onDeleteCategory,
  onCreateMcpToken,
  onRevokeMcpToken,
}: AdminConsoleViewProps) {
  const [subTab, setSubTab] = useState<'users' | 'categories' | 'mcp'>('users');

  // Create User form state
  const [userEmail, setUserEmail] = useState('');
  const [userName, setUserName] = useState('');
  const [userRole, setUserRole] = useState<UserRole>('staff');
  const [userBranchId, setUserBranchId] = useState<string>('all');
  const [userPassword, setUserPassword] = useState('');
  const [userError, setUserError] = useState<string | null>(null);
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [pwEditUserId, setPwEditUserId] = useState<number | null>(null);
  const [pwDraft, setPwDraft] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwNotice, setPwNotice] = useState<string | null>(null);

  // Create Category form state
  const [catName, setCatName] = useState('');
  const [catScope, setCatScope] = useState<CategoryScope>('expense');
  const [catError, setCatError] = useState<string | null>(null);
  const [isCreatingCat, setIsCreatingCat] = useState(false);

  // MCP Token state
  const [mcpLabel, setMcpLabel] = useState('');
  const [mcpPerms, setMcpPerms] = useState<'read' | 'read_write'>('read');
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [mcpError, setMcpError] = useState<string | null>(null);
  const [isCreatingMcp, setIsCreatingMcp] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const branchMap = new Map(branches.map((b) => [b.id, b.name]));
  const mcpEndpoint =
    typeof window !== 'undefined' ? `${window.location.origin}/mcp` : '/mcp';

  async function handleCopy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  async function handleUserSubmit(e: FormEvent) {
    e.preventDefault();
    setUserError(null);
    setIsCreatingUser(true);
    try {
      await onCreateUser({
        email: userEmail.trim(),
        displayName: userName.trim(),
        role: userRole,
        password: userPassword,
        assignedBranchId:
          userBranchId === 'all' ? null : Number(userBranchId),
      });
      setUserEmail('');
      setUserName('');
      setUserPassword('');
      setUserRole('staff');
      setUserBranchId('all');
    } catch (err: any) {
      setUserError(err?.message || 'Unable to create user.');
    } finally {
      setIsCreatingUser(false);
    }
  }

  async function handleCategorySubmit(e: FormEvent) {
    e.preventDefault();
    setCatError(null);
    setIsCreatingCat(true);
    try {
      await onCreateCategory({
        name: catName.trim(),
        scope: catScope,
      });
      setCatName('');
    } catch (err: any) {
      setCatError(err?.message || 'Unable to create category.');
    } finally {
      setIsCreatingCat(false);
    }
  }

  async function handleMcpSubmit(e: FormEvent) {
    e.preventDefault();
    setMcpError(null);
    setRevealedToken(null);
    setIsCreatingMcp(true);
    try {
      const token = await onCreateMcpToken({
        label: mcpLabel.trim(),
        permissions: mcpPerms,
      });
      setRevealedToken(token);
      setMcpLabel('');
    } catch (err: any) {
      setMcpError(err?.message || 'Unable to create MCP token.');
    } finally {
      setIsCreatingMcp(false);
    }
  }

  const mcpClientSnippet = JSON.stringify(
    {
      mcpServers: {
        branchledger: {
          url: mcpEndpoint,
          headers: {
            Authorization: `Bearer ${revealedToken || '<PASTE_MCP_TOKEN>'}`,
          },
        },
      },
    },
    null,
    2
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950">
            Admin Console
          </h1>
          <p className="text-sm text-zinc-600 mt-0.5">
            Create user accounts, manage categories, and configure MCP connections.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Admin Console Sections"
          className="inline-flex items-center gap-1 p-1 bg-zinc-100 border border-zinc-200 rounded-md self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'users'}
            onClick={() => setSubTab('users')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'users'
                ? 'bg-white text-zinc-950 shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Users ({users.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'categories'}
            onClick={() => setSubTab('categories')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'categories'
                ? 'bg-white text-zinc-950 shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Categories ({categories.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'mcp'}
            onClick={() => setSubTab('mcp')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'mcp'
                ? 'bg-white text-zinc-950 shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            MCP Connections ({mcpTokens.filter((t) => !t.isRevoked).length})
          </button>
        </div>
      </div>

      {subTab === 'users' && (
        <div className="space-y-6">
          <form
            onSubmit={handleUserSubmit}
            className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-zinc-700" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-zinc-950">
                Create User Account
              </h2>
            </div>

            {userError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {userError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
              <div>
                <label
                  htmlFor="new-user-name"
                  className="block text-xs font-medium text-zinc-700 mb-1"
                >
                  Full Name
                </label>
                <input
                  id="new-user-name"
                  type="text"
                  placeholder="Staff full name"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
              </div>

              <div>
                <label
                  htmlFor="new-user-email"
                  className="block text-xs font-medium text-zinc-700 mb-1"
                >
                  Email Address
                </label>
                <input
                  id="new-user-email"
                  type="email"
                  placeholder="user@company.com"
                  value={userEmail}
                  onChange={(e) => setUserEmail(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
              </div>

              <div>
                <label
                  htmlFor="new-user-password"
                  className="block text-xs font-medium text-zinc-700 mb-1"
                >
                  Initial Password
                </label>
                <input
                  id="new-user-password"
                  type="password"
                  placeholder="Min 8 characters"
                  value={userPassword}
                  onChange={(e) => setUserPassword(e.target.value)}
                  required
                  minLength={8}
                  className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
              </div>

              <div>
                <label
                  htmlFor="new-user-branch"
                  className="block text-xs font-medium text-zinc-700 mb-1"
                >
                  Branch Access
                </label>
                <select
                  id="new-user-branch"
                  value={userBranchId}
                  onChange={(e) => setUserBranchId(e.target.value)}
                  className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                >
                  <option value="all">All Branches</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label
                    htmlFor="new-user-role"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    Role
                  </label>
                  <select
                    id="new-user-role"
                    value={userRole}
                    onChange={(e) => setUserRole(e.target.value as UserRole)}
                    className="w-full h-9 px-2.5 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  >
                    <option value="staff">Staff</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={isCreatingUser}
                  className="h-9 px-4 text-xs font-semibold text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {isCreatingUser ? 'Creating...' : 'Create User'}
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                    <th className="py-2.5 px-4">User</th>
                    <th className="py-2.5 px-4">Role</th>
                    <th className="py-2.5 px-4">Branch Scope</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-sm">
                  {users.map((u) => {
                    const isSelf = u.id === currentUserId;
                    return (
                      <tr key={u.id} className="hover:bg-zinc-50/70">
                        <td className="py-3 px-4">
                          <div className="font-medium text-zinc-950">{u.displayName}</div>
                          <div className="text-xs text-zinc-500">{u.email}</div>
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-zinc-700 capitalize">
                          {u.role}
                        </td>
                        <td className="py-3 px-4 text-xs text-zinc-600">
                          {u.assignedBranchId
                            ? branchMap.get(u.assignedBranchId) || `Branch #${u.assignedBranchId}`
                            : 'All Branches'}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium">
                          <span className={u.isActive ? 'text-emerald-700' : 'text-red-700'}>
                            {u.isActive ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {pwEditUserId === u.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="password"
                                minLength={8}
                                placeholder="New password (8+)"
                                value={pwDraft}
                                onChange={(e) => setPwDraft(e.target.value)}
                                className="h-8 w-36 px-2 text-xs bg-white border border-zinc-300 rounded text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                              />
                              <button
                                type="button"
                                disabled={pwSaving || pwDraft.length < 8}
                                onClick={async () => {
                                  setPwSaving(true);
                                  setUserError(null);
                                  setPwNotice(null);
                                  try {
                                    await onSetUserPassword(u.id, pwDraft);
                                    setPwEditUserId(null);
                                    setPwDraft('');
                                    setPwNotice(`Updated password for ${u.email}.`);
                                  } catch (err: any) {
                                    setUserError(
                                      err?.message || 'Unable to update password.'
                                    );
                                  } finally {
                                    setPwSaving(false);
                                  }
                                }}
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-zinc-900 rounded hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPwEditUserId(null);
                                  setPwDraft('');
                                }}
                                className="px-2 py-1 text-xs text-zinc-600 hover:text-zinc-950 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setPwEditUserId(u.id);
                                  setPwDraft('');
                                  setPwNotice(null);
                                }}
                                className="px-2.5 py-1 text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded cursor-pointer"
                              >
                                Set Password
                              </button>
                              {!isSelf && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onToggleUserActive(u.id, !u.isActive)}
                                    className="px-2.5 py-1 text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded cursor-pointer"
                                  >
                                    {u.isActive ? 'Disable' : 'Enable'}
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Delete user ${u.email}`}
                                    onClick={() => onDeleteUser(u.id)}
                                    className="p-1.5 text-zinc-400 hover:text-red-600 rounded cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {pwNotice && (
              <div className="px-4 py-2.5 border-t border-zinc-200 bg-zinc-50 text-xs text-zinc-700">
                {pwNotice}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'categories' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCategorySubmit}
            className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4"
          >
            <h2 className="text-sm font-semibold text-zinc-950">
              Add Operational Category
            </h2>

            {catError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {catError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
              <div className="sm:col-span-6">
                <label
                  htmlFor="cat-name"
                  className="block text-xs font-medium text-zinc-700 mb-1"
                >
                  Category Name
                </label>
                <input
                  id="cat-name"
                  type="text"
                  placeholder="Enter category name"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="cat-scope"
                  className="block text-xs font-medium text-zinc-700 mb-1"
                >
                  Module Scope
                </label>
                <select
                  id="cat-scope"
                  value={catScope}
                  onChange={(e) => setCatScope(e.target.value as CategoryScope)}
                  className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                >
                  <option value="expense">Expense Category</option>
                  <option value="inventory">Inventory Category</option>
                  <option value="equipment">Equipment Category</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={isCreatingCat}
                  className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isCreatingCat ? 'Saving...' : 'Add'}</span>
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                    <th className="py-2.5 px-4">Category Name</th>
                    <th className="py-2.5 px-4">Scope</th>
                    <th className="py-2.5 px-4">Created By</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-sm">
                  {categories.map((cat) => (
                    <tr key={cat.id} className="hover:bg-zinc-50/70">
                      <td className="py-3 px-4 font-medium text-zinc-950">{cat.name}</td>
                      <td className="py-3 px-4 text-xs text-zinc-600">
                        {formatCategoryScope(cat.scope)}
                      </td>
                      <td className="py-3 px-4 text-xs text-zinc-500">
                        {cat.createdByEmail}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          aria-label={`Delete category ${cat.name}`}
                          onClick={() => onDeleteCategory(cat.id)}
                          className="p-1.5 text-zinc-400 hover:text-red-600 rounded cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {categories.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-sm text-zinc-500">
                        No categories configured yet. Add expense, inventory, or equipment categories above.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'mcp' && (
        <div className="space-y-6">
          <div className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-950">
                  Model Context Protocol (MCP) Server
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Connect external AI agents or desktop MCP clients using scoped Bearer tokens.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('endpoint', mcpEndpoint)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono text-zinc-700 bg-zinc-100 border border-zinc-200 rounded hover:bg-zinc-200 self-start cursor-pointer"
              >
                <span>{mcpEndpoint}</span>
                {copiedId === 'endpoint' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
                )}
              </button>
            </div>

            <form
              onSubmit={handleMcpSubmit}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-2 border-t border-zinc-200"
            >
              <div className="sm:col-span-6">
                <label
                  htmlFor="mcp-label"
                  className="block text-xs font-medium text-zinc-700 mb-1"
                >
                  Connection Label
                </label>
                <input
                  id="mcp-label"
                  type="text"
                  placeholder="e.g., Operations Desk Client"
                  value={mcpLabel}
                  onChange={(e) => setMcpLabel(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="mcp-perms"
                  className="block text-xs font-medium text-zinc-700 mb-1"
                >
                  Permission Scope
                </label>
                <select
                  id="mcp-perms"
                  value={mcpPerms}
                  onChange={(e) =>
                    setMcpPerms(e.target.value as 'read' | 'read_write')
                  }
                  className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                >
                  <option value="read">Read Only (Reports &amp; Queries)</option>
                  <option value="read_write">Read &amp; Write (Includes Record Expense)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={isCreatingMcp}
                  className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isCreatingMcp ? 'Issuing...' : 'Issue Token'}</span>
                </button>
              </div>
            </form>

            {mcpError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {mcpError}
              </div>
            )}

            {revealedToken && (
              <div className="p-4 rounded-md bg-zinc-950 text-zinc-100 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">
                    Copy your new MCP token now — it will not be shown again
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('token', revealedToken)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-zinc-800 hover:bg-zinc-700 rounded cursor-pointer"
                  >
                    {copiedId === 'token' ? (
                      <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3 h-3" aria-hidden="true" />
                    )}
                    <span>{copiedId === 'token' ? 'Copied' : 'Copy Token'}</span>
                  </button>
                </div>
                <code className="block text-xs font-mono break-all text-zinc-200">
                  {revealedToken}
                </code>
              </div>
            )}

            <div className="space-y-1.5 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-700">
                  Client Configuration Snippet (mcpServers)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('snippet', mcpClientSnippet)}
                  className="text-xs text-zinc-600 hover:text-zinc-950 underline cursor-pointer"
                >
                  {copiedId === 'snippet' ? 'Copied JSON' : 'Copy JSON'}
                </button>
              </div>
              <pre className="p-3 rounded-md bg-zinc-50 border border-zinc-200 text-xs font-mono text-zinc-800 overflow-x-auto">
                {mcpClientSnippet}
              </pre>
            </div>
          </div>

          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                    <th className="py-2.5 px-4">Connection Label</th>
                    <th className="py-2.5 px-4">Token Prefix</th>
                    <th className="py-2.5 px-4">Permissions</th>
                    <th className="py-2.5 px-4">Last Used</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-sm">
                  {mcpTokens.map((t) => (
                    <tr key={t.id} className="hover:bg-zinc-50/70">
                      <td className="py-3 px-4 font-medium text-zinc-950">{t.label}</td>
                      <td className="py-3 px-4 font-mono text-xs text-zinc-600">
                        {t.tokenPrefix}
                      </td>
                      <td className="py-3 px-4 text-xs text-zinc-700">
                        {t.permissions === 'read_write' ? 'Read & Write' : 'Read Only'}
                      </td>
                      <td className="py-3 px-4 text-xs text-zinc-500 font-mono">
                        {t.lastUsedAt
                          ? new Date(t.lastUsedAt).toLocaleDateString('en-PH')
                          : 'Never'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {t.isRevoked ? (
                          <span className="text-xs text-zinc-400">Revoked</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onRevokeMcpToken(t.id)}
                            className="px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {mcpTokens.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-sm text-zinc-500">
                        No MCP connection tokens issued yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
