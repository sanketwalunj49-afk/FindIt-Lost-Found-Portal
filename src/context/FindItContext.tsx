import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  ASSET_IMAGES,
  INITIAL_AUDIT_LOGS,
  INITIAL_CLAIMS,
  INITIAL_COMMUNITIES,
  INITIAL_DROPOFF_POINTS,
  INITIAL_ITEMS,
  INITIAL_MESSAGES,
  INITIAL_MODERATION_CASES,
  INITIAL_NOTIFICATIONS,
  INITIAL_SAVED_SEARCHES,
  INITIAL_THREADS,
  INITIAL_USERS,
} from '../data/seedData';
import {
  AuditLogEntry,
  ChatMessage,
  Claim,
  ClaimStatus,
  Community,
  CommunityType,
  DropOffPoint,
  ItemCategory,
  ItemReport,
  ItemStatus,
  ItemType,
  MatchSuggestion,
  MessageThread,
  ModerationCase,
  NotificationItem,
  NotificationPreferences,
  SavedSearch,
  ScreenId,
  User,
  UserRole,
} from '../types/findit';
import {
  detectUnsafeMessagePattern,
  findCandidateMatches,
  isSensitiveCategory,
} from '../utils/matching';

const STORAGE_KEY = 'findit_portal_state_v1';

interface PersistedState {
  communities: Community[];
  dropOffPoints: DropOffPoint[];
  users: User[];
  currentUserId: string | null;
  items: ItemReport[];
  claims: Claim[];
  threads: MessageThread[];
  messages: ChatMessage[];
  notifications: NotificationItem[];
  moderationCases: ModerationCase[];
  auditLogs: AuditLogEntry[];
  savedSearches: SavedSearch[];
  dismissedMatchKeys: string[];
}

export interface CreateItemPayload {
  type: ItemType;
  title: string;
  category: ItemCategory;
  publicDescription: string;
  privateIdentifyingDetail?: string;
  verificationQuestion?: string;
  dateOccurred: string;
  locationZone: string;
  storageMethod?: 'with_finder' | 'drop_off';
  dropOffPointId?: string;
  photos: string[];
  estimatedValue?: string;
}

interface FindItContextValue {
  screen: ScreenId;
  setScreen: (screen: ScreenId) => void;
  selectedItemId: string | null;
  openItemDetail: (itemId: string) => void;
  selectedThreadId: string | null;
  openMessageThread: (threadId: string) => void;

  // Multi-tenant & Auth
  communities: Community[];
  activeCommunity: Community;
  switchCommunity: (communityId: string) => void;
  users: User[];
  currentUser: User | null;
  switchPersona: (userId: string) => void;
  logout: () => void;
  registerVisitor: (payload: {
    fullName: string;
    email: string;
    password: string;
    communityId: string;
    consentAccepted: boolean;
  }) => { ok: boolean; error?: string; pendingVerificationEmail?: string };
  completeEmailVerification: (email: string) => void;
  loginVisitor: (email: string, password?: string) => { ok: boolean; error?: string };

  // Community-scoped collections
  communityItems: ItemReport[];
  communityDropOffPoints: DropOffPoint[];
  communityClaims: Claim[];
  communityThreads: MessageThread[];
  communityNotifications: NotificationItem[];
  communityModerationCases: ModerationCase[];
  communityAuditLogs: AuditLogEntry[];
  communitySavedSearches: SavedSearch[];
  allMatchesForUser: MatchSuggestion[];
  unreadNotificationCount: number;
  unreadMessageCount: number;
  allMessages: ChatMessage[];
  allDropOffPoints: DropOffPoint[];

  // Core workflows
  createItemReport: (payload: CreateItemPayload) => {
    ok: boolean;
    error?: string;
    item?: ItemReport;
    matches: MatchSuggestion[];
  };
  updateItemStatus: (itemId: string, status: ItemStatus, note?: string) => void;
  deleteItemReport: (itemId: string) => { ok: boolean; error?: string };
  renewItemReport: (itemId: string) => void;
  dismissMatch: (lostId: string, foundId: string) => void;
  addSavedSearch: (query: string, typeFilter: 'all' | ItemType, categoryFilter: 'all' | ItemCategory) => void;
  removeSavedSearch: (id: string) => void;

  // Claims & Handover
  submitClaim: (payload: {
    itemId: string;
    answerToQuestion: string;
    uniqueIdentifierDesc: string;
    proofFileName?: string;
  }) => { ok: boolean; error?: string; claim?: Claim; threadId?: string };
  decideClaim: (
    claimId: string,
    decision: 'approve' | 'reject' | 'escalate' | 'request_more',
    reason?: string
  ) => { ok: boolean; error?: string };
  cancelClaim: (claimId: string) => void;
  scheduleHandover: (claimId: string, place: string, dateTime: string) => void;
  confirmHandover: (claimId: string) => void;
  disputeHandover: (itemId: string, reason: string) => void;

  // Messaging
  sendMessage: (threadId: string, text: string) => { ok: boolean; error?: string; warning?: string };
  reportMessage: (messageId: string, reason: string) => void;
  toggleBlockUser: (targetUserId: string) => void;

  // Trust & Flagging
  flagObject: (
    targetType: 'item' | 'claim' | 'user',
    targetId: string,
    targetTitle: string,
    reason: string
  ) => { ok: boolean; error?: string };

  // Notifications & Profile
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  updateProfile: (displayName: string, titleOrUnit: string) => { ok: boolean; error?: string };
  updateNotificationPrefs: (prefs: NotificationPreferences) => void;
  addSecondaryCommunityEmail: (email: string) => { ok: boolean; error?: string };
  requestAccountDeletion: () => { ok: boolean; message: string };

  // Admin & Super Admin
  confirmDropOffCustody: (itemId: string) => void;
  verifyIdAtDeskAndReturn: (itemId: string, reason: string) => void;
  adminHideOrRemoveItem: (itemId: string, action: 'hide' | 'remove' | 'reopen', reason: string) => void;
  adminResolveModerationCase: (caseId: string, action: 'actioned' | 'dismissed', note: string) => void;
  adminToggleUserSuspension: (userId: string, reason: string) => void;
  adminApproveUser: (userId: string) => void;
  adminChangeUserRole: (userId: string, role: UserRole) => void;
  adminSaveDropOffPoint: (point: Omit<DropOffPoint, 'id' | 'communityId'> & { id?: string }) => void;
  adminToggleDropOffActive: (pointId: string) => void;
  adminUpdateCommunitySettings: (settings: Community['settings'], reason: string) => void;
  superAdminCreateCommunity: (payload: {
    name: string;
    shortName: string;
    type: CommunityType;
    allowedDomains: string[];
    zones: string[];
  }) => { ok: boolean; error?: string };

  toast: string | null;
  showToast: (msg: string) => void;
}

const FindItContext = createContext<FindItContextValue | null>(null);

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      return {
        ...parsed,
        // Always start unauthenticated on fresh project open so the Login Page is the first page
        currentUserId: null,
      };
    }
  } catch {
    // Ignore parse error and reset to seed data
  }
  return {
    communities: INITIAL_COMMUNITIES,
    dropOffPoints: INITIAL_DROPOFF_POINTS,
    users: INITIAL_USERS,
    currentUserId: null,
    items: INITIAL_ITEMS,
    claims: INITIAL_CLAIMS,
    threads: INITIAL_THREADS,
    messages: INITIAL_MESSAGES,
    notifications: INITIAL_NOTIFICATIONS,
    moderationCases: INITIAL_MODERATION_CASES,
    auditLogs: INITIAL_AUDIT_LOGS,
    savedSearches: INITIAL_SAVED_SEARCHES,
    dismissedMatchKeys: [],
  };
}

export const FindItProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [screen, setScreenState] = useState<ScreenId>('login');
  const [selectedItemId, setSelectedItemId] = useState<string | null>('item-101');
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>('thread-1');
  const [toast, setToast] = useState<string | null>(null);

  const setScreen = (nextScreen: ScreenId) => {
    setScreenState(nextScreen);
    if (typeof window !== 'undefined') {
      const targetHash = `#/${nextScreen}`;
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, '', targetHash);
      }
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.location.hash || window.location.hash === '#/' || window.location.hash === '#') {
      window.history.replaceState(null, '', '#/login');
    }
    const handleHashChange = () => {
      const hashScreen = window.location.hash.replace(/^#\/?/, '') as ScreenId;
      const validScreens: ScreenId[] = [
        'landing',
        'login',
        'user-panel',
        'feed',
        'map',
        'report',
        'detail',
        'messages',
        'my-items',
        'notifications',
        'profile',
        'admin',
      ];
      if (validScreens.includes(hashScreen)) {
        setScreenState(hashScreen);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  const currentUser = useMemo(
    () => state.users.find((u) => u.id === state.currentUserId) ?? null,
    [state.users, state.currentUserId]
  );

  const activeCommunity = useMemo(() => {
    const targetId = currentUser?.activeCommunityId || state.communities[0]?.id;
    return state.communities.find((c) => c.id === targetId) || state.communities[0];
  }, [state.communities, currentUser]);

  const appendAudit = (
    draft: PersistedState,
    entry: Omit<AuditLogEntry, 'id' | 'timestamp'>
  ): AuditLogEntry[] => {
    const newLog: AuditLogEntry = {
      ...entry,
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
    };
    return [newLog, ...draft.auditLogs];
  };

  const openItemDetail = (itemId: string) => {
    setSelectedItemId(itemId);
    setScreen('detail');
  };

  const openMessageThread = (threadId: string) => {
    setSelectedThreadId(threadId);
    setState((prev) => ({
      ...prev,
      threads: prev.threads.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t)),
    }));
    setScreen('messages');
  };

  const switchCommunity = (communityId: string) => {
    if (!currentUser) return;
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === currentUser.id ? { ...u, activeCommunityId: communityId } : u
      ),
    }));
    const comm = state.communities.find((c) => c.id === communityId);
    showToast(`Switched workspace to ${comm?.shortName ?? 'Community'}`);
  };

  const switchPersona = (userId: string) => {
    const target = state.users.find((u) => u.id === userId);
    if (!target) return;
    if (target.status === 'suspended') {
      showToast('This account is currently suspended by an administrator.');
      return;
    }
    setState((prev) => ({ ...prev, currentUserId: userId }));
    if (screen === 'landing' || screen === 'login') {
      setScreen(target.role === 'admin' || target.role === 'super_admin' ? 'admin' : 'user-panel');
    }
    if (target.role === 'member' && screen === 'admin') {
      setScreen('user-panel');
    }
    showToast(`Signed in as ${target.displayName} (${target.role.replace('_', ' ')})`);
  };

  const logout = () => {
    setState((prev) => ({ ...prev, currentUserId: null }));
    setScreen('login');
    showToast('Signed out securely. Session invalidated.');
  };

  const registerVisitor: FindItContextValue['registerVisitor'] = ({
    fullName,
    email,
    communityId,
  }) => {
    const comm = state.communities.find((c) => c.id === communityId) || state.communities[0];
    const cleanName = fullName.trim() || 'Community Member';
    const fallbackDomain = comm.allowedDomains[0] || 'community.org';
    const normalizedEmail =
      email.trim().toLowerCase() || `member-${Date.now()}@${fallbackDomain}`;

    const initials = cleanName
      .split(/\s+/)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('')
      .slice(0, 2);

    const newUser: User = {
      id: `user-${Date.now()}`,
      displayName: cleanName,
      email: normalizedEmail,
      secondaryCommunityEmails: [],
      role: 'member',
      communityIds: [comm.id],
      activeCommunityId: communityId,
      status: 'pending',
      trustScore: 80,
      initials: initials || 'FM',
      titleOrUnit: `${comm.shortName} Member`,
      notificationPrefs: {
        inAppMatches: true,
        inAppClaims: true,
        inAppMessages: true,
        emailMatches: true,
        emailClaims: true,
        emailMessages: true,
        dailyDigest: false,
      },
      blockedUserIds: [],
      consentVersion: 'v1.2',
      consentTimestamp: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      users: [...prev.users, newUser],
      auditLogs: appendAudit(prev, {
        communityId,
        actorName: newUser.displayName,
        actorRole: 'member',
        action: 'CONSENT_RECORDED',
        targetEntity: 'User',
        targetId: newUser.id,
        details: `Pending registration created with consent v1.2.`,
      }),
    }));

    return { ok: true, pendingVerificationEmail: normalizedEmail };
  };

  const completeEmailVerification = (email: string) => {
    const normalized = email.trim().toLowerCase();
    const user = state.users.find((u) => u.email.toLowerCase() === normalized);
    if (!user) return;
    setState((prev) => ({
      ...prev,
      currentUserId: user.id,
      users: prev.users.map((u) => (u.id === user.id ? { ...u, status: 'active' } : u)),
      auditLogs: appendAudit(prev, {
        communityId: user.activeCommunityId,
        actorName: user.displayName,
        actorRole: 'member',
        action: 'EMAIL_VERIFIED',
        targetEntity: 'User',
        targetId: user.id,
        details: 'Single-use verification link confirmed; membership activated.',
      }),
    }));
    setScreen('user-panel');
    showToast(`Welcome to FindIt, ${user.displayName}! Your community account is active.`);
  };

  const loginVisitor: FindItContextValue['loginVisitor'] = (email, password) => {
    const normalized = email.trim().toLowerCase();
    if (!normalized) {
      return { ok: false, error: 'Please enter your email address.' };
    }
    if (password !== undefined && password.trim().length === 0) {
      return { ok: false, error: 'Please enter your password.' };
    }
    const user = state.users.find((u) => u.email.toLowerCase() === normalized);
    if (!user) {
      return { ok: false, error: 'No account found with that email address.' };
    }
    if (user.status === 'suspended') {
      return { ok: false, error: 'This account is suspended. Contact an administrator.' };
    }
    if (user.status === 'pending') {
      return { ok: false, error: 'Account pending email verification.' };
    }
    setState((prev) => ({ ...prev, currentUserId: user.id }));
    setScreen(user.role === 'admin' || user.role === 'super_admin' ? 'admin' : 'user-panel');
    showToast(`Signed in as ${user.displayName}`);
    return { ok: true };
  };

  // Multi-tenant isolation filter: EVERY tenant read scopes strictly by activeCommunity.id
  const communityItems = useMemo(
    () => state.items.filter((i) => i.communityId === activeCommunity.id),
    [state.items, activeCommunity.id]
  );

  const communityDropOffPoints = useMemo(
    () => state.dropOffPoints.filter((d) => d.communityId === activeCommunity.id),
    [state.dropOffPoints, activeCommunity.id]
  );

  const communityClaims = useMemo(
    () => state.claims.filter((c) => c.communityId === activeCommunity.id),
    [state.claims, activeCommunity.id]
  );

  const communityThreads = useMemo(() => {
    if (!currentUser) return [];
    return state.threads.filter((t) => {
      if (t.communityId !== activeCommunity.id) return false;
      if (currentUser.role === 'admin' || currentUser.role === 'super_admin') {
        return t.finderId === currentUser.id || t.claimantId === currentUser.id || t.adminEscalated;
      }
      return t.finderId === currentUser.id || t.claimantId === currentUser.id;
    });
  }, [state.threads, activeCommunity.id, currentUser]);

  const communityNotifications = useMemo(() => {
    if (!currentUser) return [];
    return state.notifications.filter(
      (n) => n.communityId === activeCommunity.id && (n.userId === currentUser.id || currentUser.role !== 'member')
    );
  }, [state.notifications, activeCommunity.id, currentUser]);

  const communityModerationCases = useMemo(
    () => state.moderationCases.filter((m) => m.communityId === activeCommunity.id),
    [state.moderationCases, activeCommunity.id]
  );

  const communityAuditLogs = useMemo(
    () => state.auditLogs.filter((a) => a.communityId === activeCommunity.id),
    [state.auditLogs, activeCommunity.id]
  );

  const communitySavedSearches = useMemo(
    () => state.savedSearches.filter((s) => s.communityId === activeCommunity.id),
    [state.savedSearches, activeCommunity.id]
  );

  const allMatchesForUser = useMemo(() => {
    if (!currentUser) return [];
    const myLost = communityItems.filter(
      (i) =>
        i.type === 'lost' &&
        i.reporterId === currentUser.id &&
        !['Returned', 'Closed', 'Removed', 'Expired'].includes(i.status)
    );
    const seenPairs = new Set<string>();
    const results: MatchSuggestion[] = [];
    for (const lost of myLost) {
      const candidates = findCandidateMatches(lost, communityItems, state.dismissedMatchKeys);
      for (const c of candidates) {
        const key = `${c.lostItem.id}::${c.foundItem.id}`;
        if (!seenPairs.has(key)) {
          seenPairs.add(key);
          results.push(c);
        }
      }
    }
    return results.sort((a, b) => b.score - a.score);
  }, [communityItems, currentUser, state.dismissedMatchKeys]);

  const unreadNotificationCount = useMemo(
    () => communityNotifications.filter((n) => !n.read).length,
    [communityNotifications]
  );

  const unreadMessageCount = useMemo(
    () => communityThreads.reduce((acc, t) => acc + t.unreadCount, 0),
    [communityThreads]
  );

  const createItemReport: FindItContextValue['createItemReport'] = (payload) => {
    if (!currentUser) return { ok: false, error: 'Authentication required.', matches: [] };

    const nowIso = new Date().toISOString();
    const resolvedZone = payload.locationZone || activeCommunity.zones[0] || 'Main Campus';
    const resolvedTitle = payload.title.trim() || `Untitled ${payload.type === 'lost' ? 'Lost' : 'Found'} Item`;
    const resolvedDescription = payload.publicDescription.trim() || 'No description provided.';
    const resolvedDate = payload.dateOccurred || nowIso;

    const expiryDate = new Date(
      Date.now() + activeCommunity.settings.expiryDays * 24 * 60 * 60 * 1000
    ).toISOString();
    const zoneCoords: Record<string, { xPct: number; yPct: number }> = {
      'Science Library': { xPct: 26, yPct: 24 },
      'Student Union': { xPct: 44, yPct: 62 },
      'Engineering Quad': { xPct: 62, yPct: 38 },
      'Athletic Center': { xPct: 80, yPct: 68 },
      'North Dining Commons': { xPct: 54, yPct: 20 },
    };
    const baseCoord = zoneCoords[resolvedZone] || {
      xPct: 35 + Math.floor(Math.random() * 30),
      yPct: 30 + Math.floor(Math.random() * 40),
    };

    const sensitive = isSensitiveCategory(payload.category);
    const initialStatus: ItemStatus =
      payload.type === 'lost'
        ? 'Reported'
        : payload.storageMethod === 'drop_off'
        ? 'At Drop-off Point'
        : 'Posted';

    const defaultFallbackPhoto =
      payload.category.includes('Laptop')
        ? ASSET_IMAGES.macbook
        : payload.category.includes('Bottle')
        ? ASSET_IMAGES.bottle
        : payload.category.includes('Key')
        ? ASSET_IMAGES.keys
        : payload.category.includes('Wallet')
        ? ASSET_IMAGES.wallet
        : ASSET_IMAGES.headphones;

    const newItem: ItemReport = {
      id: `item-${Date.now()}`,
      code: `FI-${Math.floor(10000 + Math.random() * 89999)}`,
      communityId: activeCommunity.id,
      type: payload.type,
      title: resolvedTitle,
      category: payload.category,
      isSensitive: sensitive,
      publicDescription: resolvedDescription,
      privateIdentifyingDetail: payload.privateIdentifyingDetail?.trim(),
      verificationQuestion:
        payload.verificationQuestion?.trim() ||
        'Describe a unique hidden mark, accessory, or identifying detail.',
      dateOccurred: resolvedDate,
      locationZone: resolvedZone,
      approxDistanceKm: Number((0.2 + Math.random() * 2.2).toFixed(1)),
      fuzzedCoords: {
        xPct: Math.min(88, Math.max(12, baseCoord.xPct + (Math.random() * 4 - 2))),
        yPct: Math.min(84, Math.max(16, baseCoord.yPct + (Math.random() * 4 - 2))),
      },
      storageMethod: payload.storageMethod,
      dropOffPointId: payload.dropOffPointId,
      photos: payload.photos.length > 0 ? payload.photos : [defaultFallbackPhoto],
      exifStripped: true,
      reporterId: currentUser.id,
      reporterDisplayName: currentUser.displayName,
      status: initialStatus,
      adminVerified: false,
      flagCount: 0,
      flaggedBy: [],
      estimatedValue: payload.estimatedValue,
      statusHistory: [
        {
          status: initialStatus,
          timestamp: nowIso,
          actorName: currentUser.displayName,
          note: `${payload.type === 'lost' ? 'Lost' : 'Found'} report submitted (EXIF metadata stripped).`,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
      expiresAt: expiryDate,
    };

    const matches = findCandidateMatches(newItem, state.items, state.dismissedMatchKeys);
    const newNotifs: NotificationItem[] = matches.slice(0, 2).map((m, idx) => ({
      id: `notif-${Date.now()}-${idx}`,
      communityId: activeCommunity.id,
      userId: m.lostItem.reporterId,
      category: 'matches',
      title: `${m.score}% Match Detected: ${m.foundItem.title}`,
      body: `Potential match found in ${m.foundItem.locationZone}. Review details to submit an ownership claim.`,
      itemId: m.foundItem.id,
      read: false,
      createdAt: nowIso,
    }));

    setState((prev) => ({
      ...prev,
      items: [newItem, ...prev.items],
      notifications: [...newNotifs, ...prev.notifications],
    }));

    showToast(
      `Posted ${newItem.code} — EXIF stripped & checking ${activeCommunity.shortName} for matches.`
    );
    return { ok: true, item: newItem, matches };
  };

  const updateItemStatus = (itemId: string, status: ItemStatus, note?: string) => {
    if (!currentUser) return;
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              status,
              updatedAt: nowIso,
              statusHistory: [
                ...item.statusHistory,
                {
                  status,
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: note || `Status updated to ${status}.`,
                },
              ],
            }
          : item
      ),
    }));
    showToast(`Item status updated to ${status}`);
  };

  const deleteItemReport: FindItContextValue['deleteItemReport'] = (itemId) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return { ok: false, error: 'Item not found.' };
    if (item.reporterId !== currentUser.id && currentUser.role === 'member') {
      return { ok: false, error: '403: Only the item owner or admin can remove this post.' };
    }
    const activeClaim = state.claims.find(
      (c) => c.itemId === itemId && ['Requested', 'Verified', 'Escalated'].includes(c.status)
    );
    if (activeClaim) {
      return {
        ok: false,
        error: 'Cannot delete a post while an ownership claim is active. Escalate or close via Admin.',
      };
    }
    setState((prev) => ({
      ...prev,
      items: prev.items.filter((i) => i.id !== itemId),
    }));
    showToast('Report removed from community feed.');
    return { ok: true };
  };

  const renewItemReport = (itemId: string) => {
    const newExpiry = new Date(
      Date.now() + activeCommunity.settings.expiryDays * 24 * 60 * 60 * 1000
    ).toISOString();
    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.id === itemId ? { ...i, expiresAt: newExpiry, updatedAt: new Date().toISOString() } : i
      ),
    }));
    showToast('Report renewed for another community cycle.');
  };

  const dismissMatch = (lostId: string, foundId: string) => {
    setState((prev) => ({
      ...prev,
      dismissedMatchKeys: [...prev.dismissedMatchKeys, `${lostId}::${foundId}`],
    }));
    showToast('Match suggestion dismissed.');
  };

  const addSavedSearch = (
    query: string,
    typeFilter: 'all' | ItemType,
    categoryFilter: 'all' | ItemCategory
  ) => {
    const newSaved: SavedSearch = {
      id: `saved-${Date.now()}`,
      communityId: activeCommunity.id,
      query: query.trim() || 'All matching items',
      typeFilter,
      categoryFilter,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      savedSearches: [newSaved, ...prev.savedSearches],
    }));
    showToast('Search alert saved! You will be notified on new matches.');
  };

  const removeSavedSearch = (id: string) => {
    setState((prev) => ({
      ...prev,
      savedSearches: prev.savedSearches.filter((s) => s.id !== id),
    }));
  };

  const submitClaim: FindItContextValue['submitClaim'] = ({
    itemId,
    answerToQuestion,
    uniqueIdentifierDesc,
    proofFileName,
  }) => {
    if (!currentUser) return { ok: false, error: 'Please sign in to claim an item.' };
    const item = state.items.find((i) => i.id === itemId && i.communityId === activeCommunity.id);
    if (!item) return { ok: false, error: 'Item not found in your community.' };
    if (item.reporterId === currentUser.id) {
      return { ok: false, error: 'You cannot claim your own post.' };
    }
    const existingActive = state.claims.find(
      (c) =>
        c.itemId === itemId &&
        c.claimantId === currentUser.id &&
        ['Requested', 'Verified', 'Escalated', 'On Hold'].includes(c.status)
    );
    if (existingActive) {
      return { ok: false, error: 'You already have an active claim on this item.' };
    }

    const nowIso = new Date().toISOString();
    const needsAutoAdmin = item.isSensitive || activeCommunity.type === 'public';
    const claimStatus = needsAutoAdmin ? 'Escalated' : 'Requested';

    const newClaim: Claim = {
      id: `claim-${Date.now()}`,
      communityId: activeCommunity.id,
      itemId,
      claimantId: currentUser.id,
      claimantDisplayName: currentUser.displayName,
      answerToQuestion: answerToQuestion.trim() || 'No verification answer provided.',
      uniqueIdentifierDesc: uniqueIdentifierDesc.trim() || 'No additional identifiers provided.',
      proofFileName,
      status: claimStatus,
      resubmitCount: 0,
      finderConfirmedHandover: false,
      ownerConfirmedHandover: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const newThread: MessageThread = {
      id: `thread-${Date.now()}`,
      communityId: activeCommunity.id,
      itemId,
      claimId: newClaim.id,
      finderId: item.reporterId,
      finderDisplayName: item.reporterDisplayName,
      claimantId: currentUser.id,
      claimantDisplayName: currentUser.displayName,
      adminEscalated: needsAutoAdmin,
      closed: false,
      unreadCount: 1,
      updatedAt: nowIso,
    };

    const welcomeMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      threadId: newThread.id,
      senderId: currentUser.id,
      senderDisplayName: currentUser.displayName,
      text: `Claim submitted for ${item.title}. Looking forward to verifying ownership safely.`,
      createdAt: nowIso,
    };

    const newNotif: NotificationItem = {
      id: `notif-${Date.now()}`,
      communityId: activeCommunity.id,
      userId: item.reporterId,
      category: 'claims',
      title: `New Ownership Claim on ${item.code}`,
      body: `${currentUser.displayName} submitted verification answers for ${item.title}.`,
      itemId: item.id,
      read: false,
      createdAt: nowIso,
    };

    const modCase: ModerationCase[] = needsAutoAdmin
      ? [
          {
            id: `mod-${Date.now()}`,
            communityId: activeCommunity.id,
            targetType: 'claim',
            targetId: newClaim.id,
            targetTitle: `${item.title} (${item.code})`,
            reporterDisplayName: 'Sensitive / Public Trust Policy',
            reason: 'Admin approval mandatory before handover.',
            status: 'In Review',
            createdAt: nowIso,
          },
        ]
      : [];

    setState((prev) => ({
      ...prev,
      claims: [newClaim, ...prev.claims],
      threads: [newThread, ...prev.threads],
      messages: [...prev.messages, welcomeMsg],
      notifications: [newNotif, ...prev.notifications],
      moderationCases: [...modCase, ...prev.moderationCases],
      items: prev.items.map((i) =>
        i.id === itemId
          ? {
              ...i,
              status: 'Claim Requested',
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: 'Claim Requested',
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: needsAutoAdmin
                    ? 'Claim submitted & queued for mandatory Admin verification.'
                    : 'Ownership claim submitted for finder review.',
                },
              ],
            }
          : i
      ),
    }));

    showToast(
      needsAutoAdmin
        ? 'Claim submitted & routed to Admin verification per sensitive item policy.'
        : 'Claim submitted! A masked chat thread has been opened.'
    );
    return { ok: true, claim: newClaim, threadId: newThread.id };
  };

  const decideClaim: FindItContextValue['decideClaim'] = (claimId, decision, reason) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    const claim = state.claims.find((c) => c.id === claimId);
    if (!claim) return { ok: false, error: 'Claim not found.' };
    const item = state.items.find((i) => i.id === claim.itemId);
    if (!item) return { ok: false, error: 'Item not found.' };

    const isAdmin = currentUser.role === 'admin' || currentUser.role === 'super_admin';
    if (decision === 'approve' && (item.isSensitive || activeCommunity.type === 'public') && !isAdmin) {
      return {
        ok: false,
        error:
          'Sensitive items and public-community items require Admin approval or drop-off verification before reaching Claim Verified.',
      };
    }

    const nowIso = new Date().toISOString();
    setState((prev) => {
      let nextClaims = prev.claims.map((c) => {
        if (c.id === claimId) {
          const nextStatus: ClaimStatus =
            decision === 'approve'
              ? 'Verified'
              : decision === 'reject'
              ? 'Rejected'
              : decision === 'escalate'
              ? 'Escalated'
              : 'Requested';
          return { ...c, status: nextStatus, decisionReason: reason, updatedAt: nowIso };
        }
        // Atomic update: approving one claim puts competing claims on the same item On Hold (FR-CLAIM-06)
        if (decision === 'approve' && c.itemId === claim.itemId && c.status === 'Requested') {
          return { ...c, status: 'On Hold' as ClaimStatus, updatedAt: nowIso };
        }
        return c;
      });

      const nextItemStatus: ItemStatus =
        decision === 'approve'
          ? 'Claim Verified'
          : decision === 'reject'
          ? item.storageMethod === 'drop_off'
            ? 'At Drop-off Point'
            : 'Posted'
          : 'Claim Requested';

      const nextModCases =
        decision === 'escalate'
          ? [
              {
                id: `mod-${Date.now()}`,
                communityId: activeCommunity.id,
                targetType: 'claim' as const,
                targetId: claimId,
                targetTitle: `${item.title} (${item.code})`,
                reporterDisplayName: currentUser.displayName,
                reason: reason || 'Escalated for Admin ownership review.',
                status: 'In Review' as const,
                createdAt: nowIso,
              },
              ...prev.moderationCases,
            ]
          : prev.moderationCases;

      const notifTitle =
        decision === 'approve'
          ? `Claim Verified for ${item.code}`
          : decision === 'reject'
          ? `Claim Update on ${item.code}`
          : decision === 'escalate'
          ? `Claim Escalated to Admin on ${item.code}`
          : `More Proof Requested on ${item.code}`;

      const notif: NotificationItem = {
        id: `notif-${Date.now()}`,
        communityId: activeCommunity.id,
        userId: claim.claimantId,
        category: 'claims',
        title: notifTitle,
        body: reason || `Decision recorded by ${currentUser.displayName}.`,
        itemId: item.id,
        read: false,
        createdAt: nowIso,
      };

      const nextAudit = isAdmin
        ? appendAudit(prev, {
            communityId: activeCommunity.id,
            actorName: currentUser.displayName,
            actorRole: currentUser.role,
            action: `CLAIM_${decision.toUpperCase()}`,
            targetEntity: 'Claim',
            targetId: claimId,
            reason: reason || 'Reviewed proofs and verification answers.',
            details: `Admin decision on ${item.code}`,
          })
        : prev.auditLogs;

      return {
        ...prev,
        claims: nextClaims,
        moderationCases: nextModCases,
        notifications: [notif, ...prev.notifications],
        auditLogs: nextAudit,
        threads: prev.threads.map((t) =>
          t.claimId === claimId && decision === 'escalate' ? { ...t, adminEscalated: true } : t
        ),
        items: prev.items.map((i) =>
          i.id === item.id
            ? {
                ...i,
                status: nextItemStatus,
                updatedAt: nowIso,
                statusHistory: [
                  ...i.statusHistory,
                  {
                    status: nextItemStatus,
                    timestamp: nowIso,
                    actorName: currentUser.displayName,
                    note:
                      decision === 'approve'
                        ? 'Claim verified; ready to schedule handover.'
                        : decision === 'reject'
                        ? `Claim rejected: ${reason || 'Proof insufficient.'}`
                        : decision === 'escalate'
                        ? 'Claim escalated to Institution Admin.'
                        : `Additional proof requested: ${reason || 'Please clarify.'}`,
                  },
                ],
              }
            : i
        ),
      };
    });

    showToast(
      decision === 'approve'
        ? 'Claim verified! Masked chat is ready for handover scheduling.'
        : decision === 'escalate'
        ? 'Claim escalated to Institution Admin.'
        : 'Claim decision saved and claimant notified.'
    );
    return { ok: true };
  };

  const cancelClaim = (claimId: string) => {
    if (!currentUser) return;
    const claim = state.claims.find((c) => c.id === claimId);
    if (!claim) return;
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      claims: prev.claims.map((c) =>
        c.id === claimId ? { ...c, status: 'Cancelled', updatedAt: nowIso } : c
      ),
      items: prev.items.map((i) =>
        i.id === claim.itemId
          ? {
              ...i,
              status: i.storageMethod === 'drop_off' ? 'At Drop-off Point' : 'Posted',
              updatedAt: nowIso,
            }
          : i
      ),
    }));
    showToast('Claim cancelled. Item returned to available status.');
  };

  const scheduleHandover = (claimId: string, place: string, dateTime: string) => {
    if (!currentUser) return;
    const claim = state.claims.find((c) => c.id === claimId);
    if (!claim) return;
    const nowIso = new Date().toISOString();

    setState((prev) => ({
      ...prev,
      claims: prev.claims.map((c) =>
        c.id === claimId
          ? {
              ...c,
              scheduledHandover: { place, dateTime, proposedBy: currentUser.displayName },
              updatedAt: nowIso,
            }
          : c
      ),
      items: prev.items.map((i) =>
        i.id === claim.itemId
          ? {
              ...i,
              status: 'Handover Scheduled',
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: 'Handover Scheduled',
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: `Handover proposed at ${place} (${dateTime}).`,
                },
              ],
            }
          : i
      ),
    }));
    showToast(`Handover scheduled at ${place}.`);
  };

  const confirmHandover = (claimId: string) => {
    if (!currentUser) return;
    const claim = state.claims.find((c) => c.id === claimId);
    if (!claim) return;
    const item = state.items.find((i) => i.id === claim.itemId);
    if (!item) return;

    const isFinder = item.reporterId === currentUser.id;
    const isAdmin = currentUser.role === 'admin' || currentUser.role === 'super_admin';
    const nextFinder = claim.finderConfirmedHandover || isFinder || isAdmin;
    const nextOwner = claim.ownerConfirmedHandover || !isFinder || isAdmin;
    const bothConfirmed = nextFinder && nextOwner;
    const nextStatus: ItemStatus = bothConfirmed ? 'Returned' : 'Awaiting Confirmation';
    const nowIso = new Date().toISOString();

    setState((prev) => ({
      ...prev,
      claims: prev.claims.map((c) =>
        c.id === claimId
          ? {
              ...c,
              finderConfirmedHandover: nextFinder,
              ownerConfirmedHandover: nextOwner,
              status: bothConfirmed ? 'Completed' : c.status,
              updatedAt: nowIso,
            }
          : c
      ),
      items: prev.items.map((i) =>
        i.id === item.id
          ? {
              ...i,
              status: nextStatus,
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: nextStatus,
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: bothConfirmed
                    ? 'Verified Return complete — both parties confirmed handover.'
                    : 'One party confirmed handover; awaiting confirmation from the other party.',
                },
              ],
            }
          : i
      ),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: bothConfirmed ? 'ITEM_RETURNED' : 'HANDOVER_PARTIAL_CONFIRM',
        targetEntity: 'FoundReport',
        targetId: item.code,
        details: bothConfirmed
          ? 'Both parties/admin confirmed handover.'
          : 'Single-party handover confirmation recorded.',
      }),
    }));

    showToast(
      bothConfirmed
        ? 'Verified Return recorded! 7-day dispute window active.'
        : 'Handover confirmed by you — awaiting confirmation from the other party.'
    );
  };

  const disputeHandover = (itemId: string, reason: string) => {
    if (!currentUser) return;
    const cleanReason = reason.trim() || 'Handover disputed';
    const nowIso = new Date().toISOString();
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return;

    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.id === itemId
          ? {
              ...i,
              status: 'Under Review',
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: 'Under Review',
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: `Handover disputed: ${cleanReason}`,
                },
              ],
            }
          : i
      ),
      moderationCases: [
        {
          id: `mod-${Date.now()}`,
          communityId: activeCommunity.id,
          targetType: 'item',
          targetId: itemId,
          targetTitle: `${item.title} (${item.code})`,
          reporterDisplayName: currentUser.displayName,
          reason: `Disputed Handover: ${cleanReason}`,
          status: 'Open',
          createdAt: nowIso,
        },
        ...prev.moderationCases,
      ],
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: 'DISPUTE_OPENED',
        targetEntity: 'FoundReport',
        targetId: item.code,
        reason: cleanReason,
        details: 'Item reopened to Under Review and escalated to Admin Queue.',
      }),
    }));
    showToast('Dispute logged. Item moved to Under Review and added to Admin Queue.');
  };

  const sendMessage: FindItContextValue['sendMessage'] = (threadId, text) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    const thread = state.threads.find((t) => t.id === threadId);
    if (!thread || thread.closed) {
      return { ok: false, error: 'This conversation thread is closed.' };
    }
    const otherId = thread.finderId === currentUser.id ? thread.claimantId : thread.finderId;
    const otherUser = state.users.find((u) => u.id === otherId);
    if (
      currentUser.blockedUserIds.includes(otherId) ||
      otherUser?.blockedUserIds.includes(currentUser.id)
    ) {
      return { ok: false, error: 'Messaging is disabled because one party blocked the other.' };
    }

    const msgText = text.trim() || ' ';
    const flaggedPattern = detectUnsafeMessagePattern(msgText);
    const nowIso = new Date().toISOString();
    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      threadId,
      senderId: currentUser.id,
      senderDisplayName: currentUser.displayName,
      text: msgText,
      flaggedPattern,
      createdAt: nowIso,
    };

    setState((prev) => ({
      ...prev,
      messages: [...prev.messages, newMsg],
      threads: prev.threads.map((t) => (t.id === threadId ? { ...t, updatedAt: nowIso } : t)),
    }));

    return {
      ok: true,
      warning:
        flaggedPattern === 'phone'
          ? 'Safety warning: phone numbers detected. Keep handovers inside FindIt masked chat.'
          : flaggedPattern === 'link'
          ? 'Safety warning: external link detected. Avoid clicking unverified URLs.'
          : undefined,
    };
  };

  const reportMessage = (messageId: string, reason: string) => {
    if (!currentUser) return;
    const msg = state.messages.find((m) => m.id === messageId);
    if (!msg) return;
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => (m.id === messageId ? { ...m, reported: true } : m)),
      moderationCases: [
        {
          id: `mod-${Date.now()}`,
          communityId: activeCommunity.id,
          targetType: 'message',
          targetId: messageId,
          targetTitle: `Message from ${msg.senderDisplayName}`,
          reporterDisplayName: currentUser.displayName,
          reason,
          status: 'Open',
          createdAt: nowIso,
        },
        ...prev.moderationCases,
      ],
    }));
    showToast('Message reported to Community Admin for safety review.');
  };

  const toggleBlockUser = (targetUserId: string) => {
    if (!currentUser) return;
    const isBlocked = currentUser.blockedUserIds.includes(targetUserId);
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === currentUser.id
          ? {
              ...u,
              blockedUserIds: isBlocked
                ? u.blockedUserIds.filter((id) => id !== targetUserId)
                : [...u.blockedUserIds, targetUserId],
            }
          : u
      ),
      threads: prev.threads.map((t) =>
        (t.finderId === targetUserId || t.claimantId === targetUserId) && !isBlocked
          ? { ...t, closed: true }
          : t
      ),
    }));
    showToast(isBlocked ? 'User unblocked.' : 'User blocked from messaging you.');
  };

  const flagObject: FindItContextValue['flagObject'] = (
    targetType,
    targetId,
    targetTitle,
    reason
  ) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    if (targetType === 'item') {
      const item = state.items.find((i) => i.id === targetId);
      if (item?.flaggedBy.includes(currentUser.id)) {
        return { ok: false, error: 'You have already flagged this item.' };
      }
    }
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const nextItems =
        targetType === 'item'
          ? prev.items.map((i) => {
              if (i.id !== targetId) return i;
              const nextFlagCount = i.flagCount + 1;
              return {
                ...i,
                flagCount: nextFlagCount,
                flaggedBy: [...i.flaggedBy, currentUser.id],
                status: nextFlagCount >= 3 ? ('Under Review' as ItemStatus) : i.status,
              };
            })
          : prev.items;

      return {
        ...prev,
        items: nextItems,
        moderationCases: [
          {
            id: `mod-${Date.now()}`,
            communityId: activeCommunity.id,
            targetType,
            targetId,
            targetTitle,
            reporterDisplayName: currentUser.displayName,
            reason,
            status: 'Open',
            createdAt: nowIso,
          },
          ...prev.moderationCases,
        ],
      };
    });
    showToast('Flag submitted to Moderation Queue (24h SLA).');
    return { ok: true };
  };

  const markNotificationRead = (id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  };

  const markAllNotificationsRead = () => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.communityId === activeCommunity.id ? { ...n, read: true } : n
      ),
    }));
    showToast('All notifications marked as read.');
  };

  const updateProfile = (displayName: string, titleOrUnit: string) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    const nextName = displayName.trim() || currentUser.displayName;
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === currentUser.id ? { ...u, displayName: nextName, titleOrUnit: titleOrUnit.trim() } : u
      ),
    }));
    showToast('Public profile updated.');
    return { ok: true };
  };

  const updateNotificationPrefs = (prefs: NotificationPreferences) => {
    if (!currentUser) return;
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === currentUser.id ? { ...u, notificationPrefs: prefs } : u
      ),
    }));
    showToast('Notification preferences saved.');
  };

  const addSecondaryCommunityEmail = (email: string) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    const normalized = email.trim().toLowerCase() || `secondary-${Date.now()}@${activeCommunity.allowedDomains[0] || 'community.org'}`;
    const domain = normalized.split('@')[1] || '';
    const matchingComm =
      state.communities.find((c) => c.allowedDomains.some((d) => d.toLowerCase() === domain)) ||
      state.communities.find((c) => !currentUser.communityIds.includes(c.id)) ||
      activeCommunity;
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === currentUser.id
          ? {
              ...u,
              secondaryCommunityEmails: Array.from(
                new Set([...u.secondaryCommunityEmails, normalized])
              ),
              communityIds: Array.from(new Set([...u.communityIds, matchingComm.id])),
            }
          : u
      ),
    }));
    showToast(`Verified secondary community: ${matchingComm.name}`);
    return { ok: true };
  };

  const requestAccountDeletion = () => {
    if (!currentUser) return { ok: false, message: 'Unauthorized.' };
    const hasOpenClaim = state.claims.some(
      (c) =>
        c.claimantId === currentUser.id && ['Requested', 'Verified', 'Escalated'].includes(c.status)
    );
    if (hasOpenClaim) {
      return {
        ok: false,
        message:
          'Account deletion is blocked while you have active or escalated ownership claims. Resolve or cancel open claims first.',
      };
    }
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === currentUser.id ? { ...u, deletionRequestedAt: new Date().toISOString() } : u
      ),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: 'ACCOUNT_DELETION_REQUESTED',
        targetEntity: 'User',
        targetId: currentUser.id,
        details: 'Deletion queued within 30-day retention policy.',
      }),
    }));
    return {
      ok: true,
      message: 'Account deletion queued. Personal data will be anonymised per the 30-day retention policy.',
    };
  };

  // Admin & Custodian actions
  const confirmDropOffCustody = (itemId: string) => {
    if (!currentUser) return;
    const nowIso = new Date().toISOString();
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return;

    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.id === itemId
          ? {
              ...i,
              status: 'At Drop-off Point',
              adminVerified: true,
              custodianName: currentUser.displayName,
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: 'At Drop-off Point',
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: 'Drop-off custodian confirmed physical receipt.',
                },
              ],
            }
          : i
      ),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: 'CUSTODY_CONFIRMED',
        targetEntity: 'FoundReport',
        targetId: item.code,
        details: 'Custodian verified physical drop-off receipt.',
      }),
    }));
    showToast(`Custody confirmed for ${item.code}`);
  };

  const verifyIdAtDeskAndReturn = (itemId: string, reason: string) => {
    if (!currentUser) return;
    const nowIso = new Date().toISOString();
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return;

    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.id === itemId
          ? {
              ...i,
              status: 'Returned',
              adminVerified: true,
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: 'Returned',
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: `Identity matched at desk (${reason || 'Official ID verified; no ID number stored'}).`,
                },
              ],
            }
          : i
      ),
      claims: prev.claims.map((c) =>
        c.itemId === itemId && ['Requested', 'Escalated', 'Verified'].includes(c.status)
          ? { ...c, status: 'Completed', finderConfirmedHandover: true, ownerConfirmedHandover: true, updatedAt: nowIso }
          : c
      ),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: 'DESK_IDENTITY_RETURNED',
        targetEntity: 'FoundReport',
        targetId: item.code,
        reason: reason || 'Identity matched at desk.',
        details: 'Marked Returned by Drop-off Custodian.',
      }),
    }));
    showToast(`Identity matched at desk. ${item.code} marked Returned.`);
  };

  const adminHideOrRemoveItem = (
    itemId: string,
    action: 'hide' | 'remove' | 'reopen',
    reason: string
  ) => {
    if (!currentUser) return;
    const cleanReason = reason.trim() || `Admin ${action}`;
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return;
    const nowIso = new Date().toISOString();
    const nextStatus: ItemStatus =
      action === 'reopen' ? 'Posted' : action === 'hide' ? 'Under Review' : 'Removed';

    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.id === itemId
          ? {
              ...i,
              status: nextStatus,
              hiddenReason: action === 'reopen' ? undefined : cleanReason,
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: nextStatus,
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: `Admin ${action}: ${cleanReason}`,
                },
              ],
            }
          : i
      ),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: `ITEM_${action.toUpperCase()}`,
        targetEntity: 'ItemReport',
        targetId: item.code,
        reason: cleanReason,
        details: `Status changed ${item.status} -> ${nextStatus}`,
      }),
    }));
    showToast(`Item ${item.code} updated (${nextStatus}). Audit record created.`);
  };

  const adminResolveModerationCase = (
    caseId: string,
    action: 'actioned' | 'dismissed',
    note: string
  ) => {
    if (!currentUser) return;
    setState((prev) => ({
      ...prev,
      moderationCases: prev.moderationCases.map((m) =>
        m.id === caseId
          ? { ...m, status: action === 'actioned' ? 'Actioned' : 'Dismissed' }
          : m
      ),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: `MODERATION_${action.toUpperCase()}`,
        targetEntity: 'ModerationCase',
        targetId: caseId,
        reason: note || 'Reviewed by moderation team.',
        details: `Case marked ${action}.`,
      }),
    }));
    showToast(`Moderation case marked ${action}.`);
  };

  const adminToggleUserSuspension = (userId: string, reason: string) => {
    if (!currentUser) return;
    const cleanReason = reason.trim() || 'Admin policy action';
    const target = state.users.find((u) => u.id === userId);
    if (!target) return;
    const nextStatus = target.status === 'suspended' ? 'active' : 'suspended';
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, status: nextStatus } : u)),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: nextStatus === 'suspended' ? 'USER_SUSPENDED' : 'USER_REINSTATED',
        targetEntity: 'User',
        targetId: target.displayName,
        reason: cleanReason,
        details: `Status changed ${target.status} -> ${nextStatus}`,
      }),
    }));
    showToast(`${target.displayName} is now ${nextStatus}.`);
  };

  const adminApproveUser = (userId: string) => {
    if (!currentUser) return;
    const target = state.users.find((u) => u.id === userId);
    if (!target) return;
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, status: 'active' } : u)),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: 'USER_APPROVED',
        targetEntity: 'User',
        targetId: target.displayName,
        details: `Membership approved (${target.status} -> active).`,
      }),
    }));
    showToast(`${target.displayName} approved and activated.`);
  };

  const adminChangeUserRole = (userId: string, role: UserRole) => {
    if (!currentUser || currentUser.role !== 'super_admin') return;
    const target = state.users.find((u) => u.id === userId);
    if (!target || target.role === role) return;
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, role } : u)),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: 'USER_ROLE_UPDATED',
        targetEntity: 'User',
        targetId: target.displayName,
        details: `Role updated ${target.role} -> ${role}.`,
      }),
    }));
    showToast(`Updated ${target.displayName}'s role to ${role.replace('_', ' ')}.`);
  };

  const adminSaveDropOffPoint: FindItContextValue['adminSaveDropOffPoint'] = (point) => {
    if (!currentUser) return;
    setState((prev) => {
      const exists = point.id && prev.dropOffPoints.some((d) => d.id === point.id);
      const nextPoints = exists
        ? prev.dropOffPoints.map((d) =>
            d.id === point.id ? { ...d, ...point } : d
          )
        : [
            ...prev.dropOffPoints,
            {
              ...point,
              id: `drop-${Date.now()}`,
              communityId: activeCommunity.id,
            },
          ];
      return {
        ...prev,
        dropOffPoints: nextPoints,
        auditLogs: appendAudit(prev, {
          communityId: activeCommunity.id,
          actorName: currentUser.displayName,
          actorRole: currentUser.role,
          action: exists ? 'DROPOFF_UPDATED' : 'DROPOFF_CREATED',
          targetEntity: 'DropOffPoint',
          targetId: point.name,
          details: `${point.location} (${point.hours})`,
        }),
      };
    });
    showToast(`Drop-off point "${point.name}" saved.`);
  };

  const adminToggleDropOffActive = (pointId: string) => {
    if (!currentUser) return;
    setState((prev) => ({
      ...prev,
      dropOffPoints: prev.dropOffPoints.map((d) =>
        d.id === pointId ? { ...d, active: !d.active } : d
      ),
    }));
    showToast('Drop-off point availability updated.');
  };

  const adminUpdateCommunitySettings = (settings: Community['settings'], reason: string) => {
    if (!currentUser) return;
    setState((prev) => ({
      ...prev,
      communities: prev.communities.map((c) =>
        c.id === activeCommunity.id ? { ...c, settings } : c
      ),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: 'COMMUNITY_SETTINGS_UPDATED',
        targetEntity: 'Community',
        targetId: activeCommunity.id,
        reason: reason || 'Policy update',
        details: `Expiry: ${settings.expiryDays}d, Posts/day: ${settings.maxPostsPerDay}, Open claims: ${settings.maxOpenClaims}`,
      }),
    }));
    showToast('Community policies saved and audited.');
  };

  const superAdminCreateCommunity: FindItContextValue['superAdminCreateCommunity'] = (payload) => {
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { ok: false, error: '403: Super Admin permissions required.' };
    }
    const cleanName = payload.name.trim() || 'New Community';
    const cleanShort = payload.shortName.trim() || cleanName;
    const newComm: Community = {
      id: `comm-${Date.now()}`,
      name: cleanName,
      shortName: cleanShort,
      type: payload.type,
      allowedDomains: payload.allowedDomains,
      zones: payload.zones,
      status: 'active',
      memberCount: 1,
      settings: {
        expiryDays: 90,
        maxPostsPerDay: 10,
        maxOpenClaims: 5,
        sensitiveCategories: ['ID Cards & Badges', 'Keys & Fobs', 'Wallets & Payment Cards'],
      },
    };
    setState((prev) => ({
      ...prev,
      communities: [...prev.communities, newComm],
      users: prev.users.map((u) =>
        u.role === 'super_admin' || u.role === 'admin'
          ? { ...u, communityIds: [...u.communityIds, newComm.id] }
          : u
      ),
      auditLogs: appendAudit(prev, {
        communityId: newComm.id,
        actorName: currentUser.displayName,
        actorRole: 'super_admin',
        action: 'COMMUNITY_CREATED',
        targetEntity: 'Community',
        targetId: newComm.id,
        reason: 'Super Admin onboarding',
        details: `Onboarded ${newComm.name} (${newComm.type})`,
      }),
    }));
    showToast(`Community "${newComm.name}" onboarded.`);
    return { ok: true };
  };

  const value: FindItContextValue = {
    screen,
    setScreen,
    selectedItemId,
    openItemDetail,
    selectedThreadId,
    openMessageThread,
    communities: state.communities,
    activeCommunity,
    switchCommunity,
    users: state.users,
    currentUser,
    switchPersona,
    logout,
    registerVisitor,
    completeEmailVerification,
    loginVisitor,
    communityItems,
    communityDropOffPoints,
    communityClaims,
    communityThreads,
    communityNotifications,
    communityModerationCases,
    communityAuditLogs,
    communitySavedSearches,
    allMatchesForUser,
    unreadNotificationCount,
    unreadMessageCount,
    allMessages: state.messages,
    allDropOffPoints: state.dropOffPoints,
    createItemReport,
    updateItemStatus,
    deleteItemReport,
    renewItemReport,
    dismissMatch,
    addSavedSearch,
    removeSavedSearch,
    submitClaim,
    decideClaim,
    cancelClaim,
    scheduleHandover,
    confirmHandover,
    disputeHandover,
    sendMessage,
    reportMessage,
    toggleBlockUser,
    flagObject,
    markNotificationRead,
    markAllNotificationsRead,
    updateProfile,
    updateNotificationPrefs,
    addSecondaryCommunityEmail,
    requestAccountDeletion,
    confirmDropOffCustody,
    verifyIdAtDeskAndReturn,
    adminHideOrRemoveItem,
    adminResolveModerationCase,
    adminToggleUserSuspension,
    adminApproveUser,
    adminChangeUserRole,
    adminSaveDropOffPoint,
    adminToggleDropOffActive,
    adminUpdateCommunitySettings,
    superAdminCreateCommunity,
    toast,
    showToast,
  };

  return <FindItContext.Provider value={value}>{children}</FindItContext.Provider>;
};

export function useFindIt(): FindItContextValue {
  const ctx = useContext(FindItContext);
  if (!ctx) throw new Error('useFindIt must be used within FindItProvider');
  return ctx;
}
