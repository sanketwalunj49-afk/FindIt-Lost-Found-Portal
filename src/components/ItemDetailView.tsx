import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Flag,
  Lock,
  MessageSquare,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { ApiClientError } from '../api/client';
import { itemsApi, type ItemReplyDTO } from '../api/itemsApi';
import { useFindIt } from '../context/FindItContext';
import { ItemImage } from './ItemImage';

export const ItemDetailView: React.FC = () => {
  const {
    selectedItemId,
    communityItems,
    communityClaims,
    communityDropOffPoints,
    communityThreads,
    currentUser,
    activeCommunity,
    setScreen,
    submitClaim,
    decideClaim,
    cancelClaim,
    confirmHandover,
    disputeHandover,
    flagObject,
    openMessageThread,
    updateItemStatus,
  } = useFindIt();

  const item =
    communityItems.find((i) => i.id === selectedItemId) || communityItems[0] || null;

  const [answerToQuestion, setAnswerToQuestion] = useState('');
  const [uniqueIdentifierDesc, setUniqueIdentifierDesc] = useState('');
  const [proofFileName, setProofFileName] = useState('');
  const [claimError, setClaimError] = useState<string | null>(null);
  const [flagOpen, setFlagOpen] = useState(false);
  const [flagReason, setFlagReason] = useState('');
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [decisionNote, setDecisionNote] = useState('');

  // Report Replies state (available on both Lost and Found reports)
  const [replies, setReplies] = useState<ItemReplyDTO[]>([]);
  const [repliesLoading, setRepliesLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replySending, setReplySending] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replyWarning, setReplyWarning] = useState<string | null>(null);

  const isMongoItem = Boolean(item && /^[0-9a-f]{24}$/i.test(item.id));

  const loadReplies = useCallback(async () => {
    if (!item || !isMongoItem) {
      setReplies([]);
      return;
    }
    setRepliesLoading(true);
    try {
      const list = await itemsApi.listReplies(item.id);
      setReplies(list);
    } catch {
      // Keep UI clean; error shown when posting
    } finally {
      setRepliesLoading(false);
    }
  }, [item?.id, isMongoItem]);

  useEffect(() => {
    void loadReplies();
  }, [loadReplies]);

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    setReplyError(null);
    setReplyWarning(null);
    const trimmed = replyText.trim();
    if (trimmed.length < 2) {
      setReplyError('Please enter at least 2 characters.');
      return;
    }
    if (!isMongoItem) {
      setReplyError('Replies are only available on saved community reports.');
      return;
    }
    setReplySending(true);
    try {
      const res = await itemsApi.addReply(item.id, trimmed);
      setReplies((prev) => [...prev, res.reply]);
      setReplyText('');
      setReplyWarning(res.warning);
    } catch (err) {
      setReplyError(err instanceof ApiClientError ? err.message : 'Could not post reply.');
    } finally {
      setReplySending(false);
    }
  };

  const handleDeleteReply = async (replyId: string) => {
    if (!item || !isMongoItem) return;
    try {
      await itemsApi.deleteReply(item.id, replyId);
      setReplies((prev) => prev.filter((r) => r.id !== replyId));
    } catch (err) {
      setReplyError(err instanceof ApiClientError ? err.message : 'Could not delete reply.');
    }
  };

  if (!item || !currentUser) {
    return (
      <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-8 text-center">
        <p className="text-sm text-on-surface-variant mb-4">
          Item not found in {activeCommunity.shortName}.
        </p>
        <button
          type="button"
          onClick={() => setScreen('feed')}
          className="px-4 py-2 bg-navy text-white text-sm font-semibold rounded-lg cursor-pointer"
        >
          Return to Discovery Feed
        </button>
      </div>
    );
  }

  const isOwnerOrFinder = item.reporterId === currentUser.id;
  const isAdmin = currentUser.role === 'admin' || currentUser.role === 'super_admin';
  const itemClaims = communityClaims.filter((c) => c.itemId === item.id);
  const myClaim = itemClaims.find((c) => c.claimantId === currentUser.id);
  const activeVerifiedClaim = itemClaims.find((c) => c.status === 'Verified' || c.status === 'Completed');
  const dropOffPoint = communityDropOffPoints.find((d) => d.id === item.dropOffPointId);
  const linkedThread = communityThreads.find(
    (t) =>
      t.itemId === item.id &&
      (isAdmin || t.finderId === currentUser.id || t.claimantId === currentUser.id)
  );

  const handleClaimSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);
    const res = submitClaim({
      itemId: item.id,
      answerToQuestion,
      uniqueIdentifierDesc,
      proofFileName: proofFileName || undefined,
    });
    if (!res.ok) {
      setClaimError(res.error || 'Could not submit claim.');
      return;
    }
    setAnswerToQuestion('');
    setUniqueIdentifierDesc('');
    setProofFileName('');
  };

  const handleFlagSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    flagObject(
      'item',
      item.id,
      `${item.title} (${item.code})`,
      flagReason.trim() || 'Flagged by member'
    );
    setFlagOpen(false);
    setFlagReason('');
  };

  const handleDisputeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    disputeHandover(item.id, disputeReason.trim() || 'Handover disputed');
    setDisputeOpen(false);
    setDisputeReason('');
  };

  return (
    <div className="space-y-6">
      {/* Top Back & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setScreen('feed')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-on-surface-variant hover:text-navy cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Discovery Feed</span>
        </button>

        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-on-surface-variant tabular-nums">
            {item.code} · {item.status}
          </span>
          <button
            type="button"
            onClick={() => setFlagOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-outline-variant rounded-lg text-on-surface-variant hover:text-crimson hover:border-crimson cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5" />
            <span>Report Post</span>
          </button>
        </div>
      </div>

      {/* Flag Form */}
      {flagOpen && (
        <form
          onSubmit={handleFlagSubmit}
          noValidate
          className="bg-surface-lowest border border-crimson/40 rounded-xl p-4 flex flex-col sm:flex-row gap-3 items-end"
        >
          <div className="flex-1 w-full">
            <label className="block text-xs font-semibold text-navy mb-1">
              Reason for flagging this report (3 distinct flags auto-hide pending review)
            </label>
            <input
              type="text"
              value={flagReason}
              onChange={(e) => setFlagReason(e.target.value)}
              placeholder="e.g., Duplicate spam, exposed ID numbers in photo, suspicious post..."
              className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-crimson text-white text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
          >
            Submit Flag
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: Gallery, Description & Status Timeline */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-4 space-y-3">
            <div className="aspect-[4/3] rounded-lg overflow-hidden bg-surface-low">
              <ItemImage src={item.photos[0]} alt={item.title} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant">
              <span>EXIF GPS metadata stripped</span>
              {item.adminVerified && (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald">
                  <ShieldCheck className="w-4 h-4" />
                  Admin-verified physical custody
                </span>
              )}
            </div>
          </div>

          {/* Public Description & Metadata */}
          <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-cobalt mb-1">
                  {item.type === 'lost' ? 'Lost Item Report' : 'Found Item Report'} ·{' '}
                  {item.category}
                </p>
                <h1 className="text-2xl font-display font-bold text-navy">{item.title}</h1>
              </div>
              {item.estimatedValue && (
                <span className="text-sm font-mono font-semibold text-navy tabular-nums">
                  Est. {item.estimatedValue}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 py-4 border-y border-outline-variant/40 text-xs">
              <div>
                <span className="text-on-surface-variant block">Zone (~100m fuzzed)</span>
                <span className="font-semibold text-on-surface">{item.locationZone}</span>
              </div>
              <div>
                <span className="text-on-surface-variant block">Date Occurred</span>
                <span className="font-semibold text-on-surface tabular-nums">
                  {new Date(item.dateOccurred).toLocaleDateString()}
                </span>
              </div>
              <div>
                <span className="text-on-surface-variant block">Posted By</span>
                <span className="font-semibold text-on-surface">{item.reporterDisplayName}</span>
              </div>
            </div>

            {dropOffPoint && (
              <div className="p-3.5 bg-surface-low rounded-lg border border-outline-variant/40 text-xs">
                <span className="font-semibold text-navy block">
                  Custody Location: {dropOffPoint.name}
                </span>
                <span className="text-on-surface-variant">
                  {dropOffPoint.location} · {dropOffPoint.hours}
                </span>
              </div>
            )}

            <div>
              <h2 className="text-sm font-display font-bold text-navy mb-1.5">
                Public Description
              </h2>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                {item.publicDescription}
              </p>
            </div>

            {/* Private Identifying Detail — ONLY visible to posting user and admins (FR-PRIV-01) */}
            {item.privateIdentifyingDetail && (isOwnerOrFinder || isAdmin) && (
              <div className="p-4 rounded-lg bg-navy text-white space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-soft">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Private Identifying Detail (Visible only to Poster &amp; Admins)</span>
                </div>
                <p className="text-xs text-white/90">{item.privateIdentifyingDetail}</p>
              </div>
            )}
          </div>

          {/* Recovery Status Timeline (FR-TRACK-01) */}
          <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-display font-bold text-navy">
              Recovery Status Timeline
            </h2>
            <div className="space-y-4">
              {item.statusHistory.map((step, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-3 pb-3 border-b border-outline-variant/30 last:border-b-0 last:pb-0"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-navy">{step.status}</span>
                      <span className="text-[11px] font-mono text-on-surface-variant tabular-nums">
                        {new Date(step.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      {step.note} · By {step.actorName}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right 5 Columns: Safety Guidance, Claim Verification, Finder/Admin Actions & Handover */}
        <div className="lg:col-span-5 space-y-6">
          {/* Safety Guidance */}
          <div className="bg-navy text-white rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="w-4 h-4 text-emerald-soft" />
              <span>Privacy &amp; Safe-Handover Policy</span>
            </div>
            <p className="text-xs text-white/80 leading-relaxed">
              Personal emails and phone numbers are never shared. Always complete ownership
              verification inside FindIt and meet at a staffed campus drop-off point in daylight.
            </p>
          </div>

          {/* Open Masked Chat Button if Thread Exists */}
          {linkedThread && (
            <div className="bg-surface-lowest border border-cobalt/40 rounded-xl p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-navy">Masked Thread Active</p>
                <p className="text-xs text-on-surface-variant">
                  Coordinate pickup safely without exposing contact info.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openMessageThread(linkedThread.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-cobalt text-white text-xs font-semibold rounded-lg hover:opacity-95 shrink-0 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Open Chat</span>
              </button>
            </div>
          )}

          {/* Dual-Party Handover Confirmation (FR-TRACK-02 & FR-TRACK-04) */}
          {activeVerifiedClaim &&
            (isOwnerOrFinder || activeVerifiedClaim.claimantId === currentUser.id || isAdmin) && (
              <div className="bg-surface-lowest border border-emerald/50 rounded-xl p-5 space-y-3">
                <h3 className="text-base font-display font-bold text-navy">
                  Handover &amp; Return Confirmation
                </h3>
                <div className="text-xs text-on-surface-variant space-y-1">
                  <p>
                    Finder confirmation:{' '}
                    <span className="font-semibold text-on-surface">
                      {activeVerifiedClaim.finderConfirmedHandover ? 'Confirmed' : 'Pending'}
                    </span>
                  </p>
                  <p>
                    Owner confirmation:{' '}
                    <span className="font-semibold text-on-surface">
                      {activeVerifiedClaim.ownerConfirmedHandover ? 'Confirmed' : 'Pending'}
                    </span>
                  </p>
                </div>

                {item.status !== 'Returned' && item.status !== 'Closed' && (
                  <button
                    type="button"
                    onClick={() => confirmHandover(activeVerifiedClaim.id)}
                    className="w-full py-2.5 px-4 bg-emerald text-white text-xs font-semibold rounded-lg hover:opacity-95 cursor-pointer"
                  >
                    Confirm Item Handover Completed
                  </button>
                )}

                {item.status === 'Returned' && (
                  <div className="space-y-2 pt-1">
                    <p className="text-xs font-medium text-emerald">
                      Verified Return complete. 7-day dispute window is active.
                    </p>
                    <button
                      type="button"
                      onClick={() => setDisputeOpen((v) => !v)}
                      className="text-xs font-semibold text-crimson hover:underline cursor-pointer"
                    >
                      Report a failed or disputed handover
                    </button>
                  </div>
                )}

                {disputeOpen && (
                  <form onSubmit={handleDisputeSubmit} noValidate className="space-y-2 pt-2">
                    <input
                      type="text"
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      placeholder="Describe the handover issue..."
                      className="w-full px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg"
                    />
                    <button
                      type="submit"
                      className="w-full py-2 bg-crimson text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Submit Dispute to Admin Queue
                    </button>
                  </form>
                )}
              </div>
            )}

          {/* Finder / Admin Claim Review Queue (FR-CLAIM-02 / 04 / 05 / 06) */}
          {(isOwnerOrFinder || isAdmin) && itemClaims.length > 0 && (
            <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-display font-bold text-navy">
                  Submitted Ownership Claims ({itemClaims.length})
                </h2>
                {item.isSensitive && (
                  <span className="text-[11px] font-semibold text-amber">Admin approval required</span>
                )}
              </div>

              {itemClaims.map((claim) => (
                <div
                  key={claim.id}
                  className="p-4 rounded-lg bg-surface-low border border-outline-variant/50 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-navy">{claim.claimantDisplayName}</span>
                    <span className="font-mono font-semibold text-cobalt">{claim.status}</span>
                  </div>
                  <div className="text-xs space-y-1">
                    <p className="text-on-surface-variant">
                      <span className="font-semibold text-on-surface">Verification Answer:</span>{' '}
                      {claim.answerToQuestion}
                    </p>
                    <p className="text-on-surface-variant">
                      <span className="font-semibold text-on-surface">Unique Identifiers:</span>{' '}
                      {claim.uniqueIdentifierDesc}
                    </p>
                    {claim.proofFileName && (
                      <p className="text-cobalt font-mono">Proof attached: {claim.proofFileName}</p>
                    )}
                  </div>

                  {['Requested', 'Escalated', 'On Hold'].includes(claim.status) && (
                    <div className="space-y-2 pt-2 border-t border-outline-variant/40">
                      <input
                        type="text"
                        value={decisionNote}
                        onChange={(e) => setDecisionNote(e.target.value)}
                        placeholder="Optional decision note or reason..."
                        className="w-full px-2.5 py-1.5 text-xs bg-surface-lowest border border-outline-variant rounded"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => decideClaim(claim.id, 'approve', decisionNote)}
                          className="px-3 py-1.5 bg-emerald text-white text-xs font-semibold rounded-lg hover:opacity-95 cursor-pointer"
                        >
                          Approve Claim
                        </button>
                        <button
                          type="button"
                          onClick={() => decideClaim(claim.id, 'reject', decisionNote)}
                          className="px-3 py-1.5 bg-crimson-soft text-crimson text-xs font-semibold rounded-lg hover:opacity-90 cursor-pointer"
                        >
                          Reject
                        </button>
                        {!isAdmin && (
                          <button
                            type="button"
                            onClick={() => decideClaim(claim.id, 'escalate', decisionNote)}
                            className="px-3 py-1.5 border border-outline-variant text-xs font-semibold rounded-lg hover:bg-surface-lowest cursor-pointer"
                          >
                            Escalate to Admin
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Lost item owner quick resolve */}
          {item.type === 'lost' && isOwnerOrFinder && item.status === 'Reported' && (
            <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-display font-bold text-navy">Manage Your Lost Report</h3>
              <button
                type="button"
                onClick={() => updateItemStatus(item.id, 'Closed', 'Marked Resolved (found elsewhere).')}
                className="w-full py-2 px-4 border border-outline-variant text-xs font-semibold rounded-lg hover:bg-surface-low cursor-pointer"
              >
                Mark Resolved (Found Elsewhere)
              </button>
            </div>
          )}

          {/* Claimant Ownership Verification Form (FR-CLAIM-01 / 03) */}
          {item.type === 'found' && !isOwnerOrFinder && !['Returned', 'Closed', 'Removed'].includes(item.status) && (
            <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
              {myClaim ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-display font-bold text-navy">Your Claim Status</h2>
                    <span className="text-xs font-mono font-semibold text-cobalt">
                      {myClaim.status}
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant">
                    Submitted on {new Date(myClaim.createdAt).toLocaleDateString()}. Your answers
                    and proofs are visible only to the finder and community admins.
                  </p>
                  {myClaim.status === 'Requested' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => decideClaim(myClaim.id, 'escalate', 'Claimant requested admin review')}
                        className="px-3 py-1.5 text-xs font-semibold border border-outline-variant rounded-lg hover:bg-surface-low cursor-pointer"
                      >
                        Escalate to Admin
                      </button>
                      <button
                        type="button"
                        onClick={() => cancelClaim(myClaim.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-crimson hover:underline cursor-pointer"
                      >
                        Cancel Claim
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleClaimSubmit} noValidate className="space-y-4">
                  <div>
                    <h2 className="text-base font-display font-bold text-navy">
                      Claim This Item
                    </h2>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Answer the finder's verification prompt privately to prove ownership.
                    </p>
                  </div>

                  {(item.isSensitive || activeCommunity.type === 'public') && (
                    <div className="p-3 rounded-lg bg-amber-soft/50 text-xs text-navy flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber shrink-0 mt-0.5" />
                      <span>
                        {item.isSensitive
                          ? 'Sensitive category: claim will be reviewed by an Institution Admin before handover.'
                          : 'Public community: stricter admin verification applies.'}
                      </span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      Verification Prompt: {item.verificationQuestion || 'Describe hidden details'} *
                    </label>
                    <textarea
                      rows={2}
                      value={answerToQuestion}
                      onChange={(e) => setAnswerToQuestion(e.target.value)}
                      placeholder="Provide the private identifying detail..."
                      className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      Additional Unique Identifiers *
                    </label>
                    <textarea
                      rows={2}
                      value={uniqueIdentifierDesc}
                      onChange={(e) => setUniqueIdentifierDesc(e.target.value)}
                      placeholder="Serial fragment, wear marks, Bluetooth device name, or contents..."
                      className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      Optional Proof (Receipt or Old Photo Filename)
                    </label>
                    <input
                      type="text"
                      value={proofFileName}
                      onChange={(e) => setProofFileName(e.target.value)}
                      placeholder="e.g., purchase_receipt_2025.pdf"
                      className="w-full px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg"
                    />
                  </div>

                  {claimError && (
                    <div className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-medium">
                      {claimError}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer"
                  >
                    Submit Ownership Claim
                  </button>
                </form>
              )}
            </div>
          )}
          {/* Community Replies Card (for BOTH Lost & Found reports) */}
          <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-cobalt" />
                <h2 className="text-base font-display font-bold text-navy">
                  Replies to This Report ({replies.length})
                </h2>
              </div>
              <span className="text-[11px] font-mono text-on-surface-variant">
                Display names only
              </span>
            </div>

            <p className="text-xs text-on-surface-variant">
              {item.type === 'lost'
                ? 'Saw or found this item? Reply below to notify the owner immediately.'
                : 'Have a question or helpful tip about this report? Reply below.'}
            </p>

            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {repliesLoading ? (
                <p className="text-xs text-on-surface-variant">Loading replies...</p>
              ) : replies.length === 0 ? (
                <div className="p-3 rounded-lg bg-surface-low text-xs text-on-surface-variant">
                  No replies yet. Be the first to reply to {item.reporterDisplayName}.
                </div>
              ) : (
                replies.map((reply) => {
                  const canDelete = reply.authorId === currentUser.id || isAdmin;
                  return (
                    <div
                      key={reply.id}
                      className="p-3 rounded-lg bg-surface-low border border-outline-variant/40 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-semibold text-navy truncate">
                            {reply.authorDisplayName}
                          </span>
                          {reply.authorIsOwner && (
                            <span className="px-1.5 py-0.5 rounded bg-cobalt-soft text-cobalt text-[10px] font-semibold">
                              Reporter
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] font-mono text-on-surface-variant">
                            {new Date(reply.createdAt).toLocaleString()}
                          </span>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteReply(reply.id)}
                              aria-label="Delete reply"
                              className="text-on-surface-variant hover:text-crimson cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-on-surface whitespace-pre-wrap break-words">
                        {reply.message}
                      </p>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleReplySubmit} noValidate className="space-y-2.5 pt-2 border-t border-outline-variant/40">
              <textarea
                rows={2}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={
                  item.type === 'lost'
                    ? `Write a reply (e.g., "I found these near ${item.locationZone}!")`
                    : 'Write a helpful reply to the reporter...'
                }
                className="w-full px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
              />
              {replyWarning && (
                <p className="text-[11px] text-amber font-medium">{replyWarning}</p>
              )}
              {replyError && (
                <p role="alert" className="text-xs text-crimson font-medium">
                  {replyError}
                </p>
              )}
              <button
                type="submit"
                disabled={replySending}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 bg-cobalt text-white text-xs font-semibold rounded-lg hover:bg-navy transition-colors cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{replySending ? 'Sending Reply...' : 'Send Reply'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
