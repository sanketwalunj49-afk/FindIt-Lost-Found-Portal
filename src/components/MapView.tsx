import React, { useMemo, useState } from 'react';
import { Grid, MapPin, Shield } from 'lucide-react';
import { useFindIt } from '../context/FindItContext';
import { ASSET_IMAGES } from '../data/seedData';
import { ItemCategory } from '../types/findit';
import { ALL_CATEGORIES } from '../utils/matching';
import { ItemImage } from './ItemImage';

export const MapView: React.FC = () => {
  const { activeCommunity, communityItems, openItemDetail, setScreen } = useFindIt();

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ItemCategory>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [radiusKm, setRadiusKm] = useState<number>(5);
  const [selectedZone, setSelectedZone] = useState<string | null>(null);

  const visibleItems = useMemo(() => {
    const excluded = new Set(['Returned', 'Closed', 'Expired', 'Removed']);
    return communityItems.filter((item) => {
      if (excluded.has(item.status)) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (item.approxDistanceKm > radiusKm) return false;
      if (searchTerm.trim()) {
        const hay = `${item.title} ${item.locationZone} ${item.category}`.toLowerCase();
        if (!hay.includes(searchTerm.toLowerCase())) return false;
      }
      return true;
    });
  }, [communityItems, categoryFilter, typeFilter, radiusKm, searchTerm]);

  const zonePins = useMemo(() => {
    const map = new Map<
      string,
      { zone: string; xPct: number; yPct: number; items: typeof visibleItems }
    >();
    visibleItems.forEach((item) => {
      const existing = map.get(item.locationZone);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.locationZone, {
          zone: item.locationZone,
          xPct: item.fuzzedCoords.xPct,
          yPct: item.fuzzedCoords.yPct,
          items: [item],
        });
      }
    });
    return Array.from(map.values());
  }, [visibleItems]);

  const activePin =
    zonePins.find((p) => p.zone === selectedZone) || zonePins[0] || null;
  const previewItem = activePin?.items[0] || null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-navy tracking-tight">
            Map View Discovery
          </h1>
          <p className="text-sm text-on-surface-variant">
            Explore fuzzed {activeCommunity.shortName} zones to locate lost and found reports.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-on-surface-variant">
          <span>{visibleItems.length} active items within {radiusKm} km</span>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-3.5 flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Filter by item or zone..."
          className="flex-1 min-w-[200px] px-3.5 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
        />

        <select
          aria-label="Category filter"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | ItemCategory)}
          className="px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg"
        >
          <option value="all">All Categories</option>
          {ALL_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Type filter"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | 'lost' | 'found')}
          className="px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg"
        >
          <option value="all">Lost &amp; Found</option>
          <option value="lost">Lost Only</option>
          <option value="found">Found Only</option>
        </select>

        <div className="flex items-center bg-surface-low p-1 rounded-lg">
          {[1, 5, 10, 25].map((km) => (
            <button
              key={km}
              type="button"
              onClick={() => setRadiusKm(km)}
              className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md cursor-pointer ${
                radiusKm === km
                  ? 'bg-surface-lowest text-navy font-semibold shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {km} km
            </button>
          ))}
        </div>

        <div className="flex items-center bg-surface-low p-1 rounded-lg ml-auto">
          <button
            type="button"
            onClick={() => setScreen('feed')}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <Grid className="w-3.5 h-3.5" />
            <span>Grid</span>
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-navy text-white rounded-md cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Map</span>
          </button>
        </div>
      </div>

      {/* Interactive Map Canvas */}
      <div className="relative w-full h-[520px] rounded-xl overflow-hidden border border-outline-variant/60 bg-surface-low">
        <ItemImage
          src={ASSET_IMAGES.map}
          alt="Top-down architectural campus map with fuzzed discovery zones"
          className="w-full h-full object-cover"
        />

        {/* Zone Pins with ~100m Privacy Radius Halo */}
        {zonePins.map((pin) => {
          const isSelected = activePin?.zone === pin.zone;
          return (
            <button
              key={pin.zone}
              type="button"
              onClick={() => setSelectedZone(pin.zone)}
              style={{ top: `${pin.yPct}%`, left: `${pin.xPct}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 group cursor-pointer focus:outline-none"
            >
              <div
                className={`w-24 h-24 rounded-full flex items-center justify-center transition-transform ${
                  isSelected
                    ? 'bg-cobalt/20 border-2 border-cobalt scale-105'
                    : 'bg-navy/10 border border-navy/30 group-hover:scale-105'
                }`}
              >
                <div
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg shadow-md border text-xs font-semibold whitespace-nowrap ${
                    isSelected
                      ? 'bg-navy text-white border-navy'
                      : 'bg-surface-lowest text-on-surface border-outline-variant'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{pin.zone}</span>
                  <span className="font-mono tabular-nums opacity-80">({pin.items.length})</span>
                </div>
              </div>
            </button>
          );
        })}

        {/* Privacy Notice Overlay (FR-PRIV-02) */}
        <div className="absolute bottom-4 left-4 z-10 flex items-center gap-2 px-3.5 py-2 rounded-lg bg-surface-lowest/95 border border-outline-variant/70 text-xs text-on-surface-variant max-w-sm shadow-sm">
          <Shield className="w-4 h-4 text-cobalt shrink-0" />
          <span>Coordinates are fuzzed to ~100m zone precision to protect reporter privacy.</span>
        </div>

        {/* Selected Zone Side Preview Card */}
        {activePin && previewItem && (
          <aside className="absolute top-4 right-4 z-10 w-80 max-w-[calc(100%-2rem)] bg-surface-lowest border border-outline-variant/70 rounded-xl shadow-lg p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-navy">{activePin.zone}</span>
              <span
                className={`font-semibold uppercase ${
                  previewItem.type === 'lost' ? 'text-crimson' : 'text-emerald'
                }`}
              >
                {previewItem.type} · {previewItem.status}
              </span>
            </div>

            <div className="h-36 rounded-lg overflow-hidden border border-outline-variant/40">
              <ItemImage src={previewItem.photos[0]} alt={previewItem.title} />
            </div>

            <div>
              <h3 className="text-sm font-display font-bold text-navy line-clamp-1">
                {previewItem.title}
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                {previewItem.category} · <span className="font-mono tabular-nums">{previewItem.code}</span>
              </p>
              <p className="text-xs text-on-surface-variant mt-1.5 line-clamp-2">
                {previewItem.publicDescription}
              </p>
            </div>

            {activePin.items.length > 1 && (
              <div className="pt-2 border-t border-outline-variant/40 space-y-1">
                <p className="text-[11px] font-medium text-on-surface-variant">
                  Other reports in {activePin.zone}:
                </p>
                {activePin.items.slice(1, 3).map((other) => (
                  <button
                    key={other.id}
                    type="button"
                    onClick={() => openItemDetail(other.id)}
                    className="block w-full text-left text-xs font-medium text-cobalt hover:underline truncate cursor-pointer"
                  >
                    {other.type.toUpperCase()}: {other.title}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => openItemDetail(previewItem.id)}
              className="w-full py-2 px-3 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer"
            >
              Open Item &amp; Claim Details
            </button>
          </aside>
        )}
      </div>
    </div>
  );
};
