import React, { useEffect, useState } from 'react';
import { ArrowRight, ShieldCheck, MessageSquare, CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { AccountCard, SafeImage } from '../components/Shell';
import type { Listing } from '../types';

const HERO_IMG = '/src/assets/images/hero_gaming_vault_1797764089014.jpg';

export const HomePage: React.FC = () => {
  const { navigate, publicConfig } = useApp();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<{ listings: Listing[] }>('/api/listings')
      .then((res) => {
        if (active) {
          setListings(res.listings);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load listings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const freeFire = listings.filter((l) => l.gameType === 'free_fire');
  const roblox = listings.filter((l) => l.gameType === 'roblox');
  const featured = listings.filter((l) => l.featured).slice(0, 3);
  const openDetail = (id: number) => navigate(`/accounts/${id}`);

  return (
    <div className="animate-rise">
      {/* HERO */}
      <section className="relative overflow-hidden border-b border-white/[0.06] nextron-hero-glow">
        <div className="mx-auto grid max-w-7xl items-stretch gap-10 px-4 py-12 sm:px-6 md:py-16 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-20">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-xs font-medium tracking-wider text-violet-300">
              Free Fire &amp; Roblox ID Marketplace · INR
            </p>
            <h1 className="mt-4 font-display text-[clamp(2.25rem,4.5vw,3.75rem)] font-bold leading-[1.06] tracking-tight text-white">
              Verified gaming accounts, handled inside one private desk.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300">
              Browse curated Free Fire and Roblox IDs with transparent INR pricing, automated payment reference
              pre-checks, and direct real-time chat unlocked the moment your order is accepted.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/browse?game=free_fire')}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-6 text-sm font-semibold text-white transition-opacity hover:opacity-90"
              >
                Explore Free Fire IDs
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/browse?game=roblox')}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-6 text-sm font-semibold text-white transition-colors hover:bg-white/[0.08]"
              >
                Explore Roblox IDs
              </button>
            </div>
            <p className="mt-6 text-xs text-slate-400">
              {publicConfig.marketplaceNotice}
            </p>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0e0f17] lg:col-span-6">
            <SafeImage
              src={HERO_IMG}
              alt="NEXTRON gaming hardware vault showcase"
              fallbackTitle="NEXTRON Gaming Vault"
              className="aspect-[16/10] h-full w-full object-cover lg:aspect-auto"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07070c]/85 via-transparent to-transparent" />
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-4 p-5 text-xs text-slate-200">
              <span className="font-medium">Two curated vaults: Free Fire &amp; Roblox</span>
              <span className="font-mono tabular-nums text-violet-200">
                {listings.filter((l) => l.status === 'available').length} Available
              </span>
            </div>
          </div>
        </div>

        {/* Full-width 3-column workflow strip below split */}
        <div className="border-t border-white/[0.06] bg-[#090a11]/80">
          <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 md:grid-cols-3 lg:px-8">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-violet-400" />
              <div>
                <h2 className="text-sm font-semibold text-white">Automated Reference Checks</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Instant format, duplicate hash, and INR amount checks speed up admin review.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MessageSquare className="mt-0.5 h-5 w-5 shrink-0 text-sky-400" />
              <div>
                <h2 className="text-sm font-semibold text-white">In-App Order Chat</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Private real-time messaging opens directly on accepted orders with no external links.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div>
                <h2 className="text-sm font-semibold text-white">Authorized Verification</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Clear disclosures for every payment submission and zero hidden wallet balances.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {error ? (
        <div className="mx-auto mt-10 max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
            {error}
          </div>
        </div>
      ) : null}

      {/* FEATURED PICKS */}
      {(loading || featured.length > 0) && (
        <section className="mx-auto max-w-7xl px-4 pt-14 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between gap-4 border-b border-white/[0.06] pb-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">Featured Accounts</h2>
              <p className="mt-1 text-sm text-slate-400">Highlighted Free Fire and Roblox IDs ready for review.</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/browse')}
              className="whitespace-nowrap shrink-0 text-sm font-medium text-violet-300 hover:text-violet-200"
            >
              View all
            </button>
          </div>
          {loading ? (
            <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-96 animate-pulse rounded-xl border border-white/[0.06] bg-[#0e0f17]" />
              ))}
            </div>
          ) : (
            <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((item) => (
                <AccountCard key={item.id} listing={item} onOpen={openDetail} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* SECTION 1: FREE FIRE ID MARKETPLACE */}
      <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4 border-b border-white/[0.06] pb-4">
          <div>
            <p className="text-xs font-medium text-violet-300">Section 01</p>
            <h2 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">Free Fire IDs</h2>
            <p className="mt-1 text-sm text-slate-400">
              Ranked accounts featuring rare bundles, Evo weapon upgrades, and unspent diamonds.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/browse?game=free_fire')}
            className="whitespace-nowrap shrink-0 text-sm font-medium text-violet-300 hover:text-violet-200"
          >
            Browse Free Fire ({freeFire.length})
          </button>
        </div>

        {!loading && freeFire.length === 0 ? (
          <div className="mt-6 rounded-xl border border-white/[0.08] bg-[#0e0f17] p-10 text-center">
            <p className="text-sm text-slate-400">No Free Fire accounts are currently published.</p>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {freeFire.slice(0, 6).map((item) => (
              <AccountCard key={item.id} listing={item} onOpen={openDetail} />
            ))}
          </div>
        )}
      </section>

      {/* SECTION 2: ROBLOX ID MARKETPLACE */}
      <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4 border-b border-white/[0.06] pb-4">
          <div>
            <p className="text-xs font-medium text-sky-300">Section 02</p>
            <h2 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">Roblox IDs</h2>
            <p className="mt-1 text-sm text-slate-400">
              Vintage creator IDs, limited avatar accessories, gamepasses, and Robux-ready accounts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/browse?game=roblox')}
            className="whitespace-nowrap shrink-0 text-sm font-medium text-sky-300 hover:text-sky-200"
          >
            Browse Roblox ({roblox.length})
          </button>
        </div>

        {!loading && roblox.length === 0 ? (
          <div className="mt-6 rounded-xl border border-white/[0.08] bg-[#0e0f17] p-10 text-center">
            <p className="text-sm text-slate-400">No Roblox accounts are currently published.</p>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {roblox.slice(0, 6).map((item) => (
              <AccountCard key={item.id} listing={item} onOpen={openDetail} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
