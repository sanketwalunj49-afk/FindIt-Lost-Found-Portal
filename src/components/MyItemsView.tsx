import React, { useEffect, useMemo, useState } from 'react';
import { PlusCircle, RefreshCw, Trash2 } from 'lucide-react';
import { useFindIt } from '../context/FindItContext';
import { ItemImage } from './ItemImage';

type HistoryFilter = 'all' | 'lost' | 'found' | 'claims' | 'returned';

export const MyItemsView: React.FC = () => {
  const {
    currentUser,
    communityItems,
    communityClaims,
    allMatchesForUser,
    openItemDetail,
    setScreen,
    updateItemStatus,
    deleteItemReport,
    renewItemReport,
    cancelClaim,
    refreshCommunityData,
  } = useFindIt();

  useEffect(() => {
    void refreshCommunityData();
  }, [refreshCommunityData]);

  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [actionError, setActionError] = useState<string | null>(null);

  const myLost = useMemo(
    () =>
      communityItems.filter(
        (i) =>
          i.reporterId === currentUser?.id && i.type === 'lost' && i.status !== 'Removed'
      ),
    [communityItems, currentUser]
  );

  const myFound = useMemo(
    () =>
      communityItems.filter(
        (i) =>
          i.reporterId === currentUser?.id && i.type === 'found' && i.status !== 'Removed'
      ),
    [communityItems, currentUser]
  );

  const myClaims = useMemo(
    () => communityClaims.filter((c) => c.claimantId === currentUser?.id),
    [communityClaims, currentUser]
  );

  const myReturned = useMemo(
    () =>
      communityItems.filter(
        (i) =>
          (i.reporterId === currentUser?.id ||
            myClaims.some((c) => c.itemId === i.id && c.status === 'Completed')) &&
          ['Returned', 'Closed'].includes(i.status)
      ),
    [communityItems, currentUser, myClaims]
  );

  const ownItems = useMemo(() => {
    if (filter === 'lost') return myLost;
    if (filter === 'found') return myFound;
    if (filter === 'returned') return myReturned;
    if (filter === 'claims') return [];
    return [...myLost, ...myFound].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }, [filter, myLost, myFound, myReturned]);

  const handleDelete = (itemId: string) => {
    setActionError(null);
    const res = deleteItemReport(itemId);
    if (!res.ok) {
      setActionError(res.error || 'Cannot delete item.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-display font-bold text-navy tracking-tight">
            My Items &amp; History
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Track your lost reports, found reports, active ownership claims, and confirmed returns.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setScreen('report')}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt shrink-0 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Report New Item</span>
        </button>
      </div>

      {/* Summary Stats */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-4">
          <p className="text-xs text-on-surface-variant">Total Reports</p>
          <p className="text-2xl font-display font-bold text-navy tabular-nums mt-1">
            {myLost.length + myFound.length}
          </p>
        </div>
        <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-4">
          <p className="text-xs text-on-surface-variant">Candidate Matches</p>
          <p className="text-2xl font-display font-bold text-emerald tabular-nums mt-1">
            {allMatchesForUser.length}
          </p>
        </div>
        <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-4">
          <p className="text-xs text-on-surface-variant">Active Claims</p>
          <p className="text-2xl font-display font-bold text-cobalt tabular-nums mt-1">
            {myClaims.filter((c) => ['Requested', 'Verified', 'Escalated'].includes(c.status)).length}
          </p>
        </div>
        <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-4">
          <p className="text-xs text-on-surface-variant">Returned / Closed</p>
          <p className="text-2xl font-display font-bold text-navy tabular-nums mt-1">
            {myReturned.length}
          </p>
        </div>
      </section>

      {actionError && (
        <div className="p-3.5 rounded-lg bg-crimson-soft text-crimson text-xs font-semibold">
          {actionError}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-surface-low rounded-lg w-fit">
        {(
          [
            { id: 'all', label: `All Reports (${myLost.length + myFound.length})` },
            { id: 'lost', label: `Lost (${myLost.length})` },
            { id: 'found', label: `Found (${myFound.length})` },
            { id: 'claims', label: `My Claims (${myClaims.length})` },
            { id: 'returned', label: `Returned / Closed (${myReturned.length})` },
          ] as { id: HistoryFilter; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              filter === tab.id
                ? 'bg-surface-lowest text-navy shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Claims View */}
      {(filter === 'claims' || filter === 'all') && myClaims.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-display font-bold text-navy">
            Submitted Ownership Claims ({myClaims.length})
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {myClaims.map((claim) => {
              const item = communityItems.find((i) => i.id === claim.itemId);
              if (!item) return null;
              return (
                <div
                  key={claim.id}
                  className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-4 flex items-start gap-4"
                >
                  <div className="w-20 h-20 rounded-lg overflow-hidden shrink-0 border border-outline-variant/40">
                    <ItemImage src={item.photos[0]} alt={item.title} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs mb-1">
                      <span className="font-semibold text-cobalt">{claim.status}</span>
                      <span className="font-mono text-on-surface-variant tabular-nums">
                        {item.code}
                      </span>
                    </div>
                    <h3 className="text-sm font-display font-bold text-navy truncate">
                      {item.title}
                    </h3>
                    <p className="text-xs text-on-surface-variant mt-0.5 line-clamp-1">
                      {claim.answerToQuestion}
                    </p>
                    <div className="flex items-center gap-3 mt-3">
                      <button
                        type="button"
                        onClick={() => openItemDetail(item.id)}
                        className="text-xs font-semibold text-cobalt hover:underline cursor-pointer"
                      >
                        View Claim &amp; Timeline
                      </button>
                      {claim.status === 'Requested' && (
                        <button
                          type="button"
                          onClick={() => cancelClaim(claim.id)}
                          className="text-xs font-medium text-crimson hover:underline cursor-pointer"
                        >
                          Cancel Claim
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Reports Grid */}
      {filter !== 'claims' && (
        <section className="space-y-3">
          {ownItems.length === 0 ? (
            <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-8 text-center">
              <p className="text-sm text-on-surface-variant mb-3">
                No items in this category yet.
              </p>
              <button
                type="button"
                onClick={() => setScreen('report')}
                className="px-4 py-2 bg-navy text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Create a Report
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {ownItems.map((item) => (
                <article
                  key={item.id}
                  className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-4 flex flex-col sm:flex-row gap-4"
                >
                  <div className="w-full sm:w-24 h-36 sm:h-24 rounded-lg overflow-hidden shrink-0 border border-outline-variant/40">
                    <ItemImage src={item.photos[0]} alt={item.title} />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs mb-1">
                        <span
                          className={`font-semibold uppercase ${
                            item.type === 'lost' ? 'text-crimson' : 'text-emerald'
                          }`}
                        >
                          {item.type} · {item.status}
                        </span>
                        <span className="font-mono text-on-surface-variant tabular-nums">
                          {item.code}
                        </span>
                      </div>
                      <h3 className="text-base font-display font-bold text-navy truncate">
                        {item.title}
                      </h3>
                      <p className="text-xs text-on-surface-variant mt-0.5">
                        {item.locationZone} · Expires{' '}
                        <span className="tabular-nums">
                          {new Date(item.expiresAt).toLocaleDateString()}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 mt-3 pt-2 border-t border-outline-variant/30 text-xs">
                      <button
                        type="button"
                        onClick={() => openItemDetail(item.id)}
                        className="font-semibold text-cobalt hover:underline cursor-pointer"
                      >
                        Open Details
                      </button>
                      {item.type === 'lost' && item.status === 'Reported' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateItemStatus(item.id, 'Closed', 'Marked Resolved (found elsewhere)')
                          }
                          className="font-medium text-emerald hover:underline cursor-pointer"
                        >
                          Mark Resolved
                        </button>
                      )}
                      {!['Returned', 'Closed', 'Removed'].includes(item.status) && (
                        <button
                          type="button"
                          onClick={() => renewItemReport(item.id)}
                          className="inline-flex items-center gap-1 font-medium text-on-surface-variant hover:text-navy cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Renew</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        className="inline-flex items-center gap-1 font-medium text-crimson hover:underline ml-auto cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
