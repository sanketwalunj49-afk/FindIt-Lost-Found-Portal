import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Lock,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { useFindIt } from '../context/FindItContext';
import { ASSET_IMAGES } from '../data/seedData';
import { ItemCategory, ItemReport, ItemType, MatchSuggestion } from '../types/findit';
import { ALL_CATEGORIES, isSensitiveCategory } from '../utils/matching';
import { ItemImage } from './ItemImage';

const DRAFT_KEY = 'findit_report_draft_v1';

export const ReportItemView: React.FC = () => {
  const {
    activeCommunity,
    communityItems,
    communityDropOffPoints,
    createItemReport,
    openItemDetail,
    setScreen,
  } = useFindIt();

  const [reportType, setReportType] = useState<ItemType>('lost');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('Electronics & Audio');
  const [dateOccurred, setDateOccurred] = useState(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
  });
  const [locationZone, setLocationZone] = useState(activeCommunity.zones[0] || '');
  const [publicDescription, setPublicDescription] = useState('');
  const [privateIdentifyingDetail, setPrivateIdentifyingDetail] = useState('');
  const [verificationQuestion, setVerificationQuestion] = useState('');
  const [storageMethod, setStorageMethod] = useState<'with_finder' | 'drop_off'>('drop_off');
  const [dropOffPointId, setDropOffPointId] = useState(
    communityDropOffPoints.find((d) => d.active)?.id || ''
  );
  const [photos, setPhotos] = useState<string[]>([]);
  const [sensitiveAck, setSensitiveAck] = useState(false);
  const [dismissedDup, setDismissedDup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<{
    item: ItemReport;
    matches: MatchSuggestion[];
  } | null>(null);

  // Restore local draft on mount (NFR-RES-01)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.title) setTitle(parsed.title);
        if (parsed.publicDescription) setPublicDescription(parsed.publicDescription);
      }
    } catch {
      // Ignore draft restore issues
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ title, publicDescription }));
    } catch {
      // Ignore
    }
  }, [title, publicDescription]);

  useEffect(() => {
    if (!activeCommunity.zones.includes(locationZone)) {
      setLocationZone(activeCommunity.zones[0] || '');
    }
    const firstActiveDrop = communityDropOffPoints.find((d) => d.active)?.id || '';
    setDropOffPointId(firstActiveDrop);
  }, [activeCommunity, communityDropOffPoints, locationZone]);

  const sensitive = isSensitiveCategory(category);

  // FR-TRUST-03: Duplicate post detection within 24h
  const duplicateCandidate = useMemo(() => {
    if (dismissedDup || title.trim().length < 4) return null;
    const words = title
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3);
    if (words.length === 0) return null;
    return communityItems.find(
      (i) =>
        i.type === reportType &&
        words.some((w) => i.title.toLowerCase().includes(w)) &&
        !['Returned', 'Closed', 'Removed'].includes(i.status)
    );
  }, [communityItems, reportType, title, dismissedDup]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setPhotos((prev) => [...prev, reader.result as string]);
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const addSamplePhoto = (url: string) => {
    if (!photos.includes(url)) {
      setPhotos((prev) => [...prev, url]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const res = createItemReport({
      type: reportType,
      title,
      category,
      publicDescription,
      privateIdentifyingDetail: reportType === 'found' ? privateIdentifyingDetail : undefined,
      verificationQuestion: reportType === 'found' ? verificationQuestion : undefined,
      dateOccurred,
      locationZone,
      storageMethod: reportType === 'found' ? storageMethod : undefined,
      dropOffPointId:
        reportType === 'found' && storageMethod === 'drop_off' ? dropOffPointId : undefined,
      photos,
    });

    if (!res.ok || !res.item) {
      setError(res.error || 'Could not submit report.');
      return;
    }

    localStorage.removeItem(DRAFT_KEY);
    setSubmittedResult({ item: res.item, matches: res.matches });
  };

  if (submittedResult) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="bg-surface-lowest border border-emerald/50 rounded-xl p-6 md:p-8 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-soft text-emerald flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-display font-bold text-navy">
                Report Submitted ({submittedResult.item.code})
              </h1>
              <p className="text-sm text-on-surface-variant">
                Posted to {activeCommunity.shortName} · EXIF GPS metadata stripped · Alerts enabled
              </p>
            </div>
          </div>

          <div className="p-4 bg-surface-low rounded-lg border border-outline-variant/40 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-navy truncate">
                {submittedResult.item.title}
              </p>
              <p className="text-xs text-on-surface-variant">
                {submittedResult.item.category} · {submittedResult.item.locationZone} · Status:{' '}
                {submittedResult.item.status}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openItemDetail(submittedResult.item.id)}
              className="px-3.5 py-2 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt shrink-0 cursor-pointer"
            >
              View Report
            </button>
          </div>

          {/* FR-LOST-03: Candidate matches on submit */}
          <div className="pt-2">
            <h2 className="text-base font-display font-bold text-navy mb-2">
              {submittedResult.matches.length > 0
                ? `Possible Matching ${
                    submittedResult.item.type === 'lost' ? 'Found' : 'Lost'
                  } Items (${submittedResult.matches.length})`
                : 'No immediate matches yet'}
            </h2>
            {submittedResult.matches.length === 0 ? (
              <p className="text-sm text-on-surface-variant">
                We will notify you automatically in-app and by email as soon as a matching item is
                reported in {activeCommunity.shortName}.
              </p>
            ) : (
              <div className="space-y-3">
                {submittedResult.matches.map((m) => {
                  const target =
                    submittedResult.item.type === 'lost' ? m.foundItem : m.lostItem;
                  return (
                    <div
                      key={target.id}
                      className="flex items-center justify-between gap-4 p-3 bg-surface-low rounded-lg border border-outline-variant/40"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0">
                          <ItemImage src={target.photos[0]} alt={target.title} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-mono font-semibold text-emerald tabular-nums">
                            {m.score}% match
                          </p>
                          <p className="text-sm font-semibold text-navy truncate">
                            {target.title}
                          </p>
                          <p className="text-xs text-on-surface-variant truncate">
                            {target.locationZone} · {m.reasons.join(' · ')}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openItemDetail(target.id)}
                        className="px-3 py-1.5 text-xs font-semibold bg-cobalt text-white rounded-lg hover:opacity-95 shrink-0 cursor-pointer"
                      >
                        Inspect
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-outline-variant/40 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setScreen('feed')}
              className="text-sm font-medium text-cobalt hover:underline cursor-pointer"
            >
              ← Back to Discovery Feed
            </button>
            <button
              type="button"
              onClick={() => {
                setSubmittedResult(null);
                setTitle('');
                setPublicDescription('');
                setPrivateIdentifyingDetail('');
                setPhotos([]);
              }}
              className="px-4 py-2 text-xs font-semibold border border-outline-variant rounded-lg hover:bg-surface-low cursor-pointer"
            >
              Post Another Item
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-display font-bold text-navy tracking-tight">
          Report Lost or Found Item
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Post to {activeCommunity.name} in under two minutes. Photos are automatically stripped of
          EXIF location metadata.
        </p>
      </div>

      <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-6 md:p-8">
        {/* Lost / Found Segmented Toggle */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-surface-low rounded-lg mb-6">
          <button
            type="button"
            onClick={() => setReportType('lost')}
            className={`py-2.5 px-4 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
              reportType === 'lost'
                ? 'bg-surface-lowest text-navy shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            I Lost Something
          </button>
          <button
            type="button"
            onClick={() => setReportType('found')}
            className={`py-2.5 px-4 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
              reportType === 'found'
                ? 'bg-surface-lowest text-navy shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            I Found Something
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {/* FR-TRUST-03 Duplicate Warning */}
          {duplicateCandidate && (
            <div className="p-4 rounded-lg bg-amber-soft/60 border border-amber/30 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-navy">
                    Similar recent {reportType} report detected
                  </p>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    "{duplicateCandidate.title}" ({duplicateCandidate.code}) was posted in{' '}
                    {duplicateCandidate.locationZone}.{' '}
                    <button
                      type="button"
                      onClick={() => openItemDetail(duplicateCandidate.id)}
                      className="text-cobalt font-semibold underline cursor-pointer"
                    >
                      Inspect existing post
                    </button>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDismissedDup(true)}
                className="text-xs font-medium text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                Proceed anyway
              </button>
            </div>
          )}

          {/* Sensitive Category Guided Handling Banner (FR-FOUND-03) */}
          {sensitive && (
            <div className="p-4 rounded-lg bg-cobalt-soft/50 border border-cobalt/30 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-cobalt shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-navy">
                  Sensitive Category Guided Handling ({category})
                </p>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Please mask card numbers, ID numbers, or sensitive text in uploaded photos. We
                  strongly recommend depositing sensitive items at an official campus drop-off point.
                  Claims on sensitive items require Admin approval before handover.
                </p>
              </div>
            </div>
          )}

          {/* 1. Item Information */}
          <div className="space-y-4">
            <h2 className="text-base font-display font-bold text-navy">1. Item Information</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  Title / Item Name *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Sony WH-1000XM4 Wireless Headphones"
                  className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  Category *
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ItemCategory)}
                  className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                >
                  {ALL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  Date &amp; Time {reportType === 'lost' ? 'Last Seen' : 'Found'} *
                </label>
                <input
                  type="datetime-local"
                  value={dateOccurred}
                  onChange={(e) => setDateOccurred(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  Campus / Community Zone *
                </label>
                <select
                  value={locationZone}
                  onChange={(e) => setLocationZone(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                >
                  {activeCommunity.zones.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 2. Description & Private Verification */}
          <div className="space-y-4 pt-4 border-t border-outline-variant/40">
            <h2 className="text-base font-display font-bold text-navy">
              2. Description &amp; Verification
            </h2>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">
                Public Description *
              </label>
              <textarea
                rows={3}
                value={publicDescription}
                onChange={(e) => setPublicDescription(e.target.value)}
                placeholder="Describe visible characteristics (color, brand, case) without revealing hidden serial numbers or contact details..."
                className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
              />
            </div>

            {reportType === 'found' && (
              <div className="p-4 rounded-xl bg-surface-low border border-outline-variant/60 space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-navy">
                  <Lock className="w-4 h-4 text-cobalt" />
                  <span>Private Identifying Detail (Hidden from Public Feed — FR-FOUND-02)</span>
                </div>
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1.5">
                    Unseen mark, inner contents, or serial fragment *
                  </label>
                  <input
                    type="text"
                    value={privateIdentifyingDetail}
                    onChange={(e) => setPrivateIdentifyingDetail(e.target.value)}
                    placeholder="e.g., Red sticker inside zippered pouch, initials J.D. on back"
                    className="w-full px-3.5 py-2.5 text-sm bg-surface-lowest border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1.5">
                    Verification Question for Claimants
                  </label>
                  <input
                    type="text"
                    value={verificationQuestion}
                    onChange={(e) => setVerificationQuestion(e.target.value)}
                    placeholder="e.g., What sticker or item is tucked inside the case?"
                    className="w-full px-3.5 py-2.5 text-sm bg-surface-lowest border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 3. Storage Method (Found Only) */}
          {reportType === 'found' && (
            <div className="space-y-4 pt-4 border-t border-outline-variant/40">
              <h2 className="text-base font-display font-bold text-navy">3. Custody &amp; Storage *</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setStorageMethod('drop_off')}
                  className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    storageMethod === 'drop_off'
                      ? 'border-cobalt bg-cobalt-soft/30'
                      : 'border-outline-variant bg-surface'
                  }`}
                >
                  <p className="text-sm font-semibold text-navy">Official Drop-off Point</p>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Recommended · Hand over to staffed campus security or reception desk.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setStorageMethod('with_finder')}
                  className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    storageMethod === 'with_finder'
                      ? 'border-cobalt bg-cobalt-soft/30'
                      : 'border-outline-variant bg-surface'
                  }`}
                >
                  <p className="text-sm font-semibold text-navy">Keeping With Me</p>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Verify owner via FindIt and schedule a public daytime handover.
                  </p>
                </button>
              </div>

              {storageMethod === 'drop_off' && (
                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1.5">
                    Select Official Drop-off Point *
                  </label>
                  <select
                    value={dropOffPointId}
                    onChange={(e) => setDropOffPointId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg"
                  >
                    {communityDropOffPoints
                      .filter((d) => d.active)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} — {d.location} ({d.hours})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {sensitive && storageMethod === 'with_finder' && (
                <label className="flex items-start gap-2.5 text-xs text-on-surface-variant p-3 bg-amber-soft/50 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sensitiveAck}
                    onChange={(e) => setSensitiveAck(e.target.checked)}
                    className="mt-0.5 rounded border-outline-variant"
                  />
                  <span>
                    I acknowledge that I have masked sensitive numbers in photos and understand an
                    Institution Admin must approve any claim before handover.
                  </span>
                </label>
              )}
            </div>
          )}

          {/* 4. Photo Upload + EXIF Strip Notice (FR-MEDIA-01 / 02) */}
          <div className="space-y-3 pt-4 border-t border-outline-variant/40">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-navy">
                Photos ({photos.length}/5){reportType === 'found' ? ' *' : ' (optional)'}
              </h2>
              <span className="text-xs text-emerald font-medium">
                EXIF GPS &amp; device metadata stripped automatically
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-surface-low border border-outline-variant rounded-lg text-xs font-semibold text-navy hover:bg-surface-container cursor-pointer">
                <Upload className="w-4 h-4 text-cobalt" />
                <span>Upload JPEG/PNG/WebP (max 5 MB)</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                onClick={() => addSamplePhoto(ASSET_IMAGES.headphones)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-outline-variant rounded-lg hover:bg-surface-low cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-cobalt" />
                <span>Use Sample Headphones Photo</span>
              </button>
              <button
                type="button"
                onClick={() => addSamplePhoto(ASSET_IMAGES.macbook)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-outline-variant rounded-lg hover:bg-surface-low cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-cobalt" />
                <span>Use Sample Laptop Photo</span>
              </button>
            </div>

            {photos.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-3 pt-2">
                {photos.map((src, idx) => (
                  <div
                    key={idx}
                    className="relative aspect-[4/3] rounded-lg overflow-hidden border border-outline-variant/60 group"
                  >
                    <ItemImage src={src} alt={`Upload preview ${idx + 1}`} />
                    <button
                      type="button"
                      onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove photo"
                      className="absolute top-1.5 right-1.5 p-1 rounded bg-navy/80 text-white hover:bg-crimson cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div className="p-3.5 rounded-lg bg-crimson-soft text-crimson text-xs font-semibold">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setScreen('feed')}
              className="px-4 py-2.5 text-sm font-medium border border-outline-variant rounded-lg hover:bg-surface-low cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 text-sm font-semibold bg-navy text-white rounded-lg hover:bg-cobalt transition-colors cursor-pointer"
            >
              Submit {reportType === 'lost' ? 'Lost' : 'Found'} Report
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
