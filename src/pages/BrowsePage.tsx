import React, { useEffect, useState } from 'react';
import { Search, SlidersHorizontal, RotateCcw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { AccountCard } from '../components/Shell';
import type { Listing } from '../types';

export const BrowsePage: React.FC = () => {
  const { path, navigate } = useApp();

  const initialGame = (() => {
    const query = path.includes('?') ? path.split('?')[1] : '';
    const params = new URLSearchParams(query);
    const g = params.get('game');
    return g === 'free_fire' || g === 'roblox' ? g : 'all';
  })();

  const [gameType, setGameType] = useState<'all' | 'free_fire' | 'roblox'>(initialGame);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'available' | 'sold'>('all');
  const [rank, setRank] = useState('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minLevel, setMinLevel] = useState('');
  const [sort, setSort] = useState('newest');
  const [showFilters, setShowFilters] = useState(false);

  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const query = path.includes('?') ? path.split('?')[1] : '';
    const params = new URLSearchParams(query);
    const g = params.get('game');
    if (g === 'free_fire' || g === 'roblox') {
      setGameType(g);
    } else if (path === '/browse') {
      setGameType('all');
    }
  }, [path]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      const params = new URLSearchParams();
      if (gameType !== 'all') params.set('gameType', gameType);
      if (search.trim()) params.set('q', search.trim());
      if (status !== 'all') params.set('status', status);
      if (rank !== 'all') params.set('rank', rank);
      if (minPrice) params.set('minPrice', minPrice);
      if (maxPrice) params.set('maxPrice', maxPrice);
      if (minLevel) params.set('minLevel', minLevel);
      if (sort) params.set('sort', sort);

      apiRequest<{ listings: Listing[] }>(`/api/listings?${params.toString()}`)
        .then((res) => {
          setListings(res.listings);
          setError(null);
        })
        .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load listings.'))
        .finally(() => setLoading(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [gameType, search, status, rank, minPrice, maxPrice, minLevel, sort]);

  const resetFilters = () => {
    setGameType('all');
    setSearch('');
    setStatus('all');
    setRank('all');
    setMinPrice('');
    setMaxPrice('');
    setMinLevel('');
    setSort('newest');
  };

  return (
    <div className="mx-auto max-w-7xl animate-rise px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-6 md:flex-row md:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">
            {gameType === 'free_fire'
              ? 'Free Fire Accounts'
              : gameType === 'roblox'
                ? 'Roblox Accounts'
                : 'Browse All Accounts'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Filter by game section, INR budget, account level or vintage year, rank, and rare skins or limiteds.
          </p>
        </div>

        {/* Interactive game section segmented control */}
        <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0e0f17] p-1 self-start">
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'free_fire', label: 'Free Fire' },
              { key: 'roblox', label: 'Roblox' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setGameType(tab.key)}
              className={`min-h-[38px] rounded-md px-4 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                gameType === tab.key
                  ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Search + quick filter toolbar */}
      <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search skins, bundles, Evo weapons, Korblox, limiteds..."
            className="min-h-[44px] w-full rounded-lg border border-white/[0.1] bg-[#0e0f17] pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-violet-500 focus:outline-none"
          />
        </div>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          aria-label="Sort listings"
          className="min-h-[44px] rounded-lg border border-white/[0.1] bg-[#0e0f17] px-3.5 text-sm text-white focus:border-violet-500 focus:outline-none"
        >
          <option value="newest">Latest Uploaded</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="level_desc">Level / Vintage: High to Low</option>
        </select>

        <button
          type="button"
          onClick={() => setShowFilters((s) => !s)}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/[0.1] bg-[#0e0f17] px-4 text-sm font-medium text-slate-200 hover:border-violet-500/50"
        >
          <SlidersHorizontal className="h-4 w-4" />
          Filters
        </button>
      </div>

      {/* Expandable filters panel */}
      {showFilters ? (
        <div className="mt-4 grid gap-4 rounded-xl border border-white/[0.08] bg-[#0e0f17] p-5 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="text-xs font-medium text-slate-400">Availability</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'all' | 'available' | 'sold')}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#07070c] px-3 text-sm text-white"
            >
              <option value="all">All Statuses</option>
              <option value="available">Available Only</option>
              <option value="sold">Sold Only</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-400">Rank / Tier</label>
            <select
              value={rank}
              onChange={(e) => setRank(e.target.value)}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#07070c] px-3 text-sm text-white"
            >
              <option value="all">Any Rank</option>
              <option value="Grandmaster">Grandmaster</option>
              <option value="Master">Master</option>
              <option value="Heroic">Heroic</option>
              <option value="Diamond">Diamond</option>
              <option value="Verified">Verified Trader</option>
              <option value="Limiteds">Active Limiteds</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-400">Min Price (INR)</label>
            <input
              type="number"
              min="0"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="0"
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#07070c] px-3 font-mono text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-400">Max Price (INR)</label>
            <input
              type="number"
              min="0"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="50000"
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#07070c] px-3 font-mono text-sm text-white"
            />
          </div>
          <div className="flex flex-col justify-between">
            <div>
              <label className="text-xs font-medium text-slate-400">Min Level / Year</label>
              <input
                type="number"
                min="1"
                value={minLevel}
                onChange={(e) => setMinLevel(e.target.value)}
                placeholder="e.g. 60"
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#07070c] px-3 font-mono text-sm text-white"
              />
            </div>
          </div>
          <div className="flex items-center justify-end sm:col-span-2 lg:col-span-5">
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset all filters
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-6 flex items-center justify-between text-xs text-slate-400">
        <span className="font-mono tabular-nums">{listings.length} listing{listings.length === 1 ? '' : 's'} shown</span>
      </div>

      {error ? (
        <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
          {error}
        </div>
      ) : loading ? (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-96 animate-pulse rounded-xl border border-white/[0.06] bg-[#0e0f17]" />
          ))}
        </div>
      ) : listings.length === 0 ? (
        <div className="mt-8 rounded-xl border border-white/[0.08] bg-[#0e0f17] p-12 text-center">
          <p className="text-base font-medium text-white">No accounts match your filters</p>
          <p className="mt-1 text-sm text-slate-400">Try clearing your search or price range to view available listings.</p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-5 min-h-[42px] rounded-lg border border-white/15 bg-white/[0.05] px-5 text-sm font-medium text-white hover:bg-white/[0.1]"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((item) => (
            <AccountCard key={item.id} listing={item} onOpen={(id) => navigate(`/accounts/${id}`)} />
          ))}
        </div>
      )}
    </div>
  );
};
