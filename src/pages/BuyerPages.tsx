import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  XCircle,
  MessageSquare,
  Bell,
  Package,
  LogOut,
  ShieldAlert,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  apiRequest,
  formatDateTime,
  formatInr,
  formatRelativeTime,
  readFileAsDataUrl,
} from '../lib/api';
import {
  SafeImage,
  autoVerifyLabel,
  autoVerifyTone,
  orderStatusLabel,
  orderStatusTone,
  verifyStatusLabel,
} from '../components/Shell';
import type { AutoVerifyCheck, AutoVerifyStatus, BuyerUser, OrderRecord, PaymentMethod } from '../types';

export const BuyerDashboardPage: React.FC = () => {
  const {
    role,
    buyer,
    navigate,
    updateBuyer,
    logout,
    unreadNotifications,
    unreadChats,
    toast,
  } = useApp();

  const [displayName, setDisplayName] = useState(buyer?.displayName || '');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (buyer) setDisplayName(buyer.displayName);
  }, [buyer]);

  if (role !== 'buyer' || !buyer) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-white">Sign in required</h1>
        <p className="mt-2 text-sm text-slate-400">Sign in to access your NEXTRON buyer dashboard.</p>
        <button
          type="button"
          onClick={() => navigate('/login')}
          className="mt-6 min-h-[44px] rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-6 text-sm font-semibold text-white"
        >
          Go to Login
        </button>
      </div>
    );
  }

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ user: BuyerUser }>('/api/buyer/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: displayName.trim() }),
      });
      updateBuyer(res.user);
      toast('Display name updated.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const uploaded = await apiRequest<{ url: string }>('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      const res = await apiRequest<{ user: BuyerUser }>('/api/buyer/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: uploaded.url }),
      });
      updateBuyer(res.user);
      toast('Profile picture updated.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Avatar upload failed.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="mx-auto max-w-5xl animate-rise px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Buyer Dashboard</h1>
          <p className="mt-1 text-sm text-slate-400">
            Signed in as <span className="font-mono text-slate-200">@{buyer.username}</span> · No wallet or stored balance.
          </p>
        </div>
        <button
          type="button"
          onClick={logout}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 self-start rounded-lg border border-white/15 bg-white/[0.04] px-4 text-sm font-medium text-slate-200 hover:bg-white/[0.08]"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>

      {/* Quick navigation cards */}
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => navigate('/orders')}
          className="flex flex-col items-start rounded-xl border border-white/[0.08] bg-[#0e0f17] p-5 text-left transition-colors hover:border-violet-500/40"
        >
          <Package className="h-5 w-5 text-violet-400" />
          <span className="mt-3 text-base font-semibold text-white">My Orders</span>
          <span className="mt-1 text-xs text-slate-400">Track requests, submit payment references, and open chat.</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/chat')}
          className="flex flex-col items-start rounded-xl border border-white/[0.08] bg-[#0e0f17] p-5 text-left transition-colors hover:border-sky-500/40"
        >
          <MessageSquare className="h-5 w-5 text-sky-400" />
          <span className="mt-3 text-base font-semibold text-white">
            Order Chat {unreadChats > 0 ? `(${unreadChats})` : ''}
          </span>
          <span className="mt-1 text-xs text-slate-400">Real-time private messages for accepted orders.</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/notifications')}
          className="flex flex-col items-start rounded-xl border border-white/[0.08] bg-[#0e0f17] p-5 text-left transition-colors hover:border-emerald-500/40"
        >
          <Bell className="h-5 w-5 text-emerald-400" />
          <span className="mt-3 text-base font-semibold text-white">
            Notifications {unreadNotifications > 0 ? `(${unreadNotifications})` : ''}
          </span>
          <span className="mt-1 text-xs text-slate-400">Status updates, verification results, and admin alerts.</span>
        </button>
      </div>

      {/* Profile Editor */}
      <div className="mt-8 rounded-2xl border border-white/[0.08] bg-[#0e0f17] p-6">
        <h2 className="font-display text-xl font-bold text-white">Profile Settings</h2>
        <p className="mt-1 text-xs text-slate-400">
          You can update your profile picture and display name. Username and password changes require admin review.
        </p>

        <div className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-center">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border border-white/15 bg-[#151726]">
            {buyer.avatarUrl ? (
              <SafeImage src={buyer.avatarUrl} alt={buyer.displayName} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-slate-400">
                <UserIcon className="h-8 w-8" />
              </div>
            )}
          </div>
          <label className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 self-start rounded-lg border border-white/15 bg-white/[0.04] px-4 text-sm font-medium text-white hover:bg-white/[0.08]">
            <Camera className="h-4 w-4" />
            {uploading ? 'Uploading...' : 'Change Profile Picture'}
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleAvatarUpload} className="sr-only" />
          </label>
        </div>

        <form onSubmit={handleSaveName} className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-400">Username (locked)</label>
            <input
              type="text"
              disabled
              value={buyer.username}
              className="mt-1.5 min-h-[44px] w-full cursor-not-allowed rounded-lg border border-white/[0.06] bg-[#07070c]/60 px-3.5 font-mono text-sm text-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">Display Name</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={40}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Display Name'}
            </button>
            <button
              type="button"
              onClick={() => navigate('/forgot-password')}
              className="min-h-[42px] rounded-lg border border-white/10 px-4 text-xs font-medium text-slate-300 hover:border-violet-500/40 hover:text-white"
            >
              Request Password Reset Through Admin
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface PrecheckResult {
  normalizedMasked: string;
  status: AutoVerifyStatus;
  score: number;
  checks: AutoVerifyCheck[];
}

export const BuyerOrdersPage: React.FC = () => {
  const { role, navigate, publicConfig, subscribeWs, toast } = useApp();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePayOrderId, setActivePayOrderId] = useState<number | null>(null);

  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');
  const [consent, setConsent] = useState(false);
  const [precheck, setPrecheck] = useState<PrecheckResult | null>(null);
  const [prechecking, setPrechecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadOrders = useCallback(async () => {
    try {
      const res = await apiRequest<{ orders: OrderRecord[] }>('/api/buyer/orders');
      setOrders(res.orders);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load orders.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (role !== 'buyer') return;
    loadOrders();
  }, [role, loadOrders]);

  useEffect(() => {
    if (role !== 'buyer') return;
    return subscribeWs((ev) => {
      if (ev.event === 'order:updated' || ev.event === 'chat:message') {
        loadOrders();
      }
    });
  }, [role, subscribeWs, loadOrders]);

  if (role !== 'buyer') {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-white">Sign in required</h1>
        <button
          type="button"
          onClick={() => navigate('/login')}
          className="mt-6 min-h-[44px] rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-6 text-sm font-semibold text-white"
        >
          Go to Login
        </button>
      </div>
    );
  }

  const openPaymentForm = (order: OrderRecord) => {
    if (activePayOrderId === order.id) {
      setActivePayOrderId(null);
      return;
    }
    setActivePayOrderId(order.id);
    setMethod('upi');
    setReference('');
    setAmount(String(order.priceInrSnapshot));
    setConsent(false);
    setPrecheck(null);
  };

  const runPrecheck = async (orderId: number) => {
    if (!reference.trim() || !Number(amount)) {
      toast('Enter your payment reference/code and INR amount first.', 'error');
      return;
    }
    setPrechecking(true);
    try {
      const res = await apiRequest<PrecheckResult>(`/api/orders/${orderId}/payments/precheck`, {
        method: 'POST',
        body: JSON.stringify({
          method,
          reference: reference.trim(),
          submittedAmountInr: Math.round(Number(amount)),
          consentAcknowledged: consent,
        }),
      });
      setPrecheck(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Pre-check failed.', 'error');
    } finally {
      setPrechecking(false);
    }
  };

  const submitPayment = async (e: React.FormEvent, orderId: number) => {
    e.preventDefault();
    if (!consent) {
      toast('Please confirm the visibility & verification notice before submitting.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest(`/api/orders/${orderId}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          method,
          reference: reference.trim(),
          submittedAmountInr: Math.round(Number(amount)),
          consentAcknowledged: consent,
        }),
      });
      toast('Payment reference submitted and automatically screened.', 'success');
      setActivePayOrderId(null);
      setPrecheck(null);
      setReference('');
      await loadOrders();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Submission failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl animate-rise px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">My Orders</h1>
          <p className="mt-1 text-sm text-slate-400">
            Submit payment references with instant automated screening and open live chat once accepted.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/browse')}
          className="whitespace-nowrap shrink-0 text-sm font-medium text-violet-300 hover:text-violet-200"
        >
          Browse Accounts
        </button>
      </div>

      {loading ? (
        <div className="mt-6 space-y-4">
          {[0, 1].map((i) => (
            <div key={i} className="h-36 animate-pulse rounded-xl border border-white/[0.06] bg-[#0e0f17]" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-8 rounded-xl border border-white/[0.08] bg-[#0e0f17] p-12 text-center">
          <p className="text-base font-medium text-white">No purchase requests yet</p>
          <p className="mt-1 text-sm text-slate-400">Browse Free Fire or Roblox listings to submit your first order.</p>
          <button
            type="button"
            onClick={() => navigate('/browse')}
            className="mt-5 min-h-[42px] rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-5 text-sm font-semibold text-white"
          >
            Browse Listings
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {orders.map((order) => {
            const canSubmitPayment = !['rejected', 'completed'].includes(order.status);
            const isPayOpen = activePayOrderId === order.id;

            return (
              <div key={order.id} className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-5 sm:p-6">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono font-medium text-slate-200">{order.orderCode}</span>
                      <span aria-hidden="true">·</span>
                      <span className={order.gameTypeSnapshot === 'free_fire' ? 'text-violet-300' : 'text-sky-300'}>
                        {order.gameTypeSnapshot === 'free_fire' ? 'Free Fire' : 'Roblox'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-medium ${orderStatusTone[order.status]}`}>
                        {orderStatusLabel[order.status]}
                      </span>
                    </div>
                    <h2 className="mt-1.5 font-display text-lg font-bold text-white">{order.listingTitleSnapshot}</h2>
                    <p className="mt-1 text-xs text-slate-400">
                      Submitted {formatDateTime(order.createdAt)} · Contact: {order.buyerContact}
                    </p>
                    {order.adminNote ? (
                      <p className="mt-2 text-xs text-slate-300">Admin note: {order.adminNote}</p>
                    ) : null}
                  </div>

                  <div className="flex flex-col items-start gap-2 sm:items-end">
                    <span className="font-mono text-xl font-bold tabular-nums text-white">
                      {formatInr(order.priceInrSnapshot)}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {order.chatEnabled && order.conversationId ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/chat/${order.conversationId}`)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-4 text-xs font-semibold text-white"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          Chat{(order.unreadForBuyer ?? 0) > 0 ? ` (${order.unreadForBuyer})` : ''}
                        </button>
                      ) : null}
                      {canSubmitPayment ? (
                        <button
                          type="button"
                          onClick={() => openPaymentForm(order)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-4 text-xs font-semibold text-white hover:bg-white/[0.08]"
                        >
                          {isPayOpen ? 'Close Payment Form' : 'Submit Payment Ref'}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* Previous Payment Submissions */}
                {order.payments && order.payments.length > 0 ? (
                  <div className="mt-5 border-t border-white/[0.06] pt-4">
                    <h3 className="text-xs font-semibold text-slate-300">Payment Submissions</h3>
                    <div className="mt-2.5 space-y-2">
                      {order.payments.map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-col justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0a0b12] px-4 py-3 text-xs sm:flex-row sm:items-center"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-white">{p.referenceMasked}</span>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-400">
                                {p.method === 'google_play_redeem'
                                  ? 'Google Play Redeem'
                                  : p.method === 'upi'
                                    ? 'UPI UTR'
                                    : 'Bank Transfer'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums text-slate-200">{formatInr(p.submittedAmountInr)}</span>
                            </div>
                            <p className="mt-1 text-slate-400">{p.verificationNote}</p>
                          </div>
                          <div className="flex flex-col items-start sm:items-end shrink-0">
                            <span className={`font-medium ${autoVerifyTone[p.autoVerifyStatus]}`}>
                              {autoVerifyLabel[p.autoVerifyStatus]} · <span className="font-mono tabular-nums">{p.autoVerifyScore}/100</span>
                            </span>
                            <span className="mt-0.5 text-slate-400">{verifyStatusLabel[p.verificationStatus]}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Expandable Automated Payment Verification Form */}
                {isPayOpen ? (
                  <form
                    onSubmit={(e) => submitPayment(e, order.id)}
                    className="mt-5 rounded-xl border border-violet-500/25 bg-[#0a0b14] p-5"
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Sparkles className="h-4 w-4 text-violet-400" />
                      Submit Payment Reference with Automated Pre-Check
                    </div>

                    {publicConfig.paymentUpiId && method === 'upi' ? (
                      <p className="mt-2 text-xs text-slate-300">
                        Configured UPI ID: <span className="font-mono text-violet-200">{publicConfig.paymentUpiId}</span>
                      </p>
                    ) : null}

                    <div className="mt-4 grid gap-4 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-300">Payment Method</label>
                        <select
                          value={method}
                          onChange={(e) => {
                            setMethod(e.target.value as PaymentMethod);
                            setPrecheck(null);
                          }}
                          className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3 text-sm text-white"
                        >
                          <option value="upi">UPI UTR / Ref</option>
                          {publicConfig.acceptGooglePlayRedeem ? (
                            <option value="google_play_redeem">Google Play Redeem Code</option>
                          ) : null}
                          <option value="bank_transfer">Bank Transfer (IMPS/NEFT)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-300">
                          {method === 'google_play_redeem' ? 'Redeem Code (16 chars)' : 'Reference / UTR Number'}
                        </label>
                        <input
                          type="text"
                          required
                          value={reference}
                          onChange={(e) => {
                            setReference(e.target.value.toUpperCase());
                            setPrecheck(null);
                          }}
                          placeholder={
                            method === 'google_play_redeem' ? 'XXXX-XXXX-XXXX-XXXX' : '12-digit UTR or ref ID'
                          }
                          className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3 font-mono text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-300">Amount Paid (INR)</label>
                        <input
                          type="number"
                          required
                          min={1}
                          value={amount}
                          onChange={(e) => {
                            setAmount(e.target.value);
                            setPrecheck(null);
                          }}
                          className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3 font-mono text-sm text-white"
                        />
                      </div>
                    </div>

                    <div className="mt-4 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-200/90">
                      <div className="flex items-start gap-2">
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                        <span>
                          {method === 'google_play_redeem'
                            ? `Transparency notice: This Google Play redeem code is strictly for order ${order.orderCode} and will be visible to the authorized admin for verification. Automated checks verify format and uniqueness only — a code is never marked funded until authorized verification completes.`
                            : `Transparency notice: Your payment reference will be checked automatically for format, uniqueness, and amount matching against order ${order.orderCode}, then confirmed by the authorized admin.`}
                        </span>
                      </div>
                    </div>

                    <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={consent}
                        onChange={(e) => {
                          setConsent(e.target.checked);
                          setPrecheck(null);
                        }}
                        className="mt-0.5 h-4 w-4 accent-violet-600"
                      />
                      <span>
                        I acknowledge the submitted reference will be visible to the authorized admin and verified
                        before order completion.
                      </span>
                    </label>

                    {/* Live Automated Verification Pre-Check Breakdown */}
                    {precheck ? (
                      <div className="mt-4 rounded-lg border border-white/[0.08] bg-[#07070c] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                          <span className={`text-xs font-semibold ${autoVerifyTone[precheck.status]}`}>
                            {autoVerifyLabel[precheck.status]}
                          </span>
                          <span className="font-mono text-sm font-bold tabular-nums text-white">
                            Readiness Score: {precheck.score}/100
                          </span>
                        </div>
                        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                          {precheck.checks.map((c, idx) => (
                            <li key={idx} className="flex items-start gap-2 text-xs">
                              {c.passed ? (
                                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                              ) : (
                                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                              )}
                              <div>
                                <span className="font-medium text-slate-200">{c.check}</span>
                                <p className="text-slate-400">{c.detail}</p>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => runPrecheck(order.id)}
                        disabled={prechecking}
                        className="min-h-[42px] rounded-lg border border-violet-500/40 bg-violet-500/10 px-4 text-xs font-semibold text-violet-200 hover:bg-violet-500/20 disabled:opacity-50"
                      >
                        {prechecking ? 'Checking...' : 'Run Auto-Check'}
                      </button>
                      <button
                        type="submit"
                        disabled={submitting || !consent}
                        className="min-h-[42px] rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-5 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        {submitting ? 'Submitting...' : 'Submit for Verification'}
                      </button>
                    </div>
                  </form>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const BuyerNotificationsPage: React.FC = () => {
  const { role, navigate, notifications, refreshNotifications, toast } = useApp();

  useEffect(() => {
    if (role === 'buyer') refreshNotifications();
  }, [role, refreshNotifications]);

  if (role !== 'buyer') {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-white">Sign in required</h1>
        <button
          type="button"
          onClick={() => navigate('/login')}
          className="mt-6 min-h-[44px] rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-6 text-sm font-semibold text-white"
        >
          Go to Login
        </button>
      </div>
    );
  }

  const markAllRead = async () => {
    try {
      await apiRequest('/api/buyer/notifications/read-all', { method: 'POST' });
      await refreshNotifications();
      toast('All notifications marked read.', 'success');
    } catch {
      toast('Unable to update notifications.', 'error');
    }
  };

  const openNotification = async (id: number, linkOrderId: number | null) => {
    await apiRequest(`/api/buyer/notifications/${id}/read`, { method: 'POST' }).catch(() => {});
    await refreshNotifications();
    if (linkOrderId) navigate('/orders');
  };

  return (
    <div className="mx-auto max-w-3xl animate-rise px-4 py-10 sm:px-6">
      <div className="flex items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Notifications</h1>
          <p className="mt-1 text-sm text-slate-400">Live updates for orders, chat messages, verification, and password resets.</p>
        </div>
        {notifications.some((n) => !n.isRead) ? (
          <button
            type="button"
            onClick={markAllRead}
            className="whitespace-nowrap shrink-0 text-xs font-medium text-violet-300 hover:text-violet-200"
          >
            Mark all read
          </button>
        ) : null}
      </div>

      {notifications.length === 0 ? (
        <div className="mt-8 rounded-xl border border-white/[0.08] bg-[#0e0f17] p-12 text-center text-sm text-slate-400">
          No notifications yet.
        </div>
      ) : (
        <div className="mt-6 divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#0e0f17]">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => openNotification(n.id, n.linkOrderId)}
              className={`flex w-full flex-col items-start px-5 py-4 text-left transition-colors hover:bg-white/[0.03] ${
                n.isRead ? 'opacity-70' : ''
              }`}
            >
              <div className="flex w-full items-center justify-between gap-3">
                <span className="text-sm font-semibold text-white">
                  {!n.isRead ? 'New · ' : ''}
                  {n.title}
                </span>
                <span className="shrink-0 font-mono text-xs text-slate-500">{formatRelativeTime(n.createdAt)}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{n.message}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
