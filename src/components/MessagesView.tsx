import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Calendar,
  CheckCircle2,
  Flag,
  Lock,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useFindIt } from '../context/FindItContext';
import { detectUnsafeMessagePattern } from '../utils/matching';
import { ItemImage } from './ItemImage';

export const MessagesView: React.FC = () => {
  const {
    communityThreads,
    communityItems,
    communityClaims,
    allMessages,
    currentUser,
    selectedThreadId,
    openMessageThread,
    openItemDetail,
    sendMessage,
    reportMessage,
    toggleBlockUser,
    scheduleHandover,
    confirmHandover,
  } = useFindIt();

  const [searchConv, setSearchConv] = useState('');
  const [composerText, setComposerText] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [safetyWarning, setSafetyWarning] = useState<string | null>(null);
  const [showSchedule, setShowSchedule] = useState(false);
  const [handoverPlace, setHandoverPlace] = useState('Student Union Security Desk');
  const [handoverTime, setHandoverTime] = useState('Tomorrow, 2:00 PM');
  const [guidanceDismissed, setGuidanceDismissed] = useState(false);

  const filteredThreads = useMemo(() => {
    const q = searchConv.trim().toLowerCase();
    return communityThreads.filter((t) => {
      if (!q) return true;
      const item = communityItems.find((i) => i.id === t.itemId);
      const hay = `${item?.title || ''} ${t.finderDisplayName} ${t.claimantDisplayName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [communityThreads, communityItems, searchConv]);

  const activeThread =
    filteredThreads.find((t) => t.id === selectedThreadId) || filteredThreads[0] || null;
  const activeItem = activeThread
    ? communityItems.find((i) => i.id === activeThread.itemId)
    : null;
  const activeClaim = activeThread
    ? communityClaims.find((c) => c.id === activeThread.claimId)
    : null;
  const threadMessages = activeThread
    ? allMessages.filter((m) => m.threadId === activeThread.id)
    : [];

  if (!currentUser) return null;

  const otherUserId = activeThread
    ? activeThread.finderId === currentUser.id
      ? activeThread.claimantId
      : activeThread.finderId
    : '';
  const otherDisplayName = activeThread
    ? activeThread.finderId === currentUser.id
      ? activeThread.claimantDisplayName
      : activeThread.finderDisplayName
    : '';
  const isOtherBlocked = otherUserId ? currentUser.blockedUserIds.includes(otherUserId) : false;

  const livePattern = detectUnsafeMessagePattern(composerText);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread) return;
    setSendError(null);
    setSafetyWarning(null);

    const res = sendMessage(activeThread.id, composerText);
    if (!res.ok) {
      setSendError(res.error || 'Could not send message.');
      return;
    }
    if (res.warning) {
      setSafetyWarning(res.warning);
    }
    setComposerText('');
  };

  const handleScheduleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClaim) return;
    const place = handoverPlace.trim() || 'Campus Security Desk';
    const time = handoverTime.trim() || 'Flexible daytime';
    scheduleHandover(activeClaim.id, place, time);
    sendMessage(activeThread!.id, `Handover scheduled at ${place} (${time}).`);
    setShowSchedule(false);
    setGuidanceDismissed(false); // FR-MSG-06: Guidance returns on new handover scheduling
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-display font-bold text-navy tracking-tight">
          Secure Masked Messages
        </h1>
        <p className="text-sm text-on-surface-variant">
          Display names only — personal phone numbers and emails are never exposed.
        </p>
      </div>

      {communityThreads.length === 0 ? (
        <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-10 text-center">
          <p className="text-base font-display font-semibold text-navy mb-1">
            No masked conversations yet
          </p>
          <p className="text-sm text-on-surface-variant">
            Threads open automatically when an ownership claim is submitted on a found item.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[560px]">
          {/* Conversations Sidebar */}
          <section className="lg:col-span-4 bg-surface-lowest border border-outline-variant/60 rounded-xl flex flex-col overflow-hidden">
            <div className="p-3.5 border-b border-outline-variant/40">
              <input
                type="text"
                value={searchConv}
                onChange={(e) => setSearchConv(e.target.value)}
                placeholder="Search item or masked user..."
                className="w-full px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
              />
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-outline-variant/30">
              {filteredThreads.map((t) => {
                const item = communityItems.find((i) => i.id === t.itemId);
                const msgs = allMessages.filter((m) => m.threadId === t.id);
                const lastMsg = msgs[msgs.length - 1];
                const partner =
                  t.finderId === currentUser.id ? t.claimantDisplayName : t.finderDisplayName;
                const isActive = activeThread?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => openMessageThread(t.id)}
                    className={`w-full text-left p-3.5 flex items-start gap-3 transition-colors cursor-pointer ${
                      isActive ? 'bg-surface-low' : 'hover:bg-surface-low/60'
                    }`}
                  >
                    <div className="w-11 h-11 rounded-lg overflow-hidden shrink-0 border border-outline-variant/40">
                      <ItemImage
                        src={item?.photos[0]}
                        alt={item?.title || 'Item thumbnail'}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-navy truncate">
                          {item?.title || 'Claim Thread'}
                        </p>
                        {t.unreadCount > 0 && (
                          <span className="text-[11px] font-mono font-bold text-cobalt tabular-nums">
                            {t.unreadCount} new
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium text-emerald truncate">{partner}</p>
                      <p className="text-xs text-on-surface-variant truncate mt-0.5">
                        {lastMsg?.text || 'Thread opened'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Active Thread */}
          {activeThread && activeItem && (
            <section className="lg:col-span-8 bg-surface-lowest border border-outline-variant/60 rounded-xl flex flex-col overflow-hidden">
              {/* Thread Header */}
              <div className="p-4 border-b border-outline-variant/40 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-lg overflow-hidden shrink-0 border border-outline-variant/40">
                    <ItemImage src={activeItem.photos[0]} alt={activeItem.title} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openItemDetail(activeItem.id)}
                        className="text-base font-display font-bold text-navy hover:underline truncate cursor-pointer"
                      >
                        {activeItem.title}
                      </button>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald shrink-0">
                        <Lock className="w-3 h-3" />
                        Masked
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant truncate">
                      With {otherDisplayName} · {activeItem.code} · Claim:{' '}
                      {activeClaim?.status || 'Active'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {activeClaim && activeClaim.status === 'Verified' && (
                    <button
                      type="button"
                      onClick={() => setShowSchedule((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-cobalt-soft text-cobalt rounded-lg hover:bg-cobalt hover:text-white transition-colors cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Schedule Handover</span>
                    </button>
                  )}
                  {activeClaim &&
                    ['Verified', 'Completed'].includes(activeClaim.status) &&
                    activeItem.status !== 'Returned' && (
                      <button
                        type="button"
                        onClick={() => confirmHandover(activeClaim.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald text-white rounded-lg hover:opacity-95 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Confirm Return</span>
                      </button>
                    )}
                  {otherUserId && (
                    <button
                      type="button"
                      onClick={() => toggleBlockUser(otherUserId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-outline-variant rounded-lg text-on-surface-variant hover:text-crimson cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{isOtherBlocked ? 'Unblock' : 'Block'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Safe Handover Guidance Banner (FR-MSG-06) */}
              {!guidanceDismissed && (
                <div className="px-4 py-2.5 bg-surface-low border-b border-outline-variant/40 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-navy-ink">
                    <ShieldCheck className="w-4 h-4 text-emerald shrink-0" />
                    <span>
                      Safe handover guidance: Meet in a staffed drop-off point or public daylight
                      area. Never share personal phone numbers or payment links.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGuidanceDismissed(true)}
                    className="text-on-surface-variant hover:text-on-surface font-medium shrink-0 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Schedule Handover Drawer (FR-TRACK-03) */}
              {showSchedule && (
                <form
                  onSubmit={handleScheduleSubmit}
                  noValidate
                  className="p-4 bg-cobalt-soft/30 border-b border-outline-variant/40 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-semibold text-navy mb-1">
                      Safe Location
                    </label>
                    <input
                      type="text"
                      value={handoverPlace}
                      onChange={(e) => setHandoverPlace(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-surface-lowest border border-outline-variant rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-navy mb-1">
                      Proposed Time
                    </label>
                    <input
                      type="text"
                      value={handoverTime}
                      onChange={(e) => setHandoverTime(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-surface-lowest border border-outline-variant rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    className="py-2 px-4 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt cursor-pointer"
                  >
                    Confirm Schedule
                  </button>
                </form>
              )}

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-surface/60">
                {threadMessages.map((msg) => {
                  const isMine = msg.senderId === currentUser.id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-2 text-[11px] text-on-surface-variant mb-1">
                        <span className="font-semibold text-on-surface">
                          {msg.senderDisplayName}
                        </span>
                        <span className="font-mono tabular-nums">
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div
                        className={`max-w-[80%] px-3.5 py-2.5 rounded-xl text-sm leading-relaxed ${
                          isMine
                            ? 'bg-navy text-white'
                            : 'bg-surface-lowest border border-outline-variant/60 text-on-surface'
                        }`}
                      >
                        <p>{msg.text}</p>
                        {msg.flaggedPattern && (
                          <p className="text-[11px] mt-1.5 text-amber-soft font-medium">
                            Safety notice: {msg.flaggedPattern} pattern detected
                          </p>
                        )}
                      </div>
                      {!isMine && !msg.reported && (
                        <button
                          type="button"
                          onClick={() =>
                            reportMessage(msg.id, 'Reported from masked messaging thread')
                          }
                          className="mt-1 inline-flex items-center gap-1 text-[11px] text-on-surface-variant hover:text-crimson cursor-pointer"
                        >
                          <Flag className="w-3 h-3" />
                          <span>Report message</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Composer */}
              <form
                onSubmit={handleSend}
                noValidate
                className="p-3.5 border-t border-outline-variant/40 bg-surface-lowest space-y-2"
              >
                {(livePattern || safetyWarning) && (
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-soft/60 text-xs text-navy">
                    <AlertTriangle className="w-4 h-4 text-amber shrink-0" />
                    <span>
                      {safetyWarning ||
                        (livePattern === 'phone'
                          ? 'Phone number pattern detected. Keep communication inside FindIt to protect privacy.'
                          : 'External link detected. Avoid sharing or opening unverified links.')}
                    </span>
                  </div>
                )}

                {sendError && (
                  <div className="p-2.5 rounded-lg bg-crimson-soft text-crimson text-xs font-medium">
                    {sendError}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    disabled={activeThread.closed || isOtherBlocked}
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    placeholder={
                      activeThread.closed || isOtherBlocked
                        ? 'Messaging closed for this thread.'
                        : 'Write a message...'
                    }
                    className="flex-1 px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={activeThread.closed || isOtherBlocked}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </button>
                </div>
                <div className="flex justify-end text-[11px] font-mono text-on-surface-variant tabular-nums">
                  {composerText.length} chars
                </div>
              </form>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
