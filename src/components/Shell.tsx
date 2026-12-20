import React, { useState } from 'react';
import { Menu, X, ShieldCheck, Gamepad2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AutoVerifyStatus, Listing, OrderStatus, VerificationStatus } from '../types';
import { formatInr } from '../lib/api';

export const SafeImage: React.FC<{
  src?: string | null;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}> = ({ src, alt, className = 'h-full w-full object-cover', fallbackTitle }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#141326] via-[#0e1329] to-[#0a0b14] text-slate-400 ${className}`}
      >
        <Gamepad2 className="mb-2 h-8 w-8 text-violet-400/70" />
        {fallbackTitle ? (
          <span className="max-w-[80%] truncate text-center text-xs font-medium text-slate-300">
            {fallbackTitle}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const orderStatusLabel: Record<OrderStatus, string> = {
  pending: 'Pending Review',
  accepted: 'Accepted',
  payment_verification: 'Payment Verification',
  processing: 'Processing',
  completed: 'Completed',
  rejected: 'Rejected',
};

export const orderStatusTone: Record<OrderStatus, string> = {
  pending: 'text-amber-300',
  accepted: 'text-sky-300',
  payment_verification: 'text-violet-300',
  processing: 'text-blue-300',
  completed: 'text-emerald-300',
  rejected: 'text-rose-300',
};

export const autoVerifyLabel: Record<AutoVerifyStatus, string> = {
  auto_verified_format: 'Auto-Checked Ready',
  flagged_duplicate: 'Flagged Duplicate',
  format_invalid: 'Invalid Format',
  amount_mismatch: 'Amount Mismatch',
  needs_manual_review: 'Manual Review',
};

export const autoVerifyTone: Record<AutoVerifyStatus, string> = {
  auto_verified_format: 'text-emerald-300',
  flagged_duplicate: 'text-rose-300',
  format_invalid: 'text-amber-300',
  amount_mismatch: 'text-amber-300',
  needs_manual_review: 'text-slate-300',
};

export const verifyStatusLabel: Record<VerificationStatus, string> = {
  pending_review: 'Pending Verification',
  approved: 'Approved',
  rejected: 'Rejected',
};

export const TopNav: React.FC = () => {
  const { path, navigate, role, buyer, unreadNotifications, unreadChats } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);

  const navItems = [
    { label: 'Home', to: '/' },
    { label: 'Free Fire', to: '/browse?game=free_fire' },
    { label: 'Roblox', to: '/browse?game=roblox' },
    { label: 'All Listings', to: '/browse' },
    { label: 'Terms', to: '/terms' },
  ];

  const isActive = (to: string) => {
    const cleanPath = path.split('?')[0];
    if (to === '/') return cleanPath === '/';
    return cleanPath === to.split('?')[0] && !to.includes('?');
  };

  const handlePrimaryClick = () => {
    setMenuOpen(false);
    if (role === 'admin') navigate('/admin');
    else if (role === 'buyer') navigate('/dashboard');
    else navigate('/login');
  };

  const primaryLabel =
    role === 'admin'
      ? 'Admin Console'
      : role === 'buyer'
        ? `Account${unreadNotifications + unreadChats > 0 ? ` (${unreadNotifications + unreadChats})` : ''}`
        : 'Sign In';

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#07070c]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => navigate('/')}
          className="font-display text-lg font-bold tracking-[0.14em] text-white whitespace-nowrap shrink-0 transition-colors hover:text-violet-300"
        >
          NEXTRON
        </button>

        {/* Zone 2: 4–5 clean single-line text nav links */}
        <nav className="hidden items-center gap-7 md:flex">
          {navItems.map((item) => (
            <button
              key={item.to}
              type="button"
              onClick={() => navigate(item.to)}
              className={`whitespace-nowrap shrink-0 border-b pb-0.5 text-sm font-medium transition-colors ${
                isActive(item.to)
                  ? 'border-violet-400 text-white'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: 1 primary action + mobile menu button */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePrimaryClick}
            className="hidden min-h-[40px] items-center justify-center rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400 md:inline-flex"
          >
            {role === 'buyer' && buyer ? primaryLabel : primaryLabel}
          </button>

          <button
            type="button"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMenuOpen((o) => !o)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/10 text-slate-200 md:hidden"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile slide-down drawer */}
      {menuOpen ? (
        <div className="border-t border-white/[0.08] bg-[#0a0b12] px-4 py-4 md:hidden">
          <div className="flex flex-col gap-1">
            {navItems.map((item) => (
              <button
                key={item.to}
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  navigate(item.to);
                }}
                className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium text-slate-200 hover:bg-white/[0.06]"
              >
                {item.label}
              </button>
            ))}
            {role === 'buyer' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    navigate('/orders');
                  }}
                  className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium text-slate-200 hover:bg-white/[0.06]"
                >
                  My Orders
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    navigate('/chat');
                  }}
                  className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium text-slate-200 hover:bg-white/[0.06]"
                >
                  Order Chat {unreadChats > 0 ? `(${unreadChats})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    navigate('/notifications');
                  }}
                  className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium text-slate-200 hover:bg-white/[0.06]"
                >
                  Notifications {unreadNotifications > 0 ? `(${unreadNotifications})` : ''}
                </button>
              </>
            ) : null}
            <div className="mt-3 pt-3 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={handlePrimaryClick}
                className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-4 text-sm font-semibold text-white"
              >
                {primaryLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
};

export const Footer: React.FC = () => {
  const { navigate } = useApp();
  return (
    <footer className="mt-20 border-t border-white/[0.08] bg-[#06060a]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="font-display text-lg font-bold tracking-[0.14em] text-white">NEXTRON</div>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-400">
              Curated Free Fire &amp; Roblox account marketplace with automated payment reference screening,
              transparent INR pricing, and private order-linked chat.
            </p>
            <p className="mt-3 max-w-md text-xs leading-relaxed text-slate-500">
              Compliance notice: Selling or transferring game accounts may violate publisher terms of service.
              Verify permitted use before listing or purchasing.
            </p>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white">Marketplace</h4>
            <ul className="mt-3 space-y-2 text-sm text-slate-400">
              <li>
                <button type="button" onClick={() => navigate('/browse?game=free_fire')} className="hover:text-white">
                  Free Fire IDs
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/browse?game=roblox')} className="hover:text-white">
                  Roblox IDs
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/browse')} className="hover:text-white">
                  Browse All Accounts
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/signup')} className="hover:text-white">
                  Buyer Registration
                </button>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white">Legal &amp; Access</h4>
            <ul className="mt-3 space-y-2 text-sm text-slate-400">
              <li>
                <button type="button" onClick={() => navigate('/terms')} className="hover:text-white">
                  Terms &amp; Conditions
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/privacy')} className="hover:text-white">
                  Privacy Policy
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/forgot-password')} className="hover:text-white">
                  Password Reset
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/admin/login')}
                  className="inline-flex items-center gap-1.5 text-slate-400 hover:text-violet-300"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Admin Portal
                </button>
              </li>
            </ul>
          </div>
        </div>
        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-white/[0.06] pt-6 text-xs text-slate-500 sm:flex-row sm:items-center">
          <span>&copy; {new Date().getFullYear()} NEXTRON Marketplace. All rights reserved.</span>
          <span>INR Pricing · Private Order Chat · Authorized Verification</span>
        </div>
      </div>
    </footer>
  );
};

export const AccountCard: React.FC<{
  listing: Listing;
  onOpen: (id: number) => void;
}> = ({ listing, onOpen }) => {
  const isFF = listing.gameType === 'free_fire';
  const primaryShot = listing.screenshots[0] || null;
  const statusText = listing.status === 'available' ? 'Available' : 'Sold';

  return (
    <article
      onClick={() => onOpen(listing.id)}
      className="group flex h-full cursor-pointer flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e0f17] transition-transform duration-200 hover:-translate-y-0.5 hover:border-violet-500/40"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#121320]">
        <SafeImage
          src={primaryShot}
          alt={listing.title}
          fallbackTitle={listing.title}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0e0f17] via-transparent to-transparent opacity-80" />
      </div>

      <div className="flex flex-1 flex-col p-5">
        {/* Quiet unboxed metadata line — zero pills */}
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className={isFF ? 'text-violet-300 font-medium' : 'text-sky-300 font-medium'}>
            {isFF ? 'Free Fire' : 'Roblox'}
          </span>
          <span aria-hidden="true">·</span>
          <span>{listing.status === 'available' ? <span className="text-emerald-300">{statusText}</span> : <span className="text-rose-300">{statusText}</span>}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {isFF ? `Lv. ${listing.level}` : `Est. ${listing.level}`}
          </span>
        </div>

        <h3 className="mt-2 line-clamp-1 text-base font-semibold text-white group-hover:text-violet-200">
          {listing.title}
        </h3>

        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-slate-400">
          {listing.description}
        </p>

        {/* Compact key spec line */}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
          <span>{listing.rank}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {listing.diamondsOrRobux.toLocaleString('en-IN')} {isFF ? 'Diamonds' : 'Robux'}
          </span>
        </div>

        <div className="mt-auto flex items-center justify-between gap-3 border-t border-white/[0.06] pt-4 mt-4">
          <span className="font-mono text-lg font-semibold tabular-nums text-white">
            {formatInr(listing.priceInr)}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(listing.id);
            }}
            disabled={listing.status === 'sold'}
            className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              listing.status === 'sold'
                ? 'cursor-not-allowed border border-white/10 bg-white/[0.04] text-slate-500'
                : 'bg-gradient-to-r from-violet-600 to-blue-600 text-white hover:opacity-90'
            }`}
          >
            {listing.status === 'sold' ? 'Sold Out' : 'Buy Now'}
          </button>
        </div>
      </div>
    </article>
  );
};
