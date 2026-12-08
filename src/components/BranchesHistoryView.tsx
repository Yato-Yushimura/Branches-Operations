import { useState, type FormEvent } from 'react';
import { Building2, Download, History, MapPin } from 'lucide-react';
import {
  formatBranchType,
  validateBranchInput,
  type ActivityLogRecord,
  type AutomatedReportSummary,
  type BranchRecord,
  type BranchType,
} from '../utils/ledger';

interface BranchesHistoryViewProps {
  branches: BranchRecord[];
  activityLogs: ActivityLogRecord[];
  report: AutomatedReportSummary;
  onAddBranch: (payload: {
    name: string;
    type: BranchType;
    location: string;
    managerName: string;
  }) => Promise<void>;
  onSelectBranch: (branchId: number | 'all') => void;
  onExportCsv: () => void;
  isExporting: boolean;
}

export function BranchesHistoryView({
  branches,
  activityLogs,
  report,
  onAddBranch,
  onSelectBranch,
  onExportCsv,
  isExporting,
}: BranchesHistoryViewProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState<BranchType>('warehouse');
  const [location, setLocation] = useState('');
  const [managerName, setManagerName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const branchMap = new Map(branches.map((b) => [b.id, b.name]));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const err = validateBranchInput({ name, type, location });
    if (err) {
      setError(err);
      return;
    }

    setIsSubmitting(true);
    try {
      await onAddBranch({
        name: name.trim(),
        type,
        location: location.trim(),
        managerName: managerName.trim(),
      });
      setName('');
      setLocation('');
      setManagerName('');
    } catch (submitErr: any) {
      setError(submitErr?.message || 'Unable to add branch.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Branches &amp; Historical Records
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Manage synced warehouses, retail stores, and remote project sites, and export full audit reports.
          </p>
        </div>

        <button
          type="button"
          onClick={onExportCsv}
          disabled={isExporting}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>{isExporting ? 'Generating...' : 'Export Automated CSV'}</span>
        </button>
      </div>

      {/* Active Branches Directory */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {branches.map((b) => (
          <div
            key={b.id}
            className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-teal-700">
                  {formatBranchType(b.type)}
                </span>
                <Building2 className="w-4 h-4 text-slate-400" aria-hidden="true" />
              </div>
              <h2 className="text-base font-bold text-slate-900">{b.name}</h2>
              <p className="text-xs text-slate-600 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span>{b.location}</span>
              </p>
              {b.managerName && (
                <p className="text-xs text-slate-500">
                  Site Lead: {b.managerName}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onSelectBranch(b.id)}
              className="w-full py-2 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Focus Branch Data
            </button>
          </div>
        ))}
      </div>

      {/* Register New Branch */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
      >
        <h2 className="text-base font-semibold text-slate-900">
          Add Synced Branch Location
        </h2>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-3">
            <label
              htmlFor="br-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Branch Name
            </label>
            <input
              id="br-name"
              type="text"
              placeholder="e.g., Cebu South Depot"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="br-type"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Branch Type
            </label>
            <select
              id="br-type"
              value={type}
              onChange={(e) => setType(e.target.value as BranchType)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="warehouse">Warehouse</option>
              <option value="retail_store">Retail Store</option>
              <option value="project_site">Remote Project Site</option>
            </select>
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="br-location"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Location / Address
            </label>
            <input
              id="br-location"
              type="text"
              placeholder="City or Site Coordinates"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              required
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="br-manager"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Branch Lead
            </label>
            <input
              id="br-manager"
              type="text"
              placeholder="Manager name"
              value={managerName}
              onChange={(e) => setManagerName(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="lg:col-span-1">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-10 px-3 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
            >
              {isSubmitting ? '...' : 'Add'}
            </button>
          </div>
        </div>
      </form>

      {/* Historical Audit Log */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              Historical Operations Audit Trail
            </h2>
          </div>
          <span className="text-xs text-slate-500 font-mono">
            Engine: {report.engine}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6">Timestamp</th>
                <th className="py-2.5 px-4">Branch</th>
                <th className="py-2.5 px-4">Module</th>
                <th className="py-2.5 px-4">Recorded Summary</th>
                <th className="py-2.5 px-6">User</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {activityLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-6 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString('en-PH', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                    {log.branchId
                      ? branchMap.get(log.branchId) || `Branch #${log.branchId}`
                      : 'All Branches'}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-slate-600 whitespace-nowrap capitalize">
                    {log.entityType.replace(/_/g, ' ')}
                  </td>
                  <td className="py-3 px-4 text-slate-900">{log.summary}</td>
                  <td className="py-3 px-6 text-xs text-slate-500 whitespace-nowrap">
                    {log.actorEmail}
                  </td>
                </tr>
              ))}
              {activityLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                    No historical audit records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
