import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Lock,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { usersApi } from '../api/usersApi';
import { useFindIt } from '../context/FindItContext';
import type { DirectoryUser } from '../types/findit';

const ALLOWED_AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB raw input; canvas resizes & strips EXIF

/**
 * Resizes an avatar image to <= 256x256 and re-encodes via canvas, stripping all EXIF/GPS metadata.
 */
async function sanitizeAndResizeAvatar(file: File): Promise<string> {
  if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
    throw new Error('Only PNG, JPEG, or WebP images are supported for avatars.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Selected image must be smaller than 5 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected image file.'));
      el.src = objectUrl;
    });

    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas unavailable for image processing.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    return canvas.toDataURL(outMime, 0.85);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const ProfileSettingsView: React.FC = () => {
  const {
    currentUser,
    communities,
    activeCommunity,
    memberships,
    blockedUsers,
    userHistory,
    updateProfile,
    updateNotificationPrefs,
    addSecondaryCommunityEmail,
    completeEmailVerification,
    resendVerificationEmail,
    toggleBlockUser,
    loadBlockedUsers,
    loadUserHistory,
    exportPersonalData,
    requestAccountDeletion,
    cancelAccountDeletion,
    logoutAll,
  } = useFindIt();

  const [displayName, setDisplayName] = useState(currentUser?.displayName || '');
  const [titleOrUnit, setTitleOrUnit] = useState(currentUser?.titleOrUnit || '');
  const [avatarDraft, setAvatarDraft] = useState<string | null | undefined>(undefined);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Preferences state
  const [savingPrefKey, setSavingPrefKey] = useState<string | null>(null);
  const [prefError, setPrefError] = useState<string | null>(null);

  // Secondary community join
  const [secondaryEmail, setSecondaryEmail] = useState('');
  const [secondaryToken, setSecondaryToken] = useState('');
  const [pendingJoinEmail, setPendingJoinEmail] = useState<string | null>(null);
  const [secondaryError, setSecondaryError] = useState<string | null>(null);

  // Directory & Blocking
  const [directorySearch, setDirectorySearch] = useState('');
  const [directoryMembers, setDirectoryMembers] = useState<DirectoryUser[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState<string | null>(null);

  // Privacy export & deletion
  const [exporting, setExporting] = useState(false);
  const [deletionReason, setDeletionReason] = useState('');
  const [deletionSubmitting, setDeletionSubmitting] = useState(false);
  const [deletionMsg, setDeletionMsg] = useState<string | null>(null);
  const [deletionIsError, setDeletionIsError] = useState(false);

  // Sync draft fields when user switches or updates
  useEffect(() => {
    if (!currentUser) return;
    setDisplayName(currentUser.displayName);
    setTitleOrUnit(currentUser.titleOrUnit);
    setAvatarDraft(undefined);
  }, [currentUser?.id, currentUser?.displayName, currentUser?.titleOrUnit]);

  // Load real blocked users and report history from Module 2 backend
  useEffect(() => {
    if (!currentUser) return;
    void loadBlockedUsers();
    void loadUserHistory();
  }, [currentUser?.id, activeCommunity.id, loadBlockedUsers, loadUserHistory]);

  const fetchDirectory = useCallback(
    async (query: string) => {
      if (!currentUser) return;
      setDirectoryLoading(true);
      setDirectoryError(null);
      try {
        const list = await usersApi.listCommunityDirectory(query, 20);
        setDirectoryMembers(list);
      } catch (err) {
        setDirectoryError(
          err instanceof Error ? err.message : 'Unable to load community member directory.'
        );
      } finally {
        setDirectoryLoading(false);
      }
    },
    [currentUser]
  );

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void fetchDirectory(directorySearch);
    }, 250);
    return () => window.clearTimeout(handle);
  }, [directorySearch, activeCommunity.id, fetchDirectory]);

  if (!currentUser) return null;

  const effectiveAvatar =
    avatarDraft !== undefined ? avatarDraft : (currentUser.avatarUrl ?? null);

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setProfileError(null);
    setProfileSuccess(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const sanitized = await sanitizeAndResizeAvatar(file);
      setAvatarDraft(sanitized);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Invalid image file.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);
    setFieldErrors({});

    const trimmedName = displayName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 50) {
      setFieldErrors({ displayName: 'Display name must be between 2 and 50 characters.' });
      return;
    }
    if (titleOrUnit.trim().length > 100) {
      setFieldErrors({ titleOrUnit: 'Department or unit cannot exceed 100 characters.' });
      return;
    }

    setSavingProfile(true);
    const res = await updateProfile({
      displayName: trimmedName,
      titleOrUnit: titleOrUnit.trim(),
      ...(avatarDraft !== undefined ? { avatarUrl: avatarDraft } : {}),
    });
    setSavingProfile(false);

    if (!res.ok) {
      setProfileError(res.error || 'Could not save profile.');
      if (res.fieldErrors) setFieldErrors(res.fieldErrors);
      return;
    }
    setAvatarDraft(undefined);
    setProfileSuccess('Profile saved and persisted.');
  };

  const handleTogglePref = async (
    key: keyof typeof currentUser.notificationPrefs,
    checked: boolean
  ) => {
    setPrefError(null);
    setSavingPrefKey(key);
    const res = await updateNotificationPrefs({
      ...currentUser.notificationPrefs,
      [key]: checked,
    });
    setSavingPrefKey(null);
    if (!res.ok) {
      setPrefError(res.error || 'Failed to save notification preference.');
    }
  };

  const handleBlockToggle = async (targetUserId: string) => {
    setDirectoryError(null);
    const res = await toggleBlockUser(targetUserId);
    if (!res.ok) {
      setDirectoryError(res.error || 'Failed to update block status.');
      return;
    }
    await fetchDirectory(directorySearch);
  };

  const handleAddSecondary = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecondaryError(null);
    const res = await addSecondaryCommunityEmail(secondaryEmail);
    if (!res.ok) {
      setSecondaryError(res.error || 'Could not initiate secondary email verification.');
      return;
    }
    setPendingJoinEmail(res.pendingEmail || secondaryEmail);
    if (res.devVerificationToken) {
      setSecondaryToken(res.devVerificationToken);
    }
    setSecondaryEmail('');
  };

  const handleVerifySecondary = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecondaryError(null);
    if (!secondaryToken.trim()) {
      setSecondaryError('Please enter the verification token sent to your secondary email.');
      return;
    }
    const res = await completeEmailVerification(secondaryToken.trim());
    if (!res.ok) {
      setSecondaryError(res.error || 'Verification failed.');
      return;
    }
    setPendingJoinEmail(null);
    setSecondaryToken('');
  };

  const handleExportData = async () => {
    setExporting(true);
    setDeletionMsg(null);
    const res = await exportPersonalData();
    setExporting(false);

    if (!res.ok || !res.data) {
      setDeletionIsError(true);
      setDeletionMsg(res.error || 'Unable to export personal data.');
      return;
    }

    const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `findit-personal-data-${currentUser.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteAccount = async () => {
    setDeletionSubmitting(true);
    setDeletionMsg(null);
    setDeletionIsError(false);
    const res = await requestAccountDeletion(deletionReason.trim() || undefined);
    setDeletionSubmitting(false);
    setDeletionIsError(!res.ok);
    setDeletionMsg(res.message);
    if (res.ok) setDeletionReason('');
  };

  const handleCancelDeletion = async () => {
    setDeletionSubmitting(true);
    setDeletionMsg(null);
    setDeletionIsError(false);
    const res = await cancelAccountDeletion();
    setDeletionSubmitting(false);
    if (!res.ok) {
      setDeletionIsError(true);
      setDeletionMsg(res.error || 'Unable to cancel deletion request.');
      return;
    }
    setDeletionMsg('Pending account deletion request has been cancelled.');
  };

  const prefs = currentUser.notificationPrefs;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-display font-bold text-navy tracking-tight">
          Profile &amp; Privacy Settings
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Control your public display identity, avatar, verified community memberships, notification
          channels, blocked members, and personal data rights.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Public Identity & Avatar (5 cols) */}
        <section className="lg:col-span-5 bg-surface-lowest border border-outline-variant/60 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-display font-bold text-navy">Public Identity</h2>
            <span className="text-xs font-medium text-emerald capitalize">
              {currentUser.status} Member
            </span>
          </div>

          <div className="flex items-center gap-4 p-3.5 bg-surface-low rounded-lg">
            {effectiveAvatar ? (
              <img
                src={effectiveAvatar}
                alt={`${currentUser.displayName} avatar`}
                className="w-14 h-14 rounded-xl object-cover border border-outline-variant/60 shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-navy text-white text-lg font-display font-bold flex items-center justify-center shrink-0">
                {currentUser.initials}
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm font-semibold text-navy truncate">{currentUser.displayName}</p>
              <p className="text-xs text-on-surface-variant truncate">{currentUser.email}</p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-lowest border border-outline-variant text-[11px] font-semibold text-navy hover:border-cobalt cursor-pointer">
                  <Camera className="w-3 h-3 text-cobalt" />
                  <span>Upload Avatar</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleAvatarSelected(e)}
                    className="sr-only"
                  />
                </label>
                {effectiveAvatar && (
                  <button
                    type="button"
                    onClick={() => setAvatarDraft(null)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-crimson hover:bg-crimson-soft cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
              <p className="text-[11px] text-emerald">
                EXIF stripped · Email &amp; phone hidden from other members
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="profile-display-name"
                className="block text-xs font-semibold text-on-surface mb-1"
              >
                Public Display Name (2–50 characters)
              </label>
              <input
                id="profile-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                aria-invalid={Boolean(fieldErrors.displayName)}
                className="w-full px-3.5 py-2 text-sm bg-surface border border-outline-variant rounded-lg"
              />
              {fieldErrors.displayName && (
                <p role="alert" className="text-xs text-crimson mt-1">
                  {fieldErrors.displayName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="profile-title-unit"
                className="block text-xs font-semibold text-on-surface mb-1"
              >
                Department / Academic Unit
              </label>
              <input
                id="profile-title-unit"
                type="text"
                value={titleOrUnit}
                onChange={(e) => setTitleOrUnit(e.target.value)}
                aria-invalid={Boolean(fieldErrors.titleOrUnit)}
                className="w-full px-3.5 py-2 text-sm bg-surface border border-outline-variant rounded-lg"
              />
              {fieldErrors.titleOrUnit && (
                <p role="alert" className="text-xs text-crimson mt-1">
                  {fieldErrors.titleOrUnit}
                </p>
              )}
            </div>

            {profileError && (
              <p role="alert" className="text-xs font-medium text-crimson">
                {profileError}
              </p>
            )}
            {profileSuccess && (
              <p className="text-xs font-medium text-emerald inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{profileSuccess}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 px-4 py-2 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingProfile ? 'Saving...' : 'Save Public Profile'}</span>
            </button>
          </form>

          {/* Multi-Community Verified Emails (FR-AUTH-10) */}
          <div className="pt-4 border-t border-outline-variant/40 space-y-3">
            <div className="flex items-center gap-2 text-sm font-display font-bold text-navy">
              <Building2 className="w-4 h-4 text-cobalt" />
              <span>Joined Communities ({currentUser.communityIds.length})</span>
            </div>
            <ul className="space-y-1.5 text-xs text-on-surface-variant">
              {currentUser.communityIds.map((cid) => {
                const c = communities.find((x) => x.id === cid);
                return (
                  <li key={cid} className="flex items-center justify-between">
                    <span className="font-medium text-on-surface">{c?.name || cid}</span>
                    <span className="text-emerald font-mono">Verified</span>
                  </li>
                );
              })}
              {memberships
                .filter((m) => m.status === 'pending')
                .map((m) => {
                  const c = communities.find((x) => x.id === m.communityId);
                  return (
                    <li key={m.id} className="flex items-center justify-between gap-2">
                      <span className="font-medium text-on-surface truncate">
                        {c?.name || m.communityId}{' '}
                        <span className="text-on-surface-variant font-mono">
                          ({m.verifiedEmail})
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingJoinEmail(m.verifiedEmail);
                          void resendVerificationEmail(m.verifiedEmail, 'join_community').then(
                            (r) => {
                              if (r.devVerificationToken) setSecondaryToken(r.devVerificationToken);
                            }
                          );
                        }}
                        className="text-amber font-mono hover:underline cursor-pointer shrink-0"
                      >
                        Pending · Resend
                      </button>
                    </li>
                  );
                })}
            </ul>

            <form onSubmit={handleAddSecondary} noValidate className="flex gap-2 pt-1">
              <label htmlFor="secondary-comm-email" className="sr-only">
                Secondary community email
              </label>
              <input
                id="secondary-comm-email"
                type="email"
                value={secondaryEmail}
                onChange={(e) => setSecondaryEmail(e.target.value)}
                placeholder="Join 2nd community (e.g. name@vertextech.com)"
                className="flex-1 px-3 py-1.5 text-xs bg-surface border border-outline-variant rounded-lg"
              />
              <button
                type="submit"
                className="px-3 py-1.5 bg-cobalt text-white text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
              >
                Send Link
              </button>
            </form>
            {pendingJoinEmail && (
              <form onSubmit={handleVerifySecondary} className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={secondaryToken}
                  onChange={(e) => setSecondaryToken(e.target.value)}
                  placeholder={`Token sent to ${pendingJoinEmail}`}
                  className="flex-1 px-3 py-1.5 text-xs font-mono bg-surface border border-outline-variant rounded-lg"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-emerald text-white text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
                >
                  Confirm
                </button>
              </form>
            )}
            {secondaryError && <p className="text-xs text-crimson">{secondaryError}</p>}
          </div>
        </section>

        {/* Right Column (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Notification Preferences (FR-NOTIF-03 / 04) */}
          <section className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-display font-bold text-navy">
              Notification Preferences (FR-NOTIF-03 / 04)
            </h2>
            {prefError && (
              <p role="alert" className="text-xs font-medium text-crimson">
                {prefError}
              </p>
            )}
            <div className="space-y-3 text-sm">
              {[
                { key: 'inAppMatches' as const, label: 'In-app match found alerts' },
                { key: 'inAppClaims' as const, label: 'In-app claim & verification updates' },
                { key: 'inAppMessages' as const, label: 'In-app masked message alerts' },
                { key: 'emailMatches' as const, label: 'Email alerts when a match is detected' },
                { key: 'emailClaims' as const, label: 'Email alerts for claim decisions' },
                { key: 'emailMessages' as const, label: 'Email alerts for new masked messages' },
                {
                  key: 'dailyDigest' as const,
                  label: 'Daily summary digest mode (max 1 email/day)',
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between py-2 border-b border-outline-variant/30 last:border-b-0 cursor-pointer"
                >
                  <span className="text-sm text-on-surface">{item.label}</span>
                  <input
                    type="checkbox"
                    disabled={savingPrefKey === item.key}
                    checked={prefs[item.key]}
                    onChange={(e) => void handleTogglePref(item.key, e.target.checked)}
                    className="rounded border-outline-variant text-cobalt focus:ring-cobalt w-4 h-4 disabled:opacity-50"
                  />
                </label>
              ))}
              <div className="flex items-center justify-between py-2 text-xs text-on-surface-variant">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-navy" />
                  Critical security &amp; password reset emails
                </span>
                <span className="font-mono text-emerald">Always enabled</span>
              </div>
            </div>
          </section>

          {/* Blocked Users & Public Community Directory (FR-USER-02 / FR-USER-05) */}
          <section className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-base font-display font-bold text-navy">
                Blocked Members ({blockedUsers.length})
              </h2>
              <span className="text-[11px] text-on-surface-variant">
                Display names only — emails &amp; phones never exposed
              </span>
            </div>

            {blockedUsers.length === 0 ? (
              <p className="text-xs text-on-surface-variant">
                You have not blocked any community members from messaging you.
              </p>
            ) : (
              <div className="space-y-2">
                {blockedUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between p-2.5 bg-surface-low rounded-lg text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-md bg-navy text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        {u.initials}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-navy truncate">{u.displayName}</p>
                        <p className="text-[11px] text-on-surface-variant truncate">
                          {u.titleOrUnit}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleBlockToggle(u.id)}
                      className="inline-flex items-center gap-1 text-cobalt font-semibold hover:underline cursor-pointer shrink-0"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Unblock</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-outline-variant/40 space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={directorySearch}
                  onChange={(e) => setDirectorySearch(e.target.value)}
                  placeholder={`Search peers in ${activeCommunity.shortName} by display name to block/unblock...`}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-surface border border-outline-variant rounded-lg"
                />
              </div>
              {directoryError && (
                <p role="alert" className="text-xs text-crimson">
                  {directoryError}
                </p>
              )}
              {directoryLoading ? (
                <p className="text-xs text-on-surface-variant">Loading members...</p>
              ) : directoryMembers.length === 0 ? (
                <p className="text-xs text-on-surface-variant">No matching community members found.</p>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {directoryMembers.map((member) => (
                    <div
                      key={member.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-surface-low/60 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-navy truncate">{member.displayName}</p>
                        <p className="text-[11px] text-on-surface-variant truncate">
                          {member.titleOrUnit}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleBlockToggle(member.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-semibold cursor-pointer shrink-0 ${
                          member.isBlocked
                            ? 'bg-emerald-soft text-emerald'
                            : 'border border-outline-variant text-crimson hover:bg-crimson-soft'
                        }`}
                      >
                        {member.isBlocked ? (
                          <>
                            <UserCheck className="w-3 h-3" />
                            <span>Unblock</span>
                          </>
                        ) : (
                          <>
                            <Ban className="w-3 h-3" />
                            <span>Block</span>
                          </>
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Personal Report History (FR-USER-03) */}
          <section className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-navy flex items-center gap-2">
                <FileText className="w-4 h-4 text-cobalt" />
                <span>My Report History ({userHistory?.counts.total ?? 0})</span>
              </h2>
              <span className="text-[11px] font-mono text-on-surface-variant">
                {activeCommunity.shortName}
              </span>
            </div>

            {!userHistory || userHistory.counts.total === 0 ? (
              <p className="text-xs text-on-surface-variant">
                No lost reports, found reports, or ownership claims recorded in{' '}
                {activeCommunity.name} yet.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                {[...userHistory.lostItems, ...userHistory.foundItems, ...userHistory.claims]
                  .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
                  .map((rec) => (
                    <div
                      key={`${rec.type}-${rec.id}`}
                      className="flex items-center justify-between p-2.5 rounded-lg bg-surface-low"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-navy truncate">{rec.title}</p>
                        <p className="text-[11px] text-on-surface-variant capitalize">
                          {rec.type} · Updated {new Date(rec.updatedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface-lowest border border-outline-variant shrink-0">
                        {rec.status}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </section>

          {/* Privacy, Consent, Data Export & Deletion (FR-USER-04 / FR-PRIV-03) */}
          <section className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-navy">
                Privacy, Consent &amp; Data Rights (FR-USER-04 / FR-PRIV-03)
              </h2>
              <span className="inline-flex items-center gap-1 text-xs text-emerald font-mono">
                <ShieldCheck className="w-3.5 h-3.5" />
                Consent {currentUser.consentVersion}
              </span>
            </div>

            <p className="text-xs text-on-surface-variant">
              Consent recorded on{' '}
              <span className="font-mono tabular-nums">
                {new Date(currentUser.consentTimestamp).toLocaleDateString()}
              </span>
              . Closed items and personal data are automatically anonymised after the community
              retention schedule.
            </p>

            {currentUser.consentHistory && currentUser.consentHistory.length > 0 && (
              <div className="text-[11px] text-on-surface-variant bg-surface-low rounded-lg p-3 space-y-1">
                <p className="font-semibold text-navy">Recorded Consent History</p>
                {currentUser.consentHistory.map((entry, idx) => (
                  <p key={`${entry.version}-${idx}`} className="font-mono">
                    {entry.version} · {new Date(entry.acceptedAt).toLocaleString()}
                  </p>
                ))}
              </div>
            )}

            {currentUser.deletionRequestedAt && (
              <div className="p-3.5 rounded-lg bg-amber-soft border border-amber/30 text-amber text-xs space-y-2">
                <div className="flex items-center gap-2 font-semibold">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    Account deletion scheduled for{' '}
                    {currentUser.deletionScheduledFor
                      ? new Date(currentUser.deletionScheduledFor).toLocaleDateString()
                      : '30 days from request'}
                  </span>
                </div>
                {currentUser.deletionReason && (
                  <p className="text-on-surface-variant">Reason: {currentUser.deletionReason}</p>
                )}
                <button
                  type="button"
                  disabled={deletionSubmitting}
                  onClick={() => void handleCancelDeletion()}
                  className="px-3 py-1 rounded bg-surface-lowest border border-outline-variant text-navy font-semibold cursor-pointer"
                >
                  Cancel Deletion Request
                </button>
              </div>
            )}

            {!currentUser.deletionRequestedAt && (
              <div>
                <label
                  htmlFor="deletion-reason"
                  className="block text-xs font-semibold text-on-surface mb-1"
                >
                  Optional Reason for Account Deletion
                </label>
                <input
                  id="deletion-reason"
                  type="text"
                  value={deletionReason}
                  onChange={(e) => setDeletionReason(e.target.value)}
                  maxLength={300}
                  placeholder="Optional feedback before requesting deletion"
                  className="w-full px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExportData()}
                className="inline-flex items-center gap-2 px-4 py-2 border border-outline-variant text-xs font-semibold rounded-lg hover:bg-surface-low cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exporting ? 'Preparing Export...' : 'Export Personal Data (JSON)'}</span>
              </button>

              {!currentUser.deletionRequestedAt && (
                <button
                  type="button"
                  disabled={deletionSubmitting}
                  onClick={() => void handleDeleteAccount()}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-crimson-soft text-crimson text-xs font-semibold rounded-lg hover:opacity-90 cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{deletionSubmitting ? 'Submitting...' : 'Request Account Deletion'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void logoutAll()}
                className="inline-flex items-center gap-2 px-4 py-2 border border-outline-variant text-navy text-xs font-semibold rounded-lg hover:bg-surface-low cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Sign Out All Devices</span>
              </button>
            </div>

            {deletionMsg && (
              <div
                role={deletionIsError ? 'alert' : 'status'}
                className={`p-3 rounded-lg border text-xs font-medium ${
                  deletionIsError
                    ? 'bg-crimson-soft border-crimson/30 text-crimson'
                    : 'bg-surface-low border-outline-variant text-navy'
                }`}
              >
                {deletionMsg}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
