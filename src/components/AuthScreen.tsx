import { Building2, ShieldCheck, ArrowRight, Layers, Wrench } from 'lucide-react';

interface AuthScreenProps {
  onGoogleSignIn: () => Promise<void>;
  onEnterSandbox: () => void;
  isSigningIn: boolean;
  errorMessage: string | null;
}

export function AuthScreen({
  onGoogleSignIn,
  onEnterSandbox,
  isSigningIn,
  errorMessage,
}: AuthScreenProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display">
            BranchLedger
          </span>
          <span className="text-sm text-slate-500 hidden sm:inline whitespace-nowrap">
            Multi-Branch Operations &amp; Expense Control
          </span>
          <button
            type="button"
            onClick={onEnterSandbox}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Sample Workspace
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <section className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <div className="space-y-3">
              <p className="text-sm font-medium text-teal-700">
                Synced Warehouses · Retail Stores · Project Sites
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance leading-tight">
                Real-time expense, payroll, inventory, and equipment control across every branch.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                Record daily expenses and worker payouts across Cash, GCash, and Bank Transfer, monitor stock thresholds, and track equipment readiness in one unified SQL ledger.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
                <Layers className="w-4 h-4 text-teal-700" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Cash, GCash &amp; Bank
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Automatic channel totals and reference tracking per transaction.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
                <Wrench className="w-4 h-4 text-teal-700" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Equipment &amp; Stock
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Live asset status transitions and reorder threshold alerts.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
                <Building2 className="w-4 h-4 text-teal-700" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Branch Synced History
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Consolidated audit logs and downloadable automated CSV reports.
                </p>
              </div>
            </div>
          </section>

          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-2">
              <div className="w-10 h-10 rounded-lg bg-teal-50 border border-teal-100 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5 text-teal-700" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-bold text-slate-900 pt-2">
                Sign in to your workspace
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Authenticate with your Google account to sync historical records, payroll ledgers, and equipment updates securely with PostgreSQL.
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
              >
                {errorMessage}
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                onClick={onGoogleSignIn}
                disabled={isSigningIn}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <div className="relative py-2">
                <div className="absolute inset-0 flex items-center" aria-hidden="true">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-2 text-slate-500">or preview first</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onEnterSandbox}
                className="w-full px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Explore Sample Workspace
              </button>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              Protected routes verify user sign-in tokens server-side before reading or writing branch records.
            </p>
          </section>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>BranchLedger Operations Platform</span>
          <span>PostgreSQL Relational Ledger · Python Automated Reporting</span>
        </div>
      </footer>
    </div>
  );
}
