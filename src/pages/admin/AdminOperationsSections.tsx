import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Copy,
  RefreshCw,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  UserCheck,
  UserX,
  KeyRound,
  Lock,
  History,
  Download,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest, formatDateTime, formatInr } from '../../lib/api';
import {
  autoVerifyLabel,
  autoVerifyTone,
  orderStatusLabel,
  orderStatusTone,
  verifyStatusLabel,
} from '../../components/Shell';
import type {
  BuyerUser,
  OrderRecord,
  OrderStatus,
  PasswordResetRequestItem,
  PaymentSubmission,
} from '../../types';

// ============================================================================
// ORDERS MANAGEMENT
// ============================================================================
export const AdminOrdersSection: React.FC<{ onOpenChat: (convId: number) => void }> = ({ onOpenChat }) => {
  const { toast, subscribeWs } = useApp();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [adminNotes, setAdminNotes] = useState<Record<number, string>>({});
  const [historyOpenId, setHistoryOpenId] = useState<number | null>(null);

  const loadOrders = useCallback(async () => {
    try {
      const res = await apiRequest<{ orders: OrderRecord[] }>('/api/admin/orders');
      setOrders(res.orders);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load orders.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    return subscribeWs((ev) => {
      if (ev.event === 'order:new' || ev.event === 'order:updated') loadOrders();
    });
  }, [subscribeWs, loadOrders]);

  const updateOrderStatus = async (
    orderId: number,
    status: OrderStatus,
    markListingSold = false,
  ) => {
    try {
      await apiRequest(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          adminNote: adminNotes[orderId] || undefined,
          markListingSold,
        }),
      });
      toast(
        status === 'accepted'
          ? 'Order accepted — private chat is now unlocked for the buyer.'
          : `Order updated to ${orderStatusLabel[status]}.`,
        'success',
      );
      await loadOrders();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const filtered = orders.filter((o) => (statusFilter === 'all' ? true : o.status === statusFilter));

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">Order Management</h2>
        <p className="mt-0.5 text-xs text-slate-400">
          Review buyer requests. Clicking Accept creates a private order chat room and notifies the buyer immediately.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-lg border border-white/[0.08] bg-[#0e0f17] p-1 w-fit">
        {(['all', 'pending', 'accepted', 'payment_verification', 'processing', 'completed', 'rejected'] as const).map(
          (st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[34px] rounded-md px-3 text-xs font-medium whitespace-nowrap ${
                statusFilter === st ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {st === 'all' ? `All (${orders.length})` : orderStatusLabel[st]}
            </button>
          ),
        )}
      </div>

      {loading ? (
        <div className="h-44 animate-pulse rounded-xl bg-[#0e0f17]" />
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-10 text-center text-sm text-slate-400">
          No orders in this status.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((o) => (
            <div key={o.id} className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-5">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(o.orderCode);
                        toast(`Copied ${o.orderCode}`, 'success');
                      }}
                      className="inline-flex items-center gap-1 font-mono font-semibold text-white hover:text-violet-300"
                      title="Copy order code"
                    >
                      {o.orderCode}
                      <Copy className="h-3 w-3 text-slate-500" />
                    </button>
                    <span aria-hidden="true">·</span>
                    <span className={orderStatusTone[o.status]}>{orderStatusLabel[o.status]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{formatDateTime(o.createdAt)}</span>
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-white">{o.listingTitleSnapshot}</h3>
                  <p className="mt-1 text-xs text-slate-300">
                    Buyer: <span className="font-medium">{o.buyerDisplayName}</span>{' '}
                    <span className="font-mono text-slate-400">(@{o.buyerUsername})</span> · Contact: {o.buyerContact}
                  </p>
                  {o.buyerNote ? <p className="mt-1 text-xs text-slate-400">Buyer note: {o.buyerNote}</p> : null}
                </div>

                <div className="flex flex-col items-start gap-2 lg:items-end">
                  <span className="font-mono text-lg font-bold tabular-nums text-white">
                    {formatInr(o.priceInrSnapshot)}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setHistoryOpenId(historyOpenId === o.id ? null : o.id)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-medium text-slate-300 hover:bg-white/[0.06]"
                    >
                      <History className="h-3.5 w-3.5" />
                      History ({(o.history || []).length})
                    </button>
                    {o.conversationId ? (
                      <button
                        type="button"
                        onClick={() => onOpenChat(o.conversationId!)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/20"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        Open Chat{(o.unreadForAdmin ?? 0) > 0 ? ` (${o.unreadForAdmin})` : ''}
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              {historyOpenId === o.id ? (
                <ul className="mt-4 space-y-2 rounded-lg border border-white/[0.06] bg-[#0a0b12] p-4 text-xs">
                  {(o.history || []).slice().reverse().map((h, idx) => (
                    <li key={idx} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.05] pb-1.5 last:border-b-0 last:pb-0">
                      <span className="text-slate-200">{h.action}</span>
                      <span className="font-mono text-slate-500">
                        {h.actor} · {formatDateTime(h.at)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}

              <div className="mt-4 flex flex-col gap-3 border-t border-white/[0.06] pt-4 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={adminNotes[o.id] ?? ''}
                  onChange={(e) => setAdminNotes((prev) => ({ ...prev, [o.id]: e.target.value }))}
                  placeholder="Optional admin note sent with status change..."
                  className="min-h-[40px] flex-1 rounded-lg border border-white/[0.1] bg-[#07070c] px-3 text-xs text-white"
                />
                <div className="flex flex-wrap gap-2">
                  {o.status === 'pending' ? (
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(o.id, 'accepted')}
                      className="min-h-[38px] rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-4 text-xs font-semibold text-white"
                    >
                      Accept &amp; Open Chat
                    </button>
                  ) : null}
                  {o.status !== 'processing' && o.status !== 'completed' && o.status !== 'rejected' ? (
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(o.id, 'processing')}
                      className="min-h-[38px] rounded-lg border border-blue-500/30 bg-blue-500/10 px-3.5 text-xs font-semibold text-blue-200"
                    >
                      Processing
                    </button>
                  ) : null}
                  {o.status !== 'completed' && o.status !== 'rejected' ? (
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(o.id, 'completed', true)}
                      className="min-h-[38px] rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 text-xs font-semibold text-emerald-200"
                    >
                      Complete &amp; Mark Sold
                    </button>
                  ) : null}
                  {o.status !== 'rejected' && o.status !== 'completed' ? (
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(o.id, 'rejected')}
                      className="min-h-[38px] rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 text-xs font-semibold text-rose-200"
                    >
                      Reject
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// REDEEM CODE & PAYMENT SUBMISSIONS (with Automated Verification Triage)
// ============================================================================
export const AdminPaymentsSection: React.FC = () => {
  const { toast, subscribeWs } = useApp();
  const [payments, setPayments] = useState<PaymentSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'fast_track' | 'flagged_duplicate' | 'format_invalid' | 'approved' | 'rejected'>('all');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [batchRunning, setBatchRunning] = useState(false);

  const loadPayments = useCallback(async () => {
    try {
      const res = await apiRequest<{ payments: PaymentSubmission[] }>('/api/admin/payments');
      setPayments(res.payments);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load payment submissions.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const handleBatchReverify = async () => {
    setBatchRunning(true);
    try {
      const res = await apiRequest<{ processed: number; fastTrackReady: number; flagged: number }>(
        '/api/admin/payments/reverify-all',
        { method: 'POST' },
      );
      toast(
        `Re-checked ${res.processed} pending: ${res.fastTrackReady} ready, ${res.flagged} flagged.`,
        'success',
      );
      await loadPayments();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Batch re-check failed.', 'error');
    } finally {
      setBatchRunning(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const { getAuthToken } = await import('../../lib/api');
      const token = getAuthToken();
      const res = await fetch('/api/admin/payments/export.csv', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nextron-payment-audit-masked.csv';
      a.click();
      URL.revokeObjectURL(url);
      toast('Masked verification audit CSV downloaded.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to export CSV.', 'error');
    }
  };

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  useEffect(() => {
    return subscribeWs((ev) => {
      if (ev.event === 'payment:new') loadPayments();
    });
  }, [subscribeWs, loadPayments]);

  const handleCopyRef = async (id: number) => {
    try {
      const res = await apiRequest<{ referenceValue: string }>(`/api/admin/payments/${id}/reveal`, {
        method: 'POST',
      });
      await navigator.clipboard.writeText(res.referenceValue);
      toast('Authorized payment reference copied to clipboard.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to copy reference.', 'error');
    }
  };

  const handleReverify = async (id: number) => {
    try {
      await apiRequest(`/api/admin/payments/${id}/reverify`, { method: 'POST' });
      toast('Automated verification checks re-run.', 'success');
      loadPayments();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Re-check failed.', 'error');
    }
  };

  const handleDecision = async (id: number, decision: 'approved' | 'rejected') => {
    try {
      await apiRequest(`/api/admin/payments/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          note: notes[id] || undefined,
          advanceOrderToProcessing: decision === 'approved',
        }),
      });
      toast(
        decision === 'approved'
          ? 'Payment approved and order moved to processing.'
          : 'Payment submission rejected.',
        'success',
      );
      loadPayments();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Decision failed.', 'error');
    }
  };

  const filtered = payments.filter((p) => {
    if (filter === 'all') return true;
    if (filter === 'fast_track')
      return p.verificationStatus === 'pending_review' && p.autoVerifyStatus === 'auto_verified_format';
    if (filter === 'flagged_duplicate') return p.autoVerifyStatus === 'flagged_duplicate';
    if (filter === 'format_invalid') return p.autoVerifyStatus === 'format_invalid' || p.autoVerifyStatus === 'amount_mismatch';
    return p.verificationStatus === filter;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Redeem &amp; Payment Verification</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Submissions are screened automatically for syntax, entropy, cross-order duplicates, and INR amount parity.
            Confirm receipt externally before clicking Approve.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleBatchReverify}
            disabled={batchRunning}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-violet-500/35 bg-violet-500/10 px-3.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/20 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${batchRunning ? 'animate-spin' : ''}`} />
            {batchRunning ? 'Screening...' : 'Re-Check All Pending'}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08]"
          >
            <Download className="h-3.5 w-3.5" />
            Export Masked CSV
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-lg border border-white/[0.08] bg-[#0e0f17] p-1 w-fit">
        {(
          [
            { key: 'all', label: `All (${payments.length})` },
            {
              key: 'fast_track',
              label: `Fast-Track Ready (${payments.filter((p) => p.verificationStatus === 'pending_review' && p.autoVerifyStatus === 'auto_verified_format').length})`,
            },
            {
              key: 'flagged_duplicate',
              label: `Duplicate Flags (${payments.filter((p) => p.autoVerifyStatus === 'flagged_duplicate').length})`,
            },
            { key: 'format_invalid', label: 'Format / Amount Flags' },
            { key: 'approved', label: 'Approved' },
            { key: 'rejected', label: 'Rejected' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`min-h-[34px] rounded-md px-3 text-xs font-medium whitespace-nowrap ${
              filter === tab.key ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-44 animate-pulse rounded-xl bg-[#0e0f17]" />
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-10 text-center text-sm text-slate-400">
          No payment submissions match this filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((p) => {
            const expanded = expandedId === p.id;
            return (
              <div key={p.id} className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-5">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono font-semibold text-white">{p.orderCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>@{p.buyerUsername}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {p.method === 'google_play_redeem'
                          ? 'Google Play Redeem'
                          : p.method === 'upi'
                            ? 'UPI UTR'
                            : 'Bank Transfer'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{formatDateTime(p.createdAt)}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <span className="font-mono text-base font-semibold text-white">{p.referenceMasked}</span>
                      <span className="font-mono text-sm text-slate-300">
                        {formatInr(p.submittedAmountInr)}
                        {p.expectedAmountInr !== undefined ? ` / expected ${formatInr(p.expectedAmountInr)}` : ''}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400">{p.verificationNote}</p>
                  </div>

                  <div className="flex flex-col items-start gap-1.5 lg:items-end shrink-0">
                    <span className={`text-xs font-semibold ${autoVerifyTone[p.autoVerifyStatus]}`}>
                      {autoVerifyLabel[p.autoVerifyStatus]} · <span className="font-mono tabular-nums">{p.autoVerifyScore}/100</span>
                    </span>
                    <div className="h-1.5 w-32 overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className={`h-full rounded-full ${
                          p.autoVerifyScore >= 95
                            ? 'bg-emerald-400'
                            : p.autoVerifyScore >= 70
                              ? 'bg-amber-400'
                              : 'bg-rose-400'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(4, p.autoVerifyScore))}%` }}
                      />
                    </div>
                    <span className="text-xs text-slate-300">{verifyStatusLabel[p.verificationStatus]}</span>
                  </div>
                </div>

                {/* Action strip */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-4">
                  <button
                    type="button"
                    onClick={() => handleCopyRef(p.id)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3.5 text-xs font-medium text-white hover:bg-white/[0.08]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy Reference
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReverify(p.id)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-medium text-slate-300 hover:bg-white/[0.06]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Re-Run Auto-Check
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : p.id)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-medium text-slate-300 hover:bg-white/[0.06]"
                  >
                    {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    {expanded ? 'Hide Checks' : 'View Checks'}
                  </button>

                  {p.verificationStatus === 'pending_review' ? (
                    <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                      <input
                        type="text"
                        value={notes[p.id] ?? ''}
                        onChange={(e) => setNotes((prev) => ({ ...prev, [p.id]: e.target.value }))}
                        placeholder="Verification note..."
                        className="min-h-[38px] w-full max-w-[200px] rounded-lg border border-white/[0.1] bg-[#07070c] px-3 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleDecision(p.id, 'approved')}
                        className="min-h-[38px] rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(p.id, 'rejected')}
                        className="min-h-[38px] rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 text-xs font-semibold text-rose-200"
                      >
                        Reject
                      </button>
                    </div>
                  ) : null}
                </div>

                {/* Automated Check Breakdown */}
                {expanded ? (
                  <ul className="mt-4 grid gap-2.5 rounded-lg border border-white/[0.06] bg-[#0a0b12] p-4 sm:grid-cols-2">
                    {(p.autoVerifyChecks || []).map((c, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs">
                        {c.passed ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        ) : (
                          <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                        )}
                        <div>
                          <span className="font-medium text-white">{c.check}</span>
                          <p className="text-slate-400">{c.detail}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// BUYERS MANAGEMENT
// ============================================================================
export const AdminBuyersSection: React.FC = () => {
  const { toast } = useApp();
  const [buyers, setBuyers] = useState<BuyerUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyBuyer, setHistoryBuyer] = useState<BuyerUser | null>(null);
  const [buyerOrders, setBuyerOrders] = useState<OrderRecord[]>([]);

  const loadBuyers = useCallback(async () => {
    try {
      const res = await apiRequest<{ buyers: BuyerUser[] }>('/api/admin/buyers');
      setBuyers(res.buyers);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load buyers.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadBuyers();
  }, [loadBuyers]);

  const toggleStatus = async (b: BuyerUser) => {
    const next = b.status === 'active' ? 'suspended' : 'active';
    try {
      await apiRequest(`/api/admin/buyers/${b.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      toast(`Buyer @${b.username} ${next}.`, 'success');
      loadBuyers();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const openHistory = async (b: BuyerUser) => {
    setHistoryBuyer(b);
    try {
      const res = await apiRequest<{ orders: OrderRecord[] }>(`/api/admin/buyers/${b.id}/orders`);
      setBuyerOrders(res.orders);
    } catch {
      setBuyerOrders([]);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">Buyers</h2>
        <p className="mt-0.5 text-xs text-slate-400">Review registered buyer accounts, order history, and suspension controls.</p>
      </div>

      {loading ? (
        <div className="h-40 animate-pulse rounded-xl bg-[#0e0f17]" />
      ) : buyers.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-10 text-center text-sm text-slate-400">
          No buyer accounts registered yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0e0f17]">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-white/[0.08] text-xs text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Buyer</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Orders</th>
                <th className="px-4 py-3 font-medium text-right">Completed</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {buyers.map((b) => (
                <tr key={b.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3.5">
                    <div className="font-medium text-white">{b.displayName}</div>
                    <div className="font-mono text-xs text-slate-400">@{b.username}</div>
                  </td>
                  <td className="px-4 py-3.5 text-xs">
                    <span className={b.status === 'active' ? 'text-emerald-300' : 'text-rose-300'}>
                      {b.status === 'active' ? 'Active' : 'Suspended'}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-200">{b.totalOrders ?? 0}</td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-200">{b.completedOrders ?? 0}</td>
                  <td className="px-4 py-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openHistory(b)}
                        className="min-h-[34px] rounded-lg border border-white/10 px-3 text-xs text-slate-300 hover:bg-white/[0.06]"
                      >
                        Orders
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStatus(b)}
                        className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-3 text-xs font-medium ${
                          b.status === 'active'
                            ? 'border border-rose-500/30 text-rose-300 hover:bg-rose-500/10'
                            : 'border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10'
                        }`}
                      >
                        {b.status === 'active' ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                        {b.status === 'active' ? 'Suspend' : 'Reactivate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {historyBuyer ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-5">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <h3 className="text-sm font-semibold text-white">Order History — @{historyBuyer.username}</h3>
            <button type="button" onClick={() => setHistoryBuyer(null)} className="text-xs text-slate-400 hover:text-white">
              Close
            </button>
          </div>
          {buyerOrders.length === 0 ? (
            <p className="mt-3 text-xs text-slate-400">No orders placed by this buyer.</p>
          ) : (
            <ul className="mt-3 divide-y divide-white/[0.05] text-xs">
              {buyerOrders.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <span className="font-mono text-white">{o.orderCode}</span> — {o.listingTitleSnapshot}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={orderStatusTone[o.status]}>{orderStatusLabel[o.status]}</span>
                    <span className="font-mono text-slate-200">{formatInr(o.priceInrSnapshot)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
};

// ============================================================================
// PASSWORD RESET REQUESTS (Never Exposes Existing Passwords)
// ============================================================================
export const AdminResetsSection: React.FC = () => {
  const { toast, subscribeWs } = useApp();
  const [requests, setRequests] = useState<PasswordResetRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [issuedCodes, setIssuedCodes] = useState<Record<number, string>>({});

  const loadResets = useCallback(async () => {
    try {
      const res = await apiRequest<{ requests: PasswordResetRequestItem[] }>('/api/admin/password-resets');
      setRequests(res.requests);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load reset requests.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadResets();
  }, [loadResets]);

  useEffect(() => {
    return subscribeWs((ev) => {
      if (ev.event === 'reset:new') loadResets();
    });
  }, [subscribeWs, loadResets]);

  const decide = async (id: number, decision: 'approved' | 'rejected') => {
    try {
      const res = await apiRequest<{ oneTimeCode: string | null }>(`/api/admin/password-resets/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      if (res.oneTimeCode) {
        setIssuedCodes((prev) => ({ ...prev, [id]: res.oneTimeCode! }));
        toast('Reset approved. Copy the one-time code to share with the buyer.', 'success');
      } else {
        toast('Reset request rejected.', 'info');
      }
      loadResets();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Decision failed.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">Password Reset Requests</h2>
        <p className="mt-0.5 text-xs text-slate-400">
          Approving generates a one-time 24-hour reset code. Existing passwords are hashed and never displayed.
        </p>
      </div>

      {loading ? (
        <div className="h-40 animate-pulse rounded-xl bg-[#0e0f17]" />
      ) : requests.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-10 text-center text-sm text-slate-400">
          No password reset requests.
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((r) => (
            <div key={r.id} className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2 text-xs">
                    <KeyRound className="h-3.5 w-3.5 text-violet-400" />
                    <span className="font-mono font-semibold text-white">@{r.username}</span>
                    <span aria-hidden="true">·</span>
                    <span className={r.status === 'approved' ? 'text-emerald-300' : r.status === 'rejected' ? 'text-rose-300' : 'text-amber-300'}>
                      {r.status}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-500">{formatDateTime(r.createdAt)}</span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-300">{r.reason || 'No reason provided.'}</p>
                </div>

                {r.status === 'pending' ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => decide(r.id, 'approved')}
                      className="min-h-[38px] rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white"
                    >
                      Approve &amp; Issue Code
                    </button>
                    <button
                      type="button"
                      onClick={() => decide(r.id, 'rejected')}
                      className="min-h-[38px] rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 text-xs font-semibold text-rose-200"
                    >
                      Reject
                    </button>
                  </div>
                ) : null}
              </div>

              {issuedCodes[r.id] ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100">
                  <span>
                    One-time reset code (shown once — copy now):{' '}
                    <strong className="font-mono text-sm">{issuedCodes[r.id]}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(issuedCodes[r.id]);
                      toast('Reset code copied.', 'success');
                    }}
                    className="inline-flex items-center gap-1 rounded border border-emerald-400/40 px-2.5 py-1 font-medium text-emerald-100"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// ADMIN SETTINGS & PASSWORD CHANGE
// ============================================================================
export const AdminSettingsSection: React.FC = () => {
  const { toast } = useApp();
  const [upiId, setUpiId] = useState('');
  const [acceptRedeem, setAcceptRedeem] = useState(true);
  const [autoVerify, setAutoVerify] = useState(true);
  const [notice, setNotice] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  useEffect(() => {
    apiRequest<{ settings: Record<string, string> }>('/api/admin/settings')
      .then((res) => {
        setUpiId(res.settings['payment_upi_id'] || '');
        setAcceptRedeem(res.settings['accept_google_play_redeem'] !== 'false');
        setAutoVerify(res.settings['auto_verify_enabled'] !== 'false');
        setNotice(res.settings['marketplace_notice'] || '');
      })
      .catch(() => {});
  }, []);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          payment_upi_id: upiId.trim(),
          accept_google_play_redeem: acceptRedeem ? 'true' : 'false',
          auto_verify_enabled: autoVerify ? 'true' : 'false',
          marketplace_notice: notice.trim(),
        }),
      });
      toast('Marketplace settings saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPass(true);
    try {
      await apiRequest('/api/admin/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      toast('Admin password rotated securely. Other sessions revoked.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Password update failed.', 'error');
    } finally {
      setChangingPass(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">Settings</h2>
        <p className="mt-0.5 text-xs text-slate-400">Configure transparent payment options, automated checks, and owner password rotation.</p>
      </div>

      <form onSubmit={saveSettings} className="space-y-4 rounded-xl border border-white/[0.08] bg-[#0e0f17] p-6">
        <h3 className="font-display text-lg font-bold text-white">Storefront &amp; Payment Configuration</h3>
        <div>
          <label className="block text-xs font-medium text-slate-300">UPI Handle Displayed During Checkout</label>
          <input
            type="text"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            placeholder="merchant@upi"
            className="mt-1.5 min-h-[42px] w-full max-w-md rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 font-mono text-sm text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300">Homepage Compliance Notice</label>
          <textarea
            rows={2}
            value={notice}
            onChange={(e) => setNotice(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 py-2 text-sm text-white"
          />
        </div>
        <div className="flex flex-wrap gap-6 pt-1 text-xs text-slate-300">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={acceptRedeem}
              onChange={(e) => setAcceptRedeem(e.target.checked)}
              className="h-4 w-4 accent-violet-600"
            />
            Accept Google Play redeem codes (with explicit disclosure)
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={autoVerify}
              onChange={(e) => setAutoVerify(e.target.checked)}
              className="h-4 w-4 accent-violet-600"
            />
            Enable automated pre-verification screening
          </label>
        </div>
        <button
          type="submit"
          disabled={savingSettings}
          className="min-h-[42px] rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-5 text-xs font-semibold text-white disabled:opacity-50"
        >
          {savingSettings ? 'Saving...' : 'Save Marketplace Settings'}
        </button>
      </form>

      <form onSubmit={changePassword} className="space-y-4 rounded-xl border border-white/[0.08] bg-[#0e0f17] p-6">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-violet-400" />
          <h3 className="font-display text-lg font-bold text-white">Change Admin Password</h3>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-300">Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">New Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 text-sm text-white"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={changingPass}
          className="min-h-[42px] rounded-lg border border-violet-500/40 bg-violet-500/15 px-5 text-xs font-semibold text-violet-100 hover:bg-violet-500/25 disabled:opacity-50"
        >
          {changingPass ? 'Updating...' : 'Update Admin Password'}
        </button>
      </form>
    </div>
  );
};
