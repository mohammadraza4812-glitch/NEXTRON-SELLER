import React, { useEffect, useState } from 'react';
import { ArrowLeft, AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatDateTime, formatInr } from '../lib/api';
import { SafeImage } from '../components/Shell';
import type { Listing, OrderRecord } from '../types';

export const AccountDetailPage: React.FC<{ listingId: number }> = ({ listingId }) => {
  const { navigate, role, buyer, toast } = useApp();
  const [listing, setListing] = useState<Listing | null>(null);
  const [activeShot, setActiveShot] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [buyerContact, setBuyerContact] = useState(buyer?.email || '');
  const [buyerNote, setBuyerNote] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<OrderRecord | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<{ listing: Listing }>(`/api/listings/${listingId}`)
      .then((res) => {
        setListing(res.listing);
        setActiveShot(0);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Listing not found.'))
      .finally(() => setLoading(false));
  }, [listingId]);

  const handleBuySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!listing) return;
    if (role !== 'buyer') {
      toast('Please sign in with a buyer account to place a purchase request.', 'info');
      navigate('/login');
      return;
    }
    if (!agreeTerms) {
      toast('Please acknowledge the payment and transfer terms first.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ order: OrderRecord }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          listingId: listing.id,
          buyerContact: buyerContact.trim(),
          buyerNote: buyerNote.trim(),
        }),
      });
      setCreatedOrder(res.order);
      toast(`Purchase request created (${res.order.orderCode}).`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create purchase request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-[520px] animate-pulse rounded-2xl border border-white/[0.08] bg-[#0e0f17]" />
      </div>
    );
  }

  if (error || !listing) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-white">Listing unavailable</h1>
        <p className="mt-2 text-sm text-slate-400">{error || 'This listing may have been unpublished.'}</p>
        <button
          type="button"
          onClick={() => navigate('/browse')}
          className="mt-6 min-h-[44px] rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-6 text-sm font-semibold text-white"
        >
          Back to Browse
        </button>
      </div>
    );
  }

  const isFF = listing.gameType === 'free_fire';
  const shots = listing.screenshots.length > 0 ? listing.screenshots : [null];
  const rareList = listing.rareItems
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="mx-auto max-w-7xl animate-rise px-4 py-8 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={() => navigate(`/browse?game=${listing.gameType}`)}
        className="mb-6 inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to {isFF ? 'Free Fire' : 'Roblox'} listings
      </button>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left gallery & details */}
        <div className="lg:col-span-7">
          <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0e0f17]">
            <SafeImage
              src={shots[activeShot]}
              alt={listing.title}
              fallbackTitle={listing.title}
              className="aspect-[4/3] w-full object-cover"
            />
          </div>

          {shots.length > 1 ? (
            <div className="mt-3 grid grid-cols-4 gap-3 sm:grid-cols-5">
              {shots.map((shot, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveShot(idx)}
                  className={`overflow-hidden rounded-lg border transition-colors ${
                    activeShot === idx ? 'border-violet-400' : 'border-white/[0.08] opacity-70 hover:opacity-100'
                  }`}
                >
                  <SafeImage src={shot} alt={`Screenshot ${idx + 1}`} className="aspect-[4/3] w-full object-cover" />
                </button>
              ))}
            </div>
          ) : null}

          <div className="mt-8 border-t border-white/[0.08] pt-6">
            <h2 className="font-display text-xl font-bold text-white">Account Overview</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-300">
              {listing.description}
            </p>
          </div>

          <div className="mt-8 border-t border-white/[0.08] pt-6">
            <h2 className="font-display text-xl font-bold text-white">
              {isFF ? 'Rare Skins & Bundles' : 'Rare Limiteds & Gamepasses'}
            </h2>
            {rareList.length === 0 ? (
              <p className="mt-3 text-sm text-slate-400">No item highlights listed.</p>
            ) : (
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {rareList.map((item, i) => (
                  <li key={i} className="flex items-start gap-2 border-b border-white/[0.05] pb-2 text-sm text-slate-200">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right sticky purchase request module */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0e0f17] p-6 lg:sticky lg:top-24">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className={isFF ? 'font-medium text-violet-300' : 'font-medium text-sky-300'}>
                {isFF ? 'Free Fire ID' : 'Roblox ID'}
              </span>
              <span aria-hidden="true">·</span>
              <span className={listing.status === 'available' ? 'text-emerald-300' : 'text-rose-300'}>
                {listing.status === 'available' ? 'Available' : 'Sold'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{listing.region}</span>
            </div>

            <h1 className="mt-2 font-display text-2xl font-bold text-white">{listing.title}</h1>

            <div className="mt-4 flex items-baseline justify-between border-y border-white/[0.08] py-4">
              <span className="text-xs text-slate-400">Price (INR)</span>
              <span className="font-mono text-3xl font-bold tabular-nums text-white">
                {formatInr(listing.priceInr)}
              </span>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-slate-400">{isFF ? 'Account Level' : 'Created Year'}</dt>
                <dd className="mt-0.5 font-mono font-semibold tabular-nums text-white">
                  {isFF ? `Level ${listing.level}` : listing.level}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">{isFF ? 'Rank' : 'Account Tier'}</dt>
                <dd className="mt-0.5 font-semibold text-white">{listing.rank}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">{isFF ? 'Diamonds' : 'Robux Balance'}</dt>
                <dd className="mt-0.5 font-mono font-semibold tabular-nums text-violet-200">
                  {listing.diamondsOrRobux.toLocaleString('en-IN')}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">Listed</dt>
                <dd className="mt-0.5 text-slate-300">{formatDateTime(listing.createdAt).split(',')[0]}</dd>
              </div>
            </dl>

            {/* Post-order confirmation */}
            {createdOrder ? (
              <div className="mt-6 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-200">
                  <ShieldCheck className="h-5 w-5" />
                  Purchase Request Submitted
                </div>
                <p className="mt-2 font-mono text-xs text-emerald-100">Order ID: {createdOrder.orderCode}</p>
                <p className="mt-2 text-xs leading-relaxed text-emerald-100/80">
                  Go to My Orders to submit your payment reference or redeem code through our automated
                  verification pre-check. Once the admin accepts your request, the private Chat button will unlock.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/orders')}
                  className="mt-4 min-h-[44px] w-full rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-4 text-sm font-semibold text-white"
                >
                  Open My Orders &amp; Submit Payment
                </button>
              </div>
            ) : listing.status === 'sold' ? (
              <div className="mt-6 rounded-xl border border-rose-500/20 bg-rose-500/10 p-4 text-center text-sm text-rose-200">
                This account has already been sold.
              </div>
            ) : role === 'admin' ? (
              <div className="mt-6 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4 text-sm text-slate-300">
                Signed in as Admin. Open the Admin Console to edit or manage this listing.
              </div>
            ) : (
              <form onSubmit={handleBuySubmit} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300">
                    Buyer Contact (email or phone for handover notices)
                  </label>
                  <input
                    type="text"
                    required
                    value={buyerContact}
                    onChange={(e) => setBuyerContact(e.target.value)}
                    placeholder="you@example.com or +91..."
                    className="mt-1.5 min-h-[44px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 text-sm text-white placeholder-slate-500 focus:border-violet-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">
                    Note for Admin (optional)
                  </label>
                  <textarea
                    rows={2}
                    value={buyerNote}
                    onChange={(e) => setBuyerNote(e.target.value)}
                    placeholder="Preferred payment method (UPI / Google Play redeem code / bank transfer)..."
                    className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-violet-500 focus:outline-none"
                  />
                </div>

                <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-200/90">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <span>
                      Transfer &amp; payment notice: Account trading may conflict with game publisher terms. If you
                      later submit a Google Play redeem code, it will be visible to the authorized admin for
                      verification. No automatic balance or wallet is held on NEXTRON.
                    </span>
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={agreeTerms}
                    onChange={(e) => setAgreeTerms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-white/20 accent-violet-600"
                  />
                  <span>
                    I understand the{' '}
                    <button
                      type="button"
                      onClick={() => navigate('/terms')}
                      className="text-violet-300 underline hover:text-violet-200"
                    >
                      payment terms &amp; account-transfer risks
                    </button>
                    .
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {role !== 'buyer'
                    ? 'Sign In to Buy Now'
                    : submitting
                      ? 'Submitting Request...'
                      : `Buy Now — ${formatInr(listing.priceInr)}`}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
