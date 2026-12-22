import React, { useState } from 'react';
import {
  Building2,
  Download,
  Lock,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useFindIt } from '../context/FindItContext';

export const ProfileSettingsView: React.FC = () => {
  const {
    currentUser,
    users,
    communities,
    memberships,
    updateProfile,
    updateNotificationPrefs,
    addSecondaryCommunityEmail,
    completeEmailVerification,
    resendVerificationEmail,
    toggleBlockUser,
    requestAccountDeletion,
    logoutAll,
  } = useFindIt();

  const [displayName, setDisplayName] = useState(currentUser?.displayName || '');
  const [titleOrUnit, setTitleOrUnit] = useState(currentUser?.titleOrUnit || '');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [secondaryEmail, setSecondaryEmail] = useState('');
  const [secondaryToken, setSecondaryToken] = useState('');
  const [pendingJoinEmail, setPendingJoinEmail] = useState<string | null>(null);
  const [secondaryError, setSecondaryError] = useState<string | null>(null);
  const [deletionMsg, setDeletionMsg] = useState<string | null>(null);

  if (!currentUser) return null;

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    const res = updateProfile(displayName, titleOrUnit);
    if (!res.ok) {
      setProfileMsg(res.error || 'Invalid profile input.');
    } else {
      setProfileMsg('Saved.');
    }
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

  const handleExportData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      displayName: currentUser.displayName,
      email: currentUser.email,
      communities: currentUser.communityIds,
      consentVersion: currentUser.consentVersion,
      consentTimestamp: currentUser.consentTimestamp,
      notificationPrefs: currentUser.notificationPrefs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `findit-personal-data-${currentUser.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteAccount = () => {
    const res = requestAccountDeletion();
    setDeletionMsg(res.message);
  };

  const prefs = currentUser.notificationPrefs;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-display font-bold text-navy tracking-tight">
          Profile &amp; Privacy Settings
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Control your public display name, verified community memberships, alert channels, and
          personal data rights.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Public Identity (5 cols) */}
        <section className="lg:col-span-5 bg-surface-lowest border border-outline-variant/60 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-display font-bold text-navy">Public Identity</h2>
            <span className="text-xs font-medium text-emerald">Active Member</span>
          </div>

          <div className="flex items-center gap-4 p-3.5 bg-surface-low rounded-lg">
            <div className="w-14 h-14 rounded-xl bg-navy text-white text-lg font-display font-bold flex items-center justify-center shrink-0">
              {currentUser.initials}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-navy truncate">{currentUser.displayName}</p>
              <p className="text-xs text-on-surface-variant truncate">{currentUser.email}</p>
              <p className="text-[11px] text-emerald mt-0.5">
                Email &amp; phone hidden from other members
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} noValidate className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Public Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-surface border border-outline-variant rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Department / Academic Unit
              </label>
              <input
                type="text"
                value={titleOrUnit}
                onChange={(e) => setTitleOrUnit(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-surface border border-outline-variant rounded-lg"
              />
            </div>

            {profileMsg && <p className="text-xs font-medium text-emerald">{profileMsg}</p>}

            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Public Profile</span>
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
                        <span className="text-on-surface-variant font-mono">({m.verifiedEmail})</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingJoinEmail(m.verifiedEmail);
                          void resendVerificationEmail(m.verifiedEmail, 'join_community').then((r) => {
                            if (r.devVerificationToken) setSecondaryToken(r.devVerificationToken);
                          });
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
              <input
                type="text"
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

        {/* Notification Preferences & Data Controls (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-display font-bold text-navy">
              Notification Preferences (FR-NOTIF-03 / 04)
            </h2>
            <div className="space-y-3 text-sm">
              {[
                { key: 'inAppMatches' as const, label: 'In-app match found alerts' },
                { key: 'inAppClaims' as const, label: 'In-app claim & verification updates' },
                { key: 'inAppMessages' as const, label: 'In-app masked message alerts' },
                { key: 'emailMatches' as const, label: 'Email alerts when a match is detected' },
                { key: 'emailClaims' as const, label: 'Email alerts for claim decisions' },
                { key: 'dailyDigest' as const, label: 'Daily summary digest mode (max 1 email/day)' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between py-2 border-b border-outline-variant/30 last:border-b-0 cursor-pointer"
                >
                  <span className="text-sm text-on-surface">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={prefs[item.key]}
                    onChange={(e) =>
                      updateNotificationPrefs({ ...prefs, [item.key]: e.target.checked })
                    }
                    className="rounded border-outline-variant text-cobalt focus:ring-cobalt w-4 h-4"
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

          {/* Blocked Users */}
          <section className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-6 space-y-3">
            <h2 className="text-base font-display font-bold text-navy">
              Blocked Members ({currentUser.blockedUserIds.length})
            </h2>
            {currentUser.blockedUserIds.length === 0 ? (
              <p className="text-xs text-on-surface-variant">
                You have not blocked any community members from messaging you.
              </p>
            ) : (
              <div className="space-y-2">
                {currentUser.blockedUserIds.map((uid) => {
                  const u = users.find((x) => x.id === uid);
                  return (
                    <div
                      key={uid}
                      className="flex items-center justify-between p-2.5 bg-surface-low rounded-lg text-xs"
                    >
                      <span className="font-semibold text-navy">
                        {u?.displayName || uid}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleBlockUser(uid)}
                        className="text-cobalt font-semibold hover:underline cursor-pointer"
                      >
                        Unblock
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Privacy, Consent & Data Controls */}
          <section className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-navy">
                Privacy, Consent &amp; Data Export (FR-USER-04 / FR-PRIV-03)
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

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleExportData}
                className="inline-flex items-center gap-2 px-4 py-2 border border-outline-variant text-xs font-semibold rounded-lg hover:bg-surface-low cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Personal Data (JSON)</span>
              </button>

              <button
                type="button"
                onClick={handleDeleteAccount}
                className="inline-flex items-center gap-2 px-4 py-2 bg-crimson-soft text-crimson text-xs font-semibold rounded-lg hover:opacity-90 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Request Account Deletion</span>
              </button>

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
              <div className="p-3 rounded-lg bg-surface-low border border-outline-variant text-xs text-navy font-medium">
                {deletionMsg}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
