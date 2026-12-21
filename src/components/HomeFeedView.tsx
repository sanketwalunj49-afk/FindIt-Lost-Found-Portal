import React, { useMemo, useState } from 'react';
import {
  BellPlus,
  Bookmark,
  CheckCircle2,
  Map as MapIcon,
  PlusCircle,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useFindIt } from '../context/FindItContext';
import { ItemCategory, ItemType } from '../types/findit';
import { ALL_CATEGORIES } from '../utils/matching';
import { ItemImage } from './ItemImage';

export const HomeFeedView: React.FC = () => {
  const {
    activeCommunity,
    communityItems,
    communityDropOffPoints,
    communitySavedSearches,
    allMatchesForUser,
    openItemDetail,
    setScreen,
    dismissMatch,
    addSavedSearch,
    removeSavedSearch,
  } = useFindIt();

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ItemType>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ItemCategory>('all');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [dropOffFilter, setDropOffFilter] = useState<string>('all');
  const [radiusKm, setRadiusKm] = useState<number>(25);
  const [page, setPage] = useState<number>(1);
  const PAGE_SIZE = 20;

  // FR-SRCH-07: Exclude Returned, Closed, Expired, Removed from default discovery search
  const activeDiscoverItems = useMemo(() => {
    const excluded = new Set(['Returned', 'Closed', 'Expired', 'Removed']);
    const q = query.trim().toLowerCase();
    return communityItems
      .filter((item) => {
        if (excluded.has(item.status)) return false;
        if (typeFilter !== 'all' && item.type !== typeFilter) return false;
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (zoneFilter !== 'all' && item.locationZone !== zoneFilter) return false;
        if (dropOffFilter !== 'all' && item.dropOffPointId !== dropOffFilter) return false;
        if (item.approxDistanceKm > radiusKm) return false;
        if (q) {
          const hay = `${item.title} ${item.category} ${item.publicDescription} ${item.locationZone} ${item.code}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [communityItems, query, typeFilter, categoryFilter, zoneFilter, dropOffFilter, radiusKm]);

  const pagedItems = activeDiscoverItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(activeDiscoverItems.length / PAGE_SIZE));

  const clearAllFilters = () => {
    setQuery('');
    setTypeFilter('all');
    setCategoryFilter('all');
    setZoneFilter('all');
    setDropOffFilter('all');
    setRadiusKm(25);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-display font-bold text-navy tracking-tight">
            {activeCommunity.shortName} Discovery Feed
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Scoped exclusively to verified members of {activeCommunity.name}. Private identifying
            details remain hidden until ownership verification.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setScreen('map')}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-surface-lowest border border-outline-variant/80 text-sm font-medium text-on-surface rounded-lg hover:bg-surface-low transition-colors cursor-pointer"
          >
            <MapIcon className="w-4 h-4 text-cobalt" />
            <span>Map View</span>
          </button>
          <button
            type="button"
            onClick={() => setScreen('report')}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Report Lost / Found</span>
          </button>
        </div>
      </div>

      {/* Rule-Based Match Suggestions Banner (FR-MATCH-01 / 02 / 03) */}
      {allMatchesForUser.length > 0 && (
        <section
          aria-label="Potential matches for your lost reports"
          className="bg-surface-lowest border border-emerald/40 rounded-xl p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald" />
              <h2 className="text-base font-display font-bold text-navy">
                Potential Matches Found for Your Lost Items
              </h2>
            </div>
            <span className="text-xs font-mono text-emerald tabular-nums">
              {allMatchesForUser.length} candidate{allMatchesForUser.length > 1 ? 's' : ''} above threshold
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {allMatchesForUser.slice(0, 2).map((match) => (
              <div
                key={`${match.lostItem.id}-${match.foundItem.id}`}
                className="flex items-start gap-3.5 p-3.5 bg-surface-low rounded-lg border border-outline-variant/40"
              >
                <div className="w-16 h-16 rounded-lg overflow-hidden shrink-0 border border-outline-variant/40">
                  <ItemImage
                    src={match.foundItem.photos[0]}
                    alt={match.foundItem.title}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-emerald tabular-nums">
                      {match.score}% match score
                    </span>
                    <button
                      type="button"
                      onClick={() => dismissMatch(match.lostItem.id, match.foundItem.id)}
                      title="Dismiss match"
                      aria-label="Dismiss match suggestion"
                      className="text-on-surface-variant hover:text-on-surface p-0.5 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-sm font-semibold text-navy truncate mt-0.5">
                    {match.foundItem.title}
                  </p>
                  <p className="text-xs text-on-surface-variant mt-0.5 line-clamp-1">
                    {match.reasons.join(' · ')}
                  </p>
                  <button
                    type="button"
                    onClick={() => openItemDetail(match.foundItem.id)}
                    className="mt-2 text-xs font-semibold text-cobalt hover:underline cursor-pointer"
                  >
                    Inspect &amp; Claim Item →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search & Combinable Filters Bar (FR-SRCH-01 / 02 / 03 / 06) */}
      <section className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search items by title, brand, zone, or reference ID..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-surface-low rounded-lg shrink-0">
            {(['all', 'lost', 'found'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTypeFilter(t);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap ${
                  typeFilter === t
                    ? 'bg-surface-lowest text-navy shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {t === 'all' ? 'All Reports' : t}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => addSavedSearch(query, typeFilter, categoryFilter)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-cobalt bg-cobalt-soft/50 rounded-lg hover:bg-cobalt-soft transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BellPlus className="w-4 h-4" />
            <span>Save Search Alert</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value as 'all' | ItemCategory);
              setPage(1);
            }}
            className="px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
          >
            <option value="all">All Categories</option>
            {ALL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by campus zone"
            value={zoneFilter}
            onChange={(e) => {
              setZoneFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
          >
            <option value="all">All Community Zones</option>
            {activeCommunity.zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by drop-off point"
            value={dropOffFilter}
            onChange={(e) => {
              setDropOffFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
          >
            <option value="all">Any Storage / Drop-off Point</option>
            {communityDropOffPoints
              .filter((d) => d.active)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>

          <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-surface border border-outline-variant rounded-lg">
            <span className="text-xs text-on-surface-variant whitespace-nowrap">Radius:</span>
            <div className="flex items-center gap-1">
              {[1, 5, 10, 25].map((km) => (
                <button
                  key={km}
                  type="button"
                  onClick={() => setRadiusKm(km)}
                  className={`px-2 py-0.5 text-xs font-mono tabular-nums rounded cursor-pointer ${
                    radiusKm === km
                      ? 'bg-navy text-white font-semibold'
                      : 'text-on-surface-variant hover:bg-surface-low'
                  }`}
                >
                  {km}km
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Saved Searches Row */}
        {communitySavedSearches.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-outline-variant/40 text-xs">
            <span className="inline-flex items-center gap-1 font-medium text-on-surface-variant">
              <Bookmark className="w-3.5 h-3.5 text-cobalt" />
              Saved alerts:
            </span>
            {communitySavedSearches.map((saved) => (
              <span
                key={saved.id}
                className="inline-flex items-center gap-1.5 text-on-surface bg-surface-low px-2.5 py-1 rounded-md"
              >
                <button
                  type="button"
                  onClick={() => {
                    setQuery(saved.query === 'All matching items' ? '' : saved.query);
                    setTypeFilter(saved.typeFilter);
                    setCategoryFilter(saved.categoryFilter);
                  }}
                  className="hover:underline font-medium cursor-pointer"
                >
                  {saved.query} ({saved.typeFilter})
                </button>
                <button
                  type="button"
                  onClick={() => removeSavedSearch(saved.id)}
                  aria-label="Delete saved search"
                  className="text-on-surface-variant hover:text-crimson cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Results Header */}
      <div className="flex items-center justify-between text-xs text-on-surface-variant">
        <span className="font-mono tabular-nums">
          Showing {pagedItems.length} of {activeDiscoverItems.length} active reports
        </span>
        {(query || typeFilter !== 'all' || categoryFilter !== 'all' || zoneFilter !== 'all' || dropOffFilter !== 'all' || radiusKm !== 25) && (
          <button
            type="button"
            onClick={clearAllFilters}
            className="font-semibold text-cobalt hover:underline cursor-pointer"
          >
            Clear all filters
          </button>
        )}
      </div>

      {/* Item Cards Grid — Zero-Pill Metadata Discipline */}
      {pagedItems.length === 0 ? (
        <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-10 text-center">
          <h3 className="text-lg font-display font-semibold text-navy mb-2">
            No matching items in {activeCommunity.shortName}
          </h3>
          <p className="text-sm text-on-surface-variant max-w-md mx-auto mb-5">
            Try widening your radius or clearing filters, or post a report so FindIt can alert you
            automatically if a match arrives.
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={clearAllFilters}
              className="px-4 py-2 text-sm font-medium border border-outline-variant rounded-lg hover:bg-surface-low cursor-pointer"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={() => setScreen('report')}
              className="px-4 py-2 text-sm font-semibold bg-navy text-white rounded-lg hover:bg-cobalt cursor-pointer"
            >
              Report Lost or Found Item
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {pagedItems.map((item) => {
            const isLost = item.type === 'lost';
            return (
              <article
                key={item.id}
                onClick={() => openItemDetail(item.id)}
                className="bg-surface-lowest border border-outline-variant/60 rounded-xl overflow-hidden hover:border-cobalt transition-colors cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-[4/3] bg-surface-low overflow-hidden">
                    <ItemImage src={item.photos[0]} alt={item.title} />
                  </div>

                  <div className="p-4">
                    {/* Unboxed clean metadata line */}
                    <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                      <span
                        className={`font-semibold uppercase tracking-wide ${
                          isLost ? 'text-crimson' : 'text-emerald'
                        }`}
                      >
                        {item.type} · {item.status}
                      </span>
                      <span className="font-mono text-on-surface-variant tabular-nums">
                        {item.code}
                      </span>
                    </div>

                    <h3 className="text-base font-display font-bold text-navy line-clamp-1 mb-1">
                      {item.title}
                    </h3>

                    <p className="text-xs text-on-surface-variant mb-3">
                      {item.category} · {item.locationZone} ·{' '}
                      <span className="tabular-nums">{item.approxDistanceKm} km</span>
                    </p>

                    <p className="text-sm text-on-surface-variant line-clamp-2 leading-relaxed">
                      {item.publicDescription}
                    </p>
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-outline-variant/40 flex items-center justify-between text-xs text-on-surface-variant">
                  <span className="truncate">
                    {new Date(item.dateOccurred).toLocaleDateString()} · {item.reporterDisplayName}
                  </span>
                  {item.adminVerified ? (
                    <span className="inline-flex items-center gap-1 text-emerald font-semibold shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Admin-verified
                    </span>
                  ) : (
                    <span className="font-semibold text-cobalt shrink-0">View →</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="px-3 py-1.5 text-xs font-medium border border-outline-variant rounded-lg disabled:opacity-40 cursor-pointer"
          >
            Previous
          </button>
          <span className="text-xs font-mono tabular-nums text-on-surface-variant">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 text-xs font-medium border border-outline-variant rounded-lg disabled:opacity-40 cursor-pointer"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
};
