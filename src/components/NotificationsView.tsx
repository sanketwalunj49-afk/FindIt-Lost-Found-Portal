import React, { useMemo, useState } from 'react';
import { Bell, CheckCheck, MessageSquare, SearchCheck, ShieldCheck, Sliders } from 'lucide-react';
import { useFindIt } from '../context/FindItContext';

type NotifFilter = 'all' | 'unread' | 'matches' | 'claims' | 'messages' | 'status';

export const NotificationsView: React.FC = () => {
  const {
    communityNotifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    openItemDetail,
    openMessageThread,
    setScreen,
  } = useFindIt();

  const [filter, setFilter] = useState<NotifFilter>('all');

  const filtered = useMemo(() => {
    return communityNotifications.filter((n) => {
      if (filter === 'unread') return !n.read;
      if (filter !== 'all') return n.category === filter;
      return true;
    });
  }, [communityNotifications, filter]);

  const iconForCategory = (cat: string) => {
    if (cat === 'matches') return SearchCheck;
    if (cat === 'claims') return ShieldCheck;
    if (cat === 'messages') return MessageSquare;
    return Bell;
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-display font-bold text-navy tracking-tight">
            Notifications Centre
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Match alerts, ownership claim updates, masked messages, and handover status changes.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Mark All Read</span>
          </button>
          <button
            type="button"
            onClick={() => setScreen('profile')}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-outline-variant text-xs font-medium rounded-lg hover:bg-surface-low cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Preferences</span>
          </button>
        </div>
      </div>

      {/* Category Filters */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-surface-low rounded-lg w-fit">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'unread', label: `Unread (${unreadNotificationCount})` },
            { id: 'matches', label: 'Matches' },
            { id: 'claims', label: 'Claims' },
            { id: 'messages', label: 'Messages' },
            { id: 'status', label: 'Status Updates' },
          ] as { id: NotifFilter; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              filter === tab.id
                ? 'bg-surface-lowest text-navy shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-10 text-center">
          <p className="text-base font-display font-semibold text-navy mb-1">
            You're all caught up
          </p>
          <p className="text-sm text-on-surface-variant">
            No notifications match this filter right now.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((n) => {
            const Icon = iconForCategory(n.category);
            return (
              <article
                key={n.id}
                className={`bg-surface-lowest border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                  n.read ? 'border-outline-variant/50' : 'border-cobalt/60 bg-surface-low/40'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                      n.read ? 'bg-surface-low text-on-surface-variant' : 'bg-cobalt-soft text-cobalt'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs mb-0.5">
                      <span className="font-semibold uppercase text-cobalt">{n.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-on-surface-variant tabular-nums">
                        {new Date(n.createdAt).toLocaleString()}
                      </span>
                      {!n.read && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald">Unread</span>
                        </>
                      )}
                    </div>
                    <h2 className="text-sm font-display font-bold text-navy">{n.title}</h2>
                    <p className="text-xs text-on-surface-variant mt-0.5">{n.body}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {n.threadId && (
                    <button
                      type="button"
                      onClick={() => {
                        markNotificationRead(n.id);
                        openMessageThread(n.threadId!);
                      }}
                      className="px-3 py-1.5 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt cursor-pointer"
                    >
                      Open Thread
                    </button>
                  )}
                  {!n.threadId && n.itemId && (
                    <button
                      type="button"
                      onClick={() => {
                        markNotificationRead(n.id);
                        openItemDetail(n.itemId!);
                      }}
                      className="px-3 py-1.5 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt cursor-pointer"
                    >
                      View Item
                    </button>
                  )}
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => markNotificationRead(n.id)}
                      className="px-2.5 py-1.5 border border-outline-variant text-xs font-medium rounded-lg hover:bg-surface-low cursor-pointer"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
