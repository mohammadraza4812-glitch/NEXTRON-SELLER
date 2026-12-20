import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, KeyRound } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { signInWithGooglePopup } from '../lib/firebase';
import type { AdminUser, BuyerUser } from '../types';

export const BuyerLoginPage: React.FC = () => {
  const { navigate, setSession, toast } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ role: 'buyer'; user: BuyerUser; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setSession('buyer', res.user, res.token);
      toast(`Welcome back, ${res.user.displayName}.`, 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const cred = await signInWithGooglePopup();
      const idToken = await cred.user.getIdToken();
      const res = await apiRequest<{ role: 'buyer'; user: BuyerUser; token: string }>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      setSession('buyer', res.user, res.token);
      toast(`Signed in as ${res.user.displayName}.`, 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md animate-rise flex-col px-4 py-14 sm:px-6">
      <div className="rounded-2xl border border-white/[0.08] bg-[#0e0f17] p-7">
        <div className="flex items-center gap-2 text-xs font-medium text-violet-300">
          <Lock className="h-4 w-4" />
          Buyer Sign In
        </div>
        <h1 className="mt-2 font-display text-2xl font-bold text-white">Welcome back</h1>
        <p className="mt-1 text-sm text-slate-400">Sign in to manage your purchase requests, notifications, and live chat.</p>

        {error ? (
          <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300">Username</label>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="flex min-h-[46px] w-full items-center justify-center rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
          <div className="h-px flex-1 bg-white/[0.08]" />
          <span>or</span>
          <div className="h-px flex-1 bg-white/[0.08]" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={googleLoading}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] text-sm font-medium text-white hover:bg-white/[0.08] disabled:opacity-50"
        >
          {googleLoading ? 'Connecting Google...' : 'Continue with Google'}
        </button>

        <div className="mt-6 flex items-center justify-between text-xs text-slate-400">
          <button type="button" onClick={() => navigate('/forgot-password')} className="hover:text-violet-300">
            Forgot password?
          </button>
          <button type="button" onClick={() => navigate('/signup')} className="font-medium text-violet-300 hover:text-violet-200">
            Create buyer account
          </button>
        </div>
      </div>
    </div>
  );
};

export const BuyerSignupPage: React.FC = () => {
  const { navigate, setSession, toast } = useApp();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ role: 'buyer'; user: BuyerUser; token: string }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ username, displayName: displayName || undefined, password }),
      });
      setSession('buyer', res.user, res.token);
      toast('Buyer account created successfully.', 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signup failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md animate-rise flex-col px-4 py-14 sm:px-6">
      <div className="rounded-2xl border border-white/[0.08] bg-[#0e0f17] p-7">
        <h1 className="font-display text-2xl font-bold text-white">Create buyer account</h1>
        <p className="mt-1 text-sm text-slate-400">
          Public registration is for buyer accounts only. Username and password changes later require admin approval.
        </p>

        {error ? (
          <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300">Username (unique, lowercase)</label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={24}
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              placeholder="pro_player_99"
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 font-mono text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">Display Name</label>
            <input
              type="text"
              maxLength={40}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Optional public display name"
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">Confirm Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="flex min-h-[46px] w-full items-center justify-center rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {loading ? 'Creating account...' : 'Sign Up'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-400">
          Already registered?{' '}
          <button type="button" onClick={() => navigate('/login')} className="font-medium text-violet-300 hover:text-violet-200">
            Sign in
          </button>
        </p>
      </div>
    </div>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const { navigate, toast } = useApp();
  const [mode, setMode] = useState<'request' | 'complete'>('request');
  const [username, setUsername] = useState('');
  const [reason, setReason] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ username, reason }),
      });
      setMessage(res.message);
      toast('Password reset request submitted.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };

  const submitComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/password-reset/complete', {
        method: 'POST',
        body: JSON.stringify({ username, resetCode, newPassword }),
      });
      setMessage(res.message);
      toast('Password updated. Please sign in.', 'success');
      setTimeout(() => navigate('/login'), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete reset.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md animate-rise px-4 py-14 sm:px-6">
      <div className="rounded-2xl border border-white/[0.08] bg-[#0e0f17] p-7">
        <div className="flex items-center gap-2 text-xs font-medium text-sky-300">
          <KeyRound className="h-4 w-4" />
          Admin-Reviewed Password Reset
        </div>
        <h1 className="mt-2 font-display text-2xl font-bold text-white">Reset password</h1>
        <p className="mt-1 text-sm text-slate-400">
          Admins never see existing passwords. Once approved, you receive a one-time reset code valid for 24 hours.
        </p>

        <div className="mt-5 flex gap-1 rounded-lg border border-white/[0.08] bg-[#07070c] p-1">
          <button
            type="button"
            onClick={() => setMode('request')}
            className={`min-h-[38px] flex-1 rounded-md text-xs font-semibold ${
              mode === 'request' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Request Reset
          </button>
          <button
            type="button"
            onClick={() => setMode('complete')}
            className={`min-h-[38px] flex-1 rounded-md text-xs font-semibold ${
              mode === 'complete' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Use Reset Code
          </button>
        </div>

        {error ? <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div> : null}
        {message ? <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">{message}</div> : null}

        {mode === 'request' ? (
          <form onSubmit={submitRequest} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300">Buyer Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 font-mono text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Reason / Contact Details</label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Include a contact detail or recent order code to help verify ownership."
                className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[46px] w-full rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Submitting...' : 'Submit Reset Request'}
            </button>
          </form>
        ) : (
          <form onSubmit={submitComplete} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300">Buyer Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 font-mono text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">One-Time Reset Code</label>
              <input
                type="text"
                required
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value.toUpperCase())}
                placeholder="XXXXX-XXXXX"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 font-mono text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">New Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[46px] w-full rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Updating...' : 'Set New Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export const AdminLoginPage: React.FC = () => {
  const { navigate, setSession, toast } = useApp();
  const [setupRequired, setSetupRequired] = useState<boolean | null>(null);
  const [username, setUsername] = useState('admin');
  const [displayName, setDisplayName] = useState('NEXTRON Owner');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ setupRequired: boolean }>('/api/admin/auth/status')
      .then((res) => setSetupRequired(res.setupRequired))
      .catch(() => setSetupRequired(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (setupRequired && password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const endpoint = setupRequired ? '/api/admin/auth/claim' : '/api/admin/auth/login';
      const body = setupRequired
        ? { username, password, displayName }
        : { username, password };
      const res = await apiRequest<{ role: 'admin'; user: AdminUser; token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setSession('admin', res.user, res.token);
      toast(setupRequired ? 'Owner admin account claimed securely.' : 'Admin console unlocked.', 'success');
      navigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md animate-rise px-4 py-14 sm:px-6">
      <div className="rounded-2xl border border-violet-500/25 bg-[#0e0f17] p-7">
        <div className="flex items-center gap-2 text-xs font-medium text-violet-300">
          <ShieldCheck className="h-4 w-4" />
          Protected Operations Portal
        </div>
        <h1 className="mt-2 font-display text-2xl font-bold text-white">
          {setupRequired ? 'Claim Owner Admin Account' : 'Admin Sign In'}
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          {setupRequired
            ? 'No admin account has been claimed yet. Set your secure owner credentials once to lock this portal.'
            : 'Restricted access. Sessions expire automatically and credentials are verified server-side.'}
        </p>

        {error ? (
          <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>
        ) : null}

        {setupRequired === null ? (
          <div className="mt-6 h-40 animate-pulse rounded-lg bg-white/[0.04]" />
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300">Admin ID</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 font-mono text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            {setupRequired ? (
              <div>
                <label className="block text-xs font-medium text-slate-300">Owner Display Name</label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
            ) : null}
            <div>
              <label className="block text-xs font-medium text-slate-300">
                {setupRequired ? 'Create Admin Password (min 8 chars)' : 'Password'}
              </label>
              <input
                type="password"
                required
                minLength={setupRequired ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            {setupRequired ? (
              <div>
                <label className="block text-xs font-medium text-slate-300">Confirm Admin Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
            ) : null}
            <button
              type="submit"
              disabled={busy}
              className="flex min-h-[46px] w-full items-center justify-center rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {busy
                ? 'Verifying...'
                : setupRequired
                  ? 'Claim & Open Admin Dashboard'
                  : 'Sign In to Admin Dashboard'}
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={() => navigate('/login')}
          className="mt-6 block w-full text-center text-xs text-slate-400 hover:text-white"
        >
          Go to Buyer Login
        </button>
      </div>
    </div>
  );
};
