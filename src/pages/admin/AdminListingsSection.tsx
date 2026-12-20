import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Upload, Trash2, Edit3, Eye, EyeOff, CheckCircle2, History, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest, formatDateTime, formatInr, readFileAsDataUrl } from '../../lib/api';
import { SafeImage } from '../../components/Shell';
import type { GameType, Listing } from '../../types';

interface FormState {
  gameType: GameType;
  title: string;
  description: string;
  priceInr: string;
  level: string;
  rank: string;
  diamondsOrRobux: string;
  rareItems: string;
  region: string;
  featured: boolean;
  published: boolean;
  screenshots: string[];
}

const emptyForm: FormState = {
  gameType: 'free_fire',
  title: '',
  description: '',
  priceInr: '',
  level: '60',
  rank: 'Heroic',
  diamondsOrRobux: '0',
  rareItems: '',
  region: 'India',
  featured: false,
  published: true,
  screenshots: [],
};

export const AdminListingsSection: React.FC = () => {
  const { toast } = useApp();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [gameFilter, setGameFilter] = useState<'all' | GameType>('all');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [historyListing, setHistoryListing] = useState<Listing | null>(null);

  const loadListings = useCallback(async () => {
    try {
      const res = await apiRequest<{ listings: Listing[] }>('/api/admin/listings');
      setListings(res.listings);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load listings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadListings();
  }, [loadListings]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setEditorOpen(true);
  };

  const openEdit = (item: Listing) => {
    setEditingId(item.id);
    setForm({
      gameType: item.gameType,
      title: item.title,
      description: item.description,
      priceInr: String(item.priceInr),
      level: String(item.level),
      rank: item.rank,
      diamondsOrRobux: String(item.diamondsOrRobux),
      rareItems: item.rareItems,
      region: item.region,
      featured: item.featured,
      published: item.published,
      screenshots: item.screenshots || [],
    });
    setEditorOpen(true);
  };

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of files.slice(0, 6)) {
        const dataUrl = await readFileAsDataUrl(file);
        const res = await apiRequest<{ url: string }>('/api/uploads', {
          method: 'POST',
          body: JSON.stringify({ dataUrl }),
        });
        uploadedUrls.push(res.url);
      }
      setForm((prev) => ({
        ...prev,
        screenshots: [...prev.screenshots, ...uploadedUrls].slice(0, 10),
      }));
      toast(`Uploaded ${uploadedUrls.length} screenshot${uploadedUrls.length === 1 ? '' : 's'}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Screenshot upload failed.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      gameType: form.gameType,
      title: form.title.trim(),
      description: form.description.trim(),
      priceInr: Math.max(1, Math.round(Number(form.priceInr))),
      level: Math.max(1, Math.round(Number(form.level) || 1)),
      rank: form.rank.trim() || 'Unranked',
      diamondsOrRobux: Math.max(0, Math.round(Number(form.diamondsOrRobux) || 0)),
      rareItems: form.rareItems.trim(),
      region: form.region.trim() || (form.gameType === 'roblox' ? 'Global' : 'India'),
      featured: form.featured,
      published: form.published,
      screenshots: form.screenshots,
    };

    try {
      if (editingId) {
        await apiRequest(`/api/admin/listings/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast('Account listing updated.', 'success');
      } else {
        await apiRequest('/api/admin/listings', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast('New account listing published.', 'success');
      }
      setEditorOpen(false);
      await loadListings();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const quickPatch = async (id: number, body: Record<string, unknown>, successMsg: string) => {
    try {
      await apiRequest(`/api/admin/listings/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      toast(successMsg, 'success');
      loadListings();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiRequest(`/api/admin/listings/${id}`, { method: 'DELETE' });
      toast('Listing deleted.', 'info');
      loadListings();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const filtered = listings.filter((l) => (gameFilter === 'all' ? true : l.gameType === gameFilter));

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Manage Free Fire &amp; Roblox IDs</h2>
          <p className="mt-0.5 text-xs text-slate-400">Upload accounts daily with multiple screenshots, INR pricing, and visibility controls.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 self-start rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-4 text-xs font-semibold text-white whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add New Account
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex items-center gap-1 self-start rounded-lg border border-white/[0.08] bg-[#0e0f17] p-1 w-fit">
        {(
          [
            { key: 'all', label: `All (${listings.length})` },
            { key: 'free_fire', label: `Free Fire (${listings.filter((l) => l.gameType === 'free_fire').length})` },
            { key: 'roblox', label: `Roblox (${listings.filter((l) => l.gameType === 'roblox').length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setGameFilter(tab.key)}
            className={`min-h-[36px] rounded-md px-3.5 text-xs font-medium whitespace-nowrap ${
              gameFilter === tab.key ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Create / Edit form panel */}
      {editorOpen ? (
        <form onSubmit={handleSave} className="rounded-xl border border-violet-500/30 bg-[#0e0f17] p-5 sm:p-6">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <h3 className="font-display text-lg font-bold text-white">
              {editingId ? 'Edit Account Listing' : 'Upload New Account'}
            </h3>
            <button type="button" onClick={() => setEditorOpen(false)} className="text-slate-400 hover:text-white">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-300">Marketplace Section</label>
              <select
                value={form.gameType}
                onChange={(e) => {
                  const g = e.target.value as GameType;
                  setForm((f) => ({
                    ...f,
                    gameType: g,
                    region: g === 'roblox' ? 'Global' : 'India',
                    level: g === 'roblox' ? '2020' : '60',
                  }));
                }}
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3 text-sm text-white"
              >
                <option value="free_fire">Free Fire ID</option>
                <option value="roblox">Roblox ID</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300">Account Title</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Grandmaster Level 75 — Evo Collection"
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Price (INR)</label>
              <input
                type="number"
                required
                min={1}
                value={form.priceInr}
                onChange={(e) => setForm({ ...form, priceInr: e.target.value })}
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3 font-mono text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">
                {form.gameType === 'free_fire' ? 'Account Level' : 'Created Year'}
              </label>
              <input
                type="number"
                required
                min={1}
                value={form.level}
                onChange={(e) => setForm({ ...form, level: e.target.value })}
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3 font-mono text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">
                {form.gameType === 'free_fire' ? 'Rank' : 'Account Tier'}
              </label>
              <input
                type="text"
                required
                value={form.rank}
                onChange={(e) => setForm({ ...form, rank: e.target.value })}
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">
                {form.gameType === 'free_fire' ? 'Diamonds' : 'Robux'}
              </label>
              <input
                type="number"
                min={0}
                value={form.diamondsOrRobux}
                onChange={(e) => setForm({ ...form, diamondsOrRobux: e.target.value })}
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3 font-mono text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Region / Server</label>
              <input
                type="text"
                value={form.region}
                onChange={(e) => setForm({ ...form, region: e.target.value })}
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3 text-sm text-white"
              />
            </div>
            <div className="flex items-end gap-5 pb-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={form.featured}
                  onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                  className="h-4 w-4 accent-violet-600"
                />
                Featured
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={form.published}
                  onChange={(e) => setForm({ ...form, published: e.target.checked })}
                  className="h-4 w-4 accent-violet-600"
                />
                Published
              </label>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-slate-300">
                {form.gameType === 'free_fire'
                  ? 'Rare Skins & Bundles (comma-separated)'
                  : 'Rare Limiteds & Gamepasses (comma-separated)'}
              </label>
              <textarea
                rows={2}
                value={form.rareItems}
                onChange={(e) => setForm({ ...form, rareItems: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-slate-300">Full Account Description</label>
              <textarea
                rows={3}
                required
                minLength={10}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#07070c] px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-slate-300">Screenshots (PNG, JPG, WEBP — max 5 MB each)</label>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-4 text-xs font-semibold text-white hover:bg-white/[0.08]">
                  <Upload className="h-4 w-4" />
                  {uploading ? 'Uploading...' : 'Upload Multiple Screenshots'}
                  <input
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadFiles}
                    className="sr-only"
                  />
                </label>
                <span className="text-xs text-slate-400">{form.screenshots.length}/10 attached</span>
              </div>
              {form.screenshots.length > 0 ? (
                <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
                  {form.screenshots.map((url, idx) => (
                    <div key={idx} className="group relative overflow-hidden rounded-lg border border-white/10">
                      <SafeImage src={url} alt={`Upload ${idx + 1}`} className="aspect-[4/3] w-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            screenshots: f.screenshots.filter((_, i) => i !== idx),
                          }))
                        }
                        aria-label="Remove screenshot"
                        className="absolute right-1 top-1 rounded bg-black/75 p-1 text-rose-300 hover:text-rose-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-6 flex items-center justify-end gap-3 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="min-h-[42px] rounded-lg border border-white/10 px-4 text-xs font-medium text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Listing'}
            </button>
          </div>
        </form>
      ) : null}

      {/* Listing table / cards */}
      {loading ? (
        <div className="h-48 animate-pulse rounded-xl bg-[#0e0f17]" />
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#0e0f17] p-10 text-center text-sm text-slate-400">
          No listings in this section yet.
        </div>
      ) : (
        <div className="grid gap-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-4 rounded-xl border border-white/[0.08] bg-[#0e0f17] p-4 sm:flex-row sm:items-center"
            >
              <div className="h-24 w-32 shrink-0 overflow-hidden rounded-lg border border-white/[0.06]">
                <SafeImage src={item.screenshots[0]} alt={item.title} className="h-full w-full object-cover" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className={item.gameType === 'free_fire' ? 'text-violet-300 font-medium' : 'text-sky-300 font-medium'}>
                    {item.gameType === 'free_fire' ? 'Free Fire' : 'Roblox'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={item.status === 'available' ? 'text-emerald-300' : 'text-rose-300'}>
                    {item.status === 'available' ? 'Available' : 'Sold'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{item.published ? 'Published' : 'Unpublished'}</span>
                  {item.featured ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-300">Featured</span>
                    </>
                  ) : null}
                </div>
                <h3 className="mt-1 truncate text-base font-semibold text-white">{item.title}</h3>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                  <span className="font-mono font-semibold text-white">{formatInr(item.priceInr)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.rank}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">
                    {item.diamondsOrRobux.toLocaleString('en-IN')}{' '}
                    {item.gameType === 'free_fire' ? 'Diamonds' : 'Robux'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    quickPatch(
                      item.id,
                      { published: !item.published },
                      item.published ? 'Listing unpublished.' : 'Listing published.',
                    )
                  }
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
                >
                  {item.published ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {item.published ? 'Unpublish' : 'Publish'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    quickPatch(
                      item.id,
                      { status: item.status === 'available' ? 'sold' : 'available' },
                      item.status === 'available' ? 'Marked as sold.' : 'Marked as available.',
                    )
                  }
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {item.status === 'available' ? 'Mark Sold' : 'Set Available'}
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryListing(item)}
                  aria-label="View listing history"
                  className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-white/10 px-2.5 text-slate-300 hover:bg-white/[0.06]"
                >
                  <History className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  aria-label="Delete listing"
                  className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-rose-500/20 px-2.5 text-rose-300 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* History modal */}
      {historyListing ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0e0f17] p-6">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="font-display text-lg font-bold text-white">Listing History</h3>
              <button type="button" onClick={() => setHistoryListing(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-400">{historyListing.title}</p>
            <ul className="mt-4 max-h-72 space-y-2.5 overflow-y-auto text-xs">
              {(historyListing.history || []).slice().reverse().map((h, i) => (
                <li key={i} className="border-b border-white/[0.06] pb-2">
                  <span className="font-medium text-white">{h.action}</span>
                  <div className="mt-0.5 text-slate-500">
                    {h.actor} · <span className="font-mono">{formatDateTime(h.at)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
};
