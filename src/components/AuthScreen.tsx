import { useEffect, useState, type FormEvent } from 'react';
import { Lock, Server } from 'lucide-react';

interface AuthScreenProps {
  adminInitialized: boolean;
  designatedAdminEmail: string;
  googleAuthEnabled: boolean;
  backendReachable: boolean;
  localMode: boolean;
  currentApiBase: string;
  isSigningIn: boolean;
  errorMessage: string | null;
  onPasswordLogin: (email: string, password: string) => Promise<void>;
  onBootstrapAdmin: (input: {
    email: string;
    displayName: string;
    password: string;
  }) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onConnectBackend: (backendUrl: string) => Promise<void>;
}

export function AuthScreen({
  adminInitialized,
  designatedAdminEmail,
  googleAuthEnabled,
  backendReachable,
  localMode,
  currentApiBase,
  isSigningIn,
  errorMessage,
  onPasswordLogin,
  onBootstrapAdmin,
  onGoogleSignIn,
  onConnectBackend,
}: AuthScreenProps) {
  const [email, setEmail] = useState(
    !adminInitialized ? designatedAdminEmail || '' : ''
  );
  const [displayName, setDisplayName] = useState('Administrator');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [backendUrlInput, setBackendUrlInput] = useState(currentApiBase);
  const [isConnectingBackend, setIsConnectingBackend] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!adminInitialized && designatedAdminEmail && !email) {
      setEmail(designatedAdminEmail);
    }
  }, [adminInitialized, designatedAdminEmail, email]);

  const activeError = localError || errorMessage;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);

    if (!adminInitialized) {
      if (password.length < 8) {
        setLocalError('Admin password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
      await onBootstrapAdmin({
        email: email.trim(),
        displayName: displayName.trim() || 'Administrator',
        password,
      });
      return;
    }

    await onPasswordLogin(email.trim(), password);
  }

  async function handleBackendSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    const trimmed = backendUrlInput.trim().replace(/\/+$/, '');
    if (!/^https?:\/\/.+/.test(trimmed)) {
      setLocalError(
        'Enter a valid server URL starting with https:// or http://.'
      );
      return;
    }
    setIsConnectingBackend(true);
    try {
      await onConnectBackend(trimmed);
    } catch (err: any) {
      setLocalError(
        err?.message || 'Unable to reach backend server at that URL.'
      );
    } finally {
      setIsConnectingBackend(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50 flex flex-col justify-between">
      <header className="w-full border-b border-zinc-200 bg-white">
        <div className="max-w-5xl mx-auto px-6 h-14 flex items-center justify-between gap-4">
          <span className="text-base font-bold tracking-tight text-zinc-950 font-display whitespace-nowrap">
            BranchLedger
          </span>
          <span className="text-xs text-zinc-500 whitespace-nowrap">
            Multi-Branch Operations
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <section className="w-full max-w-md bg-white border border-zinc-200 rounded-lg p-7 sm:p-8 space-y-6">
          {!backendReachable && !localMode ? (
            <>
              <div className="space-y-1.5">
                <div className="w-9 h-9 rounded-md bg-zinc-100 border border-zinc-200 flex items-center justify-center mb-3">
                  <Server className="w-4 h-4 text-zinc-700" aria-hidden="true" />
                </div>
                <h1 className="text-xl font-bold tracking-tight text-zinc-950">
                  Backend server required
                </h1>
                <p className="text-sm text-zinc-600 leading-relaxed">
                  Static hosts such as GitHub Pages serve frontend files only and cannot verify passwords, store PostgreSQL records, proxy Google Sheets, or run MCP endpoints.
                </p>
              </div>

              <div className="p-3.5 rounded-md bg-zinc-50 border border-zinc-200 space-y-2 text-xs text-zinc-700 leading-relaxed">
                <p className="font-semibold text-zinc-900">How to sign in:</p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    Open your full-stack deployment (AI Studio app, Cloud Run, Render, Railway, or local server via npm start).
                  </li>
                  <li>
                    Or connect this static frontend to your deployed backend server URL below (requires CORS_ORIGINS enabled on that server).
                  </li>
                </ul>
              </div>

              {activeError && (
                <div
                  role="alert"
                  className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  {activeError}
                </div>
              )}

              <form onSubmit={handleBackendSubmit} className="space-y-3">
                <div>
                  <label
                    htmlFor="backend-url"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    Hosted Backend URL
                  </label>
                  <input
                    id="backend-url"
                    type="url"
                    placeholder="https://your-server.example"
                    value={backendUrlInput}
                    onChange={(e) => setBackendUrlInput(e.target.value)}
                    required
                    className="w-full h-10 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isConnectingBackend}
                  className="w-full h-10 px-4 text-sm font-semibold text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isConnectingBackend ? 'Connecting...' : 'Connect Backend Server'}
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <div className="w-9 h-9 rounded-md bg-zinc-100 border border-zinc-200 flex items-center justify-center mb-3">
                  <Lock className="w-4 h-4 text-zinc-700" aria-hidden="true" />
                </div>
                <h1 className="text-xl font-bold tracking-tight text-zinc-950">
                  {adminInitialized
                    ? 'Sign in to workspace'
                    : 'Initialize admin account'}
                </h1>
                <p className="text-sm text-zinc-600 leading-relaxed">
                  {adminInitialized
                    ? localMode
                      ? 'Sign in with the local administrator account saved in this browser.'
                      : 'Sign in with credentials issued by your administrator.'
                    : localMode
                      ? 'Create a local administrator login to manage this browser’s BranchLedger data.'
                      : 'Set up the primary administrator password to configure branches, categories, items, and team access.'}
                </p>
              </div>

              {localMode && (
                <div className="p-3.5 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
                  <p className="font-semibold mb-1">Browser-only mode</p>
                  <p>
                    Your old server account cannot be verified offline. Set up a local admin account here. Its password and ledger data stay in this browser, do not sync to other devices, and can be lost if browser data is cleared. This is not secure account authentication; do not store sensitive or business-critical records here.
                  </p>
                </div>
              )}

              {localMode && (
                <details className="rounded-md border border-zinc-200 p-3.5">
                  <summary className="text-sm font-medium text-zinc-800 cursor-pointer">
                    Connect a Django/MySQL backend
                  </summary>
                  <p className="mt-2 text-xs text-zinc-600 leading-relaxed">
                    Enter the backend’s public HTTPS address. The server must be running and allow this GitHub Pages site in its CORS settings.
                  </p>
                  <form onSubmit={handleBackendSubmit} className="mt-3 space-y-2">
                    <label htmlFor="backend-url" className="sr-only">Django backend URL</label>
                    <input
                      id="backend-url"
                      type="url"
                      placeholder="https://your-django-server.example"
                      value={backendUrlInput}
                      onChange={(e) => setBackendUrlInput(e.target.value)}
                      required
                      className="w-full h-10 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                    <button
                      type="submit"
                      disabled={isConnectingBackend}
                      className="w-full h-10 px-4 text-sm font-semibold text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {isConnectingBackend ? 'Connecting...' : 'Connect Backend Server'}
                    </button>
                  </form>
                </details>
              )}

              {activeError && (
                <div
                  role="alert"
                  className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  {activeError}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {!adminInitialized && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-xs font-medium text-zinc-700 mb-1"
                    >
                      Admin Display Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      required
                      className="w-full h-10 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    Email Address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full h-10 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    {adminInitialized ? 'Password' : 'Create Admin Password'}
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete={
                      adminInitialized ? 'current-password' : 'new-password'
                    }
                    placeholder="Minimum 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                    className="w-full h-10 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>

                {!adminInitialized && (
                  <div>
                    <label
                      htmlFor="auth-confirm"
                      className="block text-xs font-medium text-zinc-700 mb-1"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="auth-confirm"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Re-enter password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={8}
                      className="w-full h-10 px-3 text-sm bg-white border border-zinc-300 rounded-md text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSigningIn}
                  className="w-full h-10 px-4 text-sm font-semibold text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isSigningIn
                    ? 'Authenticating...'
                    : adminInitialized
                    ? 'Sign in'
                    : 'Initialize Admin & Continue'}
                </button>
              </form>

              {googleAuthEnabled && !localMode && (
                <>
                  <div className="relative">
                    <div
                      className="absolute inset-0 flex items-center"
                      aria-hidden="true"
                    >
                      <div className="w-full border-t border-zinc-200" />
                    </div>
                    <div className="relative flex justify-center text-xs">
                      <span className="bg-white px-2 text-zinc-500">or</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onGoogleSignIn}
                    disabled={isSigningIn}
                    className="w-full h-10 flex items-center justify-center gap-2.5 px-4 text-sm font-medium text-zinc-800 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 48 48"
                      aria-hidden="true"
                      className="shrink-0"
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </button>
                </>
              )}

              <p className="text-xs text-zinc-500 leading-relaxed">
                {localMode
                  ? 'Use the local admin account you create in this browser.'
                  : 'Access is restricted to accounts created by the administrator.'}
              </p>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
