import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Hammer,
  OctagonAlert,
  Search,
  Truck,
} from 'lucide-react';
import {
  formatEquipmentStatus,
  validateEquipmentInput,
  type BranchRecord,
  type CategoryRecord,
  type EquipmentRecord,
  type EquipmentStatus,
} from '../utils/ledger';
import type { NavTab } from './OverviewView';

interface EquipmentViewProps {
  branches: BranchRecord[];
  categories: CategoryRecord[];
  selectedBranchId: number | 'all';
  equipment: EquipmentRecord[];
  isAdmin: boolean;
  onNavigate: (tab: NavTab) => void;
  onAddEquipment: (payload: {
    branchId: number;
    assetCode: string;
    name: string;
    category: string;
    status: EquipmentStatus;
    assignedTo: string;
    lastCheckedDate: string;
    notes: string;
  }) => Promise<void>;
  onUpdateEquipmentStatus: (
    id: number,
    status: EquipmentStatus
  ) => Promise<void>;
}

function StatusLabel({ status }: { status: EquipmentStatus }) {
  switch (status) {
    case 'operational':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Operational</span>
        </span>
      );
    case 'deployed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700">
          <Truck className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Deployed</span>
        </span>
      );
    case 'maintenance':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
          <Hammer className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Maintenance</span>
        </span>
      );
    case 'out_of_service':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
          <OctagonAlert className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Out of Service</span>
        </span>
      );
  }
}

export function EquipmentView({
  branches,
  categories,
  selectedBranchId,
  equipment,
  isAdmin,
  onNavigate,
  onAddEquipment,
  onUpdateEquipmentStatus,
}: EquipmentViewProps) {
  const equipmentCategories = categories.filter((c) => c.scope === 'equipment');

  const [branchId, setBranchId] = useState<number>(0);
  const [assetCode, setAssetCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState<EquipmentStatus>('operational');
  const [assignedTo, setAssignedTo] = useState('');
  const [lastCheckedDate, setLastCheckedDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | EquipmentStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const effectiveBranchId =
    selectedBranchId !== 'all'
      ? selectedBranchId
      : branches.some((b) => b.id === branchId)
      ? branchId
      : branches[0]?.id || 0;

  const effectiveCategory = equipmentCategories.some((c) => c.name === category)
    ? category
    : equipmentCategories[0]?.name || '';

  const branchMap = new Map(branches.map((b) => [b.id, b.name]));

  const filteredEquipment = equipment.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.assetCode.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      item.assignedTo.toLowerCase().includes(q) ||
      (branchMap.get(item.branchId) || '').toLowerCase().includes(q)
    );
  });

  const counts = {
    operational: equipment.filter((e) => e.status === 'operational').length,
    deployed: equipment.filter((e) => e.status === 'deployed').length,
    maintenance: equipment.filter((e) => e.status === 'maintenance').length,
    out_of_service: equipment.filter((e) => e.status === 'out_of_service').length,
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const err = validateEquipmentInput({
      branchId: effectiveBranchId,
      assetCode,
      name,
      category: effectiveCategory,
      status,
      lastCheckedDate,
    });
    if (err) {
      setError(err);
      return;
    }

    setIsSubmitting(true);
    try {
      await onAddEquipment({
        branchId: effectiveBranchId,
        assetCode: assetCode.trim().toUpperCase(),
        name: name.trim(),
        category: effectiveCategory.trim(),
        status,
        assignedTo: assignedTo.trim(),
        lastCheckedDate,
        notes: notes.trim(),
      });
      setAssetCode('');
      setName('');
      setAssignedTo('');
      setNotes('');
    } catch (submitErr: any) {
      setError(submitErr?.message || 'Unable to register equipment.');
    } finally {
      setIsSubmitting(false);
    }
  }

  const canSubmit =
    branches.length > 0 && equipmentCategories.length > 0 && !isSubmitting;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950">
            Real-Time Equipment Tracker
          </h1>
          <p className="text-sm text-zinc-600 mt-0.5">
            Monitor equipment availability and inspection status across branches.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
          <span className="text-emerald-700 font-semibold">
            {counts.operational} Operational
          </span>
          <span className="text-zinc-300" aria-hidden="true">/</span>
          <span className="text-zinc-700 font-semibold">
            {counts.deployed} Deployed
          </span>
          <span className="text-zinc-300" aria-hidden="true">/</span>
          <span className="text-amber-700 font-semibold">
            {counts.maintenance} Maintenance
          </span>
          <span className="text-zinc-300" aria-hidden="true">/</span>
          <span className="text-red-700 font-semibold">
            {counts.out_of_service} Offline
          </span>
        </div>
      </div>

      {/* Register Equipment Form (Admin only) */}
      {isAdmin ? (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4"
        >
          <h2 className="text-sm font-semibold text-zinc-950">
            Register Equipment Asset (Admin)
          </h2>

          {(branches.length === 0 || equipmentCategories.length === 0) && (
            <div className="p-3 rounded-md bg-zinc-50 border border-zinc-200 text-xs text-zinc-700 flex flex-wrap items-center justify-between gap-2">
              <span>
                {branches.length === 0
                  ? 'Create a branch first before registering equipment.'
                  : 'Add at least one Equipment category in Admin Console first.'}
              </span>
              <button
                type="button"
                onClick={() =>
                  onNavigate(branches.length === 0 ? 'branches' : 'admin')
                }
                className="font-semibold text-zinc-950 underline cursor-pointer"
              >
                {branches.length === 0 ? 'Add Branch' : 'Add Category'}
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label
                htmlFor="eq-branch"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Assigned Branch
              </label>
              <select
                id="eq-branch"
                value={effectiveBranchId}
                onChange={(e) => setBranchId(Number(e.target.value))}
                disabled={selectedBranchId !== 'all' || branches.length === 0}
                className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
              >
                {branches.length === 0 ? (
                  <option value={0}>No branches available</option>
                ) : (
                  branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="eq-code"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Asset Code
              </label>
              <input
                id="eq-code"
                type="text"
                placeholder="Asset code"
                value={assetCode}
                onChange={(e) => setAssetCode(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
              />
            </div>

            <div>
              <label
                htmlFor="eq-name"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Equipment Name
              </label>
              <input
                id="eq-name"
                type="text"
                placeholder="Equipment name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
              />
            </div>

            <div>
              <label
                htmlFor="eq-category"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Category
              </label>
              <select
                id="eq-category"
                value={effectiveCategory}
                onChange={(e) => setCategory(e.target.value)}
                disabled={equipmentCategories.length === 0}
                className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
              >
                {equipmentCategories.length === 0 ? (
                  <option value="">No equipment categories</option>
                ) : (
                  equipmentCategories.map((cat) => (
                    <option key={cat.id} value={cat.name}>
                      {cat.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-3">
              <label
                htmlFor="eq-status"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Initial Status
              </label>
              <select
                id="eq-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as EquipmentStatus)}
                className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
              >
                <option value="operational">Operational</option>
                <option value="deployed">Deployed</option>
                <option value="maintenance">Maintenance</option>
                <option value="out_of_service">Out of Service</option>
              </select>
            </div>

            <div className="lg:col-span-3">
              <label
                htmlFor="eq-assigned"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Assigned Location / Crew
              </label>
              <input
                id="eq-assigned"
                type="text"
                placeholder="Assignee or crew"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
              />
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor="eq-checked"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Last Checked
              </label>
              <input
                id="eq-checked"
                type="date"
                value={lastCheckedDate}
                onChange={(e) => setLastCheckedDate(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
              />
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor="eq-notes"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Notes
              </label>
              <input
                id="eq-notes"
                type="text"
                placeholder="Optional"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
              />
            </div>

            <div className="lg:col-span-2">
              <button
                type="submit"
                disabled={!canSubmit}
                className="w-full h-9 px-4 text-xs font-semibold text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                {isSubmitting ? 'Saving...' : 'Register Asset'}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="bg-white border border-zinc-200 rounded-lg px-5 py-3 text-xs text-zinc-600">
          Equipment assets are registered by an administrator. You can update operational status below.
        </div>
      )}

      {/* Equipment List */}
      <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-zinc-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search equipment"
              placeholder="Search asset code, name, or assignee..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-9 pl-9 pr-3 text-sm bg-zinc-50 border border-zinc-200 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
            />
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-zinc-100 border border-zinc-200 rounded-md self-start">
            {(
              [
                'all',
                'operational',
                'deployed',
                'maintenance',
                'out_of_service',
              ] as const
            ).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white text-zinc-950 shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {st === 'all' ? 'All Assets' : formatEquipmentStatus(st)}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                <th className="py-2.5 px-4">Asset Code</th>
                <th className="py-2.5 px-4">Equipment</th>
                <th className="py-2.5 px-4">Branch</th>
                <th className="py-2.5 px-4">Assigned To</th>
                <th className="py-2.5 px-4">Last Checked</th>
                <th className="py-2.5 px-4">Current Status</th>
                <th className="py-2.5 px-4 text-right">Update Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-sm">
              {filteredEquipment.map((item) => (
                <tr key={item.id} className="hover:bg-zinc-50/70 transition-colors">
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-zinc-800 whitespace-nowrap">
                    {item.assetCode}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-zinc-950">{item.name}</div>
                    <div className="text-xs text-zinc-500">
                      {item.category}
                      {item.notes ? ` · ${item.notes}` : ''}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-zinc-700 whitespace-nowrap">
                    {branchMap.get(item.branchId) || `Branch #${item.branchId}`}
                  </td>
                  <td className="py-3 px-4 text-zinc-600 whitespace-nowrap">
                    {item.assignedTo || 'Unassigned'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-xs text-zinc-600 whitespace-nowrap">
                    {item.lastCheckedDate}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <StatusLabel status={item.status} />
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <select
                      aria-label={`Status for ${item.assetCode}`}
                      value={item.status}
                      onChange={(e) =>
                        onUpdateEquipmentStatus(
                          item.id,
                          e.target.value as EquipmentStatus
                        )
                      }
                      className="h-8 px-2.5 text-xs font-medium bg-white border border-zinc-300 rounded text-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-900 cursor-pointer"
                    >
                      <option value="operational">Operational</option>
                      <option value="deployed">Deployed</option>
                      <option value="maintenance">Maintenance</option>
                      <option value="out_of_service">Out of Service</option>
                    </select>
                  </td>
                </tr>
              ))}
              {filteredEquipment.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-zinc-500">
                    No equipment assets registered yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
