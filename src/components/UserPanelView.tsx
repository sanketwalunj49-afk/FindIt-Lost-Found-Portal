import React, { useMemo } from 'react';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  Compass,
  FolderKanban,
  LogIn,
  LogOut,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  PlusCircle,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useFindIt } from '../context/FindItContext';
import { ItemImage } from './ItemImage';

export const UserPanelView: React.FC = () => {
  const {
    currentUser,
    activeCommunity,
    communityItems,
    communityClaims,
    communityDropOffPoints,
    communityThreads,
    allMatchesForUser,
    unreadNotificationCount,
    unreadMessageCount,
    setScreen,
    logout,
    openItemDetail,
    openMessageThread,
    dismissMatch,
  } = useFindIt();

  if (!currentUser) return null;

  const myItems = useMemo(
    () =>
      communityItems
        .filter((i) => i.reporterId === currentUser.id && i.status !== 'Removed')
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [communityItems, currentUser.id]
  );

  const myClaims = useMemo(
    () =>
      communityClaims
        .filter((c) => c.claimantId === currentUser.id)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [communityClaims, currentUser.id]
  );

  const activeClaims = useMemo(
    () => myClaims.filter((c) => ['Requested', 'Verified', 'Escalated', 'On Hold'].includes(c.status)),
    [myClaims]
  );

  const recentCommunityItems = useMemo(() => {
    const excluded = new Set(['Returned', 'Closed', 'Expired', 'Removed']);
    return communityItems
      .filter((i) => i.reporterId !== currentUser.id && !excluded.has(i.status))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 4);
  }, [communityItems, currentUser.id]);

  const activeDropOffs = useMemo(
    () => communityDropOffPoints.filter((d) => d.active),
    [communityDropOffPoints]
  );

  const myReturnedCount = useMemo(
    () =>
      myItems.filter((i) => i.status === 'Returned' || i.status === 'Closed').length +
      myClaims.filter((c) => c.status === 'Completed').length,
    [myItems, myClaims]
  );

  return (
    <div className="space-y-6">
      {/* Member Welcome Banner */}
      <section className="bg-navy text-white rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-sm">
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          {currentUser.avatarUrl ? (
            <img
              src={currentUser.avatarUrl}
              alt={`${currentUser.displayName} avatar`}
              className="w-14 h-14 rounded-2xl object-cover border border-white/20 shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-cobalt text-white font-display font-bold text-lg flex items-center justify-center shrink-0 border border-white/15">
              {currentUser.initials}
            </div>
          )}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight truncate">
                Welcome back, {currentUser.displayName}
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald/25 text-emerald-soft text-[11px] font-mono capitalize">
                <CheckCircle2 className="w-3 h-3" />
                {currentUser.status} Member
              </span>
              {currentUser.trustScore !== undefined && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 text-white text-[11px] font-mono">
                  <ShieldCheck className="w-3 h-3" />
                  Trust {currentUser.trustScore}/100
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-white/85 truncate font-mono">
              {currentUser.email}
              {currentUser.phoneNumber ? ` · ${currentUser.phoneNumber}` : ''}
            </p>
            {currentUser.phoneNumber && (
              <p className="text-[11px] text-white/60">
                Phone number is private and never shown to other members.
              </p>
            )}
            <p className="text-xs sm:text-sm text-white/75 truncate">
              {currentUser.titleOrUnit} · Community: {activeCommunity.name}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setScreen('report')}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white text-navy text-xs font-semibold rounded-lg hover:bg-cobalt-soft transition-colors cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Report Lost / Found</span>
          </button>
          <button
            type="button"
            onClick={() => setScreen('feed')}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-white/12 text-white text-xs font-semibold rounded-lg hover:bg-white/20 transition-colors cursor-pointer"
          >
            <Compass className="w-4 h-4" />
            <span>Browse Feed</span>
          </button>
          <button
            type="button"
            onClick={() => setScreen('map')}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-white/12 text-white text-xs font-semibold rounded-lg hover:bg-white/20 transition-colors cursor-pointer"
          >
            <MapIcon className="w-4 h-4" />
            <span>Map</span>
          </button>
          <button
            type="button"
            onClick={() => setScreen('login')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white/12 text-white text-xs font-semibold rounded-lg hover:bg-white/20 transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Login Page</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-crimson text-white text-xs font-semibold rounded-lg hover:opacity-90 transition-opacity cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </section>

      {/* Personal KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setScreen('my-items')}
          className="text-left bg-surface-lowest border border-outline-variant/60 rounded-xl p-4 hover:border-cobalt/50 transition-colors cursor-pointer"
        >
          <p className="text-xs text-on-surface-variant">My Reported Items</p>
          <p className="text-2xl font-display font-bold text-navy tabular-nums mt-1">
            {myItems.length}
          </p>
          <p className="text-[11px] text-emerald mt-1 font-medium">
            {myReturnedCount} returned / resolved
          </p>
        </button>

        <button
          type="button"
          onClick={() => setScreen('my-items')}
          className="text-left bg-surface-lowest border border-outline-variant/60 rounded-xl p-4 hover:border-cobalt/50 transition-colors cursor-pointer"
        >
          <p className="text-xs text-on-surface-variant">Active Ownership Claims</p>
          <p className="text-2xl font-display font-bold text-cobalt tabular-nums mt-1">
            {activeClaims.length}
          </p>
          <p className="text-[11px] text-on-surface-variant mt-1">
            {myClaims.length} total claims submitted
          </p>
        </button>

        <button
          type="button"
          onClick={() => setScreen('feed')}
          className="text-left bg-surface-lowest border border-outline-variant/60 rounded-xl p-4 hover:border-cobalt/50 transition-colors cursor-pointer"
        >
          <p className="text-xs text-on-surface-variant">Potential Smart Matches</p>
          <p className="text-2xl font-display font-bold text-emerald tabular-nums mt-1">
            {allMatchesForUser.length}
          </p>
          <p className="text-[11px] text-on-surface-variant mt-1">
            Ranked by category, zone &amp; keywords
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            unreadMessageCount > 0 ? setScreen('messages') : setScreen('notifications')
          }
          className="text-left bg-surface-lowest border border-outline-variant/60 rounded-xl p-4 hover:border-cobalt/50 transition-colors cursor-pointer"
        >
          <p className="text-xs text-on-surface-variant">Unread Alerts &amp; Chats</p>
          <p className="text-2xl font-display font-bold text-navy tabular-nums mt-1">
            {unreadNotificationCount + unreadMessageCount}
          </p>
          <p className="text-[11px] text-on-surface-variant mt-1">
            {unreadMessageCount} chat · {unreadNotificationCount} notifications
          </p>
        </button>
      </section>

      {/* Main User Panel Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column (7 cols): Matches, My Items, My Claims */}
        <div className="lg:col-span-7 space-y-6">
          {/* Smart Match Suggestions */}
          {allMatchesForUser.length > 0 && (
            <section className="bg-surface-lowest border border-emerald/40 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald" />
                  <h2 className="text-base font-display font-bold text-navy">
                    Smart Matches for Your Lost Items
                  </h2>
                </div>
                <span className="text-xs font-mono text-emerald tabular-nums">
                  {allMatchesForUser.length} candidate{allMatchesForUser.length > 1 ? 's' : ''}
                </span>
              </div>

              <div className="space-y-3">
                {allMatchesForUser.slice(0, 3).map((m) => (
                  <div
                    key={`${m.lostItem.id}-${m.foundItem.id}`}
                    className="p-3.5 bg-surface-low rounded-xl border border-outline-variant/40 flex items-start gap-3.5"
                  >
                    <div className="w-16 h-16 rounded-lg overflow-hidden shrink-0 border border-outline-variant/40">
                      <ItemImage src={m.foundItem.photos[0]} alt={m.foundItem.title} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono font-semibold text-emerald tabular-nums">
                          {m.score}% match · {m.foundItem.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => dismissMatch(m.lostItem.id, m.foundItem.id)}
                          aria-label="Dismiss match suggestion"
                          className="text-on-surface-variant hover:text-navy p-0.5 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-sm font-semibold text-navy truncate mt-0.5">
                        {m.foundItem.title}
                      </p>
                      <p className="text-xs text-on-surface-variant truncate">
                        Matches your report: {m.lostItem.title} · {m.foundItem.locationZone}
                      </p>
                      <div className="mt-2.5 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => openItemDetail(m.foundItem.id)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-cobalt hover:underline cursor-pointer"
                        >
                          <span>Inspect &amp; Submit Claim</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* My Recent Reports */}
          <section className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderKanban className="w-4 h-4 text-cobalt" />
                <h2 className="text-base font-display font-bold text-navy">My Recent Reports</h2>
              </div>
              <button
                type="button"
                onClick={() => setScreen('my-items')}
                className="text-xs font-semibold text-cobalt hover:underline cursor-pointer"
              >
                Manage All ({myItems.length})
              </button>
            </div>

            {myItems.length === 0 ? (
              <div className="p-6 text-center bg-surface-low rounded-xl space-y-2">
                <p className="text-sm font-semibold text-navy">No reports yet in {activeCommunity.shortName}</p>
                <p className="text-xs text-on-surface-variant">
                  Report a lost or found item to activate automated community matching.
                </p>
                <button
                  type="button"
                  onClick={() => setScreen('report')}
                  className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Create First Report</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {myItems.slice(0, 4).map((item) => (
                  <div
                    key={item.id}
                    className="p-3 bg-surface-low rounded-xl border border-outline-variant/40 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-outline-variant/40">
                        <ItemImage src={item.photos[0]} alt={item.title} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[11px] font-mono">
                          <span
                            className={`px-1.5 py-0.5 rounded font-semibold uppercase ${
                              item.type === 'lost'
                                ? 'bg-crimson-soft text-crimson'
                                : 'bg-emerald-soft text-emerald'
                            }`}
                          >
                            {item.type}
                          </span>
                          <span className="text-on-surface-variant">{item.code}</span>
                          <span className="text-cobalt font-semibold">· {item.status}</span>
                        </div>
                        <p className="text-sm font-semibold text-navy truncate mt-0.5">
                          {item.title}
                        </p>
                        <p className="text-xs text-on-surface-variant truncate">
                          {item.locationZone} · {item.category}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openItemDetail(item.id)}
                      className="px-3 py-1.5 text-xs font-semibold text-navy bg-surface-lowest border border-outline-variant rounded-lg hover:border-cobalt shrink-0 cursor-pointer"
                    >
                      Open
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* My Ownership Claims */}
          <section className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald" />
                <h2 className="text-base font-display font-bold text-navy">
                  My Ownership Claims &amp; Handovers
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setScreen('messages')}
                className="text-xs font-semibold text-cobalt hover:underline cursor-pointer"
              >
                Open Masked Chat
              </button>
            </div>

            {myClaims.length === 0 ? (
              <p className="text-xs text-on-surface-variant">
                You have not submitted any ownership claims yet in {activeCommunity.shortName}.
              </p>
            ) : (
              <div className="space-y-2.5">
                {myClaims.slice(0, 4).map((claim) => {
                  const item = communityItems.find((i) => i.id === claim.itemId);
                  const thread = communityThreads.find((t) => t.claimId === claim.id);
                  return (
                    <div
                      key={claim.id}
                      className="p-3 bg-surface-low rounded-xl border border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-mono text-cobalt">
                          {item?.code || claim.itemId} · Status: {claim.status}
                        </p>
                        <p className="text-sm font-semibold text-navy truncate">
                          {item?.title || 'Claimed Item'}
                        </p>
                        {claim.scheduledHandover && (
                          <p className="text-xs text-emerald font-medium mt-0.5">
                            Handover scheduled: {claim.scheduledHandover.place}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {thread && (
                          <button
                            type="button"
                            onClick={() => openMessageThread(thread.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-cobalt text-white rounded-lg cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Chat</span>
                          </button>
                        )}
                        {item && (
                          <button
                            type="button"
                            onClick={() => openItemDetail(item.id)}
                            className="px-2.5 py-1.5 text-xs font-semibold bg-surface-lowest border border-outline-variant rounded-lg hover:border-cobalt cursor-pointer"
                          >
                            Details
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column (5 cols): Community Feed Highlights, Drop-off Points, Shortcuts */}
        <div className="lg:col-span-5 space-y-6">
          {/* Recent Community Feed Highlights */}
          <section className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-display font-bold text-navy">
                Latest in {activeCommunity.shortName}
              </h2>
              <button
                type="button"
                onClick={() => setScreen('feed')}
                className="text-xs font-semibold text-cobalt hover:underline cursor-pointer"
              >
                Full Feed
              </button>
            </div>

            {recentCommunityItems.length === 0 ? (
              <p className="text-xs text-on-surface-variant">No other open reports at the moment.</p>
            ) : (
              <div className="space-y-2.5">
                {recentCommunityItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openItemDetail(item.id)}
                    className="w-full text-left p-2.5 rounded-xl bg-surface-low hover:bg-surface-container/60 border border-outline-variant/40 flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-outline-variant/40">
                      <ItemImage src={item.photos[0]} alt={item.title} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-mono text-on-surface-variant">
                        <span className={item.type === 'lost' ? 'text-crimson font-semibold' : 'text-emerald font-semibold'}>
                          {item.type.toUpperCase()}
                        </span>{' '}
                        · {item.locationZone}
                      </p>
                      <p className="text-xs font-semibold text-navy truncate">{item.title}</p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-on-surface-variant shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Official Drop-off Points */}
          <section className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-display font-bold text-navy">
              Official Drop-off Desks
            </h2>
            {activeDropOffs.length === 0 ? (
              <p className="text-xs text-on-surface-variant">No active drop-off desks configured.</p>
            ) : (
              <div className="space-y-2.5">
                {activeDropOffs.map((point) => (
                  <div key={point.id} className="p-3 bg-surface-low rounded-lg text-xs space-y-0.5">
                    <p className="font-semibold text-navy flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-cobalt shrink-0" />
                      <span>{point.name}</span>
                    </p>
                    <p className="text-on-surface-variant">{point.location}</p>
                    <p className="text-[11px] font-mono text-emerald">{point.hours}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Quick Account & Privacy Controls */}
          <section className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-display font-bold text-navy">Account &amp; Privacy</h2>
            <p className="text-xs text-on-surface-variant">
              Your email ({currentUser.email}) is hidden from peers. All chats use masked identities
              and photo EXIF metadata is stripped.
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setScreen('notifications')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-surface-low hover:bg-surface-container text-xs font-semibold text-navy rounded-lg cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5 text-cobalt" />
                <span>Notifications</span>
              </button>
              <button
                type="button"
                onClick={() => setScreen('profile')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-surface-low hover:bg-surface-container text-xs font-semibold text-navy rounded-lg cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-cobalt" />
                <span>Profile &amp; Privacy</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
