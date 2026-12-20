import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Gamepad2,
  ClipboardList,
  ReceiptText,
  Users,
  MessageSquare,
  KeyRound,
  Settings,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';
import { ChatWorkspace } from '../ChatWorkspace';
import { AdminListingsSection } from './AdminListingsSection';
import {
  AdminBuyersSection,
  AdminOrdersSection,
  AdminPaymentsSection,
  AdminResetsSection,
  AdminSettingsSection,
} from './AdminOperationsSections';
import type { AdminDashboardStats } from '../../types';

type AdminTab =
  | 'overview'
  | 'accounts'
  | 'orders'
  | 'payments'
  | 'buyers'
  | 'chat'
  | 'resets'
  | 'settings';

export const AdminDashboard: React.FC = () => {
  const { role, admin, navigate, logout, unreadChats, subscribeWs, toast } = useApp();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [chatFocusId, setChatFocusId] = useState<number | null>(null);

  const loadStats = useCallback(async () => {
    try {
      const res = await apiRequest<{ stats: AdminDashboardStats }>('/api/admin/dashboard');
      setStats(res.stats);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load dashboard stats.', 'error');
    }
  }, [toast]);

  useEffect(() => {
    if (role !== 'admin') return;
    loadStats();
  }, [role, loadStats]);

  useEffect(() => {
    if (role !== 'admin') return;
    return subscribeWs((ev) => {
      if (['order:new', 'order:updated', 'payment:new', 'reset:new'].includes(ev.event)) {
        loadStats();
      }
    });
  }, [role, subscribeWs, loadStats]);

  if (role !== 'admin' || !admin) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-white">Admin access required</h1>
        <p className="mt-2 text-sm text-slate-400">Sign in through the protected admin portal to continue.</p>
        <button
          type="button"
          onClick={() => navigate('/admin/login')}
          className="mt-6 min-h-[44px] rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-6 text-sm font-semibold text-white"
        >
          Go to Admin Login
        </button>
      </div>
    );
  }

  const navItems: Array<{ key: AdminTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { key: 'overview', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
    { key: 'accounts', label: 'Manage Accounts', icon: <Gamepad2 className="h-4 w-4" /> },
    {
      key: 'orders',
      label: 'Manage Orders',
      icon: <ClipboardList className="h-4 w-4" />,
      badge: stats?.pendingRequests || 0,
    },
    {
      key: 'payments',
      label: 'Redeem Submissions',
      icon: <ReceiptText className="h-4 w-4" />,
      badge: stats?.pendingPayments || 0,
    },
    { key: 'buyers', label: 'Buyers', icon: <Users className="h-4 w-4" /> },
    { key: 'chat', label: 'Chat Management', icon: <MessageSquare className="h-4 w-4" />, badge: unreadChats },
    {
      key: 'resets',
      label: 'Password Resets',
      icon: <KeyRound className="h-4 w-4" />,
      badge: stats?.pendingResets || 0,
    },
    { key: 'settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
  ];

  const handleOpenChat = (convId: number) => {
    setChatFocusId(convId);
    setTab('chat');
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
      {/* Mobile tab header */}
      <div className="mb-4 flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#0e0f17] px-4 py-3 lg:hidden">
        <div>
          <span className="font-display text-sm font-bold text-white">Admin Console</span>
          <span className="ml-2 font-mono text-xs text-slate-400">@{admin.username}</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen((o) => !o)}
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-white/10 text-slate-200"
        >
          {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Sidebar */}
        <aside
          className={`w-full shrink-0 lg:w-64 ${mobileNavOpen ? 'block' : 'hidden lg:block'}`}
        >
          <div className="rounded-2xl border border-white/[0.08] bg-[#0e0f17] p-4 lg:sticky lg:top-24">
            <div className="mb-4 hidden border-b border-white/[0.06] pb-3 lg:block">
              <div className="font-display text-base font-bold text-white">{admin.displayName}</div>
              <div className="font-mono text-xs text-slate-400">@{admin.username} · Owner</div>
            </div>

            <nav className="space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setTab(item.key);
                    setMobileNavOpen(false);
                  }}
                  className={`flex min-h-[42px] w-full items-center justify-between rounded-lg px-3 text-left text-xs font-medium transition-colors ${
                    tab === item.key
                      ? 'bg-gradient-to-r from-violet-600/30 to-blue-600/20 text-white border border-violet-500/30'
                      : 'border border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    {item.label}
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span className="font-mono text-xs font-semibold text-violet-300">{item.badge}</span>
                  ) : null}
                </button>
              ))}
            </nav>

            <div className="mt-5 border-t border-white/[0.06] pt-3">
              <button
                type="button"
                onClick={logout}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 text-xs font-medium text-slate-400 hover:bg-white/[0.04] hover:text-rose-300"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="min-w-0 flex-1">
          {tab === 'overview' ? (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-3xl font-bold text-white">Operations Dashboard</h1>
                <p className="mt-1 text-sm text-slate-400">
                  Live marketplace figures computed directly from Cloud SQL.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  { label: 'Total Buyers', value: stats?.totalBuyers ?? 0, tone: 'text-white' },
                  { label: 'Total Orders', value: stats?.totalOrders ?? 0, tone: 'text-white' },
                  { label: 'Pending Requests', value: stats?.pendingRequests ?? 0, tone: 'text-amber-300' },
                  { label: 'Completed Orders', value: stats?.completedOrders ?? 0, tone: 'text-emerald-300' },
                  { label: 'Rejected Orders', value: stats?.rejectedOrders ?? 0, tone: 'text-rose-300' },
                  { label: 'Available Accounts', value: stats?.availableAccounts ?? 0, tone: 'text-sky-300' },
                  { label: 'Sold Accounts', value: stats?.soldAccounts ?? 0, tone: 'text-slate-300' },
                  { label: 'Daily Uploads', value: stats?.dailyUploads ?? 0, tone: 'text-violet-300' },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-5"
                  >
                    <div className="text-xs text-slate-400">{metric.label}</div>
                    <div className={`mt-2 font-mono text-3xl font-bold tabular-nums ${metric.tone}`}>
                      {metric.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* Automated Verification Triage Summary */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-6">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">Automated Payment Verification Queue</h2>
                    <p className="mt-1 text-xs text-slate-400">
                      Real-time summary of references screened before manual admin confirmation.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('payments')}
                    className="min-h-[40px] self-start rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-4 text-xs font-semibold text-white whitespace-nowrap"
                  >
                    Open Verification Queue
                  </button>
                </div>
                <div className="mt-5 grid gap-4 border-t border-white/[0.06] pt-5 sm:grid-cols-3">
                  <div>
                    <div className="text-xs text-slate-400">Pending Review</div>
                    <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
                      {stats?.pendingPayments ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Fast-Track Ready</div>
                    <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-300">
                      {stats?.fastTrackReady ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Flagged Duplicates</div>
                    <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-300">
                      {stats?.flaggedDuplicates ?? 0}
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="grid gap-4 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setTab('accounts')}
                  className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-5 text-left hover:border-violet-500/40"
                >
                  <div className="text-sm font-semibold text-white">Upload Daily Account</div>
                  <p className="mt-1 text-xs text-slate-400">Add a Free Fire or Roblox ID with multiple screenshots.</p>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('orders')}
                  className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-5 text-left hover:border-sky-500/40"
                >
                  <div className="text-sm font-semibold text-white">Review Orders</div>
                  <p className="mt-1 text-xs text-slate-400">Accept requests to unlock real-time private buyer chat.</p>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('resets')}
                  className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-5 text-left hover:border-emerald-500/40"
                >
                  <div className="text-sm font-semibold text-white">Password Reset Queue</div>
                  <p className="mt-1 text-xs text-slate-400">
                    {stats?.pendingResets ?? 0} request{(stats?.pendingResets ?? 0) === 1 ? '' : 's'} waiting for decision.
                  </p>
                </button>
              </div>
            </div>
          ) : null}

          {tab === 'accounts' ? <AdminListingsSection /> : null}
          {tab === 'orders' ? <AdminOrdersSection onOpenChat={handleOpenChat} /> : null}
          {tab === 'payments' ? <AdminPaymentsSection /> : null}
          {tab === 'buyers' ? <AdminBuyersSection /> : null}
          {tab === 'chat' ? (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">Chat Management</h2>
                <p className="mt-0.5 text-xs text-slate-400">Live private buyer conversations connected over WebSockets.</p>
              </div>
              <ChatWorkspace initialConversationId={chatFocusId} embedded />
            </div>
          ) : null}
          {tab === 'resets' ? <AdminResetsSection /> : null}
          {tab === 'settings' ? <AdminSettingsSection /> : null}
        </main>
      </div>
    </div>
  );
};
